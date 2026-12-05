import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OccupancyModule } from '../occupancy/occupancy.module';
import { BranchesController } from './branches.controller';
import { BranchesService } from './branches.service';

/** A. Quản lý chi nhánh. */
@Module({
  imports: [AuthModule, OccupancyModule],
  controllers: [BranchesController],
  providers: [BranchesService],
})
export class BranchesModule {}
