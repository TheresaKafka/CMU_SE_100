import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly senderEmail: string;
  private transporter: nodemailer.Transporter | null = null;

  constructor(private readonly configService: ConfigService) {
    this.senderEmail =
      this.configService.get<string>('MAIL_USER')?.trim() ||
      'minhhuy05062k4@gmail.com';
    const mailPass =
      this.configService.get<string>('MAIL_PASS')?.trim() ||
      this.configService.get<string>('GMAIL_APP_PASSWORD')?.trim();

    if (mailPass) {
      this.transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: this.senderEmail,
          pass: mailPass,
        },
      });
      this.logger.log(`Đã cấu hình Gmail SMTP với người gửi: ${this.senderEmail}`);
    } else {
      this.logger.warn(
        `MAIL_PASS (Gmail App Password cho ${this.senderEmail}) chưa được cấu hình — OTP sẽ được tạo & kiểm soát qua RabbitMQ/DB nhưng chưa thể gửi SMTP thật.`,
      );
    }
  }

  isSmtpConfigured(): boolean {
    return this.transporter !== null;
  }

  getSenderEmail(): string {
    return this.senderEmail;
  }

  async sendOtpEmail(toEmail: string, otpCode: string, username: string): Promise<boolean> {
    if (!this.transporter) {
      this.logger.warn(
        `[SMTP CHƯA CẤU HÌNH MAIL_PASS] Không thể gửi mail thật từ ${this.senderEmail} tới ${toEmail} (user: ${username})`,
      );
      return false;
    }

    await this.transporter.sendMail({
      from: `"The Coffee Lab POS" <${this.senderEmail}>`,
      to: toEmail,
      subject: `[The Coffee Lab] Mã OTP đăng nhập: ${otpCode}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e7e5e4; border-radius: 16px;">
          <h2 style="color: #1c1917; margin-top: 0;">THE COFFEE LAB POS</h2>
          <p style="color: #44403c;">Xin chào <b>${username}</b>,</p>
          <p style="color: #44403c;">Mã OTP đăng nhập hệ thống của bạn là:</p>
          <div style="background: #fef3c7; border: 1px dashed #d97706; border-radius: 12px; padding: 16px; text-align: center; margin: 16px 0;">
            <span style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #b45309;">${otpCode}</span>
          </div>
          <p style="color: #57534e; font-size: 13px;">Mã có hiệu lực trong vòng <b>5 phút</b>. Nếu bạn yêu cầu gửi lại mã mới, mã cũ sẽ tự động bị hủy.</p>
        </div>
      `,
    });

    this.logger.log(`Đã gửi Gmail OTP từ ${this.senderEmail} tới ${toEmail}`);
    return true;
  }
}

