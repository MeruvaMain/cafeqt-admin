import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { BASE, SPLIT } from '../lib/app'

// Link bill cho khách: trang bán hàng + ?bill=<mã ngẫu nhiên của bill>. Trang này KHÔNG đăng nhập, chỉ xem đúng bill đó.
export const receiptUrl = (token) => `${location.origin}${BASE}${SPLIT ? '' : 'pos/'}?bill=${token}`

// Mã QR vẽ ngay trên máy (không gửi dữ liệu ra dịch vụ bên ngoài)
export function QrCode({ text, size = 240, className = '' }) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    let alive = true
    QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#2b1d16', light: '#ffffff' } })
      .then((s) => alive && setSvg(s))
    return () => { alive = false }
  }, [text])
  return <div role="img" aria-label="Mã QR" className={`[&>svg]:w-full [&>svg]:h-full ${className}`} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />
}
