import {
  Logger,
} from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { KdsOrderEvent } from './interfaces/kds-order-event.interface.js';

@WebSocketGateway({
  cors: {
    origin: '*',
  },
  namespace: '/kds',
})
export class KdsGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(KdsGateway.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  afterInit() {
    this.logger.log('KDS WebSocket Gateway khởi tạo thành công (Namespace: /kds)');
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }
    const headerAuth = client.handshake.headers?.authorization;
    if (typeof headerAuth === 'string' && headerAuth.trim()) {
      return headerAuth.replace(/^Bearer\s+/i, '').trim();
    }
    return null;
  }

  async handleConnection(client: Socket) {
    const token = this.extractToken(client);
    if (!token) {
      this.logger.warn(`Từ chối kết nối KDS chưa xác thực: ${client.id}`);
      client.emit('auth_error', { message: 'Vui lòng đăng nhập để kết nối KDS' });
      client.disconnect(true);
      return;
    }

    try {
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        username: string;
        roleName: string;
      }>(token);
      client.data.user = payload;
      this.logger.log(
        `KDS Màn hình bếp/bar đã kết nối: ${client.id} (${payload.username} - ${payload.roleName})`,
      );
    } catch {
      this.logger.warn(`Từ chối kết nối KDS token không hợp lệ: ${client.id}`);
      client.emit('auth_error', { message: 'Phiên đăng nhập KDS đã hết hạn' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`KDS Màn hình bếp/bar đã ngắt kết nối: ${client.id}`);
  }

  /**
   * Bắn sự kiện real-time xuống toàn bộ các màn hình KDS khi có đơn hàng mới
   */
  emitOrderCreated(orderData: KdsOrderEvent): void {
    if (!this.server) {
      this.logger.warn('WebSocket Server chưa sẵn sàng để emit order.created');
      return;
    }

    this.logger.log(`Phát sóng sự kiện order.created cho Đơn hàng #${orderData.orderId.slice(0, 8)}`);
    this.server.emit('order.created', orderData);
  }

  /**
   * Bắn sự kiện real-time xuống toàn bộ KDS và POS khi đơn hàng thanh toán thành công (tiền mặt hoặc SePay QR)
   */
  emitOrderPaid(payload: {
    orderId: string;
    status: string;
    paymentMethod: string;
    paidAt: string;
  }): void {
    if (!this.server) {
      this.logger.warn('WebSocket Server chưa sẵn sàng để emit order.paid');
      return;
    }

    this.logger.log(
      `Phát sóng sự kiện order.paid cho Đơn hàng #${payload.orderId.slice(0, 8)} (${payload.paymentMethod})`,
    );
    this.server.emit('order.paid', payload);
    this.server.emit('order.status-updated', {
      orderId: payload.orderId,
      status: payload.status,
      paymentMethod: payload.paymentMethod,
      updatedAt: payload.paidAt,
    });
  }

  /**
   * Barista nhấn cập nhật trạng thái chế biến món (Đang làm -> Hoàn thành)
   */
  @SubscribeMessage('order.update-status')
  async handleUpdateStatus(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { orderId: string; status: 'PROCESSING' | 'COMPLETED' },
  ) {
    const user = client.data.user as { username?: string; roleName?: string } | undefined;
    const allowedRoles = new Set(['BARISTA', 'CASHIER', 'MANAGER', 'ADMIN']);
    if (!user?.roleName || !allowedRoles.has(user.roleName.toUpperCase())) {
      return { success: false, message: 'Bạn không có quyền cập nhật trạng thái KDS' };
    }

    this.logger.log(
      `KDS ${client.id} (${user.username}) yêu cầu đổi trạng thái đơn ${payload.orderId} -> ${payload.status}`,
    );

    const order = await this.prisma.orm.public.Order
      .where({ id: payload.orderId })
      .first();

    if (!order) {
      return { success: false, message: 'Không tìm thấy đơn hàng' };
    }

    await this.prisma.orm.public.Order
      .where({ id: payload.orderId })
      .update({
        status: payload.status,
        updatedAt: new Date(),
      });

    const updateEvent = {
      orderId: payload.orderId,
      status: payload.status,
      updatedAt: new Date().toISOString(),
    };

    // Broadcast tới toàn bộ KDS và POS
    this.server.emit('order.status-updated', updateEvent);

    return { success: true, data: updateEvent };
  }
}

