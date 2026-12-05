import { useLayoutEffect, useSyncExternalStore } from "react";
import { SIDEBAR_COLLAPSED_ATTR, SIDEBAR_STORAGE_KEY } from "@/lib/sidebar-preference";

const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Đồng bộ thuộc tính trên <html> (CSS dựa vào nó để thu gọn sidebar) với giá trị đã lưu. */
function applyAttribute(collapsed: boolean) {
  document.documentElement.toggleAttribute(SIDEBAR_COLLAPSED_ATTR, collapsed);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Đổi ở tab khác cũng cập nhật tab này.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== SIDEBAR_STORAGE_KEY) return;
    applyAttribute(read());
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function setCollapsed(collapsed: boolean) {
  try {
    if (collapsed) window.localStorage.setItem(SIDEBAR_STORAGE_KEY, "1");
    else window.localStorage.removeItem(SIDEBAR_STORAGE_KEY);
  } catch {
    // Trình duyệt chặn lưu trữ: vẫn đóng/mở được, chỉ là không ghi nhớ.
  }
  applyAttribute(collapsed);
  listeners.forEach((listener) => listener());
}

/**
 * [đang thu gọn, đảo trạng thái]. Giá trị React chỉ dùng cho nhãn nút và `inert`; việc ẩn/hiện do CSS theo thuộc
 * tính trên <html>. Render ở server (và lần hydrate đầu) luôn là "đang mở".
 */
export function useSidebarCollapsed(): [boolean, () => void] {
  const collapsed = useSyncExternalStore(subscribe, read, () => false);
  // Ở chế độ dev, Strict Mode gắn lại <html> và xóa thuộc tính script đã đặt: đặt lại trước khi vẽ.
  // Bản production không làm gì thêm.
  useLayoutEffect(() => applyAttribute(read()), []);
  return [collapsed, () => setCollapsed(!collapsed)];
}
