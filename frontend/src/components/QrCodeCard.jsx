import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode } from 'lucide-react';

export default function QrCodeCard({ value, title = 'Scan to open' }) {
  const [dataUrl, setDataUrl] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    if (!value) {
      setDataUrl(null);
      setError('');
      return;
    }
    setDataUrl(null);
    setError('');
    QRCode.toDataURL(value, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#312e81', light: '#ffffff' },
    })
      .then((url) => {
        if (alive) setDataUrl(url);
      })
      .catch(() => {
        if (alive) setError('QR code could not be generated.');
      });
    return () => {
      alive = false;
    };
  }, [value]);

  if (!value) return null;

  return (
    <div className="flex flex-col items-center gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
        <QrCode className="w-3.5 h-3.5 text-indigo-600" /> {title}
      </div>
      {error ? (
        <p className="text-xs text-rose-500">{error}</p>
      ) : (
        <img
          src={dataUrl || undefined}
          alt={`QR code for ${value}`}
          width={180}
          height={180}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-2"
        />
      )}
      {dataUrl && (
        <p className="text-[10px] text-slate-400 text-center break-all max-w-[220px]">
          {value}
        </p>
      )}
    </div>
  );
}
