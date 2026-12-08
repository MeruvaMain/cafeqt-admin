-- =====================================================================
--  CafeQT – 04_cron.sql  (tùy chọn, nên chạy)
--  Tự động quét phiếu giao quá 48h chưa xác nhận, 30 phút/lần, kể cả khi không ai mở app.
--  Nếu báo lỗi: vào Supabase > Database > Extensions, bật "pg_cron" rồi chạy lại.
-- =====================================================================
create extension if not exists pg_cron;
select cron.schedule('cafeqt-check-overdue', '*/30 * * * *', $$select public.check_overdue_shipments()$$);
