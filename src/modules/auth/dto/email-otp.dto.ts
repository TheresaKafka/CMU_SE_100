import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, Length } from 'class-validator';

export class RequestEmailOtpDto {
  @ApiProperty({ example: 'gmhuy2004@gmail.com', description: 'Email nhân viên đã đăng ký trong DB' })
  @IsEmail({}, { message: 'Email không đúng định dạng' })
  @IsNotEmpty({ message: 'Email không được để trống' })
  email!: string;
}

export class VerifyEmailOtpDto {
  @ApiProperty({ example: 'gmhuy2004@gmail.com', description: 'Email nhân viên' })
  @IsEmail({}, { message: 'Email không đúng định dạng' })
  @IsNotEmpty({ message: 'Email không được để trống' })
  email!: string;

  @ApiProperty({ example: '123456', description: 'Mã OTP gồm 6 chữ số' })
  @IsString()
  @Length(6, 6, { message: 'Mã OTP phải gồm đúng 6 chữ số' })
  otp!: string;
}

