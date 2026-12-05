import { redirect } from "next/navigation";

/**
 * Trang chủ tạm thời là bảng chỗ trống (công khai). Đổi trang chủ thì chỉ sửa đích chuyển hướng ở đây;
 * đăng nhập xong và logo "Basement" đều trỏ về "/".
 */
export default function Home() {
  redirect("/occupancy");
}
