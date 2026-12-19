import type { AnnouncementAudience, AnnouncementStatus } from "@/types/announcements";

export const AUDIENCE_LABELS: Record<AnnouncementAudience, string> = {
  all: "Tất cả",
  customers: "Khách hàng",
  staff: "Nhân viên",
};

export const STATUS_LABELS: Record<AnnouncementStatus, string> = {
  active: "Đang hiển thị",
  scheduled: "Đã lên lịch",
  expired: "Hết hạn",
  deleted: "Đã xóa",
};

/** Giới hạn khớp với API (announcements.schemas.ts). */
export const TITLE_MAX = 200;
export const BODY_MAX = 5000;

/** Nhãn phạm vi: mã chi nhánh (JetBrains Mono) hoặc "Toàn chuỗi". */
export function scopeLabel(branch: { code: string } | null): string {
  return branch ? `[${branch.code}]` : "Toàn chuỗi";
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** ISO → giá trị của <input type="datetime-local"> theo giờ Việt Nam ("2026-12-30T08:00"), không phụ thuộc giờ máy. */
export function toVnInput(iso: string): string {
  return new Date(Date.parse(iso) + VN_OFFSET_MS).toISOString().slice(0, 16);
}

/** Giá trị <input type="datetime-local"> hiểu là giờ Việt Nam → ISO có múi giờ +07:00. Rỗng/sai → null. */
export function fromVnInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const iso = `${value}:00+07:00`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

export type BodyPart = { kind: "text"; text: string } | { kind: "link"; href: string };

const URL_PATTERN = /https?:\/\/[^\s<>"']+/g;
/** Dấu câu thường dính sau URL trong câu ("xem https://a.vn/x."): không tính vào liên kết. */
const TRAILING_PUNCTUATION = /[.,;:!?)\]}]+$/;

/** Tách nội dung thành đoạn chữ và liên kết http(s). Không dùng HTML nên không có rủi ro chèn mã. */
export function splitLinks(body: string): BodyPart[] {
  const parts: BodyPart[] = [];
  let last = 0;
  for (const match of body.matchAll(URL_PATTERN)) {
    const raw = match[0];
    const href = raw.replace(TRAILING_PUNCTUATION, "");
    const start = match.index;
    if (start > last) parts.push({ kind: "text", text: body.slice(last, start) });
    parts.push({ kind: "link", href });
    last = start + href.length;
  }
  if (last < body.length) parts.push({ kind: "text", text: body.slice(last) });
  return parts;
}
