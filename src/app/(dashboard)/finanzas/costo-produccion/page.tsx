// Finanzas · Costo de producción: cuánto cuesta mantener una matriz por año y cuánto cuesta cada lechón al venderlo,
// con el precio mínimo (solo costo, y costo + cuotas) y el costo de cada lote que hay hoy.
import Link from "next/link";
import { paginaFinanzas } from "@/lib/finanzas/pagina";
import { nombreMes } from "@/lib/finanzas/calculos";
import { costoProduccion } from "@/lib/finanzas/costeo/costo-lechon";
import { AyudaIndicador, ComoSeCalcula } from "@/components/indicadores/ayuda";
import { formatear, indicador, type ClaveIndicador } from "@/lib/indicadores/catalogo";

export const metadata = { title: "Costo de producción · Finanzas · KurPorc" };
const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };
const gs = (v: number | null) => (v === null ? "—" : `${v < 0 ? "−" : ""}₲ ${Math.abs(Math.round(v)).toLocaleString("es-PY")}`);
const KPIS: ClaveIndicador[] = ["costo_matriz_anio", "destetados_cerda_plantel", "costo_lechon_destetado", "costo_dia_iniciacion", "costo_lechon_venta", "costo_lechon_con_intereses", "precio_minimo_cuotas", "margen_lechon", "cobertura_deuda"];
const PERIODOS = [[3, "Últimos 3 meses"], [6, "Últimos 6 meses"], [12, "Últimos 12 meses"]] as const;

