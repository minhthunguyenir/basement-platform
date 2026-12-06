import { coverageProblems } from './price-table.coverage';
import { replacePriceTableSchema, type PriceTableRowDto } from './price-table.schemas';

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

function row(name: string, startTime: string, endTime: string, days = ALL_DAYS): PriceTableRowDto {
  return { name, startTime, endTime, days, prices: { laptop: 7000, no_laptop: 4000 } };
}

const STANDARD = [row('Giờ vắng', '00:00', '16:00'), row('Giờ đông', '16:00', '24:00')];

describe('replacePriceTableSchema', () => {
  it('nhận bảng giá hợp lệ, cắt khoảng trắng ở tên', () => {
    const body = { slots: [{ ...STANDARD[0], name: '  Giờ vắng ' }, STANDARD[1]] };
    expect(replacePriceTableSchema.parse(body)).toEqual({ slots: STANDARD });
  });

  it.each([
    ['rỗng', { slots: [] }],
    ['tên trống', { slots: [row('  ', '00:00', '24:00')] }],
    ['giờ không đủ hai chữ số', { slots: [row('A', '0:00', '24:00')] }],
    ['bắt đầu lúc 24:00', { slots: [row('A', '24:00', '24:00')] }],
    ['kết thúc trước bắt đầu', { slots: [row('A', '16:00', '08:00')] }],
    ['kết thúc bằng bắt đầu', { slots: [row('A', '08:00', '08:00')] }],
    ['giờ 24:30', { slots: [row('A', '00:00', '24:30')] }],
    ['không chọn ngày', { slots: [row('A', '00:00', '24:00', [])] }],
    ['ngày 0', { slots: [row('A', '00:00', '24:00', [0])] }],
    ['ngày trùng', { slots: [row('A', '00:00', '24:00', [1, 1])] }],
    ['giá âm', { slots: [{ ...row('A', '00:00', '24:00'), prices: { laptop: -1, no_laptop: 0 } }] }],
    ['giá lẻ', { slots: [{ ...row('A', '00:00', '24:00'), prices: { laptop: 1.5, no_laptop: 0 } }] }],
    ['thiếu giá một hình thức', { slots: [{ ...row('A', '00:00', '24:00'), prices: { laptop: 1000 } }] }],
    ['trường lạ', { slots: [{ ...row('A', '00:00', '24:00'), branchId: 'x' }] }],
  ])('từ chối: %s', (_name, body) => {
    expect(replacePriceTableSchema.safeParse(body).success).toBe(false);
  });
});

describe('coverageProblems', () => {
  it('bảng chuẩn và bảng tách cuối tuần đều hợp lệ', () => {
    expect(coverageProblems(STANDARD)).toEqual([]);
    expect(
      coverageProblems([
        row('Ngày thường', '00:00', '24:00', [1, 2, 3, 4, 5]),
        row('Cuối tuần sáng', '00:00', '12:00', [6, 7]),
        row('Cuối tuần chiều', '12:00', '24:00', [6, 7]),
      ]),
    ).toEqual([]);
  });

  it('giờ hở giống nhau ở cả tuần gộp thành một dòng', () => {
    expect(coverageProblems([row('Giờ vắng', '00:00', '16:00'), row('Giờ đông', '16:00', '23:00')])).toEqual([
      'Mọi ngày: còn hở 23:00–24:00',
    ]);
  });

  it('báo hở đầu ngày, giữa ngày và ngày không có khung nào', () => {
    expect(
      coverageProblems([row('Sáng', '06:00', '12:00', [1, 2, 3, 4, 5, 6]), row('Chiều', '13:00', '24:00', [1, 2, 3, 4, 5, 6])]),
    ).toEqual([
      'Thứ Hai, thứ Ba, thứ Tư, thứ Năm, thứ Sáu, thứ Bảy: còn hở 00:00–06:00',
      'Thứ Hai, thứ Ba, thứ Tư, thứ Năm, thứ Sáu, thứ Bảy: còn hở 12:00–13:00',
      'Chủ nhật: còn hở 00:00–24:00',
    ]);
  });

  it('báo khung chồng nhau', () => {
    expect(coverageProblems([row('Giờ vắng', '00:00', '16:00'), row('Giờ đông', '15:00', '24:00', [1])])).toEqual([
      'Thứ Hai: "Giờ vắng" và "Giờ đông" chồng nhau 15:00–16:00',
      'Thứ Ba, thứ Tư, thứ Năm, thứ Sáu, thứ Bảy, Chủ nhật: còn hở 16:00–24:00',
    ]);
  });
});
