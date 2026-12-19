import { cn } from "@/lib/utils";
import { splitLinks } from "./format";

/** Nội dung thông báo: văn bản thuần, giữ xuống dòng; URL http(s) thành liên kết mở tab mới. */
export function AnnouncementBody({ body, className }: { body: string; className?: string }) {
  return (
    <p className={cn("text-sm leading-relaxed break-words whitespace-pre-line", className)}>
      {splitLinks(body).map((part, index) =>
        part.kind === "text" ? (
          part.text
        ) : (
          <a
            key={index}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-signal underline underline-offset-2 break-all hover:text-ink"
          >
            {part.href}
          </a>
        ),
      )}
    </p>
  );
}
