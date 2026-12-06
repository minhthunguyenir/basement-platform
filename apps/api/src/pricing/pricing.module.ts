import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PriceTableController } from './price-table.controller';
import { PriceTableService } from './price-table.service';

/** C. Bảng giá chi nhánh (xem, sửa đơn giá). Bộ tính giá (pricing.engine) là hàm thuần, không cần module. */
@Module({
  imports: [AuthModule],
  controllers: [PriceTableController],
  providers: [PriceTableService],
})
export class PricingModule {}
