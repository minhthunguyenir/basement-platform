import { createBranchSchema, openingHoursSchema, updateBranchSchema } from './branches.schemas';

describe('createBranchSchema', () => {
  it('chuẩn hóa mã chi nhánh thành chữ hoa, các trường tùy chọn có thể bỏ', () => {
    expect(createBranchSchema.parse({ code: ' hue ', name: ' Basement Huế ', capacity: 20 })).toEqual({
      code: 'HUE',
      name: 'Basement Huế',
      capacity: 20,
    });
  });

  it('từ chối mã có dấu/khoảng trắng, sức chứa 0, tiền âm hoặc lẻ, trường lạ', () => {
    const base = { code: 'HUE', name: 'Huế', capacity: 20 };
    expect(createBranchSchema.safeParse({ ...base, code: 'HU E' }).success).toBe(false);
    expect(createBranchSchema.safeParse({ ...base, code: 'HUẾ' }).success).toBe(false);
    expect(createBranchSchema.safeParse({ ...base, capacity: 0 }).success).toBe(false);
    expect(createBranchSchema.safeParse({ ...base, lateFeePerDay: -1 }).success).toBe(false);
    expect(createBranchSchema.safeParse({ ...base, defaultDepositAmount: 1.5 }).success).toBe(false);
    expect(createBranchSchema.safeParse({ ...base, timezone: 'UTC' }).success).toBe(false);
  });
});

describe('updateBranchSchema', () => {
  it('không cho sửa mã chi nhánh, cần ít nhất một trường', () => {
    expect(updateBranchSchema.safeParse({ code: 'XYZ' }).success).toBe(false);
    expect(updateBranchSchema.safeParse({}).success).toBe(false);
    expect(updateBranchSchema.parse({ capacity: 10 })).toEqual({ capacity: 10 });
  });

  it('null = xóa địa chỉ / giờ mở cửa', () => {
    expect(updateBranchSchema.parse({ address: null, openingHours: null })).toEqual({ address: null, openingHours: null });
  });
});

describe('openingHoursSchema', () => {
  it('giờ dạng HH:MM, cho phép đóng cửa sau nửa đêm', () => {
    expect(openingHoursSchema.safeParse({ open: '07:00', close: '23:00' }).success).toBe(true);
    expect(openingHoursSchema.safeParse({ open: '18:00', close: '02:00' }).success).toBe(true);
    expect(openingHoursSchema.safeParse({ open: '7:00', close: '23:00' }).success).toBe(false);
    expect(openingHoursSchema.safeParse({ open: '24:00', close: '23:00' }).success).toBe(false);
    expect(openingHoursSchema.safeParse({ open: '07:00', close: '07:00' }).success).toBe(false);
  });

  it('mở 24/24 lưu là 00:00–24:00; 24:00 chỉ dùng cho giờ đóng cửa', () => {
    expect(openingHoursSchema.safeParse({ open: '00:00', close: '24:00' }).success).toBe(true);
    expect(openingHoursSchema.safeParse({ open: '24:00', close: '08:00' }).success).toBe(false);
    expect(openingHoursSchema.safeParse({ open: '00:00', close: '24:30' }).success).toBe(false);
  });
});
