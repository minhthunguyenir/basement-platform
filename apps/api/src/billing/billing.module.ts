import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { InvoicesController } from './invoices.controller';
import { InvoicesService } from './invoices.service';
import { SeatBillingService } from './seat-billing.service';

/** C. Tính tiền phiên ngồi, hóa đơn và thu tiền (đơn canteen của phân hệ D dùng lại InvoicesService). */
@Module({
  imports: [AuthModule],
  controllers: [InvoicesController],
  providers: [InvoicesService, SeatBillingService],
  exports: [InvoicesService, SeatBillingService],
})
export class BillingModule {}
