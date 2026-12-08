import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Consumer, Kafka, Producer, SASLOptions, logLevel } from 'kafkajs';

export type KafkaMessageHandler = (payload: Record<string, any>) => Promise<void>;

@Injectable()
export class KafkaService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(KafkaService.name);
  private kafka: Kafka | null = null;
  private producer: Producer | null = null;
  private consumer: Consumer | null = null;
  private isConnected = false;
  private readonly handlers = new Map<string, KafkaMessageHandler[]>();

  private stats = {
    mode: 'IN_MEMORY_ASYNC_FALLBACK' as 'KAFKA_BROKER' | 'IN_MEMORY_ASYNC_FALLBACK',
    brokers: [] as string[],
    publishedCount: 0,
    consumedCount: 0,
    dlqCount: 0,
    lastError: null as string | null,
  };

  constructor(private readonly configService: ConfigService) {}

  async onApplicationBootstrap(): Promise<void> {
    const brokersRaw = this.configService.get<string>('KAFKA_BROKERS')?.trim();
    if (!brokersRaw) {
      this.logger.warn(
        'KAFKA_BROKERS chưa được cấu hình — kích hoạt chế độ Async Event Bus dự phòng (không làm gián đoạn thanh toán).',
      );
      return;
    }

    const brokers = brokersRaw
      .split(',')
      .map((b) => b.trim())
      .filter(Boolean);

    if (brokers.length === 0) return;

    this.stats.brokers = brokers;
    const clientId =
      this.configService.get<string>('KAFKA_CLIENT_ID') || 'the-coffee-lab-pos';
    const groupId =
      this.configService.get<string>('KAFKA_GROUP_ID') || 'coffee-pos-payment-workers';

    const username = this.configService.get<string>('KAFKA_USERNAME')?.trim();
    const password = this.configService.get<string>('KAFKA_PASSWORD')?.trim();
    const useSsl = this.configService.get<string>('KAFKA_SSL')?.trim() === 'true';
    const saslMechanismRaw = (
      this.configService.get<string>('KAFKA_SASL_MECHANISM')?.trim().toLowerCase() ||
      'plain'
    );
    const sasl: SASLOptions | undefined =
      username && password
        ? saslMechanismRaw === 'scram-sha-256'
          ? { mechanism: 'scram-sha-256', username, password }
          : saslMechanismRaw === 'scram-sha-512'
            ? { mechanism: 'scram-sha-512', username, password }
            : { mechanism: 'plain', username, password }
        : undefined;
    const normalizePem = (key: string) =>
      this.configService.get<string>(key)?.replace(/\\n/g, '\n').trim() || undefined;
    const caCert = normalizePem('KAFKA_CA_CERT');
    const clientCert = normalizePem('KAFKA_SSL_CERT');
    const clientKey = normalizePem('KAFKA_SSL_KEY');
    const hasCustomSsl = Boolean(caCert || (clientCert && clientKey));
    const sslConfig =
      useSsl || hasCustomSsl
        ? hasCustomSsl
          ? {
              ...(caCert ? { ca: [caCert] } : {}),
              ...(clientCert && clientKey ? { cert: clientCert, key: clientKey } : {}),
              rejectUnauthorized: true,
            }
          : true
        : undefined;

    try {
      this.kafka = new Kafka({
        clientId,
        brokers,
        connectionTimeout: 10000,
        ssl: sslConfig,
        sasl,
        logLevel: logLevel.WARN,
        retry: {
          initialRetryTime: 300,
          retries: 5,
        },
      });

      this.producer = this.kafka.producer({
        allowAutoTopicCreation: true,
      });
      await this.producer.connect();

      this.consumer = this.kafka.consumer({
        groupId,
        allowAutoTopicCreation: true,
      });
      await this.consumer.connect();

      const topics = Array.from(this.handlers.keys());
      for (const topic of topics) {
        await this.consumer.subscribe({ topic, fromBeginning: false });
      }

      if (topics.length > 0) {
        await this.startConsumerLoop();
      }

      this.isConnected = true;
      this.stats.mode = 'KAFKA_BROKER';
      this.logger.log(
        `Đã kết nối Kafka Broker thành công (${brokers.join(', ')}) | Topics: ${topics.join(', ') || 'none'}`,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.stats.lastError = msg;
      this.isConnected = false;
      this.stats.mode = 'IN_MEMORY_ASYNC_FALLBACK';
      this.logger.warn(
        `Không thể kết nối Kafka (${msg}) — tự động chuyển sang Async Event Bus dự phòng để không gián đoạn POS.`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      if (this.consumer) await this.consumer.disconnect();
      if (this.producer) await this.producer.disconnect();
    } catch (err: unknown) {
      this.logger.warn(
        `Lỗi khi đóng kết nối Kafka: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Đăng ký handler xử lý event cho một Kafka topic (gọi trong OnModuleInit của consumer service)
   */
  subscribe(topic: string, handler: KafkaMessageHandler): void {
    const existing = this.handlers.get(topic) ?? [];
    existing.push(handler);
    this.handlers.set(topic, existing);
  }

  /**
   * Publish event bất đồng bộ vào Kafka (hoặc Async Fallback nếu chưa có broker).
   * Không bao giờ throw lỗi làm gián đoạn luồng thanh toán chính.
   */
  async publish(
    topic: string,
    key: string,
    payload: Record<string, any>,
  ): Promise<void> {
    this.stats.publishedCount++;

    if (this.isConnected && this.producer) {
      try {
        await this.producer.send({
          topic,
          messages: [
            {
              key,
              value: JSON.stringify({
                ...payload,
                publishedAt: new Date().toISOString(),
              }),
            },
          ],
        });
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.stats.lastError = msg;
        this.logger.error(
          `Kafka publish lỗi cho topic "${topic}", chuyển sang xử lý bất đồng bộ cục bộ: ${msg}`,
        );
      }
    }

    // Non-blocking fallback so payment HTTP response returns immediately
    setImmediate(() => {
      void this.dispatchLocally(topic, payload);
    });
  }

  private async startConsumerLoop(): Promise<void> {
    if (!this.consumer) return;

    await this.consumer.run({
      eachMessage: async ({ topic, message }) => {
        if (!message.value) return;
        try {
          const payload = JSON.parse(message.value.toString('utf8')) as Record<string, any>;
          await this.dispatchWithRetry(topic, payload);
        } catch (err: unknown) {
          this.logger.error(
            `Lỗi parse message từ topic "${topic}": ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      },
    });
  }

  private async dispatchLocally(
    topic: string,
    payload: Record<string, any>,
  ): Promise<void> {
    await this.dispatchWithRetry(topic, payload);
  }

  private async dispatchWithRetry(
    topic: string,
    payload: Record<string, any>,
    maxRetries = 3,
  ): Promise<void> {
    const topicHandlers = this.handlers.get(topic) ?? [];
    if (topicHandlers.length === 0) return;

    for (const handler of topicHandlers) {
      let attempt = 0;
      while (attempt < maxRetries) {
        try {
          await handler(payload);
          this.stats.consumedCount++;
          break;
        } catch (err: unknown) {
          attempt++;
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.warn(
            `Xử lý event topic "${topic}" thất bại (lần ${attempt}/${maxRetries}): ${msg}`,
          );
          if (attempt >= maxRetries) {
            this.stats.dlqCount++;
            this.stats.lastError = msg;
            await this.sendToDlq(topic, payload, msg);
          } else {
            await new Promise((res) => setTimeout(res, 300 * attempt));
          }
        }
      }
    }
  }

  private async sendToDlq(
    originalTopic: string,
    payload: Record<string, any>,
    errorMessage: string,
  ): Promise<void> {
    const dlqTopic = `${originalTopic}.dlq`;
    this.logger.error(`Đẩy event lỗi vào Dead-Letter Queue "${dlqTopic}": ${errorMessage}`);

    if (this.isConnected && this.producer) {
      try {
        await this.producer.send({
          topic: dlqTopic,
          messages: [
            {
              key: String(payload['orderId'] ?? 'unknown'),
              value: JSON.stringify({
                originalTopic,
                errorMessage,
                failedAt: new Date().toISOString(),
                payload,
              }),
            },
          ],
        });
      } catch (err: unknown) {
        this.logger.error(
          `Không thể ghi vào DLQ "${dlqTopic}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  getStatus() {
    return {
      ...this.stats,
      isConnected: this.isConnected,
      subscribedTopics: Array.from(this.handlers.keys()),
    };
  }
}

