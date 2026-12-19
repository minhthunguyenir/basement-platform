import { Badge } from "@/components/ui/badge";
import { formatDate, formatDateTime } from "../billing/format";
import { AUDIENCE_LABELS, scopeLabel } from "./format";
import type { Announcement } from "@/types/announcements";

/**
 * Dòng thông tin của một bài: ghim, phạm vi (mã chi nhánh hoặc toàn chuỗi), giờ đăng, hạn.
 * `showAudience`: người soạn cần biết bài gửi cho ai; người đọc thì không.
 */
export function AnnouncementMeta({
  announcement,
  showAudience = false,
}: {
  announcement: Pick<Announcement, "branch" | "publishAt" | "expiresAt" | "isPinned" | "audience">;
  showAudience?: boolean;
}) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-600">
      {announcement.isPinned && <Badge variant="signal">Ghim</Badge>}
      <span
        className="font-mono"
        title={announcement.branch ? announcement.branch.name : "Áp dụng cho mọi chi nhánh"}
      >
        {scopeLabel(announcement.branch)}
      </span>
      {showAudience && <Badge>{AUDIENCE_LABELS[announcement.audience]}</Badge>}
      <span aria-hidden>·</span>
      <time dateTime={announcement.publishAt} className="font-mono">
        {formatDateTime(announcement.publishAt)}
      </time>
      {announcement.expiresAt && (
        <span className="font-mono">· hết hạn {formatDate(announcement.expiresAt)}</span>
      )}
    </span>
  );
}
