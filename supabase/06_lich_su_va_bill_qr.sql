-- =====================================================================
--  CafeQT – 06_lich_su_va_bill_qr.sql
--  Chạy SAU 01 → 02 (→ 03) → 04 → 05. Chạy lại nhiều lần cũng không sao.
--
--  1) LỊCH SỬ THAO TÁC: database tự ghi mọi thêm / sửa / xóa (ai, lúc nào, đổi gì).
--     KHÔNG AI sửa hay xóa được lịch sử – kể cả tài khoản admin.
--  2) BILL QR: khách quét mã QR là xem được bill của mình (chỉ đúng bill đó).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. BẢNG LỊCH SỬ THAO TÁC
-- ---------------------------------------------------------------------
create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),   -- giờ máy chủ, không ai sửa được
  actor_id    uuid,
  actor_name  text not null,
  actor_role  text,
  branch_id   uuid,                                 -- không khóa ngoại: xóa chi nhánh không làm mất lịch sử
  branch_name text,
  action      text not null check (action in ('insert', 'update', 'delete')),
  table_name  text not null,
  record_id   text,
  summary     text not null,
  changes     jsonb                                 -- sửa: {cột: [cũ, mới]} ; thêm/xóa: cả dòng
);
create index if not exists audit_log_at on public.audit_log (at desc);
create index if not exists audit_log_actor on public.audit_log (actor_id, at desc);

-- Chặn sửa / xóa / xóa sạch lịch sử (áp dụng cho mọi tài khoản)
create or replace function public._audit_readonly() returns trigger
language plpgsql as $$
begin
  raise exception 'Lịch sử thao tác chỉ được xem – không ai được sửa hay xóa';
end $$;

drop trigger if exists audit_log_no_change on public.audit_log;
create trigger audit_log_no_change before update or delete on public.audit_log
  for each row execute function public._audit_readonly();
drop trigger if exists audit_log_no_truncate on public.audit_log;
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function public._audit_readonly();

-- Chỉ admin được XEM. Không ai được ghi trực tiếp (chỉ database tự ghi).
alter table public.audit_log enable row level security;
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated using (public.is_admin());
revoke all on public.audit_log from public, anon, authenticated;
grant select on public.audit_log to authenticated;

-- ---------------------------------------------------------------------
-- 2. HÀM TỰ GHI LỊCH SỬ
-- ---------------------------------------------------------------------
create or replace function public._vnd(p numeric) returns text
language sql immutable as $$
  select replace(to_char(round(coalesce(p, 0)), 'FM999G999G999G990'), ',', '.') || 'đ';
$$;

create or replace function public._audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - 'receipt_token' end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - 'receipt_token' end;
  r jsonb;
  t text := tg_table_name;
  v_changes jsonb;
  v_uid uuid := auth.uid();
  v_actor text; v_role text;
  v_branch uuid; v_branch_name text;
  v_label text; v_what text; v_summary text; v_unit text;
  v_verb text := case tg_op when 'INSERT' then 'Thêm' when 'UPDATE' then 'Sửa' else 'Xóa' end;
