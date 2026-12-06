"use client";

import QRCode from "react-qr-code";

/**
 * QR của mã thành viên để quầy quét khi check-in/check-out (máy quét 2D hoặc camera).
 * Nền trắng, viền trắng rộng để máy quét đọc được cả khi màn hình điện thoại để sáng thấp.
 */
export function MemberQrCode({ memberCode }: { memberCode: string }) {
  return (
    <figure className="flex w-fit flex-col items-center gap-2 border border-hairline bg-white p-4">
      <QRCode value={memberCode} size={176} level="M" fgColor="#141414" bgColor="#ffffff" title={`Mã thành viên ${memberCode}`} />
      <figcaption className="font-mono text-sm font-semibold">{memberCode}</figcaption>
    </figure>
  );
}
