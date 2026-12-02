import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsNumber, IsOptional, Min } from 'class-validator';
import { PaymentMethod } from './order.enums.js';

export class PayOrderDto {
  @ApiProperty({
    enum: PaymentMethod,
    example: PaymentMethod.QR,
    description: 'Phương thức thanh toán cho đơn hàng (CASH, QR, CARD)',
  })
  @IsNotEmpty({ message: 'Phương thức thanh toán không được để trống' })
  @IsEnum(PaymentMethod, {
    message: 'Phương thức thanh toán phải là CASH, QR hoặc CARD',
  })
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ example: 100000, description: 'Tiền khách đưa (nếu trả tiền mặt)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  cashReceived?: number;
}
