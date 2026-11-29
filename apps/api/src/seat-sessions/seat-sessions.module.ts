import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OccupancyModule } from '../occupancy/occupancy.module';
import { SeatSessionsController } from './seat-sessions.controller';
import { SeatSessionsService } from './seat-sessions.service';

/** B. Check-in/check-out tại quầy. */
@Module({
  imports: [AuthModule, OccupancyModule],
  controllers: [SeatSessionsController],
  providers: [SeatSessionsService],
})
export class SeatSessionsModule {}
