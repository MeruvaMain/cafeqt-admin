# cafeqt-admin – CafeQT Quản trị

Trang QUẢN TRỊ cho chủ chuỗi: tài chính, vận hành, duyệt phiếu, menu & công thức, nguyên liệu, hao hụt, chi nhánh & phân quyền.

Hệ thống CafeQT gồm **2 project dùng chung 1 database Supabase**:

| Project | Dành cho | Ghi chú |
|---|---|---|
| `cafeqt-pos` | Nhân viên chi nhánh | Vào thẳng, không cần mật khẩu (đăng nhập ẩn danh của Supabase) |
| `cafeqt-admin` | Chủ chuỗi | Cần tài khoản admin. Chứa thư mục `supabase/` (SQL tạo database) |

## Bảo mật
- Code không chứa mật khẩu hay khóa bí mật. Chỉ dùng **anon / publishable key** (được thiết kế để công khai).
- Quyền thật do **Row Level Security** trong database quyết định: nhân viên không xem được giá vốn, thu chi; chỉ admin vào được trang quản trị.
- **Không bao giờ** đưa `service_role key` hay file `.env.local` lên GitHub.

## Tạo database (làm 1 lần, cho cả 2 project)
Supabase → SQL Editor, chạy lần lượt: `supabase/01_schema.sql`, `02_seed.sql`, (tùy chọn) `03_demo_data.sql`, `04_cron.sql`.
Khi cập nhật phiên bản mới: chạy lại `01_schema.sql` nếu có thay đổi hàm SQL (xem ghi chú trong file).

## Chạy trên máy
```
copy .env.example .env.local    (rồi điền URL + key)
npm install
npm run dev
```

## Deploy (Vercel)
Add New Project → chọn repo này → Framework **Vite** → thêm 2 biến môi trường `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` → Deploy.

> Code được tạo tự động từ thư mục `demo` (bằng `tach-2-project.mjs`). Sửa ở `demo`, đừng sửa trực tiếp ở đây.
