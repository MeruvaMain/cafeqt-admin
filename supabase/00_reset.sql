-- =====================================================================
--  CafeQT – 00_reset.sql   ⚠️ XÓA TOÀN BỘ DỮ LIỆU CafeQT (không xóa tài khoản đăng nhập)
--  Dùng khi muốn làm lại từ đầu trên project DEMO. Sau đó chạy lại 01 -> 02 (-> 03).
-- =====================================================================
-- Lưu ý: bảng LỊCH SỬ THAO TÁC (audit_log) được GIỮ NGUYÊN, không bị xóa. Sau khi chạy lại 01 → 02, chạy lại 06.
do $$ begin perform cron.unschedule('cafeqt-check-overdue'); exception when others then null; end $$;
drop trigger if exists on_auth_user_created on auth.users;
drop table if exists
  public.cash_transactions, public.shift_closings, public.alerts, public.shipment_items, public.shipments,
  public.supply_request_items, public.supply_requests, public.stock_counts, public.stock_movements,
  public.order_items, public.orders, public.profile_branches, public.inventory, public.branch_menu, public.recipes, public.menu_items,
  public.ingredient_costs, public.ingredients, public.categories, public.profiles, public.branches,
  public.app_settings cascade;
drop function if exists
  public.is_admin(), public.my_branch(), public.can_access_branch(uuid), public.handle_new_user(),
  public._raise_alert(uuid, text, text, text, text, uuid, boolean),
  public._apply_stock(uuid, uuid, numeric, text, uuid, text),
  public.open_bill(uuid), public.set_bill_item(uuid, uuid, int), public.pay_bill(uuid, text),
  public.request_bill_cancel(uuid, text), public.resolve_bill_cancel(uuid, boolean, text),
  public.create_supply_request(uuid, jsonb, text),
  public.ship_supply(uuid, jsonb, uuid, text), public.reject_supply_request(uuid, text),
  public.receive_shipment(uuid, jsonb, text), public.check_overdue_shipments(),
  public.submit_stock_count(uuid, jsonb, text), public.record_waste(uuid, uuid, numeric, text),
  public.shift_preview(uuid), public.close_shift(uuid, bigint, text),
  public.report_sales(timestamptz, timestamptz, text, uuid), public.report_top_items(timestamptz, timestamptz, uuid),
  public.report_hourly(timestamptz, timestamptz, uuid), public.report_cashflow(date, date, text),
  public.report_wastage(timestamptz, timestamptz), public.report_wastage_trend(timestamptz, timestamptz, text)
  cascade;
