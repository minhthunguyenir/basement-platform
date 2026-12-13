-- Phân hệ A: danh sách khách hàng. Nhân viên xem được ai là khách (vai trò customer, toàn chuỗi).
-- Nhân viên vốn đã đọc được mọi dòng users; vai trò nhân viên của người khác vẫn bị ẩn.
-- Nguồn chuẩn: docs/db/03_rls.sql (policy user_roles_select_staff_customer).
CREATE POLICY user_roles_select_staff_customer ON user_roles FOR SELECT TO basement_app
    USING (role = 'customer' AND app.is_staff());