export default async function CostoProduccionPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { org } = await paginaFinanzas("finanzas.costos.ver");
  const n = Number((await searchParams).meses);
  const meses = n === 3 || n === 12 ? n : 6;
  const c = await costoProduccion(org, meses);
  const b = c.bases;
  const nota: Record<string, string> = {
    costo_matriz_anio: `${b.cerdasProm.toLocaleString("es-PY", { maximumFractionDigits: 1 })} cerdas promedio`,
    costo_lechon_destetado: `${b.destetados.toLocaleString("es-PY")} destetados en el período`,
    costo_dia_iniciacion: `${b.lechonesDia.toLocaleString("es-PY")} lechones-día`,
    costo_lechon_venta: `a ${b.diasVenta} días en Iniciación (tu promedio al vender)`,
    precio_minimo_cuotas: b.cuotaPorLechon !== null ? `+ ${gs(b.cuotaPorLechon)} de cuotas completas por lechón` : "sin préstamos",
    costo_lechon_con_intereses: b.interesPorLechon !== null ? `+ ${gs(b.interesPorLechon)} de intereses por lechón` : "sin préstamos",
    cobertura_deuda: "meta 1,2 o más (lo que piden los bancos)",
    destetados_cerda_plantel: "las mejores granjas: 27 a 30 o más",
    margen_lechon: b.precioPromedio !== null ? `vendiste a ${gs(b.precioPromedio)} promedio (${b.vendidos} lechones)` : "sin ventas en el período",
  };
  const precio = b.precioPromedio;
  return (
    <>
      <div>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 500, color: "var(--text-primary)" }}>Costo de producción</h2>
        <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>
          Cuánto te cuesta una matriz por año y cada lechón, para saber a cuánto vender. Período: {nombreMes(c.desde)} a {nombreMes(c.hasta)}.
        </p>
      </div>
      <div className="kp-no-imprimir" style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {PERIODOS.map(([m, t]) => (
          <Link key={m} href={`/finanzas/costo-produccion?meses=${m}`} className="btn" style={{ height: 28, fontSize: 11.5, borderColor: m === meses ? "var(--accent)" : undefined }}>{t}</Link>
        ))}
      </div>
      {c.mesesIncompletos.length > 0 && (
        <div className="kp-alert kp-alert-warning" style={{ fontSize: 12.5 }}>
          {c.mesesIncompletos.map(m => nombreMes(m)).join(", ")} no {c.mesesIncompletos.length === 1 ? "tiene" : "tienen"} sueldos cargados: el costo real es mayor que el que se ve.
          Cargalos en <Link href="/finanzas/gastos-fijos" style={{ color: "inherit", fontWeight: 500 }}>Gastos fijos</Link> o en Movimientos.
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
        {KPIS.map(k => {
          const v = c.indicadores[k as keyof typeof c.indicadores];
          const destacado = k === "costo_lechon_venta" || k === "costo_lechon_con_intereses" || k === "precio_minimo_cuotas";
          return (
            <div key={k} style={{ ...tarjeta, padding: "12px 14px", borderColor: destacado ? "var(--accent)" : undefined }}>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}><AyudaIndicador clave={k}>{indicador(k).nombre}</AyudaIndicador></div>
              <div style={{ fontSize: 20, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: k === "margen_lechon" && v !== null ? (v >= 0 ? "var(--success-text)" : "var(--danger-text)") : k === "cobertura_deuda" && v !== null ? (v >= 1.2 ? "var(--success-text)" : v >= 1 ? "var(--warning-text)" : "var(--danger-text)") : "var(--text-primary)" }}>
                {formatear(v, indicador(k))}
              </div>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{nota[k]}</div>
            </div>
          );
        })}
      </div>

      {precio !== null && c.indicadores.precio_minimo_cuotas !== null && (
        <div style={{ ...tarjeta, padding: "12px 14px", fontSize: 13, color: "var(--text-secondary)" }}>
          {precio >= c.indicadores.precio_minimo_cuotas
            ? <>Vendés a {gs(precio)} por lechón: cubrís el costo <strong>y</strong> las cuotas.</>
            : precio >= (c.indicadores.costo_lechon_venta ?? 0)
              ? <>Vendés a {gs(precio)} por lechón: cubrís el costo pero <strong>no las cuotas</strong>. Para pagarlas sin meter plata de afuera hace falta vender a {gs(c.indicadores.precio_minimo_cuotas)}, vender más lechones por mes o bajar el costo.</>
              : <>Vendés a {gs(precio)} por lechón: <strong>por debajo del costo</strong>. Cada lechón vendido pierde {gs((c.indicadores.costo_lechon_venta ?? 0) - precio)}.</>}
        </div>
      )}

      <section style={{ ...tarjeta, padding: 14, fontSize: 12.5, color: "var(--text-secondary)", display: "flex", flexDirection: "column", gap: 4 }}>
        <h3 style={{ margin: 0, fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>Las tres capas del costo del lechón</h3>
        <span>1. <strong>Costo operativo</strong> {gs(c.indicadores.costo_lechon_venta)}: lo que cuesta producirlo (alimento, sanidad, personal, luz…). Por debajo de este precio cada venta pierde.</span>
        <span>2. <strong>Con intereses</strong> {gs(c.indicadores.costo_lechon_con_intereses)}: más lo que cuesta estar financiado (solo el interés de las cuotas). Es el costo contable antes de la depreciación, que suma el contador.</span>
        <span>3. <strong>Precio de caja</strong> {gs(c.indicadores.precio_minimo_cuotas)}: más las cuotas completas. El capital no es costo, pero sale de la caja: por encima de este precio la granja paga todo sin meter plata de afuera.</span>
      </section>

      <section style={{ ...tarjeta, overflowX: "auto" }}>
        <h3 style={{ margin: 0, padding: "12px 14px 2px", fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>Tus lotes hoy: lo que ya costó cada lechón</h3>
        <p style={{ margin: 0, padding: "0 14px 6px", fontSize: 11.5, color: "var(--text-muted)" }}>Costo del destete + los días que lleva en Iniciación. Por debajo del precio mínimo perdés plata.</p>
        <table className="kp-table" style={{ minWidth: 640 }}>
          <thead><tr><th>Lote</th><th style={{ textAlign: "right" }}>Lechones</th><th style={{ textAlign: "right" }}>Días alojado</th><th style={{ textAlign: "right" }}>Costo por lechón</th><th style={{ textAlign: "right" }}>Costo del lote</th><th style={{ textAlign: "right" }}>Precio de caja (con cuotas)</th></tr></thead>
          <tbody>
            {c.lotesHoy.map(l => (
              <tr key={l.id}>
                <td>{l.codigo}</td>
                <td style={{ textAlign: "right" }}>{l.lechones.toLocaleString("es-PY")}</td>
                <td style={{ textAlign: "right" }}>{l.dias}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 500 }}>{gs(l.costoLechon)}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{gs(l.costoTotal)}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{gs(l.minimoCuotas)}</td>
              </tr>
            ))}
            {c.lotesHoy.length === 0 && <tr><td colSpan={6} style={{ padding: 16, textAlign: "center", color: "var(--text-muted)" }}>No hay lechones en Iniciación.</td></tr>}
          </tbody>
        </table>
      </section>

      <section style={{ ...tarjeta, overflowX: "auto" }}>
        <h3 style={{ margin: 0, padding: "12px 14px 2px", fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>¿Cuánto cuesta el lechón según cuándo lo vendés?</h3>
        <p style={{ margin: 0, padding: "0 14px 6px", fontSize: 11.5, color: "var(--text-muted)" }}>Cada día más en Iniciación suma {gs(c.indicadores.costo_dia_iniciacion)} por lechón.</p>
        <table className="kp-table" style={{ minWidth: 480 }}>
          <thead><tr><th>Días en Iniciación</th><th style={{ textAlign: "right" }}>Costo operativo</th><th style={{ textAlign: "right" }}>Con intereses</th><th style={{ textAlign: "right" }}>Precio de caja (con cuotas)</th>{precio !== null && <th style={{ textAlign: "right" }}>Margen al precio promedio</th>}</tr></thead>
          <tbody>
            {c.porDias.map(f => (
              <tr key={f.dias}>
                <td>{f.dias === 0 ? "Al destete" : `${f.dias} días`}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{gs(f.costo)}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{gs(f.conIntereses)}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{gs(f.conCuotas)}</td>
                {precio !== null && <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: f.costo !== null && precio - f.costo < 0 ? "var(--danger-text)" : undefined }}>{gs(f.costo !== null ? precio - f.costo : null)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section style={{ ...tarjeta, padding: 14 }}>
        <ComoSeCalcula claves={KPIS} />
        <p style={{ margin: "8px 0 0", fontSize: 11.5, color: "var(--text-muted)" }}>
          El costo sale de Costos por etapa: lo cargado en el libro, los gastos compartidos repartidos y los insumos que salieron del inventario, con la parte de mantenimiento, veterinaria y estructura de cada etapa.
          El período empieza en el primer destete (los meses de arranque sin lechones no se cargan al lechón de hoy). Las inversiones no entran (la depreciación la ve el contador).
        </p>
      </section>
    </>
  );
}
