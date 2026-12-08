-- =====================================================================
--  CafeQT – 03_demo_data.sql  (CHỈ DÙNG CHO PROJECT DEMO)
--  Sinh 90 ngày dữ liệu giả để xem biểu đồ: đơn hàng, thu chi, vốn đầu tư,
--  nhận hàng, hao hụt, phiếu order/giao và vài cảnh báo.
--  CN Phan Xích Long được cố ý làm "yếu": bán ít, hao hụt cao, để test cảnh báo.
-- =====================================================================

-- 1. Đơn hàng
create temp table _b as
select id, name, row_number() over (order by opened_on) as rn from public.branches;

insert into public.orders (branch_id, payment_method, total, status, created_at)
select b.id,
       case when random() < 0.6 then 'cash' else 'transfer' end,
       0, 'paid',
       ((d::date + time '06:30') + random() * interval '15 hours') at time zone 'Asia/Ho_Chi_Minh'
  from _b b
 cross join generate_series(current_date - 90, current_date - 1, interval '1 day') d
 cross join lateral generate_series(1,
       (case b.rn when 1 then 80 when 2 then 58 else 30 end)
       + (random() * 20)::int
       + case when extract(isodow from d) in (6, 7) then 15 else 0 end
       + case when b.rn = 2 then ((d::date - (current_date - 90)) / 6) else 0 end  -- CN 2 tăng trưởng
     ) g;

create temp table _mc as
select m.id, m.name, m.price,
       coalesce((select sum(r.quantity * c.cost_per_unit) from public.recipes r
                  join public.ingredient_costs c using (ingredient_id) where r.menu_item_id = m.id), 0) as cost,
       row_number() over (order by m.created_at, m.name) as idx,
       count(*) over () as n
  from public.menu_items m;

-- món thứ nhất của mỗi đơn (cà phê sữa / bạc xỉu được ưu tiên)
insert into public.order_items (order_id, menu_item_id, name, unit_price, quantity, unit_cost)
select o.id, m.id, m.name, m.price, case when random() < 0.15 then 2 else 1 end, m.cost
  from public.orders o
  cross join lateral (
    select * from _mc
     where o.id is not null
     order by -ln(1 - random()) / (case _mc.name when 'Cà phê sữa đá' then 3.0 when 'Bạc xỉu' then 2.0 when 'Cà phê đen đá' then 2.0 else 1.0 end)
     limit 1) m;

-- 30% đơn có thêm món thứ hai
insert into public.order_items (order_id, menu_item_id, name, unit_price, quantity, unit_cost)
select o.id, m.id, m.name, m.price, 1, m.cost
  from public.orders o
  cross join lateral (
    select * from _mc where o.id is not null order by random() limit 1) m
 where random() < 0.3
on conflict (order_id, menu_item_id) do update set quantity = public.order_items.quantity + 1;

update public.orders o set total = s.t
  from (select order_id, sum(unit_price * quantity) t from public.order_items group by order_id) s
 where s.order_id = o.id;

-- số bill trong ngày + thời điểm thanh toán
update public.orders o set bill_no = s.n, paid_at = o.created_at
  from (select id, row_number() over (partition by branch_id, (created_at at time zone 'Asia/Ho_Chi_Minh')::date order by created_at) n
          from public.orders) s
 where s.id = o.id;

-- 2. Lịch sử kho: bán (theo định lượng, gộp theo ngày)
insert into public.stock_movements (branch_id, ingredient_id, change, type, note, created_at, created_by)
select o.branch_id, r.ingredient_id, -sum(r.quantity * oi.quantity), 'sale', 'Bán hàng (demo)',
       date_trunc('day', o.created_at) + interval '16 hours', null
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  join public.recipes r on r.menu_item_id = oi.menu_item_id
 group by o.branch_id, r.ingredient_id, date_trunc('day', o.created_at);

-- 3. Hao hụt hàng tuần (kiểm kê). CN 3 hao hụt ~11%, CN 2 ~3.5%, CN 1 ~2%
create temp table _w as
select m.branch_id, m.ingredient_id, date_trunc('week', m.created_at) as wk, -sum(m.change) as theo
  from public.stock_movements m where m.type = 'sale'
 group by 1, 2, 3;

insert into public.stock_movements (branch_id, ingredient_id, change, type, note, created_at, created_by)
select w.branch_id, w.ingredient_id,
       -round(w.theo * (case b.rn when 3 then 0.11 when 2 then 0.035 else 0.02 end) * (0.5 + random())),
       'count', 'Kiểm kê (demo)', w.wk + interval '6 days 20 hours', null
  from _w w join _b b on b.id = w.branch_id
 where w.wk + interval '6 days 20 hours' < now() and w.ingredient_id not in (select id from public.ingredients where unit = 'cái');

