import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { OccupancyModule } from '../occupancy/occupancy.module';
import { SeatSessionsController } from './seat-sessions.controller';
import { SeatSessionsService } from './seat-sessions.service';

/** B. Check-in/check-out tại quầy. */
@Module({
  imports: [AuthModule, OccupancyModule, BillingModule],
  controllers: [SeatSessionsController],
  providers: [SeatSessionsService],
})
export class SeatSessionsModule {}
