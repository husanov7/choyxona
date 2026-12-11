import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

/** Stolga qo'yiladigan QR: mijoz telefonida o'z hisobini ochadi */
export function QrCard({ token, room }: { token: string; room: string }) {
  const url = `${window.location.origin}/hisob/${token}`;
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(url, { width: 360, margin: 1 }).then(setSrc).catch(() => setSrc(null));
  }, [url]);
  return (
    <div className="col" style={{ alignItems: 'center', textAlign: 'center', gap: 8 }}>
      {src && <img src={src} alt={`${room} hisobi uchun QR kod`} width={180} height={180} />}
      <div className="small b">{room} — hisobingizni telefonda ko‘ring</div>
      <a className="small accent" href={url} target="_blank" rel="noreferrer" style={{ wordBreak: 'break-all' }}>
        {url}
      </a>
    </div>
  );
}
