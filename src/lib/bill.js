// Màu / nhãn trạng thái bill – dùng chung cho trang bán hàng và quản trị
//   Bill trắng  : đã tạo nhưng chưa có món (thoát ra vẫn được lưu)
//   Bill vàng   : đã bấm món nhưng chưa thanh toán (thoát ra vẫn được lưu, quay lại thanh toán sau)
//   Bill xanh   : đã thanh toán
export function billKind(b) {
  if (b.status === 'cancelled') return { key: 'cancelled', label: 'Đã hủy', card: 'bg-rose-50 border-rose-200', pill: 'bg-rose-100 text-rose-700' }
  if (b.cancel_status === 'requested') return { key: 'cancelreq', label: 'Chờ duyệt hủy', card: 'bg-orange-50 border-orange-200', pill: 'bg-orange-100 text-orange-700' }
  if (b.status === 'paid') return { key: 'paid', label: 'Đã thanh toán', card: 'bg-emerald-50 border-emerald-200', pill: 'bg-emerald-100 text-emerald-700' }
  if (b.order_items?.length) return { key: 'pending', label: 'Chưa thanh toán', card: 'bg-amber-50 border-amber-300', pill: 'bg-amber-200 text-amber-900' }
  return { key: 'empty', label: 'Bill trắng', card: 'bg-white border-stone-200', pill: 'bg-stone-100 text-stone-600' }
}

export const billTime = (s) => new Date(s).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
