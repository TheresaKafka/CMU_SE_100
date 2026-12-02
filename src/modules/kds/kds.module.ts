import { Module } from '@nestjs/common';
import { KdsGateway } from './kds.gateway.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [AuthModule],
  providers: [KdsGateway],
  exports: [KdsGateway],
})
export class KdsModule {}

