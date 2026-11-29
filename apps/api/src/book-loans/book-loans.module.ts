import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BookLoansController } from './book-loans.controller';
import { BookLoansService } from './book-loans.service';

@Module({
  imports: [AuthModule],
  controllers: [BookLoansController],
  providers: [BookLoansService],
})
export class BookLoansModule {}