-- 4. Nhận hàng hàng tuần (đủ bù lượng dùng)
insert into public.stock_movements (branch_id, ingredient_id, change, type, note, created_at, created_by)
select w.branch_id, w.ingredient_id, ceil(w.theo * 1.08 / i.pack_size) * i.pack_size, 'receive', 'Nhận hàng (demo)',
       w.wk + interval '8 hours', null
  from _w w join public.ingredients i on i.id = w.ingredient_id;

-- Tồn hiện tại: CN 3 cố ý thiếu Sữa đặc
update public.inventory inv set quantity =
  case when b.rn = 3 and i.name = 'Sữa đặc' then 600 else i.pack_size * (3 + floor(random() * 4)) end
  from _b b, public.ingredients i
 where inv.branch_id = b.id and inv.ingredient_id = i.id;

-- 5. Vốn đầu tư & thu chi
insert into public.cash_transactions (branch_id, kind, category, amount, occurred_on, note, created_by)
select b.id, 'investment', 'Setup ban đầu',
       case b.rn when 1 then 450000000 when 2 then 380000000 else 520000000 end,
       br.opened_on, 'Sửa mặt bằng, máy móc, nội thất', null
  from _b b join public.branches br on br.id = b.id;

insert into public.cash_transactions (branch_id, kind, category, amount, occurred_on, note, created_by)
select b.id, 'expense', x.cat, x.amt, (date_trunc('month', m) + interval '4 days')::date, 'Demo', null
  from _b b
 cross join generate_series(date_trunc('month', current_date - 90), date_trunc('month', current_date), interval '1 month') m
 cross join lateral (values
   ('Mặt bằng',   case b.rn when 1 then 20000000 when 2 then 16000000 else 25000000 end),
   ('Lương',      case b.rn when 1 then 30000000 when 2 then 24000000 else 20000000 end),
   ('Điện nước',  case b.rn when 1 then  5500000 when 2 then  4200000 else  3600000 end)
 ) x(cat, amt)
 where (date_trunc('month', m) + interval '4 days')::date between current_date - 90 and current_date;

-- Nguyên liệu: chi theo giá vốn thực tế của tháng (+ hao hụt)
insert into public.cash_transactions (branch_id, kind, category, amount, occurred_on, note, created_by)
select o.branch_id, 'expense', 'Nguyên liệu',
       round(sum(oi.quantity * oi.unit_cost) * case b.rn when 3 then 1.12 else 1.04 end),
       (date_trunc('month', o.created_at) + interval '27 days')::date, 'Demo', null
  from public.orders o join public.order_items oi on oi.order_id = o.id join _b b on b.id = o.branch_id
 where (date_trunc('month', o.created_at) + interval '27 days')::date <= current_date
 group by o.branch_id, b.rn, date_trunc('month', o.created_at);

insert into public.cash_transactions (branch_id, kind, category, amount, occurred_on, note, created_by)
select null, 'expense', 'Marketing', 8000000, (date_trunc('month', m) + interval '9 days')::date, 'Chạy quảng cáo chung', null
  from generate_series(date_trunc('month', current_date - 90), date_trunc('month', current_date), interval '1 month') m
 where (date_trunc('month', m) + interval '9 days')::date between current_date - 90 and current_date;

insert into public.cash_transactions (branch_id, kind, category, amount, occurred_on, note, created_by)
select (select id from _b where rn = 1), 'income', 'Thanh lý', 3500000, current_date - 20, 'Bán máy xay cũ', null;

-- 6. Phiếu order & giao hàng
do $$
declare
  b1 uuid := (select id from _b where rn = 1);
  b2 uuid := (select id from _b where rn = 2);
  b3 uuid := (select id from _b where rn = 3);
  v_req uuid; v_ship uuid;
