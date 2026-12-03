import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { KafkaService } from '../../common/kafka/kafka.service.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { KdsGateway } from '../kds/kds.gateway.js';

export const TOPIC_PAYMENT_COMPLETED = 'pos.payment.completed';

export interface PaymentCompletedEvent {
  orderId: string;
  paymentMethod: string;
  status: string;
  paidAt: string;
  source: 'POS_CREATE' | 'POS_PAY' | 'SEPAY_WEBHOOK';
}

@Injectable()
export class PaymentEventsConsumer implements OnModuleInit {
  private readonly logger = new Logger(PaymentEventsConsumer.name);

  constructor(
    private readonly kafkaService: KafkaService,
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly kdsGateway: KdsGateway,
  ) {}

  onModuleInit(): void {
    this.kafkaService.subscribe(
      TOPIC_PAYMENT_COMPLETED,
      async (payload) => {
        const event = payload as unknown as PaymentCompletedEvent;
        await this.handlePaymentCompleted(event);
      },
    );
  }

  private async handlePaymentCompleted(event: PaymentCompletedEvent): Promise<void> {
    if (!event?.orderId) return;

    this.logger.log(
      `[Kafka Worker] Xử lý sự kiện ${TOPIC_PAYMENT_COMPLETED} cho đơn #${event.orderId.slice(0, 8)} (${event.source})`,
    );

    // 1. Idempotency check: tránh trừ kho 2 lần nếu Kafka replay/retry message
    const existingLog = await this.prisma.orm.public.InventoryLog
      .where({ referenceId: event.orderId, type: 'ORDER_USAGE' })
      .first();

    if (!existingLog) {
      await this.prisma.transaction(async (tx) => {
        await this.inventoryService.deductInventoryForOrder(event.orderId, tx);
      });
    } else {
      this.logger.log(
        `[Kafka Worker] Đơn #${event.orderId.slice(0, 8)} đã trừ kho trước đó (Idempotent skip)`,
      );
    }

    // 2. Bắn sự kiện real-time xuống KDS & POS
    this.kdsGateway.emitOrderPaid({
      orderId: event.orderId,
      status: event.status,
      paymentMethod: event.paymentMethod,
      paidAt: event.paidAt,
    });
  }
}

