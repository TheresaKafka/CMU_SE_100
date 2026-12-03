import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as amqp from 'amqplib';

export type RabbitHandler = (payload: Record<string, any>) => Promise<void>;

export const QUEUE_OTP_SEND = 'auth.otp.send';
export const QUEUE_OTP_TTL = 'auth.otp.ttl';
export const EXCHANGE_OTP_DLX = 'auth.otp.dlx';
export const QUEUE_OTP_EXPIRED = 'auth.otp.expired';
export const OTP_TTL_MS = 5 * 60 * 1000; // 5 phút

@Injectable()
export class RabbitMqService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitMqService.name);
  private connection: amqp.ChannelModel | null = null;
  private channel: amqp.Channel | null = null;
  private isConnected = false;

  private sendHandlers: RabbitHandler[] = [];
  private expiredHandlers: RabbitHandler[] = [];
  private fallbackTimers = new Map<string, NodeJS.Timeout>();

  private stats = {
    mode: 'IN_MEMORY_ASYNC_FALLBACK' as 'RABBITMQ_BROKER' | 'IN_MEMORY_ASYNC_FALLBACK',
    otpQueuedCount: 0,
    otpExpiredEventsCount: 0,
    lastError: null as string | null,
  };

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const url = this.configService.get<string>('RABBITMQ_URL')?.trim();
    if (!url) {
      this.logger.warn(
        'RABBITMQ_URL chưa được cấu hình — kích hoạt chế độ RabbitMQ In-Memory Queue + TTL 5 phút dự phòng.',
      );
      return;
    }

    try {
      this.connection = await amqp.connect(url);
      this.channel = await this.connection.createChannel();

      await this.channel.assertExchange(EXCHANGE_OTP_DLX, 'direct', { durable: true });
      await this.channel.assertQueue(QUEUE_OTP_EXPIRED, { durable: true });
      await this.channel.bindQueue(QUEUE_OTP_EXPIRED, EXCHANGE_OTP_DLX, 'otp.expired');

      await this.channel.assertQueue(QUEUE_OTP_SEND, { durable: true });
      await this.channel.assertQueue(QUEUE_OTP_TTL, {
        durable: true,
        arguments: {
          'x-message-ttl': OTP_TTL_MS,
          'x-dead-letter-exchange': EXCHANGE_OTP_DLX,
          'x-dead-letter-routing-key': 'otp.expired',
        },
      });

      await this.channel.consume(QUEUE_OTP_SEND, async (msg) => {
        if (!msg) return;
        try {
          const payload = JSON.parse(msg.content.toString('utf8')) as Record<string, any>;
          for (const h of this.sendHandlers) {
            await h(payload);
          }
          this.channel?.ack(msg);
        } catch (err: unknown) {
          this.logger.error(
            `[RabbitMQ] Lỗi xử lý ${QUEUE_OTP_SEND}: ${err instanceof Error ? err.message : String(err)}`,
          );
          this.channel?.nack(msg, false, false);
        }
      });

      await this.channel.consume(QUEUE_OTP_EXPIRED, async (msg) => {
        if (!msg) return;
        try {
          const payload = JSON.parse(msg.content.toString('utf8')) as Record<string, any>;
          this.stats.otpExpiredEventsCount++;
          for (const h of this.expiredHandlers) {
            await h(payload);
          }
          this.channel?.ack(msg);
        } catch (err: unknown) {
          this.logger.error(
            `[RabbitMQ] Lỗi xử lý ${QUEUE_OTP_EXPIRED}: ${err instanceof Error ? err.message : String(err)}`,
          );
          this.channel?.nack(msg, false, false);
        }
      });

      this.isConnected = true;
      this.stats.mode = 'RABBITMQ_BROKER';
      this.logger.log(
        `Đã kết nối RabbitMQ thành công | Queues: ${QUEUE_OTP_SEND}, ${QUEUE_OTP_TTL} (TTL 5 phút) -> ${QUEUE_OTP_EXPIRED}`,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.stats.lastError = msg;
      this.isConnected = false;
      this.stats.mode = 'IN_MEMORY_ASYNC_FALLBACK';
      this.logger.warn(
        `Không thể kết nối RabbitMQ (${msg}) — chuyển sang In-Memory Queue + TTL 5 phút dự phòng.`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    for (const timer of this.fallbackTimers.values()) {
      clearTimeout(timer);
    }
    this.fallbackTimers.clear();
    try {
      if (this.channel) await this.channel.close();
      if (this.connection) await this.connection.close();
    } catch {
      // ignore on shutdown
    }
  }

  subscribeOtpSend(handler: RabbitHandler): void {
    this.sendHandlers.push(handler);
  }

  subscribeOtpExpired(handler: RabbitHandler): void {
    this.expiredHandlers.push(handler);
  }

  async publishOtpJob(payload: {
    email: string;
    code: string;
    username: string;
    expiresAt: string;
  }): Promise<void> {
    this.stats.otpQueuedCount++;
    const buf = Buffer.from(JSON.stringify(payload));

    if (this.isConnected && this.channel) {
      try {
        this.channel.sendToQueue(QUEUE_OTP_SEND, buf, { persistent: true });
        this.channel.sendToQueue(QUEUE_OTP_TTL, buf, { persistent: true });
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.stats.lastError = msg;
        this.logger.error(`RabbitMQ publish lỗi, dùng fallback cục bộ: ${msg}`);
      }
    }

    // Fallback: gửi email bất đồng bộ + hẹn giờ TTL đúng 5 phút (nếu gửi lại thì hủy timer cũ)
    setImmediate(() => {
      for (const h of this.sendHandlers) {
        void h(payload).catch((e) =>
          this.logger.error(`Lỗi gửi OTP fallback: ${e instanceof Error ? e.message : String(e)}`),
        );
      }
    });

    const prevTimer = this.fallbackTimers.get(payload.email);
    if (prevTimer) clearTimeout(prevTimer);

    const timer = setTimeout(() => {
      this.fallbackTimers.delete(payload.email);
      this.stats.otpExpiredEventsCount++;
      for (const h of this.expiredHandlers) {
        void h(payload).catch(() => {});
      }
    }, OTP_TTL_MS);

    this.fallbackTimers.set(payload.email, timer);
  }

  getStatus() {
    return {
      ...this.stats,
      isConnected: this.isConnected,
      ttlSeconds: OTP_TTL_MS / 1000,
    };
  }
}

