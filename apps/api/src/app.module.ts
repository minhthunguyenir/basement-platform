import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './health/health.module';
import { AuthModule } from './auth/auth.module';
import { BooksModule } from './books/books.module';
import { BookLoansModule } from './book-loans/book-loans.module';
import { OccupancyModule } from './occupancy/occupancy.module';
import { SeatSessionsModule } from './seat-sessions/seat-sessions.module';
import { BranchesModule } from './branches/branches.module';
import { AccountsModule } from './accounts/accounts.module';
import { BillingModule } from './billing/billing.module';
import { MembershipsModule } from './memberships/memberships.module';
import { PricingModule } from './pricing/pricing.module';
import { PosModule } from './pos/pos.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { IdeasModule } from './ideas/ideas.module';
import { ReportsModule } from './reports/reports.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    HealthModule,
    BooksModule,
    BookLoansModule,
    OccupancyModule,
    SeatSessionsModule,
    BranchesModule,
    AccountsModule,
    BillingModule,
    PricingModule,
    MembershipsModule,
    PosModule,
    AnnouncementsModule,
    IdeasModule,
    ReportsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}