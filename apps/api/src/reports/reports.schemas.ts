import { z } from 'zod';
import { GRANULARITIES, isCalendarDate, rangeProblem } from './report-time';

const localDateSchema = z.string().refine(isCalendarDate, { message: 'Ngày phải có dạng YYYY-MM-DD và có thật trên lịch.' });

/** Query của báo cáo: khoảng ngày theo giờ VN (tính cả hai đầu, tối đa 92 ngày) và độ chia trục doanh thu. */
export const reportQuerySchema = z
  .object({
    from: localDateSchema,
    to: localDateSchema,
    granularity: z.enum(GRANULARITIES).default('day'),
  })
  .strict()
  .superRefine((value, ctx) => {
    const problem = rangeProblem(value.from, value.to);
    if (problem) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: problem });
    }
  });
export type ReportQuery = z.infer<typeof reportQuerySchema>;
