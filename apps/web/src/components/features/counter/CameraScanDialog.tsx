"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/field";

/** Lỗi khi mở camera → câu tiếng Việt cho nhân viên. */
function cameraErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : String(error);
  if (name === "NotAllowedError") return "Trình duyệt chưa được cấp quyền dùng camera. Bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép.";
  if (name === "NotFoundError" || String(error).includes("Camera not found")) return "Không tìm thấy camera trên thiết bị này.";
  if (name === "NotReadableError") return "Camera đang được ứng dụng khác dùng.";
  if (typeof window !== "undefined" && !window.isSecureContext) return "Camera chỉ dùng được trên trang HTTPS.";
  return "Không mở được camera. Dùng máy quét hoặc gõ mã thành viên.";
}

/**
 * Quét QR mã thành viên bằng camera (thư viện qr-scanner, nạp khi mở hộp thoại). Đọc được mã thì đóng và trả mã.
 * Ưu tiên camera sau (điện thoại/máy tính bảng).
 */
export function CameraScanDialog({ onResult, onClose }: { onResult: (code: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onResultRef = useRef(onResult);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    let cancelled = false;
    let done = false;
    let scanner: { destroy(): void; stop(): void } | null = null;

    void (async () => {
      try {
        const { default: QrScanner } = await import("qr-scanner");
        if (cancelled || !videoRef.current) return;
        const instance = new QrScanner(
          videoRef.current,
          (result) => {
            if (done || !result.data.trim()) return;
            done = true;
            instance.stop();
            onResultRef.current(result.data.trim());
          },
          { returnDetailedScanResult: true, highlightScanRegion: true, preferredCamera: "environment" },
        );
        scanner = instance;
        await instance.start();
      } catch (e) {
        if (!cancelled) setError(cameraErrorMessage(e));
      } finally {
        if (!cancelled) setStarting(false);
      }
    })();

    return () => {
      cancelled = true;
      scanner?.destroy();
    };
  }, []);

  return (
    <Dialog title="Quét QR bằng camera" meta="/ member_code" onClose={onClose}>
      <div className="relative aspect-square w-full overflow-hidden border border-hairline bg-ink sm:aspect-video">
        <video ref={videoRef} className="size-full object-cover" muted playsInline />
        {starting && !error && (
          <p role="status" className="absolute inset-0 flex items-center justify-center text-sm text-white">
            Đang mở camera...
          </p>
        )}
      </div>
      <p className="text-sm text-neutral-600">Đưa mã QR trong trang Tài khoản của khách vào giữa khung.</p>
      <FormError message={error} />
      <Button variant="outline" className="self-end" onClick={onClose}>
        Đóng
      </Button>
    </Dialog>
  );
}
