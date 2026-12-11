export function descargarCsv(nombre: string, filas: (string | number | null | undefined)[][]) {
  const txt = filas
    .map((f) => f.map((v) => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(','))
    .join('\n');
  const blob = new Blob(['﻿' + txt], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(a.href);
}

export const fechaHoraLocal = (iso: string, tz: string) =>
  new Date(iso).toLocaleString('es-MX', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' });
export const horaLocal = (iso: string, tz: string) =>
  new Date(iso).toLocaleTimeString('es-MX', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
