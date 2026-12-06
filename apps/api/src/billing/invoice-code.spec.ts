import { generateInvoiceCode, transferReferenceOf } from './invoice-code';

describe('generateInvoiceCode', () => {
  it('dạng HD-YYMMDD-XXXXXX, ngày theo giờ Việt Nam', () => {
    // 17:30 UTC ngày 07/12 = 00:30 ngày 08/12 giờ Việt Nam
    const code = generateInvoiceCode(new Date('2026-12-07T17:30:00Z'));
    expect(code).toMatch(/^HD-261208-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/);
    expect(code.length).toBeLessThanOrEqual(30);
  });

  it('mỗi lần sinh một mã khác', () => {
    const at = new Date();
    const codes = new Set(Array.from({ length: 200 }, () => generateInvoiceCode(at)));
    expect(codes.size).toBe(200);
  });
});

describe('transferReferenceOf', () => {
  it('bỏ dấu gạch', () => {
    expect(transferReferenceOf('HD-261208-AB2CD3')).toBe('HD261208AB2CD3');
  });
});
