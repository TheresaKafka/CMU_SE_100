import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly senderEmail: string;
  private readonly webhookUrl: string | undefined;
  private readonly webhookSecret: string | undefined;
  private readonly brevoApiKey: string | undefined;
  private readonly resendApiKey: string | undefined;
  private transporter: nodemailer.Transporter | null = null;

  constructor(private readonly configService: ConfigService) {
    this.senderEmail =
      this.configService.get<string>('MAIL_USER')?.trim() ||
      'truongminhhuy2@dtu.edu.vn';
    this.webhookUrl = this.configService.get<string>('MAIL_WEBHOOK_URL')?.trim() || undefined;
    this.webhookSecret = this.configService.get<string>('MAIL_WEBHOOK_SECRET')?.trim() || undefined;
    this.brevoApiKey = this.configService.get<string>('BREVO_API_KEY')?.trim() || undefined;
    this.resendApiKey = this.configService.get<string>('RESEND_API_KEY')?.trim() || undefined;

    const mailPass =
      this.configService.get<string>('MAIL_PASS')?.trim() ||
      this.configService.get<string>('GMAIL_APP_PASSWORD')?.trim();

    if (mailPass) {
      const mailHost = this.configService.get<string>('MAIL_HOST')?.trim();
      const mailPortRaw = this.configService.get<string>('MAIL_PORT')?.trim();
      const mailPort = mailPortRaw ? parseInt(mailPortRaw, 10) : 465;
      const mailSecureRaw = this.configService.get<string>('MAIL_SECURE')?.trim();
      const mailSecure = mailSecureRaw ? mailSecureRaw === 'true' : mailPort === 465;

      this.transporter = nodemailer.createTransport({
        ...(mailHost
          ? { host: mailHost, port: mailPort, secure: mailSecure }
          : { service: 'gmail' }),
        auth: {
          user: this.senderEmail,
          pass: mailPass,
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });
    }

    if (this.webhookUrl) {
      this.logger.log(`Đã cấu hình Mail HTTPS Webhook cho người gửi: ${this.senderEmail}`);
    } else if (this.brevoApiKey) {
      this.logger.log(`Đã cấu hình Brevo HTTPS API cho người gửi: ${this.senderEmail}`);
    } else if (this.resendApiKey) {
      this.logger.log(`Đã cấu hình Resend HTTPS API cho người gửi: ${this.senderEmail}`);
    } else if (this.transporter) {
      this.logger.log(`Đã cấu hình Gmail SMTP với người gửi: ${this.senderEmail}`);
    } else {
      this.logger.warn(
        `Chưa cấu hình kênh gửi email (MAIL_WEBHOOK_URL / BREVO_API_KEY / RESEND_API_KEY / MAIL_PASS) cho ${this.senderEmail} — OTP sẽ được tạo & kiểm soát qua RabbitMQ/DB nhưng chưa gửi email thật.`,
      );
    }
  }

  isSmtpConfigured(): boolean {
    return Boolean(
      this.webhookUrl || this.brevoApiKey || this.resendApiKey || this.transporter,
    );
  }

  getSenderEmail(): string {
    return this.senderEmail;
  }

  private buildOtpHtml(otpCode: string, username: string): string {
    return `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e7e5e4; border-radius: 16px;">
          <h2 style="color: #1c1917; margin-top: 0;">THE COFFEE LAB POS</h2>
          <p style="color: #44403c;">Xin chào <b>${username}</b>,</p>
          <p style="color: #44403c;">Mã OTP đăng nhập hệ thống của bạn là:</p>
          <div style="background: #fef3c7; border: 1px dashed #d97706; border-radius: 12px; padding: 16px; text-align: center; margin: 16px 0;">
            <span style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #b45309;">${otpCode}</span>
          </div>
          <p style="color: #57534e; font-size: 13px;">Mã có hiệu lực trong vòng <b>5 phút</b>. Nếu bạn yêu cầu gửi lại mã mới, mã cũ sẽ tự động bị hủy.</p>
        </div>
      `;
  }

  private async sendViaWebhook(toEmail: string, subject: string, html: string): Promise<void> {
    const res = await fetch(this.webhookUrl!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret: this.webhookSecret,
        to: toEmail,
        subject,
        html,
        senderEmail: this.senderEmail,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Mail Webhook HTTP ${res.status}: ${body.slice(0, 200)}`);
    }
  }

  private async sendViaBrevo(toEmail: string, subject: string, html: string): Promise<void> {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': this.brevoApiKey!,
      },
      body: JSON.stringify({
        sender: { name: 'The Coffee Lab POS', email: this.senderEmail },
        to: [{ email: toEmail }],
        subject,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Brevo API HTTP ${res.status}: ${body.slice(0, 200)}`);
    }
  }

  private async sendViaResend(toEmail: string, subject: string, html: string): Promise<void> {
    const fromAddr =
      this.configService.get<string>('MAIL_FROM')?.trim() ||
      `The Coffee Lab POS <${this.senderEmail}>`;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.resendApiKey!}`,
      },
      body: JSON.stringify({
        from: fromAddr,
        to: [toEmail],
        subject,
        html,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Resend API HTTP ${res.status}: ${body.slice(0, 200)}`);
    }
  }

  async sendOtpEmail(toEmail: string, otpCode: string, username: string): Promise<boolean> {
    if (!this.isSmtpConfigured()) {
      this.logger.warn(
        `[CHƯA CẤU HÌNH MAIL] Không thể gửi mail thật từ ${this.senderEmail} tới ${toEmail} (user: ${username})`,
      );
      return false;
    }

    const subject = `[The Coffee Lab] Mã OTP đăng nhập: ${otpCode}`;
    const html = this.buildOtpHtml(otpCode, username);

    if (this.webhookUrl) {
      await this.sendViaWebhook(toEmail, subject, html);
      this.logger.log(`Đã gửi OTP qua HTTPS Webhook từ ${this.senderEmail} tới ${toEmail}`);
      return true;
    }

    if (this.brevoApiKey) {
      await this.sendViaBrevo(toEmail, subject, html);
      this.logger.log(`Đã gửi OTP qua Brevo API từ ${this.senderEmail} tới ${toEmail}`);
      return true;
    }

    if (this.resendApiKey) {
      await this.sendViaResend(toEmail, subject, html);
      this.logger.log(`Đã gửi OTP qua Resend API tới ${toEmail}`);
      return true;
    }

    await this.transporter!.sendMail({
      from: `"The Coffee Lab POS" <${this.senderEmail}>`,
      to: toEmail,
      subject,
      html,
    });

    this.logger.log(`Đã gửi Gmail OTP từ ${this.senderEmail} tới ${toEmail}`);
    return true;
  }
}

