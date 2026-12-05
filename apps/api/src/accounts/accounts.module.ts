import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

/** A. Tài khoản: khách tạo tại quầy, tài khoản nhân viên, vai trò, khóa và đặt lại mật khẩu. */
@Module({
  imports: [AuthModule],
  controllers: [CustomersController, AccountsController],
  providers: [CustomersService, AccountsService],
})
export class AccountsModule {}
