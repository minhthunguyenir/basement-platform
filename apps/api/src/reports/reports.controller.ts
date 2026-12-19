import { applyDecorators, Controller, Get, Param, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { RequireRole } from '../authorization/require-role.decorator';
import { MANAGER_ROLES } from '../authorization/roles';
import { uuidSchema } from '../common/uuid-schema';
import { MAX_REPORT_DAYS } from './report-time';
import { reportQuerySchema, type ReportQuery } from './reports.schemas';
import { ReportsService } from './reports.service';

const DESCRIPTION =
  'Doanh thu: hóa đơn đã thu theo ngày thu tiền (giờ Việt Nam), chia theo loại (phiên ngồi / canteen / gói tháng) và ' +
  'phương thức; không gồm hóa đơn hủy, chưa thu và phí trễ hạn sách. Công suất: giờ-ghế của phiên đang mở và đã đóng ' +
  '(bỏ phiên hủy) / (sức chứa hiện tại × số giờ đã trôi qua), chi nhánh mở 24/24. ' +
  `Khoảng ngày tối đa ${MAX_REPORT_DAYS} ngày.`;

/** Khai báo query cho Swagger (schema Zod không tự sinh tài liệu). */
const ApiReportQuery = () =>
  applyDecorators(
    ApiQuery({ name: 'from', required: true, type: String, example: '2026-12-01', description: 'Ngày bắt đầu (giờ VN)' }),
    ApiQuery({ name: 'to', required: true, type: String, example: '2026-12-31', description: 'Ngày kết thúc, tính cả ngày này' }),
    ApiQuery({ name: 'granularity', required: false, enum: ['day', 'week', 'month'], description: 'Độ chia trục doanh thu (mặc định day)' }),
  );

@ApiTags('reports')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
@ApiResponse({ status: 400, description: 'Ngày sai định dạng, ngày bắt đầu sau ngày kết thúc hoặc quá 92 ngày' })
@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('reports/overview')
  @RequireRole(MANAGER_ROLES)
  @ApiOperation({ summary: 'Báo cáo doanh thu và công suất toàn chuỗi (chỉ chủ chuỗi / quản lý toàn chuỗi)', description: DESCRIPTION })
  @ApiReportQuery()
  @ApiResponse({ status: 200, description: 'Số liệu tổng hợp và so sánh các chi nhánh' })
  chain(@CurrentUser() user: AuthUser, @Query({ schema: reportQuerySchema }) query: ReportQuery) {
    return this.reports.overview(user, null, query);
  }

  @Get('branches/:branchId/reports/overview')
  @RequireRole(MANAGER_ROLES, { branchParam: 'branchId' })
  @ApiOperation({ summary: 'Báo cáo doanh thu và công suất một chi nhánh', description: DESCRIPTION })
  @ApiReportQuery()
  @ApiResponse({ status: 200, description: 'Số liệu tổng hợp của chi nhánh' })
  @ApiResponse({ status: 404, description: 'Không có chi nhánh (hoặc đã xóa)' })
  branch(
    @CurrentUser() user: AuthUser,
    @Param('branchId', { schema: uuidSchema }) branchId: string,
    @Query({ schema: reportQuerySchema }) query: ReportQuery,
  ) {
    return this.reports.overview(user, branchId, query);
  }
}
