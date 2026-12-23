import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { IdeasController } from './ideas.controller';
import { IdeasService } from './ideas.service';

/** I. Bảng ý tưởng nhân viên: đăng, sửa khi pending, duyệt trạng thái và xóa mềm. */
@Module({
  imports: [AuthModule],
  controllers: [IdeasController],
  providers: [IdeasService],
})
export class IdeasModule {}
