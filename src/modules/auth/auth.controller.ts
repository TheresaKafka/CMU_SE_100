import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { PosLoginDto } from './dto/pos-login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { RequestEmailOtpDto, VerifyEmailOtpDto } from './dto/email-otp.dto.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UserRole } from '../../common/enums/user-role.enum.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @ApiOperation({ summary: 'Đăng ký tài khoản nhân viên mới' })
  @ApiResponse({ status: 201, description: 'Đăng ký thành công' })
  @ApiResponse({ status: 409, description: 'Tên người dùng hoặc PIN POS đã tồn tại' })
  @Post('register')
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @ApiOperation({ summary: 'Đăng nhập tiêu chuẩn (Username + Password) cho Web Admin / Manager' })
  @ApiResponse({ status: 200, description: 'Đăng nhập thành công, trả về JWT Access Token' })
  @ApiResponse({ status: 401, description: 'Tài khoản hoặc mật khẩu không chính xác' })
  @HttpCode(HttpStatus.OK)
  @Post('login')
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @ApiOperation({ summary: 'Đăng nhập POS siêu tốc bằng mã PIN dành riêng cho máy POS quầy bán hàng' })
  @ApiResponse({ status: 200, description: 'Đăng nhập POS thành công, cấp Access Token' })
  @ApiResponse({ status: 401, description: 'Mã PIN POS không hợp lệ' })
  @HttpCode(HttpStatus.OK)
  @Post('pos-login')
  async posLogin(@Body() dto: PosLoginDto) {
    return this.authService.posLogin(dto);
  }

  @ApiOperation({ summary: 'Đăng nhập POS bằng mã PIN (Alias cho pos-login)' })
  @HttpCode(HttpStatus.OK)
  @Post('login-pin')
  async loginPin(@Body() dto: PosLoginDto) {
    return this.authService.posLogin(dto);
  }

  @ApiOperation({ summary: 'Gửi mã OTP 6 số tới Gmail nhân viên qua RabbitMQ (TTL 5 phút, đợi 30s mới gửi lại)' })
  @HttpCode(HttpStatus.OK)
  @Post('otp/request')
  async requestEmailOtp(@Body() dto: RequestEmailOtpDto) {
    return this.authService.requestEmailOtp(dto.email);
  }

  @ApiOperation({ summary: 'Xác thực mã OTP Gmail (chỉ giữ mã mới nhất, hiệu lực 5 phút)' })
  @HttpCode(HttpStatus.OK)
  @Post('otp/verify')
  async verifyEmailOtp(@Body() dto: VerifyEmailOtpDto) {
    return this.authService.verifyEmailOtp(dto.email, dto.otp);
  }

  @ApiOperation({ summary: 'Kiểm tra trạng thái RabbitMQ & Gmail OTP' })
  @Get('otp/status')
  getOtpSystemStatus() {
    return this.authService.getOtpSystemStatus();
  }

  @ApiOperation({ summary: 'Lấy thông tin tài khoản đang đăng nhập' })
  @ApiBearerAuth('JWT-auth')
  @ApiResponse({ status: 200, description: 'Lấy thông tin thành công' })
  @ApiResponse({ status: 401, description: 'Chưa xác thực hoặc token hết hạn' })
  @UseGuards(JwtAuthGuard)
  @Get('me')
  async getProfile(@CurrentUser('id') userId: string) {
    return this.authService.getProfile(userId);
  }

  @ApiOperation({ summary: 'Danh sách nhân viên (Quyền: Admin, Manager)' })
  @ApiBearerAuth('JWT-auth')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Get('users')
  async listUsers() {
    return this.authService.listUsers();
  }

  @ApiOperation({ summary: 'Cập nhật vai trò, mã PIN hoặc trạng thái nhân viên' })
  @ApiBearerAuth('JWT-auth')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Patch('users/:id')
  async updateUser(
    @Param('id') id: string,
    @Body() body: { roleName?: string; posPin?: string | null; email?: string | null; status?: 'ACTIVE' | 'INACTIVE' },
  ) {
    return this.authService.updateUser(id, body);
  }

  @ApiOperation({ summary: 'Đặt lại mã PIN POS cho nhân viên' })
  @ApiBearerAuth('JWT-auth')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @HttpCode(HttpStatus.OK)
  @Post('users/:id/reset-pin')
  async resetUserPin(
    @Param('id') id: string,
    @Body() body: { posPin: string },
  ) {
    return this.authService.resetUserPin(id, body.posPin);
  }
}
