import { sellMembershipSchema } from './memberships.schemas';

const ID = '00000000-0000-4000-e000-000000000001';

describe('sellMembershipSchema', () => {
  it('nhận khách, gói và phương thức thu tiền', () => {
    expect(sellMembershipSchema.safeParse({ customerId: ID, planId: ID, method: 'cash' }).success).toBe(true);
    expect(sellMembershipSchema.safeParse({ customerId: ID, planId: ID, method: 'bank_transfer' }).success).toBe(true);
  });

  it.each([
    ['thiếu phương thức', { customerId: ID, planId: ID }],
    ['phương thức sai', { customerId: ID, planId: ID, method: 'card' }],
    ['id khách sai', { customerId: 'x', planId: ID, method: 'cash' }],
    ['tự chọn ngày bắt đầu', { customerId: ID, planId: ID, method: 'cash', startsOn: '2026-12-10' }],
  ])('từ chối: %s', (_name, body) => {
    expect(sellMembershipSchema.safeParse(body).success).toBe(false);
  });
});
