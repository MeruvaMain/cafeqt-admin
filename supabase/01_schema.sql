-- =====================================================================
--  CafeQT – 01_schema.sql
--  Chạy 1 lần trong Supabase > SQL Editor (project mới hoặc sau 00_reset.sql)
--  Gồm: bảng, phân quyền (RLS), hàm nghiệp vụ, trừ kho tự động, cảnh báo.
--  Mọi phép tính quan trọng chạy trong database, frontend chỉ gọi hàm.
-- =====================================================================

-- gen_random_uuid() có sẵn từ PostgreSQL 13, không cần extension

-- ---------------------------------------------------------------------
-- 1. BẢNG
-- ---------------------------------------------------------------------

-- Cài đặt chung (1 dòng duy nhất)
create table public.app_settings (
  id                 int primary key default 1 check (id = 1),
  variance_threshold numeric not null default 0.05,  -- hao hụt cho phép (5%)
  overdue_hours      int     not null default 48,    -- quá bao lâu chưa nhận hàng thì cảnh báo
  cash_tolerance     bigint  not null default 0,     -- lệch tiền chốt ca cho phép (đồng)
  health_weights     jsonb   not null default
    '{"growth":20,"margin":20,"cashflow":20,"payback":15,"wastage":15,"ops":10}',
  updated_at         timestamptz not null default now()
);
insert into public.app_settings default values;

