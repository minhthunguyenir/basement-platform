import { generateGuestMemberCode } from './guest-member-code';
import { checkInSchema, idSchema, manualCloseSchema, voidSchema } from './seat-sessions.schemas';

describe('checkInSchema', () => {
  it('nhận mã thành viên', () => {
    expect(checkInSchema.safeParse({ seatingType: 'laptop', memberCode: ' BSM-0011 ' }).data).toEqual({
      seatingType: 'laptop',
      memberCode: 'BSM-0011',
    });
  });

  it('nhận khách vãng lai chỉ có số điện thoại hoặc chỉ có tên', () => {
    expect(checkInSchema.safeParse({ seatingType: 'no_laptop', guest: { phone: '0900000099' } }).success).toBe(true);
    expect(checkInSchema.safeParse({ seatingType: 'no_laptop', guest: { fullName: 'Lan' } }).success).toBe(true);
  });

  it.each([
    ['thiếu cả hai', { seatingType: 'laptop' }],
    ['có cả hai', { seatingType: 'laptop', memberCode: 'BSM-0011', guest: { phone: '0900000099' } }],
    ['khách vãng lai rỗng', { seatingType: 'laptop', guest: {} }],
    ['số điện thoại sai', { seatingType: 'laptop', guest: { phone: '09-abc' } }],
    ['hình thức ngồi sai', { seatingType: 'sofa', memberCode: 'BSM-0011' }],
    ['trường lạ', { seatingType: 'laptop', memberCode: 'BSM-0011', branchId: 'x' }],
  ])('từ chối: %s', (_name, body) => {
    expect(checkInSchema.safeParse(body).success).toBe(false);
  });
});

describe('manualCloseSchema / voidSchema', () => {
  it('bắt buộc lý do không rỗng', () => {
    expect(manualCloseSchema.safeParse({ reason: '   ' }).success).toBe(false);
    expect(voidSchema.safeParse({}).success).toBe(false);
    expect(voidSchema.safeParse({ reason: 'Mở nhầm khách' }).success).toBe(true);
  });

  it('endedAt phải là ISO 8601', () => {
    expect(manualCloseSchema.safeParse({ reason: 'Quên', endedAt: '2026-11-29T20:30:00+07:00' }).success).toBe(true);
    expect(manualCloseSchema.safeParse({ reason: 'Quên', endedAt: '20:30' }).success).toBe(false);
  });
});

describe('idSchema', () => {
  it('nhận cả id seed sinh bằng md5 (không đúng chuẩn RFC)', () => {
    expect(idSchema.safeParse('c3c1b5a7-9f0e-2d4b-8a33-0e1f2a3b4c5d').success).toBe(true);
    expect(idSchema.safeParse('not-a-uuid').success).toBe(false);
  });
});

describe('generateGuestMemberCode', () => {
  it('dạng VL- + 8 ký tự không gây nhầm, vừa cột varchar(32)', () => {
    const codes = Array.from({ length: 200 }, generateGuestMemberCode);
    for (const code of codes) {
      expect(code).toMatch(/^VL-[2-9A-HJKMNP-Z]{8}$/);
    }
    expect(new Set(codes).size).toBe(codes.length);
  });
});
