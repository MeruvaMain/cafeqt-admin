import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Project cafeqt-admin: chỉ có trang Quản trị, chạy ở gốc "/".
// Dùng chung database Supabase với project github-pos (trang bán hàng).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // GitHub Pages: trang nằm ở https://<tài-khoản>.github.io/cafeqt-admin/
  base: '/cafeqt-admin/',
  define: { __CAFEQT_APP__: JSON.stringify('admin') },
  server: { port: 5175 },
  build: { chunkSizeWarningLimit: 1200 },
})