begin
  -- (a) CN 1: đã giao & nhận đủ
  insert into public.supply_requests (branch_id, status, note, created_by, created_at)
  values (b1, 'received', 'Order tuần', null, now() - interval '6 days') returning id into v_req;
  insert into public.supply_request_items (request_id, ingredient_id, quantity)
  select v_req, id, pack_size * 3 from public.ingredients where name in ('Cà phê bột', 'Sữa đặc');
  insert into public.shipments (request_id, branch_id, status, shipped_by, shipped_at, received_at)
  values (v_req, b1, 'received', null, now() - interval '5 days', now() - interval '5 days' + interval '3 hours') returning id into v_ship;
  insert into public.shipment_items (shipment_id, ingredient_id, quantity_sent, quantity_received)
  select v_ship, ingredient_id, quantity, quantity from public.supply_request_items where request_id = v_req;

  -- (b) CN 2: nhận thiếu 1 lon sữa đặc -> cảnh báo lệch
  insert into public.supply_requests (branch_id, status, note, created_by, created_at)
  values (b2, 'received_discrepancy', null, null, now() - interval '4 days') returning id into v_req;
  insert into public.supply_request_items (request_id, ingredient_id, quantity)
  select v_req, id, pack_size * 4 from public.ingredients where name in ('Sữa đặc', 'Sữa tươi');
  insert into public.shipments (request_id, branch_id, status, shipped_by, shipped_at, received_at, receive_note)
  values (v_req, b2, 'received_discrepancy', null, now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 'Thiếu 1 lon')
  returning id into v_ship;
  insert into public.shipment_items (shipment_id, ingredient_id, quantity_sent, quantity_received)
  select v_ship, i.id, i.pack_size * 4, case when i.name = 'Sữa đặc' then i.pack_size * 3 else i.pack_size * 4 end
    from public.ingredients i where i.name in ('Sữa đặc', 'Sữa tươi');
  perform public._raise_alert(b2, 'receive_mismatch', 'critical', 'Lệch số nhận hàng – CN Lê Lợi',
    'Sữa đặc: gửi 4000, nhận 3000 ml. Ghi chú: Thiếu 1 lon', v_ship, false);

  -- (c) CN 3: đã giao 3 ngày trước, CHƯA bấm nhận -> sẽ cảnh báo quá 48h
  insert into public.shipments (branch_id, status, note, shipped_by, shipped_at)
  values (b3, 'shipped', 'Giao bổ sung', null, now() - interval '3 days') returning id into v_ship;
  insert into public.shipment_items (shipment_id, ingredient_id, quantity_sent)
  select v_ship, id, pack_size * 2 from public.ingredients where name in ('Cà phê bột', 'Đá viên', 'Ly nhựa');

  -- (d) CN 2: vừa gửi phiếu yêu cầu, đang chờ duyệt
  insert into public.supply_requests (branch_id, note, created_by, created_at)
  values (b2, 'Cuối tuần đông khách, cần thêm', null, now() - interval '2 hours') returning id into v_req;
  insert into public.supply_request_items (request_id, ingredient_id, quantity)
  select v_req, id, pack_size * 5 from public.ingredients where name in ('Cà phê bột', 'Sữa đặc', 'Ly nhựa');
  perform public._raise_alert(b2, 'supply_request', 'info', 'Yêu cầu nguyên liệu mới – CN Lê Lợi',
    '3 mặt hàng. Ghi chú: Cuối tuần đông khách, cần thêm', v_req, false);

  -- (f) CN 2: nhân viên xin hủy 1 bill đã thanh toán hôm qua
  update public.orders set cancel_status = 'requested', cancel_reason = 'Khách đổi ý, đã hoàn tiền', cancel_requested_at = now() - interval '30 minutes'
   where id = (select id from public.orders where branch_id = b2 and status = 'paid' order by created_at desc limit 1)
  returning id into v_req;
  perform public._raise_alert(b2, 'bill_cancel', 'critical',
    format('Yêu cầu hủy bill #%s – CN Lê Lợi', (select bill_no from public.orders where id = v_req)),
    format('Bill ĐÃ THANH TOÁN · %s đ · Lý do: Khách đổi ý, đã hoàn tiền', (select to_char(total, 'FM999G999G999') from public.orders where id = v_req)),
    v_req, false);

  -- (e) Cảnh báo hao hụt & sắp hết ở CN 3
  perform public._raise_alert(b3, 'recipe_variance', 'critical', 'Hao hụt vượt định mức: Sữa đặc – CN Phan Xích Long',
    'Theo định lượng dùng 5200 ml, thực tế dùng 5850 ml → hao hụt 12.5% (cho phép 5%).', null, false);
  perform public._raise_alert(b3, 'low_stock', 'warning', 'Sắp hết: Sữa đặc – CN Phan Xích Long',
    'Còn 600 ml (mức tối thiểu 2000 ml).', (select id from public.ingredients where name = 'Sữa đặc'), true);
end $$;

-- 7. Quét phiếu quá hạn ngay
select public.check_overdue_shipments();

drop table _b, _mc, _w;
