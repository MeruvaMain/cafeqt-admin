-- =====================================================================
--  CafeQT – 02_seed.sql : dữ liệu nền (chi nhánh, nguyên liệu, menu, công thức, tồn kho ban đầu)
--  Sửa lại tên chi nhánh / món / giá cho đúng thực tế của bạn.
-- =====================================================================

insert into public.branches (name, street, address, opened_on) values
  ('CN Nguyễn Trãi',    'Nguyễn Trãi',    '120 Nguyễn Trãi, Q.1, TP.HCM',     '2024-03-01'),
  ('CN Lê Lợi',         'Lê Lợi',         '45 Lê Lợi, Q.1, TP.HCM',           '2024-09-15'),
  ('CN Phan Xích Long', 'Phan Xích Long', '210 Phan Xích Long, Phú Nhuận',    '2026-06-01');

insert into public.categories (name, sort) values ('Cà phê', 1), ('Trà', 2), ('Đồ uống khác', 3);

-- name, unit, pack_name, pack_size, min_stock, giá 1 pack (đồng)
with src(name, unit, pack_name, pack_size, min_stock, pack_price) as (values
  ('Cà phê bột',  'g',   'túi',  1000,  1500,  250000),
  ('Sữa đặc',     'ml',  'lon',  1000,  2000,   60000),
  ('Sữa tươi',    'ml',  'hộp',  1000,  2000,   35000),
  ('Đá viên',     'g',   'bao', 10000, 15000,   12000),
  ('Đường nước',  'ml',  'chai', 1000,  1000,   30000),
  ('Trà đen',     'g',   'gói',   500,   300,  150000),
  ('Đào ngâm',    'g',   'lon',   820,   820,   80000),
  ('Bột cacao',   'g',   'túi',   500,   300,  150000),
  ('Kem béo',     'ml',  'hộp',  1000,  1000,   80000),
  ('Ly nhựa',     'cái', 'lốc',    50,   100,   40000)
), ins as (
  insert into public.ingredients (name, unit, pack_name, pack_size, min_stock)
  select name, unit, pack_name, pack_size, min_stock from src
  returning id, name, pack_size
)
insert into public.ingredient_costs (ingredient_id, cost_per_unit)
select ins.id, src.pack_price::numeric / src.pack_size from ins join src using (name);

with src(name, cat, price, is_new, descr) as (values
  ('Cà phê đen đá',  'Cà phê', 25000, false, 'Cà phê phin truyền thống'),
  ('Cà phê sữa đá',  'Cà phê', 29000, false, 'Cà phê phin + sữa đặc'),
  ('Bạc xỉu',        'Cà phê', 32000, false, 'Nhiều sữa, ít cà phê'),
  ('Cà phê muối',    'Cà phê', 35000, true,  'Món mới – kem muối béo mặn'),
  ('Trà đào',        'Trà',    35000, false, 'Trà đen + đào ngâm'),
  ('Trà sữa',        'Trà',    32000, false, 'Trà đen + sữa + kem béo'),
  ('Cacao sữa',      'Đồ uống khác', 35000, false, 'Cacao + sữa tươi')
)
insert into public.menu_items (name, category_id, price, is_new, description)
select s.name, c.id, s.price, s.is_new, s.descr from src s join public.categories c on c.name = s.cat;

-- Công thức: món, nguyên liệu, lượng / 1 ly (đơn vị gốc)
with src(item, ing, qty) as (values
  ('Cà phê đen đá','Cà phê bột',20), ('Cà phê đen đá','Đường nước',15), ('Cà phê đen đá','Đá viên',150), ('Cà phê đen đá','Ly nhựa',1),
  ('Cà phê sữa đá','Cà phê bột',20), ('Cà phê sữa đá','Sữa đặc',30),    ('Cà phê sữa đá','Đá viên',150), ('Cà phê sữa đá','Ly nhựa',1),
  ('Bạc xỉu','Cà phê bột',10), ('Bạc xỉu','Sữa đặc',25), ('Bạc xỉu','Sữa tươi',60), ('Bạc xỉu','Đá viên',150), ('Bạc xỉu','Ly nhựa',1),
  ('Cà phê muối','Cà phê bột',20), ('Cà phê muối','Sữa đặc',20), ('Cà phê muối','Kem béo',40), ('Cà phê muối','Đá viên',150), ('Cà phê muối','Ly nhựa',1),
  ('Trà đào','Trà đen',8), ('Trà đào','Đào ngâm',50), ('Trà đào','Đường nước',25), ('Trà đào','Đá viên',180), ('Trà đào','Ly nhựa',1),
  ('Trà sữa','Trà đen',8), ('Trà sữa','Sữa đặc',30), ('Trà sữa','Kem béo',20), ('Trà sữa','Đá viên',150), ('Trà sữa','Ly nhựa',1),
  ('Cacao sữa','Bột cacao',20), ('Cacao sữa','Sữa đặc',25), ('Cacao sữa','Sữa tươi',80), ('Cacao sữa','Đá viên',150), ('Cacao sữa','Ly nhựa',1)
)
insert into public.recipes (menu_item_id, ingredient_id, quantity)
select m.id, i.id, s.qty from src s
  join public.menu_items m on m.name = s.item
  join public.ingredients i on i.name = s.ing;

-- Tồn kho ban đầu: mỗi chi nhánh 5 pack mỗi loại
insert into public.inventory (branch_id, ingredient_id, quantity)
select b.id, i.id, i.pack_size * 5 from public.branches b cross join public.ingredients i;
