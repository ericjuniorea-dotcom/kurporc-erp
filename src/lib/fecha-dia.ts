// Fechas «de calendario» (el día de un servicio, un parto, un vencimiento…) se guardan como día sin hora: "2026-12-09",
// o a la medianoche UTC "2026-12-09T00:00:00Z". El navegador las toma como medianoche de Londres y, en Paraguay
// (UTC−3), mostraba el día anterior (el 08/12 a las 21 hs). Esta función devuelve ese mismo día al mediodía en la hora
// del celular o la computadora, así se muestra siempre el día que se cargó. Una hora real (12:00Z, 14:05Z…) no cambia.
export function diaCalendario(v: string | number | Date | null | undefined): Date {
  if (v === null || v === undefined || v === "") return new Date(NaN);
  if (typeof v === "string") {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T00:00(?::00(?:\.0+)?)?(?:Z|[+-]00:?00)?)?$/.exec(v.trim());
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  }
  const d = v instanceof Date ? v : new Date(v);
  if (!isNaN(d.getTime()) && d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0)
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12);
  return d;
}
