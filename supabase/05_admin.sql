-- =====================================================================
--  CafeQT – 05_admin.sql : cấp quyền ADMIN cho 2 tài khoản quản trị
--  Chạy SAU KHI đã tạo 2 tài khoản trong Supabase → Authentication → Users → Add user:
--    admin1@cafeqt.local   và   admin2@cafeqt.local   (tick "Auto Confirm User")
--  Trên trang quản trị chỉ cần gõ tên ngắn: admin1 / admin2.
--  Mật khẩu KHÔNG có trong file này: Supabase Auth lưu (đã mã hóa) trong database.
-- =====================================================================
update public.profiles
set role = 'admin',
    full_name = split_part(email, '@', 1)
where email in ('admin1@cafeqt.local', 'admin2@cafeqt.local');

-- Kiểm tra: phải ra 2 dòng role = admin
select email, full_name, role from public.profiles where email like '%@cafeqt.local';
