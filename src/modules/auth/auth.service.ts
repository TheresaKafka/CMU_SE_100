
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'node:crypto';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { RabbitMqService, OTP_TTL_MS } from '../../common/rabbitmq/rabbitmq.service.js';
import { MailService } from './mail.service.js';
import { LoginDto } from './dto/login.dto.js';
import { PosLoginDto } from './dto/pos-login.dto.js';
import { RegisterDto } from './dto/register.dto.js';

const OTP_RESEND_COOLDOWN_MS = 30 * 1000; // Đợi 30 giây mới được gửi lại

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly rabbitMqService: RabbitMqService,
    private readonly mailService: MailService,
  ) {}

  onModuleInit(): void {
    this.rabbitMqService.subscribeOtpSend(async (payload) => {
      const email = String(payload['email'] || '');
      const code = String(payload['code'] || '');
      const username = String(payload['username'] || 'Nhân viên');
      if (!email || !code) return;
      await this.mailService.sendOtpEmail(email, code, username);
    });

    this.rabbitMqService.subscribeOtpExpired(async (payload) => {
      const email = String(payload['email'] || '').toLowerCase();
      const code = String(payload['code'] || '');
      if (!email || !code) return;
      // Chỉ xóa đúng OTP hết hạn nếu DB vẫn đang giữ mã đó (không xóa mã mới hơn nếu đã gửi lại)
      const current = await this.prisma.orm.public.EmailOtp
        .where({ email })
        .first();
      if (current && current.code === code) {
        await this.prisma.orm.public.EmailOtp.where({ id: current.id }).delete();
        this.logger.log(`[RabbitMQ TTL 5m] Đã tự động hủy OTP hết hạn của ${email}`);
      }
    });
  }

  async register(dto: RegisterDto) {
    const existingUser = await this.prisma.orm.public.User
      .where({ username: dto.username })
      .first();

    if (existingUser) {
      throw new ConflictException('Tên người dùng đã tồn tại trong hệ thống');
    }

    if (dto.posPin) {
      const existingPin = await this.prisma.orm.public.User
        .where({ posPin: dto.posPin })
        .first();

      if (existingPin) {
        throw new ConflictException('Mã PIN POS này đã được người khác sử dụng');
      }
    }

    // Tìm role hoặc tự động tạo nếu chưa có
    let role = await this.prisma.orm.public.Role
      .where({ name: dto.roleName })
      .first();

    if (!role) {
      role = await this.prisma.orm.public.Role.create({
        name: dto.roleName,
        permissions: {},
      });
    }

    const normalizedEmail = dto.email?.trim().toLowerCase() || null;
    if (normalizedEmail) {
      const existingEmail = await this.prisma.orm.public.User
        .where({ email: normalizedEmail })
        .first();
      if (existingEmail) {
        throw new ConflictException('Email này đã được gán cho tài khoản khác');
      }
    }

    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(dto.password, saltRounds);

    const newUser = await this.prisma.orm.public.User.create({
      username: dto.username,
      email: normalizedEmail,
      passwordHash,
      roleId: role.id,
      posPin: dto.posPin ?? null,
      status: 'ACTIVE',
    });

    const token = await this.generateToken(newUser.id, newUser.username, role.name);

    return {
      message: 'Đăng ký tài khoản thành công',
      user: {
        id: newUser.id,
        username: newUser.username,
        email: newUser.email,
        role: role.name,
        createdAt: newUser.createdAt,
      },
      accessToken: token,
    };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.orm.public.User
      .where({ username: dto.username })
      .include('role')
      .first();

    if (!user) {
      throw new UnauthorizedException('Tài khoản hoặc mật khẩu không chính xác');
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Tài khoản đã bị tạm khóa');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Tài khoản hoặc mật khẩu không chính xác');
    }

    const token = await this.generateToken(user.id, user.username, user.role.name);

    return {
      message: 'Đăng nhập thành công',
      user: {
        id: user.id,
        username: user.username,
        role: user.role.name,
        roleName: user.role.name,
      },
      accessToken: token,
    };
  }

  async posLogin(dto: PosLoginDto) {
    const pin = (dto.posPin || dto.pin)?.trim();
    if (!pin) {
      throw new UnauthorizedException('Mã PIN POS không được để trống');
    }

    const user = await this.prisma.orm.public.User
      .where({ posPin: pin })
      .include('role')
      .first();

    if (!user) {
      throw new UnauthorizedException('Mã PIN POS không hợp lệ');
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Tài khoản đã bị tạm khóa');
    }

    const token = await this.generateToken(user.id, user.username, user.role.name);

    return {
      message: 'Đăng nhập POS thành công',
      user: {
        id: user.id,
        username: user.username,
        role: user.role.name,
        roleName: user.role.name,
      },
      accessToken: token,
    };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.orm.public.User
      .where({ id: userId })
      .include('role')
      .first();

    if (!user) {
      throw new BadRequestException('Không tìm thấy thông tin người dùng');
    }

    return {
      id: user.id,
      username: user.username,
      role: user.role.name,
      permissions: user.role.permissions,
      status: user.status,
      createdAt: user.createdAt,
    };
  }

  private async generateToken(userId: string, username: string, roleName: string): Promise<string> {
    const payload = {
      sub: userId,
      username,
      roleName,
    };
    return this.jwtService.signAsync(payload);
  }

  // ===============================
  // QUẢN LÝ NHÂN VIÊN & MÃ PIN (ADMIN)
  // ===============================
  async listUsers() {
    const users = await this.prisma.orm.public.User
      .include('role')
      .orderBy((u) => u.createdAt.desc())
      .all();

    return users.map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      role: u.role.name,
      posPin: u.posPin,
      status: u.status,
      createdAt: u.createdAt,
    }));
  }

  async updateUser(
    id: string,
    dto: { roleName?: string; posPin?: string | null; email?: string | null; status?: 'ACTIVE' | 'INACTIVE' },
  ) {
    const user = await this.prisma.orm.public.User.where({ id }).first();
    if (!user) {
      throw new BadRequestException('Không tìm thấy nhân viên');
    }

    const updates: { roleId?: string; posPin?: string | null; email?: string | null; status?: 'ACTIVE' | 'INACTIVE' } = {};

    if (dto.roleName) {
      let role = await this.prisma.orm.public.Role.where({ name: dto.roleName }).first();
      if (!role) {
        role = await this.prisma.orm.public.Role.create({
          name: dto.roleName,
          permissions: {},
        });
      }
      updates.roleId = role.id;
    }

    if (dto.posPin !== undefined) {
      if (dto.posPin) {
        const existingPin = await this.prisma.orm.public.User
          .where({ posPin: dto.posPin })
          .first();
        if (existingPin && existingPin.id !== id) {
          throw new ConflictException('Mã PIN POS này đã được nhân viên khác sử dụng');
        }
      }
      updates.posPin = dto.posPin || null;
    }

    if (dto.email !== undefined) {
      const normalizedEmail = dto.email ? dto.email.trim().toLowerCase() : null;
      if (normalizedEmail) {
        const existingEmail = await this.prisma.orm.public.User
          .where({ email: normalizedEmail })
          .first();
        if (existingEmail && existingEmail.id !== id) {
          throw new ConflictException('Email này đã được nhân viên khác sử dụng');
        }
      }
      updates.email = normalizedEmail;
    }

    if (dto.status) {
      updates.status = dto.status;
    }

    await this.prisma.orm.public.User.where({ id }).update(updates);
    return { message: 'Cập nhật thông tin nhân viên thành công', userId: id };
  }

  async resetUserPin(id: string, posPin: string) {
    return this.updateUser(id, { posPin });
  }

  // ===============================
  // ĐĂNG NHẬP OTP GMAIL + RABBITMQ (TTL 5 PHÚT, COOLDOWN 30S)
  // ===============================
  async requestEmailOtp(rawEmail: string) {
    const email = rawEmail.trim().toLowerCase();
    const user = await this.prisma.orm.public.User
      .where({ email })
      .first();

    if (!user) {
      throw new BadRequestException(
        `Email "${email}" chưa được gắn với tài khoản nhân viên nào trong hệ thống`,
      );
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Tài khoản nhân viên đã bị tạm khóa');
    }

    const now = new Date();
    const existing = await this.prisma.orm.public.EmailOtp
      .where({ email })
      .first();

    if (existing) {
      const elapsedMs = now.getTime() - existing.lastSentAt.getTime();
      if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
        const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000);
        throw new BadRequestException(
          `Vui lòng đợi ${waitSec} giây trước khi yêu cầu gửi lại mã OTP`,
        );
      }
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

    // Gửi lại thì ghi đè / xóa mã cũ -> chỉ giữ lại OTP mới nhất
    if (existing) {
      await this.prisma.orm.public.EmailOtp
        .where({ id: existing.id })
        .update({
          code,
          expiresAt,
          lastSentAt: now,
        });
    } else {
      await this.prisma.orm.public.EmailOtp.create({
        email,
        code,
        expiresAt,
        lastSentAt: now,
      });
    }

    await this.rabbitMqService.publishOtpJob({
      email,
      code,
      username: user.username,
      expiresAt: expiresAt.toISOString(),
    });

    const smtpConfigured = this.mailService.isSmtpConfigured();

    return {
      message: smtpConfigured
        ? `Đã gửi mã OTP 6 số từ ${this.mailService.getSenderEmail()} tới ${email}. Mã có hiệu lực trong 5 phút.`
        : `Đã tạo mã OTP và đẩy qua RabbitMQ (hiệu lực 5 phút), nhưng server chưa cấu hình MAIL_PASS cho ${this.mailService.getSenderEmail()} nên chưa gửi SMTP thật.`,
      email,
      senderEmail: this.mailService.getSenderEmail(),
      smtpConfigured,
      expiresInSeconds: OTP_TTL_MS / 1000,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_MS / 1000,
      rabbitMq: this.rabbitMqService.getStatus(),
    };
  }

  async verifyEmailOtp(rawEmail: string, rawOtp: string) {
    const email = rawEmail.trim().toLowerCase();
    const otp = rawOtp.trim();

    const record = await this.prisma.orm.public.EmailOtp
      .where({ email })
      .first();

    if (!record) {
      throw new UnauthorizedException('Không tìm thấy mã OTP hoặc mã đã hết hạn');
    }

    if (record.expiresAt.getTime() < Date.now()) {
      await this.prisma.orm.public.EmailOtp.where({ id: record.id }).delete();
      throw new UnauthorizedException('Mã OTP đã hết hạn (quá 5 phút). Vui lòng gửi lại mã mới');
    }

    if (record.code !== otp) {
      throw new UnauthorizedException('Mã OTP không chính xác hoặc đã bị thay thế bởi mã mới hơn');
    }

    const user = await this.prisma.orm.public.User
      .where({ email })
      .include('role')
      .first();

    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Tài khoản nhân viên không hợp lệ hoặc đã bị khóa');
    }

    // Xóa OTP sau khi xác thực thành công (chỉ dùng 1 lần)
    await this.prisma.orm.public.EmailOtp.where({ id: record.id }).delete();

    const token = await this.generateToken(user.id, user.username, user.role.name);

    return {
      message: 'Đăng nhập bằng OTP Gmail thành công',
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role.name,
        roleName: user.role.name,
      },
      accessToken: token,
    };
  }

  getOtpSystemStatus() {
    return {
      senderEmail: this.mailService.getSenderEmail(),
      smtpConfigured: this.mailService.isSmtpConfigured(),
      rabbitMq: this.rabbitMqService.getStatus(),
    };
  }
}