create table public.branches (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  street     text,                    -- tên đường (để xem shop ở đường nào)
  address    text,
  opened_on  date,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  full_name  text,
  role       text not null default 'staff' check (role in ('staff', 'admin', 'pos')),  -- pos = máy bán hàng (vào không cần mật khẩu)
  branch_id  uuid references public.branches(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.categories (
  id   uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort int  not null default 0
);

-- Nguyên liệu: luôn lưu theo ĐƠN VỊ GỐC (ml / g / cái)
create table public.ingredients (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  unit       text not null check (unit in ('ml', 'g', 'cái')),
  pack_name  text not null default 'gói',            -- lon, hộp, túi...
  pack_size  numeric not null default 1 check (pack_size > 0), -- 1 lon = 1000 ml
  min_stock  numeric not null default 0,              -- dưới mức này = sắp hết
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- Giá vốn tách riêng: chỉ admin đọc được
create table public.ingredient_costs (
  ingredient_id uuid primary key references public.ingredients(id) on delete cascade,
  cost_per_unit numeric not null default 0,           -- đồng / 1 đơn vị gốc
  updated_at    timestamptz not null default now()
);

create table public.menu_items (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  category_id uuid references public.categories(id) on delete set null,
  price       bigint not null check (price >= 0),
  description text,
  is_new      boolean not null default false,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Công thức (định lượng): 1 ly món X dùng bao nhiêu nguyên liệu Y
create table public.recipes (
  menu_item_id  uuid not null references public.menu_items(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  quantity      numeric not null check (quantity > 0),
  primary key (menu_item_id, ingredient_id)
);

-- Bật/tắt món & giá riêng theo chi nhánh (không có dòng = bán theo mặc định)
create table public.branch_menu (
  branch_id    uuid not null references public.branches(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  available    boolean not null default true,
  price        bigint check (price >= 0),
  primary key (branch_id, menu_item_id)
);

create table public.inventory (
  branch_id     uuid not null references public.branches(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  quantity      numeric not null default 0,
  updated_at    timestamptz not null default now(),
  primary key (branch_id, ingredient_id)
);

-- Nhân viên phụ trách thêm chi nhánh (ngoài chi nhánh chính trong profiles.branch_id)
create table public.profile_branches (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  branch_id  uuid not null references public.branches(id) on delete cascade,
  primary key (profile_id, branch_id)
);

-- BILL: tạo ra là tồn tại mãi (không xóa được). Muốn hủy phải gửi yêu cầu cho admin duyệt.
create table public.orders (
  id                  uuid primary key default gen_random_uuid(),
  branch_id           uuid not null references public.branches(id) on delete cascade,
  bill_no             int not null default 0,              -- số bill trong ngày của chi nhánh
  staff_id            uuid references public.profiles(id) on delete set null default auth.uid(),
  payment_method      text check (payment_method in ('cash', 'transfer')),
  total               bigint not null default 0,
  status              text not null default 'open' check (status in ('open', 'paid', 'cancelled')),
  created_at          timestamptz not null default now(),
  paid_at             timestamptz,
  -- yêu cầu hủy bill
  cancel_status       text check (cancel_status in ('requested', 'approved', 'rejected')),
  cancel_reason       text,
  cancel_requested_by uuid,
  cancel_requested_at timestamptz,
  cancel_admin_note   text,
  cancel_resolved_by  uuid,
  cancel_resolved_at  timestamptz
);
create index orders_branch_time on public.orders (branch_id, created_at);
create index orders_branch_paid on public.orders (branch_id, paid_at);

create table public.order_items (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  name         text not null,
  unit_price   bigint not null,
  quantity     int not null check (quantity > 0),
  unit_cost    numeric not null default 0,    -- giá vốn theo định lượng (nhân viên không đọc được cột này)
  unique (order_id, menu_item_id)
);
create index order_items_order on public.order_items (order_id);

-- Mọi biến động kho: bán (trừ theo định lượng), nhận hàng, kiểm kê, hủy
create table public.stock_movements (
  id            uuid primary key default gen_random_uuid(),
  branch_id     uuid not null references public.branches(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  change        numeric not null,
  type          text not null check (type in ('sale', 'receive', 'count', 'waste', 'adjust')),
  ref_id        uuid,
  note          text,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now()
);
create index stock_mov_idx on public.stock_movements (branch_id, ingredient_id, created_at);

create table public.stock_counts (
  id               uuid primary key default gen_random_uuid(),
  branch_id        uuid not null references public.branches(id) on delete cascade,
  ingredient_id    uuid not null references public.ingredients(id) on delete cascade,
  system_qty       numeric not null,
  counted_qty      numeric not null,
  diff             numeric not null,
  theoretical_used numeric not null default 0,
  note             text,
  created_by       uuid default auth.uid(),
  created_at       timestamptz not null default now()
);

-- Phiếu yêu cầu nguyên liệu (chi nhánh -> quản trị)
create table public.supply_requests (
  id         uuid primary key default gen_random_uuid(),
  branch_id  uuid not null references public.branches(id) on delete cascade,
  status     text not null default 'pending'
             check (status in ('pending', 'shipped', 'received', 'received_discrepancy', 'rejected')),
  note       text,
  admin_note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.supply_request_items (
  id            uuid primary key default gen_random_uuid(),
  request_id    uuid not null references public.supply_requests(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  quantity      numeric not null check (quantity > 0)
);

-- Phiếu giao hàng (quản trị -> chi nhánh)
create table public.shipments (
  id              uuid primary key default gen_random_uuid(),
  request_id      uuid references public.supply_requests(id) on delete set null,
  branch_id       uuid not null references public.branches(id) on delete cascade,
  status          text not null default 'shipped'
                  check (status in ('shipped', 'received', 'received_discrepancy')),
  note            text,
  receive_note    text,
  shipped_by      uuid default auth.uid(),
  shipped_at      timestamptz not null default now(),
  received_by     uuid,
  received_at     timestamptz,
  overdue_alerted boolean not null default false
);

create table public.shipment_items (
  id                uuid primary key default gen_random_uuid(),
  shipment_id       uuid not null references public.shipments(id) on delete cascade,
  ingredient_id     uuid not null references public.ingredients(id) on delete cascade,
  quantity_sent     numeric not null check (quantity_sent > 0),
  quantity_received numeric
);

-- Trung tâm cảnh báo (trang Vận hành)
create table public.alerts (
  id              uuid primary key default gen_random_uuid(),
  branch_id       uuid references public.branches(id) on delete cascade,
  type            text not null,
  severity        text not null default 'warning' check (severity in ('critical', 'warning', 'info')),
  title           text not null,
  detail          text,
  ref_id          uuid,
  status          text not null default 'new' check (status in ('new', 'in_progress', 'resolved')),
  resolution_note text,
  resolved_by     uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index alerts_status_idx on public.alerts (status, created_at desc);

create table public.shift_closings (
  id              uuid primary key default gen_random_uuid(),
  branch_id       uuid not null references public.branches(id) on delete cascade,
  staff_id        uuid default auth.uid(),
  period_start    timestamptz not null,
  period_end      timestamptz not null default now(),
  order_count     int not null default 0,
  system_cash     bigint not null,
  system_transfer bigint not null,
  actual_cash     bigint not null,
  diff            bigint not null,
  note            text
);

-- Thu / chi / vốn đầu tư (chỉ admin)
create table public.cash_transactions (
  id          uuid primary key default gen_random_uuid(),
  branch_id   uuid references public.branches(id) on delete set null,  -- null = chi phí chung chuỗi
  kind        text not null check (kind in ('investment', 'expense', 'income')),
  category    text not null,
  amount      bigint not null check (amount > 0),
  occurred_on date not null default current_date,
  note        text,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index cash_tx_idx on public.cash_transactions (occurred_on);

-- ---------------------------------------------------------------------
-- 2. HÀM PHÂN QUYỀN
-- ---------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.my_branch() returns uuid
language sql stable security definer set search_path = public as $$
  select branch_id from public.profiles where id = auth.uid();
$$;

create or replace function public.can_access_branch(p_branch uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    public.is_admin() or p_branch = public.my_branch()
    or exists (select 1 from public.profiles where id = auth.uid() and role = 'pos')
    or exists (select 1 from public.profile_branches pb where pb.profile_id = auth.uid() and pb.branch_id = p_branch)
  );
$$;

-- Tự tạo hồ sơ khi tạo user mới:
--   - đăng nhập ẩn danh (trang bán hàng, không mật khẩu) => role 'pos': dùng được mọi chi nhánh, KHÔNG vào được trang quản trị
--   - tài khoản email => nhân viên chưa gán chi nhánh (admin gán sau)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_anon boolean := coalesce((to_jsonb(new) ->> 'is_anonymous')::boolean, false);
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email,
          case when v_anon then 'Máy bán hàng'
               else coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)) end,
          case when v_anon then 'pos' else 'staff' end)
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 3. HÀM NỘI BỘ (không cho client gọi trực tiếp)
-- ---------------------------------------------------------------------
create or replace function public._raise_alert(
  p_branch uuid, p_type text, p_severity text, p_title text,
  p_detail text, p_ref uuid, p_dedupe boolean default false
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_dedupe and exists (
    select 1 from public.alerts
    where branch_id is not distinct from p_branch and type = p_type
      and ref_id is not distinct from p_ref and status <> 'resolved'
  ) then
    return;
  end if;
  insert into public.alerts (branch_id, type, severity, title, detail, ref_id)
  values (p_branch, p_type, p_severity, p_title, p_detail, p_ref);
end $$;

-- Cộng/trừ kho + ghi lịch sử + cảnh báo tồn âm / sắp hết
create or replace function public._apply_stock(
  p_branch uuid, p_ing uuid, p_change numeric, p_type text, p_ref uuid, p_note text
) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v_new numeric; v_ing record; v_branch text;
begin
  insert into public.inventory (branch_id, ingredient_id, quantity)
  values (p_branch, p_ing, p_change)
  on conflict (branch_id, ingredient_id)
  do update set quantity = public.inventory.quantity + excluded.quantity, updated_at = now()
  returning quantity into v_new;

  insert into public.stock_movements (branch_id, ingredient_id, change, type, ref_id, note)
  values (p_branch, p_ing, p_change, p_type, p_ref, p_note);

  if p_change < 0 then
    select name, unit, min_stock into v_ing from public.ingredients where id = p_ing;
    select name into v_branch from public.branches where id = p_branch;
    if v_new < 0 then
      perform public._raise_alert(p_branch, 'negative_stock', 'critical',
        'Tồn âm: ' || v_ing.name || ' – ' || v_branch,
        'Tồn trên hệ thống = ' || round(v_new, 1) || ' ' || v_ing.unit ||
        '. Bán nhiều hơn lượng đang có: có thể chưa xác nhận nhận hàng hoặc pha sai định lượng.',
        p_ing, true);
    elsif v_new < v_ing.min_stock then
      perform public._raise_alert(p_branch, 'low_stock', 'warning',
        'Sắp hết: ' || v_ing.name || ' – ' || v_branch,
        'Còn ' || round(v_new, 1) || ' ' || v_ing.unit || ' (mức tối thiểu ' || v_ing.min_stock || ' ' || v_ing.unit || ').',
        p_ing, true);
    end if;
  end if;
  return v_new;
end $$;

-- ---------------------------------------------------------------------
-- 4. HÀM NGHIỆP VỤ (client gọi qua supabase.rpc)
-- ---------------------------------------------------------------------

-- ====== BILL ======
-- Mở bill mới (có thể để trống). Số bill đếm lại từ 1 mỗi ngày, theo chi nhánh.
create or replace function public.open_bill(p_branch uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_no int; v_day timestamptz;
begin
  if not public.can_access_branch(p_branch) then
    raise exception 'Bạn không có quyền bán hàng ở chi nhánh này';
  end if;
  perform 1 from public.branches where id = p_branch for update;   -- tránh trùng số bill
  v_day := date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh';
  select coalesce(max(bill_no), 0) + 1 into v_no from public.orders where branch_id = p_branch and created_at >= v_day;
  insert into public.orders (branch_id, bill_no) values (p_branch, v_no) returning id into v_id;
  return v_id;
end $$;

-- Thêm / sửa / bỏ món trên bill đang mở. Giá lấy từ DB, không tin giá từ trình duyệt.
create or replace function public.set_bill_item(p_bill uuid, p_menu_item uuid, p_quantity int)
returns bigint
language plpgsql security definer set search_path = public as $$
declare v_b record; v_mi record; v_cost numeric; v_total bigint;
begin
  select * into v_b from public.orders where id = p_bill for update;
  if not found or not public.can_access_branch(v_b.branch_id) then raise exception 'Không tìm thấy bill'; end if;
  if v_b.status <> 'open' then raise exception 'Bill đã thanh toán / đã hủy, không sửa được'; end if;
  if v_b.cancel_status = 'requested' then raise exception 'Bill đang chờ admin duyệt hủy'; end if;
  if p_quantity is null or p_quantity < 0 or p_quantity > 200 then raise exception 'Số lượng không hợp lệ'; end if;

  if p_quantity = 0 then
    delete from public.order_items where order_id = p_bill and menu_item_id = p_menu_item;
  else
    select m.id, m.name, m.active, coalesce(bm.price, m.price) as price, coalesce(bm.available, true) as available
      into v_mi
      from public.menu_items m
      left join public.branch_menu bm on bm.menu_item_id = m.id and bm.branch_id = v_b.branch_id
     where m.id = p_menu_item;
    if not found or not v_mi.active or not v_mi.available then raise exception 'Món này không còn bán ở chi nhánh'; end if;
    select coalesce(sum(rc.quantity * coalesce(ic.cost_per_unit, 0)), 0) into v_cost
      from public.recipes rc left join public.ingredient_costs ic on ic.ingredient_id = rc.ingredient_id
     where rc.menu_item_id = v_mi.id;
    insert into public.order_items (order_id, menu_item_id, name, unit_price, quantity, unit_cost)
    values (p_bill, v_mi.id, v_mi.name, v_mi.price, p_quantity, v_cost)
    on conflict (order_id, menu_item_id)
    do update set quantity = excluded.quantity, unit_price = excluded.unit_price, unit_cost = excluded.unit_cost, name = excluded.name;
  end if;

  select coalesce(sum(unit_price * quantity), 0) into v_total from public.order_items where order_id = p_bill;
  update public.orders set total = v_total where id = p_bill;
  return v_total;
end $$;

-- Thanh toán: chốt bill, tự trừ kho theo công thức
create or replace function public.pay_bill(p_bill uuid, p_payment text)
returns bigint
language plpgsql security definer set search_path = public as $$
declare v_b record; rec record; v_n int;
begin
  select * into v_b from public.orders where id = p_bill for update;
  if not found or not public.can_access_branch(v_b.branch_id) then raise exception 'Không tìm thấy bill'; end if;
  if v_b.status <> 'open' then raise exception 'Bill này đã được thanh toán hoặc đã hủy'; end if;
  if v_b.cancel_status = 'requested' then raise exception 'Bill đang chờ admin duyệt hủy'; end if;
  if p_payment not in ('cash', 'transfer') then raise exception 'Hình thức thanh toán không hợp lệ'; end if;
  select count(*) into v_n from public.order_items where order_id = p_bill;
  if v_n = 0 then raise exception 'Bill trống, chưa có món để thanh toán'; end if;

  for rec in
    select r.ingredient_id, sum(r.quantity * oi.quantity) as q, string_agg(distinct oi.name, ', ') as names
      from public.order_items oi join public.recipes r on r.menu_item_id = oi.menu_item_id
     where oi.order_id = p_bill
     group by r.ingredient_id
  loop
    perform public._apply_stock(v_b.branch_id, rec.ingredient_id, -rec.q, 'sale', p_bill, 'Bill #' || v_b.bill_no);
  end loop;

  update public.orders set status = 'paid', payment_method = p_payment, paid_at = now() where id = p_bill;
  return v_b.total;
end $$;

-- Nhân viên KHÔNG xóa được bill: chỉ gửi yêu cầu hủy lên admin
create or replace function public.request_bill_cancel(p_bill uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_b record; v_branch text;
begin
  select * into v_b from public.orders where id = p_bill for update;
  if not found or not public.can_access_branch(v_b.branch_id) then raise exception 'Không tìm thấy bill'; end if;
  if v_b.status = 'cancelled' then raise exception 'Bill đã bị hủy'; end if;
  if v_b.cancel_status = 'requested' then raise exception 'Bill đã gửi yêu cầu hủy, đang chờ admin'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Vui lòng nhập lý do hủy'; end if;

  update public.orders
     set cancel_status = 'requested', cancel_reason = trim(p_reason), cancel_requested_by = auth.uid(),
         cancel_requested_at = now(), cancel_admin_note = null, cancel_resolved_by = null, cancel_resolved_at = null
   where id = p_bill;

  select name into v_branch from public.branches where id = v_b.branch_id;
  perform public._raise_alert(v_b.branch_id, 'bill_cancel',
    case when v_b.status = 'paid' then 'critical' else 'warning' end,
    format('Yêu cầu hủy bill #%s – %s', v_b.bill_no, v_branch),
    format('%s · %sđ · Lý do: %s',
      case when v_b.status = 'paid' then 'Bill ĐÃ THANH TOÁN' else 'Bill chưa thanh toán' end,
      replace(to_char(v_b.total, 'FM999G999G999'), ',', '.'), trim(p_reason)),
    p_bill, false);
end $$;

-- Admin duyệt / từ chối hủy bill. Bill đã thanh toán bị hủy thì hoàn lại kho.
create or replace function public.resolve_bill_cancel(p_bill uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare v_b record; rec record;
begin
  if not public.is_admin() then raise exception 'Chỉ admin được duyệt hủy bill'; end if;
  select * into v_b from public.orders where id = p_bill for update;
  if not found then raise exception 'Không tìm thấy bill'; end if;
  if v_b.cancel_status is distinct from 'requested' then raise exception 'Bill không có yêu cầu hủy đang chờ'; end if;

  if p_approve then
    if v_b.status = 'paid' then
      for rec in
        select r.ingredient_id, sum(r.quantity * oi.quantity) as q
          from public.order_items oi join public.recipes r on r.menu_item_id = oi.menu_item_id
         where oi.order_id = p_bill group by r.ingredient_id
      loop
        perform public._apply_stock(v_b.branch_id, rec.ingredient_id, rec.q, 'sale', p_bill, 'Hoàn kho – hủy bill #' || v_b.bill_no);
      end loop;
    end if;
    update public.orders set status = 'cancelled', cancel_status = 'approved', cancel_admin_note = p_note,
           cancel_resolved_by = auth.uid(), cancel_resolved_at = now() where id = p_bill;
  else
    update public.orders set cancel_status = 'rejected', cancel_admin_note = p_note,
           cancel_resolved_by = auth.uid(), cancel_resolved_at = now() where id = p_bill;
  end if;

  update public.alerts
     set status = 'resolved', updated_at = now(), resolved_by = auth.uid(),
         resolution_note = case when p_approve then 'Đã duyệt hủy' else 'Từ chối hủy' end || coalesce(': ' || p_note, '')
   where type = 'bill_cancel' and ref_id = p_bill and status <> 'resolved';
end $$;

-- Chi nhánh gửi phiếu yêu cầu nguyên liệu. p_items: [{ingredient_id, quantity}] (đơn vị gốc)
create or replace function public.create_supply_request(p_branch uuid, p_items jsonb, p_note text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_req uuid; v_n int; v_branch text;
begin
  if not public.can_access_branch(p_branch) then
    raise exception 'Bạn không có quyền với chi nhánh này';
  end if;
  insert into public.supply_requests (branch_id, note) values (p_branch, p_note) returning id into v_req;

  insert into public.supply_request_items (request_id, ingredient_id, quantity)
  select v_req, (e ->> 'ingredient_id')::uuid, (e ->> 'quantity')::numeric
    from jsonb_array_elements(coalesce(p_items, '[]')) e
   where (e ->> 'quantity')::numeric > 0;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Phiếu order chưa có nguyên liệu nào'; end if;

  select name into v_branch from public.branches where id = p_branch;
  perform public._raise_alert(p_branch, 'supply_request', 'info',
    'Yêu cầu nguyên liệu mới – ' || v_branch,
    v_n || ' mặt hàng' || coalesce('. Ghi chú: ' || p_note, ''), v_req, false);
  return v_req;
end $$;

-- Quản trị tạo phiếu giao (từ phiếu yêu cầu hoặc giao trực tiếp)
create or replace function public.ship_supply(p_branch uuid, p_items jsonb, p_request uuid default null, p_note text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_ship uuid; v_n int; v_req record;
begin
  if not public.is_admin() then raise exception 'Chỉ admin được tạo phiếu giao'; end if;

  if p_request is not null then
    select * into v_req from public.supply_requests where id = p_request for update;
    if not found then raise exception 'Không tìm thấy phiếu yêu cầu'; end if;
    if v_req.status <> 'pending' then raise exception 'Phiếu yêu cầu đã được xử lý'; end if;
    if v_req.branch_id <> p_branch then raise exception 'Sai chi nhánh'; end if;
  end if;

  insert into public.shipments (request_id, branch_id, note)
  values (p_request, p_branch, p_note) returning id into v_ship;

  insert into public.shipment_items (shipment_id, ingredient_id, quantity_sent)
  select v_ship, (e ->> 'ingredient_id')::uuid, (e ->> 'quantity')::numeric
    from jsonb_array_elements(coalesce(p_items, '[]')) e
   where (e ->> 'quantity')::numeric > 0;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Phiếu giao chưa có nguyên liệu nào'; end if;

  if p_request is not null then
    update public.supply_requests
       set status = 'shipped', admin_note = p_note, updated_at = now()
     where id = p_request;
    update public.alerts
       set status = 'resolved', resolution_note = 'Đã tạo phiếu giao', resolved_by = auth.uid(), updated_at = now()
     where type = 'supply_request' and ref_id = p_request and status <> 'resolved';
  end if;
  return v_ship;
end $$;

create or replace function public.reject_supply_request(p_request uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Chỉ admin được từ chối phiếu'; end if;
  update public.supply_requests
     set status = 'rejected', admin_note = p_note, updated_at = now()
   where id = p_request and status = 'pending';
  if not found then raise exception 'Phiếu không ở trạng thái chờ duyệt'; end if;
  update public.alerts
     set status = 'resolved', resolution_note = 'Từ chối: ' || coalesce(p_note, ''), resolved_by = auth.uid(), updated_at = now()
   where type = 'supply_request' and ref_id = p_request and status <> 'resolved';
end $$;

-- Chi nhánh check hàng và bấm "Đã nhận". p_items: [{id (shipment_item), received}]
create or replace function public.receive_shipment(p_shipment uuid, p_items jsonb, p_note text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_s record; rec record; v_recv numeric; v_mismatch text := ''; v_status text; v_branch text;
begin
  select * into v_s from public.shipments where id = p_shipment for update;
  if not found then raise exception 'Không tìm thấy phiếu giao'; end if;
  if not public.can_access_branch(v_s.branch_id) then raise exception 'Bạn không có quyền với phiếu này'; end if;
  if v_s.status <> 'shipped' then raise exception 'Phiếu này đã được xác nhận trước đó'; end if;

  for rec in
    select si.id, si.ingredient_id, si.quantity_sent, i.name, i.unit
      from public.shipment_items si join public.ingredients i on i.id = si.ingredient_id
     where si.shipment_id = p_shipment
  loop
    select (e ->> 'received')::numeric into v_recv
      from jsonb_array_elements(coalesce(p_items, '[]')) e
     where (e ->> 'id')::uuid = rec.id;
    v_recv := coalesce(v_recv, rec.quantity_sent);
    if v_recv < 0 then raise exception 'Số nhận không hợp lệ'; end if;

    update public.shipment_items set quantity_received = v_recv where id = rec.id;
    if v_recv > 0 then
      perform public._apply_stock(v_s.branch_id, rec.ingredient_id, v_recv, 'receive', p_shipment, 'Nhận hàng');
    end if;
    if v_recv <> rec.quantity_sent then
      v_mismatch := v_mismatch || format('%s: gửi %s, nhận %s %s. ', rec.name,
        trim_scale(rec.quantity_sent), trim_scale(v_recv), rec.unit);
    end if;
  end loop;

  v_status := case when v_mismatch = '' then 'received' else 'received_discrepancy' end;
  update public.shipments
     set status = v_status, received_at = now(), received_by = auth.uid(), receive_note = p_note
   where id = p_shipment;
  if v_s.request_id is not null then
    update public.supply_requests set status = v_status, updated_at = now() where id = v_s.request_id;
  end if;

  -- Đã nhận thì đóng cảnh báo quá hạn (nếu có)
  update public.alerts
     set status = 'resolved', resolution_note = 'Chi nhánh đã xác nhận nhận hàng', updated_at = now()
   where type = 'shipment_overdue' and ref_id = p_shipment and status <> 'resolved';

  if v_mismatch <> '' then
    select name into v_branch from public.branches where id = v_s.branch_id;
    perform public._raise_alert(v_s.branch_id, 'receive_mismatch', 'critical',
      'Lệch số nhận hàng – ' || v_branch, v_mismatch || coalesce('Ghi chú: ' || p_note, ''), p_shipment, false);
  end if;
  return v_status;
end $$;

-- Quét phiếu giao quá hạn chưa xác nhận -> cảnh báo. Gọi định kỳ (pg_cron) và mỗi khi mở app.
create or replace function public.check_overdue_shipments() returns int
language plpgsql security definer set search_path = public as $$
declare v_hours int; v_n int := 0; rec record;
begin
  select overdue_hours into v_hours from public.app_settings where id = 1;
  for rec in
    select s.id, s.branch_id, s.shipped_at, b.name
      from public.shipments s join public.branches b on b.id = s.branch_id
     where s.status = 'shipped' and not s.overdue_alerted
       and s.shipped_at < now() - make_interval(hours => v_hours)
  loop
    perform public._raise_alert(rec.branch_id, 'shipment_overdue', 'critical',
      'Quá ' || v_hours || 'h chưa xác nhận nhận hàng – ' || rec.name,
      'Phiếu giao lúc ' || to_char(rec.shipped_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY')
        || ' vẫn chưa được chi nhánh bấm "Đã nhận".', rec.id, true);
    update public.shipments set overdue_alerted = true where id = rec.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Kiểm kê: nhập số tồn thực tế -> so với hệ thống & định lượng -> cảnh báo hao hụt
-- p_items: [{ingredient_id, counted}] (đơn vị gốc)
create or replace function public.submit_stock_count(p_branch uuid, p_items jsonb, p_note text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_el jsonb; v_ing record; v_counted numeric; v_sys numeric; v_prev timestamptz;
  v_theo numeric; v_diff numeric; v_thr numeric; v_count uuid; v_branch text; v_n int := 0; v_pct numeric;
begin
  if not public.can_access_branch(p_branch) then raise exception 'Bạn không có quyền với chi nhánh này'; end if;
  select variance_threshold into v_thr from public.app_settings where id = 1;
  select name into v_branch from public.branches where id = p_branch;

  for v_el in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    continue when v_el ->> 'counted' is null or v_el ->> 'counted' = '';
    v_counted := (v_el ->> 'counted')::numeric;
    if v_counted < 0 then raise exception 'Số kiểm kê không được âm'; end if;
    select id, name, unit into v_ing from public.ingredients where id = (v_el ->> 'ingredient_id')::uuid;
    if not found then raise exception 'Nguyên liệu không tồn tại'; end if;

    select quantity into v_sys from public.inventory where branch_id = p_branch and ingredient_id = v_ing.id;
    v_sys := coalesce(v_sys, 0);
    -- lượng dùng theo định lượng kể từ lần kiểm kê trước
    select max(created_at) into v_prev from public.stock_movements
     where branch_id = p_branch and ingredient_id = v_ing.id and type = 'count';
    select coalesce(-sum(change), 0) into v_theo from public.stock_movements
     where branch_id = p_branch and ingredient_id = v_ing.id and type = 'sale'
       and created_at > coalesce(v_prev, '-infinity'::timestamptz);

    v_diff := v_counted - v_sys;
    insert into public.stock_counts (branch_id, ingredient_id, system_qty, counted_qty, diff, theoretical_used, note)
    values (p_branch, v_ing.id, v_sys, v_counted, v_diff, v_theo, p_note) returning id into v_count;
    v_n := v_n + 1;

    if v_diff <> 0 then
      perform public._apply_stock(p_branch, v_ing.id, v_diff, 'count', v_count, 'Kiểm kê');
    end if;

    if v_diff < 0 and v_theo > 0 and (-v_diff) / v_theo > v_thr then
      v_pct := round((-v_diff) / v_theo * 100, 1);
      perform public._raise_alert(p_branch, 'recipe_variance',
        case when (-v_diff) / v_theo > v_thr * 2 then 'critical' else 'warning' end,
        'Hao hụt vượt định mức: ' || v_ing.name || ' – ' || v_branch,
        format('Theo định lượng dùng %s %s, thực tế dùng %s %s → hao hụt %s%% (cho phép %s%%).',
          trim_scale(round(v_theo, 1)), v_ing.unit, trim_scale(round(v_theo - v_diff, 1)), v_ing.unit,
          v_pct, trim_scale(v_thr * 100)),
        v_count, false);
    elsif v_diff <> 0 and abs(v_diff) > greatest(v_sys, 0) * v_thr then
      perform public._raise_alert(p_branch, 'stock_mismatch', 'warning',
        'Lệch tồn kho: ' || v_ing.name || ' – ' || v_branch,
        format('Hệ thống %s %s, kiểm kê thực tế %s %s (lệch %s %s).',
          trim_scale(round(v_sys, 1)), v_ing.unit, trim_scale(v_counted), v_ing.unit,
          trim_scale(round(v_diff, 1)), v_ing.unit),
        v_count, false);
    end if;
  end loop;
  return v_n;
end $$;

-- Báo hủy / đổ bỏ nguyên liệu (hư, đổ, hết hạn)
create or replace function public.record_waste(p_branch uuid, p_ingredient uuid, p_quantity numeric, p_note text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_access_branch(p_branch) then raise exception 'Bạn không có quyền với chi nhánh này'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'Số lượng không hợp lệ'; end if;
  perform public._apply_stock(p_branch, p_ingredient, -p_quantity, 'waste', null, coalesce(p_note, 'Hủy'));
end $$;

-- Xem trước số liệu chốt ca
create or replace function public.shift_preview(p_branch uuid)
returns table (period_start timestamptz, order_count bigint, system_cash bigint, system_transfer bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_start timestamptz;
begin
  if not public.can_access_branch(p_branch) then raise exception 'Bạn không có quyền với chi nhánh này'; end if;
  select max(sc.period_end) into v_start from public.shift_closings sc where sc.branch_id = p_branch;
  v_start := greatest(coalesce(v_start, '-infinity'::timestamptz),
                      (date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh')) at time zone 'Asia/Ho_Chi_Minh');
  return query
  select v_start, count(*),
         coalesce(sum(o.total) filter (where o.payment_method = 'cash'), 0)::bigint,
         coalesce(sum(o.total) filter (where o.payment_method = 'transfer'), 0)::bigint
    from public.orders o
   where o.branch_id = p_branch and o.status = 'paid' and o.paid_at > v_start;
end $$;

-- Chốt ca: đối chiếu tiền mặt thực tế với hệ thống
create or replace function public.close_shift(p_branch uuid, p_actual_cash bigint, p_note text default null)
returns bigint
language plpgsql security definer set search_path = public as $$
declare v_p record; v_diff bigint; v_tol bigint; v_branch text;
begin
  if p_actual_cash is null or p_actual_cash < 0 then raise exception 'Số tiền không hợp lệ'; end if;
  select * into v_p from public.shift_preview(p_branch);
  v_diff := p_actual_cash - v_p.system_cash;
  insert into public.shift_closings (branch_id, period_start, order_count, system_cash, system_transfer, actual_cash, diff, note)
  values (p_branch, v_p.period_start, v_p.order_count, v_p.system_cash, v_p.system_transfer, p_actual_cash, v_diff, p_note);

  select cash_tolerance into v_tol from public.app_settings where id = 1;
  if abs(v_diff) > v_tol then
    select name into v_branch from public.branches where id = p_branch;
    perform public._raise_alert(p_branch, 'cash_mismatch',
      case when v_diff < 0 then 'critical' else 'warning' end,
      'Lệch tiền chốt ca – ' || v_branch,
      format('Hệ thống %sđ, thực tế %sđ, lệch %sđ.%s',
        replace(to_char(v_p.system_cash, 'FM999G999G999G999'), ',', '.'), replace(to_char(p_actual_cash, 'FM999G999G999G999'), ',', '.'),
        replace(to_char(v_diff, 'FMS999G999G999G999'), ',', '.'), coalesce(' Ghi chú: ' || p_note, '')),
      null, false);
  end if;
  return v_diff;
end $$;

-- ---------------------------------------------------------------------
-- 5. BÁO CÁO (biểu đồ gọi các hàm này)
-- ---------------------------------------------------------------------

-- Doanh thu theo ngày/tuần/tháng. Nhân viên chỉ xem chi nhánh mình; giá vốn chỉ trả cho admin.
create or replace function public.report_sales(
  p_from timestamptz, p_to timestamptz, p_bucket text default 'day', p_branch uuid default null)
returns table (bucket date, branch_id uuid, revenue bigint, order_count bigint, cups bigint, cogs numeric)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_admin boolean := public.is_admin();
begin
  if p_branch is null and not v_admin then raise exception 'Chỉ admin xem được toàn chuỗi'; end if;
  if p_branch is not null and not public.can_access_branch(p_branch) then raise exception 'Không có quyền'; end if;
  if p_bucket not in ('day', 'week', 'month') then raise exception 'bucket không hợp lệ'; end if;
  return query
  with o as (
    select o.id, o.branch_id, o.total,
           date_trunc(p_bucket, o.paid_at at time zone 'Asia/Ho_Chi_Minh')::date as b
      from public.orders o
     where o.status = 'paid' and o.paid_at >= p_from and o.paid_at < p_to
       and (p_branch is null or o.branch_id = p_branch)
  ), it as (
    select oi.order_id, sum(oi.quantity)::bigint as c, sum(oi.quantity * oi.unit_cost) as cost
      from public.order_items oi
     where oi.order_id in (select id from o)
     group by oi.order_id
  )
  select o.b, o.branch_id, sum(o.total)::bigint, count(*)::bigint,
         coalesce(sum(it.c), 0)::bigint,
         case when v_admin then coalesce(sum(it.cost), 0) else null end
    from o left join it on it.order_id = o.id
   group by o.b, o.branch_id
   order by o.b;
end $$;

create or replace function public.report_top_items(p_from timestamptz, p_to timestamptz, p_branch uuid default null)
returns table (menu_item_id uuid, name text, branch_id uuid, cups bigint, revenue bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if p_branch is null and not public.is_admin() then raise exception 'Chỉ admin xem được toàn chuỗi'; end if;
  if p_branch is not null and not public.can_access_branch(p_branch) then raise exception 'Không có quyền'; end if;
  return query
  select oi.menu_item_id, max(oi.name), o.branch_id, sum(oi.quantity)::bigint, sum(oi.quantity * oi.unit_price)::bigint
    from public.order_items oi join public.orders o on o.id = oi.order_id
   where o.status = 'paid' and o.paid_at >= p_from and o.paid_at < p_to
     and (p_branch is null or o.branch_id = p_branch)
   group by oi.menu_item_id, o.branch_id;
end $$;

create or replace function public.report_hourly(p_from timestamptz, p_to timestamptz, p_branch uuid default null)
returns table (hour int, revenue bigint, order_count bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if p_branch is null and not public.is_admin() then raise exception 'Chỉ admin xem được toàn chuỗi'; end if;
  if p_branch is not null and not public.can_access_branch(p_branch) then raise exception 'Không có quyền'; end if;
  return query
  select extract(hour from o.paid_at at time zone 'Asia/Ho_Chi_Minh')::int, sum(o.total)::bigint, count(*)::bigint
    from public.orders o
   where o.status = 'paid' and o.paid_at >= p_from and o.paid_at < p_to
     and (p_branch is null or o.branch_id = p_branch)
   group by 1 order by 1;
end $$;

-- Dòng tiền: bán hàng + thu khác (vào), chi phí (ra), vốn đầu tư (riêng)
create or replace function public.report_cashflow(p_from date, p_to date, p_bucket text default 'month')
returns table (bucket date, branch_id uuid, sales bigint, other_income bigint, expense bigint, investment bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'Chỉ admin'; end if;
  if p_bucket not in ('day', 'week', 'month') then raise exception 'bucket không hợp lệ'; end if;
  return query
  with s as (
    select date_trunc(p_bucket, o.paid_at at time zone 'Asia/Ho_Chi_Minh')::date as b, o.branch_id as br,
           sum(o.total)::bigint as sales, 0::bigint as inc, 0::bigint as exp, 0::bigint as inv
      from public.orders o
     where o.status = 'paid'
       and (o.paid_at at time zone 'Asia/Ho_Chi_Minh')::date between p_from and p_to
     group by 1, 2
    union all
    select date_trunc(p_bucket, t.occurred_on)::date, t.branch_id, 0,
           sum(t.amount) filter (where t.kind = 'income'),
           sum(t.amount) filter (where t.kind = 'expense'),
           sum(t.amount) filter (where t.kind = 'investment')
      from public.cash_transactions t
     where t.occurred_on between p_from and p_to
     group by 1, 2
  )
  select s.b, s.br, coalesce(sum(s.sales), 0)::bigint, coalesce(sum(s.inc), 0)::bigint,
         coalesce(sum(s.exp), 0)::bigint, coalesce(sum(s.inv), 0)::bigint
    from s group by s.b, s.br order by s.b;
end $$;

-- Hao hụt: lý thuyết (theo định lượng) vs thực tế (kiểm kê + hủy)
create or replace function public.report_wastage(p_from timestamptz, p_to timestamptz)
returns table (branch_id uuid, ingredient_id uuid, theoretical numeric, loss numeric, waste numeric,
               received numeric, cost_per_unit numeric)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'Chỉ admin'; end if;
  return query
  select m.branch_id, m.ingredient_id,
         coalesce(-sum(m.change) filter (where m.type = 'sale'), 0),
         coalesce(-sum(m.change) filter (where m.type in ('count', 'waste')), 0),
         coalesce(-sum(m.change) filter (where m.type = 'waste'), 0),
         coalesce(sum(m.change) filter (where m.type = 'receive'), 0),
         coalesce(max(c.cost_per_unit), 0)
    from public.stock_movements m
    left join public.ingredient_costs c on c.ingredient_id = m.ingredient_id
   where m.created_at >= p_from and m.created_at < p_to
   group by m.branch_id, m.ingredient_id;
end $$;

create or replace function public.report_wastage_trend(p_from timestamptz, p_to timestamptz, p_bucket text default 'week')
returns table (bucket date, branch_id uuid, theoretical_value numeric, loss_value numeric)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'Chỉ admin'; end if;
  if p_bucket not in ('day', 'week', 'month') then raise exception 'bucket không hợp lệ'; end if;
  return query
  select date_trunc(p_bucket, m.created_at at time zone 'Asia/Ho_Chi_Minh')::date, m.branch_id,
         coalesce(-sum(m.change * coalesce(c.cost_per_unit, 0)) filter (where m.type = 'sale'), 0),
         coalesce(-sum(m.change * coalesce(c.cost_per_unit, 0)) filter (where m.type in ('count', 'waste')), 0)
    from public.stock_movements m
    left join public.ingredient_costs c on c.ingredient_id = m.ingredient_id
   where m.created_at >= p_from and m.created_at < p_to
   group by 1, 2 order by 1;
end $$;

-- Hiệu suất nguyên liệu: mỗi nguyên liệu đã ra bao nhiêu ly, bao nhiêu tiền (bill đã thanh toán)
--   cups       = số ly bán có dùng nguyên liệu này
--   revenue    = doanh thu của các ly đó
--   recipe_qty = lượng nguyên liệu theo công thức cho các ly đó (=> định lượng trung bình / ly theo đúng tỉ lệ món bán)
create or replace function public.report_yield(p_from timestamptz, p_to timestamptz)
returns table (branch_id uuid, ingredient_id uuid, cups numeric, revenue numeric, recipe_qty numeric)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'Chỉ admin'; end if;
  return query
  select o.branch_id, r.ingredient_id, sum(oi.quantity)::numeric, sum(oi.quantity * oi.unit_price)::numeric,
         sum(oi.quantity * r.quantity)
    from public.orders o
    join public.order_items oi on oi.order_id = o.id
    join public.recipes r on r.menu_item_id = oi.menu_item_id
   where o.status = 'paid' and o.paid_at >= p_from and o.paid_at < p_to
   group by o.branch_id, r.ingredient_id;
end $$;

-- ---------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['app_settings','branches','profiles','categories','ingredients','ingredient_costs',
    'menu_items','recipes','branch_menu','inventory','orders','order_items','stock_movements','stock_counts',
    'supply_requests','supply_request_items','shipments','shipment_items','alerts','shift_closings','cash_transactions','profile_branches']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Ai đăng nhập cũng đọc được: cài đặt, danh mục, món, công thức, nguyên liệu (KHÔNG có giá vốn)
create policy settings_read on public.app_settings for select to authenticated using (true);
create policy settings_admin on public.app_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy categories_read on public.categories for select to authenticated using (true);
create policy categories_admin on public.categories for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy menu_read on public.menu_items for select to authenticated using (true);
create policy menu_admin on public.menu_items for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy recipes_read on public.recipes for select to authenticated using (true);
create policy recipes_admin on public.recipes for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ingredients_read on public.ingredients for select to authenticated using (true);
create policy ingredients_admin on public.ingredients for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy branch_menu_read on public.branch_menu for select to authenticated using (true);
create policy branch_menu_admin on public.branch_menu for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Chỉ admin
create policy costs_admin on public.ingredient_costs for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy alerts_admin on public.alerts for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cash_admin on public.cash_transactions for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- Nhân viên xem được món trong bill của chi nhánh mình, nhưng KHÔNG đọc được cột giá vốn (unit_cost)
create policy order_items_read on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and public.can_access_branch(o.branch_id)));

-- Chi nhánh: nhân viên chỉ thấy chi nhánh của mình
create policy branches_read on public.branches for select to authenticated using (public.can_access_branch(id));
create policy branches_admin on public.branches for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy profiles_admin on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy profile_branches_read on public.profile_branches for select to authenticated using (profile_id = auth.uid() or public.is_admin());
create policy profile_branches_admin on public.profile_branches for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy inventory_read on public.inventory for select to authenticated using (public.can_access_branch(branch_id));
create policy orders_read on public.orders for select to authenticated using (public.can_access_branch(branch_id));
create policy movements_read on public.stock_movements for select to authenticated using (public.can_access_branch(branch_id));
create policy counts_read on public.stock_counts for select to authenticated using (public.can_access_branch(branch_id));
create policy shifts_read on public.shift_closings for select to authenticated using (public.can_access_branch(branch_id));
create policy requests_read on public.supply_requests for select to authenticated using (public.can_access_branch(branch_id));
create policy request_items_read on public.supply_request_items for select to authenticated
  using (exists (select 1 from public.supply_requests r where r.id = request_id and public.can_access_branch(r.branch_id)));
create policy shipments_read on public.shipments for select to authenticated using (public.can_access_branch(branch_id));
create policy shipment_items_read on public.shipment_items for select to authenticated
  using (exists (select 1 from public.shipments s where s.id = shipment_id and public.can_access_branch(s.branch_id)));
-- Ghi vào các bảng trên chỉ qua các hàm nghiệp vụ ở mục 4 (không có policy insert/update cho client).

-- ---------------------------------------------------------------------
-- 7. QUYỀN TRUY CẬP
-- ---------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;
-- Ẩn cột giá vốn của từng món trong bill (chỉ đọc qua báo cáo dành cho admin)
revoke select on public.order_items from authenticated;
grant select (id, order_id, menu_item_id, name, unit_price, quantity) on public.order_items to authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.is_admin(), public.my_branch(), public.can_access_branch(uuid),
  public.open_bill(uuid), public.set_bill_item(uuid, uuid, int), public.pay_bill(uuid, text),
  public.request_bill_cancel(uuid, text), public.resolve_bill_cancel(uuid, boolean, text),
  public.create_supply_request(uuid, jsonb, text),
  public.ship_supply(uuid, jsonb, uuid, text),
  public.reject_supply_request(uuid, text),
  public.receive_shipment(uuid, jsonb, text),
  public.check_overdue_shipments(),
  public.submit_stock_count(uuid, jsonb, text),
  public.record_waste(uuid, uuid, numeric, text),
  public.shift_preview(uuid),
  public.close_shift(uuid, bigint, text),
  public.report_sales(timestamptz, timestamptz, text, uuid),
  public.report_top_items(timestamptz, timestamptz, uuid),
  public.report_hourly(timestamptz, timestamptz, uuid),
  public.report_cashflow(date, date, text),
  public.report_wastage(timestamptz, timestamptz),
  public.report_wastage_trend(timestamptz, timestamptz, text),
  public.report_yield(timestamptz, timestamptz)
to authenticated;

-- ---------------------------------------------------------------------
-- 8. REALTIME (thông báo tức thời lên trang quản trị)
-- ---------------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table public.alerts, public.supply_requests, public.shipments, public.orders;
exception when others then
  raise notice 'Bỏ qua realtime: %', sqlerrm;
end $$;

-- Cho phép dịch vụ Auth của Supabase chạy trigger tạo hồ sơ
do $$
begin
  grant execute on function public.handle_new_user() to supabase_auth_admin;
exception when others then null;
end $$;
