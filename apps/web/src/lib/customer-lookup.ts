const PHONE = /^\+?[0-9]{8,15}$/;

/** Tra khách tại quầy (GET /customers/lookup): theo số điện thoại hoặc mã thành viên, khớp chính xác. */
export type CustomerLookup = { phone: string } | { memberCode: string };

/** Ô nhập ở quầy: số điện thoại (bỏ khoảng trắng, dấu chấm) hoặc mã thành viên (viết hoa). Rỗng → null. */
export function toCustomerLookup(raw: string): CustomerLookup | null {
  const value = raw.trim().replace(/[\s.]/g, "");
  if (!value) return null;
  return PHONE.test(value) ? { phone: value } : { memberCode: value.toUpperCase() };
}
