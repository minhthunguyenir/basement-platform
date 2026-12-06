import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { MembershipsController } from './memberships.controller';
import { MembershipsService } from './memberships.service';

/** C. Gói tháng: danh mục, bán tại quầy, xem gói của khách. */
@Module({
  imports: [AuthModule, BillingModule],
  controllers: [MembershipsController],
  providers: [MembershipsService],
})
export class MembershipsModule {}
