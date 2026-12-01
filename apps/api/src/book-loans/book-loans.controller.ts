import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types';
import { BookLoansService } from './book-loans.service';
import {
  activeSessionsQuerySchema,
  availableCopiesQuerySchema,
  createBookLoanSchema,
  listBookLoansQuerySchema,
  loanStatsQuerySchema,
  returnBookLoanSchema,
  searchMembersQuerySchema,
} from './book-loans.schemas';

function parseZod<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new BadRequestException({
      message: 'Dữ liệu đầu vào không hợp lệ',
      errors: result.error.flatten().fieldErrors,
    });
  }
  return result.data;
}

// Đăng nhập là đủ qua guard phân quyền; BookLoansService tự kiểm tra vai trò. Có thể chuyển sang @RequireRole sau.
@Can.Anyone()
@ApiTags('book-loans')
@ApiBearerAuth()
@Controller('book-loans')
export class BookLoansController {
  constructor(private readonly service: BookLoansService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách phiếu mượn (owner/staff theo chi nhánh, customer chỉ của mình)' })
  findAll(@CurrentUser() user: AuthUser, @Query() rawQuery: Record<string, unknown>) {
    return this.service.findAll(user, parseZod(listBookLoansQuerySchema, rawQuery));
  }

  @Get('stats')
  @ApiOperation({ summary: 'Thống kê: đang mượn, quá hạn, hoàn tất, tổng tiền phạt (theo quyền)' })
  stats(@CurrentUser() user: AuthUser, @Query() rawQuery: Record<string, unknown>) {
    return this.service.stats(user, parseZod(loanStatsQuerySchema, rawQuery).branchId);
  }

  @Get('members')
  @ApiOperation({ summary: 'Tìm nhanh độc giả theo email / tên / mã thành viên (owner/staff)' })
  searchMembers(@CurrentUser() user: AuthUser, @Query() rawQuery: Record<string, unknown>) {
    return this.service.searchMembers(user, parseZod(searchMembersQuerySchema, rawQuery).search);
  }

  @Get('available-copies')
  @ApiOperation({ summary: 'Bản sao đang sẵn sàng để cho mượn (owner/staff)' })
  availableCopies(@CurrentUser() user: AuthUser, @Query() rawQuery: Record<string, unknown>) {
    const q = parseZod(availableCopiesQuerySchema, rawQuery);
    return this.service.findAvailableCopies(user, q.search, q.branchId, q.limit);
  }

  @Get('active-sessions')
  @ApiOperation({ summary: 'Phiên ngồi đang mở của một độc giả (để mượn đọc tại chỗ), có thể lọc theo chi nhánh (owner/staff)' })
  activeSessions(@CurrentUser() user: AuthUser, @Query() rawQuery: Record<string, unknown>) {
    const q = parseZod(activeSessionsQuerySchema, rawQuery);
    return this.service.findActiveSessions(user, q.userId, q.branchId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết một phiếu mượn' })
  findOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(user, id);
  }

  @Post()
  @ApiOperation({ summary: 'Lập phiếu mượn mới (owner/staff)' })
  create(@CurrentUser() user: AuthUser, @Body() rawBody: unknown) {
    return this.service.create(user, parseZod(createBookLoanSchema, rawBody));
  }

  @Patch(':id/return')
  @ApiOperation({ summary: 'Xác nhận trả sách / báo mất (owner/staff)' })
  returnLoan(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() rawBody: unknown) {
    return this.service.returnLoan(user, id, parseZod(returnBookLoanSchema, rawBody ?? {}));
  }

  @Patch(':id/renew')
  @ApiOperation({ summary: 'Gia hạn phiếu mượn (owner/staff/customer chính chủ)' })
  renew(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.renew(user, id);
  }
}
