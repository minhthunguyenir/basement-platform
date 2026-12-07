import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PosController } from './pos.controller';
import { PosService } from './pos.service';

/** D. Quầy bán hàng POS & Thanh toán VietQR. */
@Module({
  imports: [AuthModule],
  controllers: [PosController],
  providers: [PosService],
  exports: [PosService],
})
export class PosModule {}