begin
  r := coalesce(n, o);

  -- Bỏ qua: dòng bị xóa dây chuyền (đã ghi ở dòng cha), biến động kho do bán hàng / nhận hàng / kiểm kê (đã có lịch sử kho)
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return null; end if;
  if t = 'stock_movements' and r ->> 'type' not in ('waste', 'adjust') then return null; end if;

  -- Sửa: chỉ giữ cột thật sự thay đổi (bỏ qua cột tự cập nhật)
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(e.key, jsonb_build_array(o -> e.key, e.value)) into v_changes
      from jsonb_each(n) e
     where (o -> e.key) is distinct from e.value
       and e.key not in ('updated_at', 'total', 'overdue_alerted');
    if v_changes is null then return null; end if;
  else
    v_changes := r;
  end if;

  -- Ai làm
  if t = 'profiles' and tg_op = 'INSERT' and r ->> 'role' = 'pos' then
    v_uid := (r ->> 'id')::uuid;
  end if;
  if v_uid is null then
    v_actor := 'Hệ thống'; v_role := 'system';
  else
    select coalesce(nullif(full_name, ''), email), role into v_actor, v_role from public.profiles where id = v_uid;
    if v_role = 'pos' then v_actor := 'Máy bán hàng #' || upper(left(v_uid::text, 4)); end if;
    v_actor := coalesce(v_actor, 'Tài khoản ' || left(v_uid::text, 8));
  end if;

  -- Chi nhánh nào
  if t = 'branches' then v_branch := (r ->> 'id')::uuid; v_branch_name := r ->> 'name';
  elsif r ? 'branch_id' and nullif(r ->> 'branch_id', '') is not null then
    v_branch := (r ->> 'branch_id')::uuid;
    select name into v_branch_name from public.branches where id = v_branch;
  end if;

  -- Diễn giải dễ đọc
  v_label := case t
    when 'app_settings' then 'cài đặt chung'      when 'branches' then 'chi nhánh'
    when 'profiles' then 'tài khoản'               when 'profile_branches' then 'phân chi nhánh'
    when 'categories' then 'nhóm món'              when 'ingredients' then 'nguyên liệu'
    when 'ingredient_costs' then 'giá vốn'         when 'menu_items' then 'món'
    when 'recipes' then 'công thức'                when 'branch_menu' then 'món theo chi nhánh'
    when 'cash_transactions' then 'thu chi'        when 'alerts' then 'cảnh báo'
    else t end;
  v_what := coalesce(r ->> 'name', r ->> 'full_name', r ->> 'email', r ->> 'title');
  if t in ('recipes', 'branch_menu') then
    select name into v_what from public.menu_items where id = (r ->> 'menu_item_id')::uuid;
    if t = 'recipes' then
      v_what := coalesce(v_what, '?') || ' – ' || coalesce((select name from public.ingredients where id = (r ->> 'ingredient_id')::uuid), '?');
    end if;
  elsif t in ('ingredient_costs', 'stock_movements', 'stock_counts') then
    select name, unit into v_what, v_unit from public.ingredients where id = (r ->> 'ingredient_id')::uuid;
  elsif t = 'profile_branches' then
    select coalesce(nullif(full_name, ''), email) into v_what from public.profiles where id = (r ->> 'profile_id')::uuid;
  end if;

  v_summary := case
    -- Bill
    when t = 'orders' and tg_op = 'INSERT' then 'Mở bill #' || (r ->> 'bill_no')
    when t = 'orders' and tg_op = 'UPDATE' and v_changes ? 'status' and r ->> 'status' = 'paid' then
      format('Thanh toán bill #%s – %s (%s)', r ->> 'bill_no', public._vnd((r ->> 'total')::numeric),
             case r ->> 'payment_method' when 'cash' then 'tiền mặt' else 'chuyển khoản' end)
    when t = 'orders' and tg_op = 'UPDATE' and v_changes ? 'cancel_status' then
      case r ->> 'cancel_status'
        when 'requested' then format('Yêu cầu hủy bill #%s: %s', r ->> 'bill_no', r ->> 'cancel_reason')
        when 'approved' then format('Duyệt hủy bill #%s%s', r ->> 'bill_no', coalesce(': ' || nullif(r ->> 'cancel_admin_note', ''), ''))
        when 'rejected' then format('Từ chối hủy bill #%s%s', r ->> 'bill_no', coalesce(': ' || nullif(r ->> 'cancel_admin_note', ''), ''))
        else 'Sửa bill #' || (r ->> 'bill_no') end
    when t = 'orders' then v_verb || ' bill #' || (r ->> 'bill_no')
    -- Kho
    when t = 'stock_counts' then
      format('Kiểm kê %s: hệ thống %s → thực tế %s %s', v_what, round((r ->> 'system_qty')::numeric, 1), round((r ->> 'counted_qty')::numeric, 1), v_unit)
    when t = 'stock_movements' then
      format('%s %s: %s %s%s', case r ->> 'type' when 'waste' then 'Báo hủy / hao hụt' else 'Điều chỉnh kho' end,
             v_what, round((r ->> 'change')::numeric, 1), v_unit, coalesce(' – ' || nullif(r ->> 'note', ''), ''))
    -- Đặt hàng / giao hàng / chốt ca
    when t = 'supply_requests' and tg_op = 'INSERT' then 'Gửi phiếu đặt nguyên liệu' || coalesce(': ' || nullif(r ->> 'note', ''), '')
    when t = 'supply_requests' and v_changes ? 'status' then
      'Phiếu đặt nguyên liệu → ' || case r ->> 'status' when 'shipped' then 'đã giao' when 'rejected' then 'từ chối'
        when 'received' then 'đã nhận' when 'received_discrepancy' then 'đã nhận (có chênh lệch)' else r ->> 'status' end
    when t = 'shipments' and tg_op = 'INSERT' then 'Giao nguyên liệu cho chi nhánh' || coalesce(': ' || nullif(r ->> 'note', ''), '')
    when t = 'shipments' and v_changes ? 'status' then
      case r ->> 'status' when 'received' then 'Xác nhận nhận hàng đủ' when 'received_discrepancy' then 'Xác nhận nhận hàng – CÓ CHÊNH LỆCH' else 'Sửa phiếu giao hàng' end
    when t = 'shift_closings' and tg_op = 'INSERT' then
      format('Chốt ca: tiền mặt thực tế %s, lệch %s', public._vnd((r ->> 'actual_cash')::numeric), public._vnd((r ->> 'diff')::numeric))
    -- Thu chi / cảnh báo / tài khoản
    when t = 'cash_transactions' then
      format('%s %s: %s %s', v_verb, case r ->> 'kind' when 'investment' then 'vốn đầu tư' when 'expense' then 'khoản chi' else 'khoản thu' end,
             r ->> 'category', public._vnd((r ->> 'amount')::numeric))
    when t = 'alerts' then
      'Cảnh báo "' || (r ->> 'title') || '" → ' || case r ->> 'status' when 'resolved' then 'đã xử lý' when 'in_progress' then 'đang xử lý' else 'mới' end
    when t = 'profiles' and tg_op = 'INSERT' and r ->> 'role' = 'pos' then 'Thiết bị mới mở trang bán hàng'
    when t = 'profiles' and tg_op = 'UPDATE' and v_changes ? 'role' then
      format('Đổi quyền tài khoản %s: %s → %s', v_what, o ->> 'role', r ->> 'role')
    when t = 'profile_branches' then
      case tg_op when 'INSERT' then 'Thêm chi nhánh phụ trách cho ' else 'Bỏ chi nhánh phụ trách của ' end || coalesce(v_what, 'tài khoản')
    else v_verb || ' ' || v_label || coalesce(': ' || v_what, '')
  end;

  insert into public.audit_log (actor_id, actor_name, actor_role, branch_id, branch_name, action, table_name, record_id, summary, changes)
  values (v_uid, v_actor, v_role, v_branch, v_branch_name, lower(tg_op), t,
          coalesce(r ->> 'id', concat_ws('/', r ->> 'menu_item_id', r ->> 'ingredient_id', r ->> 'profile_id', r ->> 'branch_id')),
          coalesce(v_summary, v_verb || ' ' || v_label), v_changes);
  return null;
