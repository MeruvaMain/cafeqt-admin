/* global __CAFEQT_APP__ */
// Đang chạy trang nào: 'pos' (bán hàng) hay 'admin' (quản trị).
// - Bản tách 2 project (github-pos / github-admin): vite.config.js khai báo __CAFEQT_APP__, mỗi project ở gốc "/".
// - Bản demo (1 project 2 trang /pos/ và /admin/): đoán theo đường dẫn.
export const SPLIT = typeof __CAFEQT_APP__ !== 'undefined'
export const APP = SPLIT ? __CAFEQT_APP__ : (location.pathname.startsWith('/pos') ? 'pos' : 'admin')
