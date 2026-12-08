/* global __CAFEQT_APP__ */
// Đang chạy trang nào: 'pos' (bán hàng) hay 'admin' (quản trị).
// - Bản tách 2 project (github-pos / github-admin): vite.config.js khai báo __CAFEQT_APP__, mỗi project ở gốc "/".
// - Bản demo (1 project 2 trang /pos/ và /admin/): đoán theo đường dẫn.
export const SPLIT = typeof __CAFEQT_APP__ !== 'undefined'
export const APP = SPLIT ? __CAFEQT_APP__ : (location.pathname.startsWith('/pos') ? 'pos' : 'admin')

// Đường dẫn gốc của trang (GitHub Pages chạy ở /cafeqt-pos/ ... nên không dùng "/" cứng)
export const BASE = import.meta.env.BASE_URL
export const ICON = BASE + 'icon.svg'

// Đăng nhập bằng tên ngắn (VD "admin1"): tự đổi thành email nội bộ admin1@cafeqt.local.
// Mật khẩu KHÔNG nằm trong code – Supabase Auth giữ (đã mã hóa) trong database.
export const LOGIN_DOMAIN = 'cafeqt.local'
export const toLoginEmail = (name) => { const s = name.trim().toLowerCase(); return s.includes('@') ? s : `${s}@${LOGIN_DOMAIN}` }
