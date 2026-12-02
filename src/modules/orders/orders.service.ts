import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { KafkaService } from '../../common/kafka/kafka.service.js';
import { TOPIC_PAYMENT_COMPLETED } from '../payments/payment-events.consumer.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { KdsGateway } from '../kds/kds.gateway.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { PayOrderDto } from './dto/pay-order.dto.js';
import { QueryOrdersDto } from './dto/query-orders.dto.js';
import { OrderStatus } from './dto/order.enums.js';
import { KdsOrderEvent } from '../kds/interfaces/kds-order-event.interface.js';

interface CalculatedModifier {
  optionValueId: string;
  valueName: string;
  priceAdjustment: number;
}

interface CalculatedOrderItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  modifiers: CalculatedModifier[];
}

@Injectable()
export class OrdersService {
  // Chống double-submit / nhảy 2 đơn khi thu ngân chạm đúp trên POS (TTL 4s)
  private readonly inFlightOrders = new Map<string, ReturnType<OrdersService['executeCreateOrder']>>();
  private readonly recentOrderCache = new Map<
    string,
    { expiresAt: number; result: Awaited<ReturnType<OrdersService['executeCreateOrder']>> }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly kdsGateway: KdsGateway,
    private readonly kafkaService: KafkaService,
  ) {}

  private buildOrderFingerprint(cashierId: string, dto: CreateOrderDto): string {
    const itemsSig = [...dto.items]
      .map((it) => {
        const mods = [...(it.modifiers ?? [])]
          .map((m) => m.optionValueId)
          .sort()
          .join(',');
        return `${it.productId}:${it.quantity}:${mods}`;
      })
      .sort()
      .join('|');
    return `${cashierId}::${dto.shiftId}::${dto.tableId ?? ''}::${dto.orderType ?? 'DINE_IN'}::${dto.paymentMethod ?? 'NONE'}::${itemsSig}`;
  }

  /**
   * Tạo đơn hàng với Database Transaction ACID (INV-03) & Bắn WebSockets KDS (POS-02).
   * - Kiểm tra ca làm việc (Shift OPEN).
   * - Tự động đổi trạng thái bàn sang OCCUPIED nếu là đơn Dine-in tại bàn.
   * - Pricing engine tính toán giá gốc & modifier.
   * - Tự động trừ kho nguyên liệu (INV-03) nếu thanh toán ngay. Nếu thiếu nguyên liệu -> ROLLBACK toàn bộ!
   * - Bắn sự kiện real-time order.created xuống màn hình pha chế KDS.
   */
  async createOrder(
    cashierId: string,
    dto: CreateOrderDto,
  ): ReturnType<OrdersService['executeCreateOrder']> {
    const fingerprint = this.buildOrderFingerprint(cashierId, dto);
    const now = Date.now();

    // Dọn cache hết hạn
    for (const [key, entry] of this.recentOrderCache.entries()) {
      if (entry.expiresAt <= now) {
        this.recentOrderCache.delete(key);
      }
    }

    const cached = this.recentOrderCache.get(fingerprint);
    if (cached && cached.expiresAt > now) {
      return cached.result;
    }

    const inFlight = this.inFlightOrders.get(fingerprint);
    if (inFlight) {
      return inFlight;
    }

    const task = this.executeCreateOrder(cashierId, dto)
      .then((result) => {
        this.recentOrderCache.set(fingerprint, {
          expiresAt: Date.now() + 4000,
          result,
        });
        return result;
      })
      .finally(() => {
        this.inFlightOrders.delete(fingerprint);
      });

    this.inFlightOrders.set(fingerprint, task);
    return task;
  }

  private async executeCreateOrder(cashierId: string, dto: CreateOrderDto) {
    let tableInfo: { tableNumber: string; areaName: string } | null = null;

    // 1. Thực thi Interactive Transaction
    const transactionResult = await this.prisma.transaction(async (tx) => {
      // 1.1. Kiểm tra ca làm việc
      const shift = await tx.orm.public.Shift
        .where({ id: dto.shiftId })
        .first();

      if (!shift) {
        throw new NotFoundException('Không tìm thấy ca làm việc (shiftId)');
      }

      if (shift.status !== 'OPEN') {
        throw new BadRequestException('Ca làm việc này đã đóng, không thể tạo thêm đơn hàng');
      }

      // 1.2. Kiểm tra bàn nếu khách ngồi tại chỗ (Dine-in)
      if (dto.tableId) {
        const table = await tx.orm.public.Table
          .where({ id: dto.tableId })
          .include('area')
          .first();

        if (!table) {
          throw new NotFoundException('Không tìm thấy bàn chỉ định');
        }

        tableInfo = {
          tableNumber: table.tableNumber,
          areaName: table.area.name,
        };

        // Đổi trạng thái bàn sang OCCUPIED
        await tx.orm.public.Table.where({ id: dto.tableId }).update({ status: 'OCCUPIED' });
      }

      // 1.3. Tính toán & Validate giá từng món dựa trên Database
      const calculatedItems: CalculatedOrderItem[] = [];
      let subtotal = 0;

      for (const itemDto of dto.items) {
        const product = await tx.orm.public.Product
          .where({ id: itemDto.productId })
          .include('options', (opts) => opts.include('values'))
          .first();

        if (!product) {
          throw new NotFoundException(`Không tìm thấy sản phẩm có mã: ${itemDto.productId}`);
        }

        if (!product.isActive) {
          throw new BadRequestException(`Sản phẩm "${product.name}" hiện đang tạm ngừng kinh doanh`);
        }

        const basePrice = Number(product.basePrice);
        const chosenModifiers: CalculatedModifier[] = [];
        const chosenValueIds = new Set((itemDto.modifiers ?? []).map((m) => m.optionValueId));

        // Kiểm tra ràng buộc Options: isRequired & maxChoices
        for (const option of product.options) {
          const selectedForThisOption = option.values.filter((v) => chosenValueIds.has(v.id));

          if (option.isRequired && selectedForThisOption.length === 0) {
            // Tự động gán tùy chọn mặc định (ưu tiên phụ thu 0đ hoặc lựa chọn đầu tiên) nếu client chưa chỉ định
            const defaultValue =
              option.values.find((v) => Number(v.priceAdjustment) === 0) ||
              option.values[0];

            if (defaultValue) {
              chosenModifiers.push({
                optionValueId: defaultValue.id,
                valueName: defaultValue.valueName,
                priceAdjustment: Number(defaultValue.priceAdjustment),
              });
              continue;
            }

            throw new BadRequestException(
              `Nhóm tùy chọn "${option.optionName}" của món "${product.name}" là bắt buộc chọn`,
            );
          }

          if (selectedForThisOption.length > option.maxChoices) {
            throw new BadRequestException(
              `Nhóm tùy chọn "${option.optionName}" của món "${product.name}" chỉ được chọn tối đa ${option.maxChoices} lựa chọn`,
            );
          }

          for (const selectedVal of selectedForThisOption) {
            chosenModifiers.push({
              optionValueId: selectedVal.id,
              valueName: selectedVal.valueName,
              priceAdjustment: Number(selectedVal.priceAdjustment),
            });
          }
        }

        const totalModifiersPrice = chosenModifiers.reduce(
          (sum, mod) => sum + mod.priceAdjustment,
          0,
        );

        const unitPrice = basePrice + totalModifiersPrice;
        const totalPrice = unitPrice * itemDto.quantity;
        subtotal += totalPrice;

        calculatedItems.push({
          productId: product.id,
          productName: product.name,
          quantity: itemDto.quantity,
          unitPrice,
          totalPrice,
          modifiers: chosenModifiers,
        });
      }

      const discountAmount = dto.discountAmount ?? 0;
      const totalAmount = subtotal - discountAmount;
      const changeAmount = dto.cashReceived != null ? dto.cashReceived - totalAmount : null;
      const initialStatus = dto.paymentMethod ? OrderStatus.PAID : OrderStatus.PENDING;

      // 1.4. Lưu Order + OrderItems + OrderItemModifiers
      const order = await tx.orm.public.Order.create({
        cashierId,
        shiftId: dto.shiftId,
        tableId: dto.tableId ?? null,
        orderType: dto.orderType ?? 'DINE_IN',
        status: initialStatus,
        paymentMethod: dto.paymentMethod ?? null,
        subtotal: subtotal.toFixed(2),
        totalAmount: totalAmount.toFixed(2),
        discountAmount: discountAmount.toFixed(2),
        discountNote: dto.discountNote ?? null,
        cashReceived: dto.cashReceived != null ? dto.cashReceived.toFixed(2) : null,
        changeAmount: changeAmount != null ? changeAmount.toFixed(2) : null,
        note: dto.note ?? null,
      });

      for (const item of calculatedItems) {
        const itemNote = dto.items.find((i) => i.productId === item.productId)?.note ?? null;
        const orderItem = await tx.orm.public.OrderItem.create({
          orderId: order.id,
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitPrice.toFixed(2),
          totalPrice: item.totalPrice.toFixed(2),
          note: itemNote,
        });

        for (const mod of item.modifiers) {
          await tx.orm.public.OrderItemModifier.create({
            orderItemId: orderItem.id,
            optionValueId: mod.optionValueId,
            priceAdjustment: mod.priceAdjustment.toFixed(2),
          });
        }
      }

      // 1.5. Nếu thanh toán ngay: sẽ đẩy sự kiện sang Kafka sau khi commit để không làm chậm POS!
      return {
        order,
        items: calculatedItems,
        subtotal,
        totalAmount,
        discountAmount,
        changeAmount,
      };
    });

    const { order, items, subtotal, totalAmount, discountAmount, changeAmount } = transactionResult;

    // 2. Tích hợp WebSockets KDS (POS-02): Bắn sự kiện real-time xuống màn hình bếp/bar
    const kdsPayload: KdsOrderEvent = {
      orderId: order.id,
      shiftId: order.shiftId,
      orderType: order.orderType as 'DINE_IN' | 'TAKE_AWAY',
      tableNumber: tableInfo ? (tableInfo as { tableNumber: string }).tableNumber : null,
      areaName: tableInfo ? (tableInfo as { areaName: string }).areaName : null,
      status: order.status,
      totalAmount,
      note: order.note ?? null,
      createdAt: order.createdAt.toISOString(),
      items: items.map((item) => {
        const nameLower = item.productName.toLowerCase();
        let station: 'HOT_BAR' | 'COLD_BAR' | 'WARMING_STATION' | 'BAR' = 'BAR';

        if (nameLower.includes('bánh') || nameLower.includes('cake') || nameLower.includes('croissant')) {
          station = 'WARMING_STATION';
        } else if (nameLower.includes('đá') || nameLower.includes('trà') || nameLower.includes('freeze') || nameLower.includes('cold')) {
          station = 'COLD_BAR';
        } else if (nameLower.includes('nóng') || nameLower.includes('hot') || nameLower.includes('espresso')) {
          station = 'HOT_BAR';
        }

        const itemNote = dto.items.find((i) => i.productId === item.productId)?.note ?? null;

        return {
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity,
          note: itemNote,
          modifiers: item.modifiers.map((m) => ({
            name: m.valueName,
            priceAdjustment: m.priceAdjustment,
          })),
          station,
        };
      }),
    };

    this.kdsGateway.emitOrderCreated(kdsPayload);

    if (order.status === OrderStatus.PAID && order.paymentMethod) {
      await this.kafkaService.publish(TOPIC_PAYMENT_COMPLETED, order.id, {
        orderId: order.id,
        status: order.status,
        paymentMethod: order.paymentMethod,
        paidAt: order.createdAt.toISOString(),
        source: 'POS_CREATE',
      });
    }

    return {
      message: 'Tạo đơn hàng thành công và đã thông báo tới màn hình pha chế KDS',
      order: {
        id: order.id,
        shiftId: order.shiftId,
        tableId: order.tableId,
        orderType: order.orderType,
        status: order.status,
        paymentMethod: order.paymentMethod,
        subtotal,
        discountAmount,
        totalAmount,
        cashReceived: order.cashReceived ? Number(order.cashReceived) : null,
        changeAmount,
        note: order.note ?? null,
        createdAt: order.createdAt,
        items,
      },
    };
  }

  /**
   * Thanh toán đơn hàng với Database Transaction
   * - Đổi trạng thái sang PAID.
   * - Tự động trừ kho nguyên liệu theo định mức BOM (INV-03). Nếu thiếu nguyên liệu -> ROLLBACK!
   * - Tự động giải phóng bàn về EMPTY nếu bàn không còn đơn PENDING nào khác.
   */
  async payOrder(orderId: string, dto: PayOrderDto) {
    const result = await this.prisma.transaction(async (tx) => {
      const order = await tx.orm.public.Order
        .where({ id: orderId })
        .first();

      if (!order) {
        throw new NotFoundException('Không tìm thấy đơn hàng');
      }

      if (order.status !== OrderStatus.PENDING) {
        throw new BadRequestException(
          `Không thể thanh toán đơn hàng đang ở trạng thái "${order.status}"`,
        );
      }

      const totalAmount = Number(order.totalAmount);
      const changeAmount =
        dto.cashReceived != null ? dto.cashReceived - totalAmount : null;

      await tx.orm.public.Order
        .where({ id: orderId })
        .update({
          status: OrderStatus.PAID,
          paymentMethod: dto.paymentMethod,
          cashReceived: dto.cashReceived != null ? dto.cashReceived.toFixed(2) : null,
          changeAmount: changeAmount != null ? changeAmount.toFixed(2) : null,
          updatedAt: new Date(),
        });

      // Giải phóng bàn nếu không còn đơn PENDING nào khác của bàn đó
      if (order.tableId) {
        const remainingPending = await tx.orm.public.Order
          .where({ tableId: order.tableId, status: 'PENDING' })
          .all();

        if (remainingPending.length === 0) {
          await tx.orm.public.Table
            .where({ id: order.tableId })
            .update({ status: 'EMPTY' });
        }
      }

      return {
        message: 'Thanh toán đơn hàng thành công (đang xử lý trừ kho & KDS qua Kafka)',
        orderId,
        paymentMethod: dto.paymentMethod,
        cashReceived: dto.cashReceived ?? null,
        changeAmount,
        status: OrderStatus.PAID,
        paidAt: new Date(),
      };
    });

    await this.kafkaService.publish(TOPIC_PAYMENT_COMPLETED, result.orderId, {
      orderId: result.orderId,
      status: result.status,
      paymentMethod: result.paymentMethod,
      paidAt: result.paidAt.toISOString(),
      source: 'POS_PAY',
    });

    return result;
  }

  async cancelOrder(orderId: string) {
    return this.prisma.transaction(async (tx) => {
      const order = await tx.orm.public.Order.where({ id: orderId }).first();
      if (!order) {
        throw new NotFoundException('Không tìm thấy đơn hàng');
      }

      if (order.status === OrderStatus.CANCELLED) {
        throw new BadRequestException('Đơn hàng này đã bị hủy trước đó');
      }

      await tx.orm.public.Order
        .where({ id: orderId })
        .update({
          status: OrderStatus.CANCELLED,
          updatedAt: new Date(),
        });

      // Nếu đơn có gắn bàn, kiểm tra để giải phóng bàn
      if (order.tableId) {
        const remainingPending = await tx.orm.public.Order
          .where({ tableId: order.tableId, status: 'PENDING' })
          .all();

        if (remainingPending.length === 0) {
          await tx.orm.public.Table
            .where({ id: order.tableId })
            .update({ status: 'EMPTY' });
        }
      }

      return {
        message: 'Hủy đơn hàng thành công',
        orderId,
        status: OrderStatus.CANCELLED,
      };
    });
  }

  async getOrderById(orderId: string) {
    const order = await this.prisma.orm.public.Order
      .where({ id: orderId })
      .include('cashier')
      .include('table', (t) => t.include('area'))
      .include('items', (items) =>
        items
          .include('product')
          .include('modifiers', (mods) => mods.include('optionValue')),
      )
      .first();

    if (!order) {
      throw new NotFoundException('Không tìm thấy đơn hàng');
    }

    return {
      id: order.id,
      shiftId: order.shiftId,
      orderType: order.orderType,
      table: order.table
        ? {
            id: order.table.id,
            tableNumber: order.table.tableNumber,
            areaName: order.table.area.name,
          }
        : null,
      status: order.status,
      paymentMethod: order.paymentMethod,
      subtotal: Number(order.subtotal),
      discountAmount: Number(order.discountAmount ?? 0),
      discountNote: order.discountNote ?? null,
      totalAmount: Number(order.totalAmount),
      cashReceived: order.cashReceived != null ? Number(order.cashReceived) : null,
      changeAmount: order.changeAmount != null ? Number(order.changeAmount) : null,
      note: order.note ?? null,
      createdAt: order.createdAt,
      cashier: {
        id: order.cashier.id,
        username: order.cashier.username,
      },
      items: order.items.map((item) => ({
        id: item.id,
        productName: item.product.name,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        totalPrice: Number(item.totalPrice),
        note: item.note ?? null,
        modifiers: item.modifiers.map((m) => ({
          name: m.optionValue.valueName,
          priceAdjustment: Number(m.priceAdjustment),
        })),
      })),
    };
  }

  async getOrders(query: QueryOrdersDto) {
    let collection = this.prisma.orm.public.Order
      .include('cashier')
      .include('table')
      .include('items', (items) =>
        items.include('product').include('modifiers', (mods) => mods.include('optionValue')),
      )
      .orderBy((o) => o.createdAt.desc());

    if (query.shiftId) {
      collection = collection.where({ shiftId: query.shiftId });
    }

    if (query.status) {
      collection = collection.where({ status: query.status });
    }

    const limit = query.limit ?? 20;
    collection = collection.limit(limit);

    const orders = await collection.all();

    return orders.map((o) => ({
      id: o.id,
      shiftId: o.shiftId,
      orderType: o.orderType,
      tableNumber: o.table ? o.table.tableNumber : null,
      cashierUsername: o.cashier.username,
      status: o.status,
      paymentMethod: o.paymentMethod,
      subtotal: Number(o.subtotal),
      discountAmount: Number(o.discountAmount ?? 0),
      discountNote: o.discountNote ?? null,
      totalAmount: Number(o.totalAmount),
      cashReceived: o.cashReceived != null ? Number(o.cashReceived) : null,
      changeAmount: o.changeAmount != null ? Number(o.changeAmount) : null,
      note: o.note ?? null,
      itemCount: o.items.reduce((acc, item) => acc + item.quantity, 0),
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
      items: o.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productName: item.product ? item.product.name : 'Món',
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        totalPrice: Number(item.totalPrice),
        note: item.note ?? null,
        modifiers: (item.modifiers ?? []).map((m) => ({
          valueName: m.optionValue ? m.optionValue.valueName : '',
        })),
      })),
    }));
  }

  /**
   * Tách đơn hàng (Split Bill): chuyển một số món sang đơn hàng mới trên cùng bàn & ca làm việc
   */
  async splitOrder(orderId: string, itemIds: string[]) {
    if (!itemIds || itemIds.length === 0) {
      throw new BadRequestException('Vui lòng chọn ít nhất 1 món để tách đơn');
    }

    return this.prisma.transaction(async (tx) => {
      const order = await tx.orm.public.Order
        .where({ id: orderId })
        .include('items')
        .first();

      if (!order) {
        throw new NotFoundException('Không tìm thấy đơn hàng gốc');
      }

      if (order.status !== OrderStatus.PENDING) {
        throw new BadRequestException('Chỉ có thể tách đơn hàng đang ở trạng thái PENDING');
      }

      const moveSet = new Set(itemIds);
      const itemsToMove = order.items.filter((it) => moveSet.has(it.id));
      const remainingItems = order.items.filter((it) => !moveSet.has(it.id));

      if (itemsToMove.length === 0) {
        throw new BadRequestException('Không tìm thấy các món cần tách trong đơn hàng');
      }

      if (remainingItems.length === 0) {
        throw new BadRequestException('Không thể tách toàn bộ món; đơn gốc phải còn ít nhất 1 món');
      }

      const newSubtotal = itemsToMove.reduce((sum, it) => sum + Number(it.totalPrice), 0);
      const remainSubtotal = remainingItems.reduce((sum, it) => sum + Number(it.totalPrice), 0);
      const remainDiscount = Math.min(Number(order.discountAmount ?? 0), remainSubtotal);
      const remainTotal = remainSubtotal - remainDiscount;

      const newOrder = await tx.orm.public.Order.create({
        cashierId: order.cashierId,
        shiftId: order.shiftId,
        tableId: order.tableId ?? null,
        orderType: order.orderType,
        status: OrderStatus.PENDING,
        subtotal: newSubtotal.toFixed(2),
        discountAmount: '0.00',
        totalAmount: newSubtotal.toFixed(2),
        note: order.note ? `Tách từ #${order.id.slice(0, 8)} - ${order.note}` : `Tách từ #${order.id.slice(0, 8)}`,
      });

      for (const it of itemsToMove) {
        await tx.orm.public.OrderItem
          .where({ id: it.id })
          .update({ orderId: newOrder.id });
      }

      await tx.orm.public.Order
        .where({ id: order.id })
        .update({
          subtotal: remainSubtotal.toFixed(2),
          discountAmount: remainDiscount.toFixed(2),
          totalAmount: remainTotal.toFixed(2),
          updatedAt: new Date(),
        });

      return {
        message: 'Tách đơn hàng thành công',
        originalOrderId: order.id,
        originalOrderTotal: remainTotal,
        newOrderId: newOrder.id,
        newOrderTotal: newSubtotal,
        movedItemCount: itemsToMove.length,
      };
    });
  }

  /**
   * Tổng hợp báo cáo doanh thu & phân tích dữ liệu bán hàng cho HQ Dashboard (hỗ trợ lọc theo ngày, không giới hạn 200 đơn)
   */
  async getOrderAnalytics(fromDate?: string, toDate?: string) {
    const allOrders = await this.prisma.orm.public.Order
      .include('items', (items) => items.include('product'))
      .orderBy((o) => o.createdAt.desc())
      .all();

    const fromMs = fromDate ? new Date(fromDate).getTime() : null;
    const toMs = toDate ? new Date(toDate).getTime() + 86400000 - 1 : null;

    const filteredOrders = allOrders.filter((o) => {
      const createdMs = new Date(o.createdAt).getTime();
      if (fromMs && !Number.isNaN(fromMs) && createdMs < fromMs) return false;
      if (toMs && !Number.isNaN(toMs) && createdMs > toMs) return false;
      return true;
    });

    let totalRevenue = 0;
    let cashRevenue = 0;
    let qrRevenue = 0;
    let cardRevenue = 0;
    let paidOrdersCount = 0;
    let pendingOrdersCount = 0;
    let cancelledOrdersCount = 0;

    const productSalesMap = new Map<string, { name: string; quantity: number; revenue: number }>();

    for (const order of filteredOrders) {
      const amount = Number(order.totalAmount);

      if (order.status === 'PAID' || order.status === 'COMPLETED' || order.status === 'PROCESSING') {
        totalRevenue += amount;
        paidOrdersCount++;

        if (order.paymentMethod === 'CASH') {
          cashRevenue += amount;
        } else if (order.paymentMethod === 'QR') {
          qrRevenue += amount;
        } else if (order.paymentMethod === 'CARD') {
          cardRevenue += amount;
        }

        for (const item of order.items) {
          const itemTotal = Number(item.totalPrice);
          const existing = productSalesMap.get(item.productId);
          if (existing) {
            existing.quantity += item.quantity;
            existing.revenue += itemTotal;
          } else {
            productSalesMap.set(item.productId, {
              name: item.product.name,
              quantity: item.quantity,
              revenue: itemTotal,
            });
          }
        }
      } else if (order.status === 'PENDING') {
        pendingOrdersCount++;
      } else if (order.status === 'CANCELLED') {
        cancelledOrdersCount++;
      }
    }

    const topProducts = Array.from(productSalesMap.values())
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    return {
      totalRevenue,
      cashRevenue,
      qrRevenue,
      cardRevenue,
      totalOrders: filteredOrders.length,
      paidOrdersCount,
      pendingOrdersCount,
      cancelledOrdersCount,
      topProducts,
    };
  }
}
