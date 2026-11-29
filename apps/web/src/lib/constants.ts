/**
 * Thứ tự hiển thị chi nhánh trên thanh Folder Tabs: `[01 HCM]`, `[02 DAD]`, `[03 VCA]` (FRONTEND_RULES mục 2).
 * Danh sách chi nhánh thật lấy từ API; mã không có ở đây được xếp sau, theo bảng chữ cái.
 */
export const BRANCH_CODE_ORDER = ["HCM", "DAD", "VCA"] as const;

/** Sắp xếp theo BRANCH_CODE_ORDER. */
export function compareBranchCodes(a: string, b: string): number {
  const rank = (code: string) => {
    const index = (BRANCH_CODE_ORDER as readonly string[]).indexOf(code);
    return index === -1 ? BRANCH_CODE_ORDER.length : index;
  };
  return rank(a) - rank(b) || a.localeCompare(b);
}
