export function formatMoney(value: number): string {
  return `${value.toLocaleString("vi-VN")}₫`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export const LOAN_STATUS_LABELS = {
  active: "Đang mượn",
  overdue: "Quá hạn",
  returned: "Đã trả",
  lost: "Mất sách",
  cancelled: "Đã hủy",
} as const;

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export const DEPOSIT_STATUS_LABELS = {
  held: "Đang giữ",
  refunded: "Đã hoàn",
  forfeited: "Đã khấu trừ",
} as const;

export const DEPOSIT_METHOD_LABELS = {
  cash: "Tiền mặt",
  bank_transfer: "Chuyển khoản",
} as const;

export const COPY_STATUS_LABELS: Record<string, string> = {
  available: "Nguyên vẹn (sẵn sàng)",
  on_loan: "Đang cho mượn",
  damaged: "Hư hỏng",
  lost: "Thất lạc",
};

export const LOAN_TYPE_LABELS = {
  take_home: "Mang về",
  in_place: "Đọc tại chỗ",
} as const;

export const SEATING_TYPE_LABELS = {
  laptop: "Chỗ ngồi có laptop",
  no_laptop: "Chỗ ngồi không laptop",
} as const;