end $$;

-- Gắn vào các bảng cần theo dõi
do $$
declare t text;
begin
  foreach t in array array['app_settings', 'branches', 'profiles', 'profile_branches', 'categories', 'ingredients',
    'ingredient_costs', 'menu_items', 'recipes', 'branch_menu', 'cash_transactions', 'orders', 'stock_movements',
    'stock_counts', 'supply_requests', 'shipments', 'shift_closings']
  loop
    execute format('drop trigger if exists zz_audit on public.%I', t);
    execute format('create trigger zz_audit after insert or update or delete on public.%I for each row execute function public._audit()', t);
  end loop;
  -- Cảnh báo do hệ thống tự tạo => chỉ ghi khi có người xử lý
  drop trigger if exists zz_audit on public.alerts;
  create trigger zz_audit after update on public.alerts for each row execute function public._audit();
end $$;

-- ---------------------------------------------------------------------
-- 3. BILL QR – khách quét mã là xem được bill
-- ---------------------------------------------------------------------
-- Mỗi bill có 1 mã ngẫu nhiên riêng (không đoán được) để làm link QR
alter table public.orders add column if not exists receipt_token uuid not null default gen_random_uuid();
create unique index if not exists orders_receipt_token on public.orders (receipt_token);

-- Khách KHÔNG cần đăng nhập. Chỉ trả về đúng bill có mã đó, đã thanh toán hoặc đã hủy.
-- Không có giá vốn, không có dữ liệu nào khác.
create or replace function public.get_receipt(p_token uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'bill_no', o.bill_no, 'status', o.status, 'cancel_status', o.cancel_status,
    'payment_method', o.payment_method, 'total', o.total,
    'created_at', o.created_at, 'paid_at', o.paid_at,
    'branch', b.name, 'street', b.street, 'address', b.address,
    'items', coalesce((select json_agg(json_build_object('name', i.name, 'unit_price', i.unit_price, 'quantity', i.quantity) order by i.name)
                         from public.order_items i where i.order_id = o.id), '[]'::json))
  from public.orders o join public.branches b on b.id = o.branch_id
  where o.receipt_token = p_token and o.status <> 'open';
$$;

-- ---------------------------------------------------------------------
-- 4. QUYỀN
-- ---------------------------------------------------------------------
revoke execute on function public._audit(), public._audit_readonly(), public._vnd(numeric) from public, anon, authenticated;
revoke execute on function public.get_receipt(uuid) from public;
grant execute on function public.get_receipt(uuid) to anon, authenticated;

-- Kiểm tra: phải thấy "audit_log" có 0 dòng trở lên và cột receipt_token
select (select count(*) from public.audit_log) as so_dong_lich_su,
       exists (select 1 from information_schema.columns where table_name = 'orders' and column_name = 'receipt_token') as co_ma_qr;
