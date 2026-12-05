import { generateMemberCode } from './member-code';

describe('generateMemberCode', () => {
  it('dạng BSM- + 8 ký tự không gây nhầm, vừa cột varchar(32)', () => {
    const codes = Array.from({ length: 200 }, generateMemberCode);
    for (const code of codes) {
      expect(code).toMatch(/^BSM-[2-9A-HJKMNP-Z]{8}$/);
      expect(code.length).toBeLessThanOrEqual(32);
    }
    expect(new Set(codes).size).toBe(codes.length);
  });

});
