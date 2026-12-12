import type { Client } from 'pg';

/**
 * Bảng giá chuẩn cho test tích hợp (giống seed): mở 24/24, vắng 00:00–16:00 (4.000/7.000đ),
 * đông 16:00–24:00 (5.000/9.000đ) — không laptop/có laptop, cả 7 ngày.
 */
export async function insertStandardPricing(db: Client, branchIds: string[]): Promise<void> {
  await db.query(
    `WITH slots AS (
       INSERT INTO time_slots (organization_id, branch_id, name, day_of_week, start_time, end_time)
       SELECT b.organization_id, b.id, s.name, d, s.start_time, s.end_time
       FROM branches b
       CROSS JOIN generate_series(1, 7) AS d
       CROSS JOIN (VALUES ('Giờ vắng', time '00:00', time '16:00'),
                          ('Giờ đông', time '16:00', time '24:00')) AS s(name, start_time, end_time)
       WHERE b.id = ANY($1)
       RETURNING id, organization_id, branch_id, start_time)
     INSERT INTO price_rules (organization_id, branch_id, time_slot_id, seating_type, price_per_hour)
     SELECT s.organization_id, s.branch_id, s.id, p.seating::seating_type,
            CASE WHEN s.start_time = '00:00' THEN p.off_price ELSE p.peak_price END
     FROM slots s
     CROSS JOIN (VALUES ('no_laptop', 4000, 5000), ('laptop', 7000, 9000)) AS p(seating, off_price, peak_price)`,
    [branchIds],
  );
}

/** Xóa phiên ngồi, đơn canteen và mọi thứ tính tiền gắn với phiên/gói/đơn (đúng thứ tự khóa ngoại). */
export async function deleteSessionsAndBilling(db: Client, orgIds: string[]): Promise<void> {
  await db.query('DELETE FROM payments WHERE organization_id = ANY($1)', [orgIds]);
  await db.query('DELETE FROM invoices WHERE organization_id = ANY($1)', [orgIds]);
  await db.query('DELETE FROM order_items WHERE organization_id = ANY($1)', [orgIds]);
  await db.query('DELETE FROM orders WHERE organization_id = ANY($1)', [orgIds]);
  await db.query('DELETE FROM seat_session_segments WHERE organization_id = ANY($1)', [orgIds]);
  await db.query('DELETE FROM seat_sessions WHERE organization_id = ANY($1)', [orgIds]);
  await db.query('DELETE FROM memberships WHERE organization_id = ANY($1)', [orgIds]);
}

/** Xóa bảng giá và danh mục gói (gọi sau deleteSessionsAndBilling, trước khi xóa chi nhánh). */
export async function deletePricing(db: Client, orgIds: string[]): Promise<void> {
  await db.query('DELETE FROM price_rules WHERE organization_id = ANY($1)', [orgIds]);
  await db.query('DELETE FROM time_slots WHERE organization_id = ANY($1)', [orgIds]);
  await db.query('DELETE FROM membership_plans WHERE organization_id = ANY($1)', [orgIds]);
}
