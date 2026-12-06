import { updatePricesSchema } from './price-table.schemas';

const SLOT = '00000000-0000-4000-e000-000000000001';

describe('updatePricesSchema', () => {
  it('nhận danh sách đơn giá hợp lệ', () => {
    const body = {
      prices: [
        { timeSlotId: SLOT, seatingType: 'laptop', pricePerHour: 7000 },
        { timeSlotId: SLOT, seatingType: 'no_laptop', pricePerHour: 0 },
      ],
    };
    expect(updatePricesSchema.safeParse(body).data).toEqual(body);
  });

  it.each([
    ['rỗng', { prices: [] }],
    ['giá âm', { prices: [{ timeSlotId: SLOT, seatingType: 'laptop', pricePerHour: -1 }] }],
    ['giá lẻ', { prices: [{ timeSlotId: SLOT, seatingType: 'laptop', pricePerHour: 7000.5 }] }],
    ['giá quá lớn', { prices: [{ timeSlotId: SLOT, seatingType: 'laptop', pricePerHour: 10_000_001 }] }],
    ['giá dạng chuỗi', { prices: [{ timeSlotId: SLOT, seatingType: 'laptop', pricePerHour: '7000' }] }],
    ['hình thức ngồi sai', { prices: [{ timeSlotId: SLOT, seatingType: 'sofa', pricePerHour: 7000 }] }],
    ['id sai', { prices: [{ timeSlotId: 'x', seatingType: 'laptop', pricePerHour: 7000 }] }],
    [
      'trùng cặp khung giờ × hình thức ngồi',
      {
        prices: [
          { timeSlotId: SLOT, seatingType: 'laptop', pricePerHour: 7000 },
          { timeSlotId: SLOT, seatingType: 'laptop', pricePerHour: 8000 },
        ],
      },
    ],
    ['trường lạ', { prices: [{ timeSlotId: SLOT, seatingType: 'laptop', pricePerHour: 7000, branchId: SLOT }] }],
  ])('từ chối: %s', (_name, body) => {
    expect(updatePricesSchema.safeParse(body).success).toBe(false);
  });
});
