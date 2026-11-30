// Tablero de Finanzas: lo que cuesta una matriz por año y un lechón, y a cuánto vender. Se carga aparte (Suspense)
// para que el tablero no espere este cálculo.
import Link from "next/link";
import { costoProduccion } from "@/lib/finanzas/costeo/costo-lechon";

const gs = (v: number | null) => (v === null ? "—" : `${v < 0 ? "−" : ""}₲ ${Math.abs(Math.round(v)).toLocaleString("es-PY")}`);
const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };

export async function ResumenCosto({ org }: { org: string }) {
  const c = await costoProduccion(org, 6);
  const i = c.indicadores, precio = c.bases.precioPromedio;
  const estado = precio === null || i.precio_minimo_cuotas === null ? null
    : precio >= i.precio_minimo_cuotas ? { t: "Vendés cubriendo costo y cuotas", color: "var(--success-text)" }
    : precio >= (i.costo_lechon_venta ?? 0) ? { t: "Vendés cubriendo el costo, no las cuotas", color: "var(--warning-text)" }
    : { t: "Vendés por debajo del costo", color: "var(--danger-text)" };
  return (
    <section style={{ ...tarjeta, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "baseline" }}>
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 500, color: "var(--text-primary)" }}>Lo que te cuesta producir</h3>
        <Link href="/finanzas/costo-produccion" style={{ fontSize: 12.5, color: "var(--accent-text)" }}>Ver el detalle y cada lote →</Link>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        {([["Una matriz por año", i.costo_matriz_anio], ["Lechón destetado", i.costo_lechon_destetado], [`Lechón a la venta (${c.bases.diasVenta} días)`, i.costo_lechon_venta],
          ["Precio mínimo con cuotas", i.precio_minimo_cuotas], ["Vendiste a (promedio)", precio]] as const).map(([t, v]) => (
          <div key={t}>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t}</div>
            <div style={{ fontSize: 17, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: "var(--text-primary)" }}>{gs(v)}</div>
          </div>
        ))}
      </div>
      {estado && <div style={{ fontSize: 12.5, fontWeight: 500, color: estado.color }}>{estado.t}{c.mesesIncompletos.length ? " · faltan sueldos de algunos meses: el costo real es mayor" : ""}</div>}
    </section>
  );
}
