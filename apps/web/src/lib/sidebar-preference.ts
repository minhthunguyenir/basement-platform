/**
 * Lựa chọn thu gọn sidebar (desktop). Không import React: file này dùng được cả ở layout gốc (Server Component)
 * lẫn ở client.
 *
 * Nguồn hiển thị là thuộc tính `data-sidebar-collapsed` trên <html> (CSS trong globals.css). Script
 * SIDEBAR_PREFERENCE_SCRIPT chạy trong <head> lúc trình duyệt đọc HTML, trước lần vẽ đầu tiên, nên tải lại trang
 * khi sidebar đang đóng không bị nháy (xem node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md).
 */
export const SIDEBAR_STORAGE_KEY = "basement.sidebarCollapsed";
export const SIDEBAR_COLLAPSED_ATTR = "data-sidebar-collapsed";

export const SIDEBAR_PREFERENCE_SCRIPT = `(function(){try{if(localStorage.getItem(${JSON.stringify(
  SIDEBAR_STORAGE_KEY,
)})==="1")document.documentElement.setAttribute(${JSON.stringify(SIDEBAR_COLLAPSED_ATTR)},"")}catch(e){}})()`;
