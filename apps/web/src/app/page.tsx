import { redirect } from "next/navigation";

/**
 * Trang chủ tạm thời là bảng chỗ trống (công khai). Đổi trang chủ thì chỉ sửa đích chuyển hướng ở đây;
 * đăng nhập xong và logo "Basement" đều trỏ về "/".
 */
/**
 * Trang này chỉ chuyển hướng, không có giao diện để kiểm tra "instant navigation" (partialPrefetching).
 * Không tắt thì `next dev` báo lỗi "Could not validate `instant`" mỗi lần vào "/".
 */
export const instant = false;

export default function Home() {
  redirect("/occupancy");
}
