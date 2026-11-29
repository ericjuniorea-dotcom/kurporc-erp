import prisma from "@/lib/db/prisma";
import { paginaFinanzas } from "@/lib/finanzas/pagina";
import { gs } from "@/lib/finanzas/calculos";

export const metadata = { title: "Inversiones · Finanzas · KurPorc" };
const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };

export default async function InversionesPage() {
  const { org, corte } = await paginaFinanzas("finanzas.inversiones.ver");
  const [movs, params, matricesHoy, unidades] = await Promise.all([
    prisma.movimiento.findMany({
      where: { organizacionId: org, tipo: "INVERSION", estado: { not: "ANULADO" } }, orderBy: { fecha: "asc" },
      select: { id: true, fecha: true, concepto: true, subcategoria: true, montoGs: true, cantidad: true, unidadId: true, categoria: { select: { nombre: true, vidaUtil: true } } },
    }),
    prisma.parametrosFinancieros.findUnique({ where: { organizacionId: org } }),
    prisma.sow.count({ where: { tenantId: org, isActive: true } }),
    prisma.unidadNegocio.findMany({ where: { organizacionId: org }, select: { id: true, tipo: true, nombre: true } }),
  ]);
  const tipoUnidad = new Map(unidades.map(u => [u.id, u.tipo]));
  const historica = (m: (typeof movs)[number]) => m.fecha.getTime() <= corte.getTime();
  // Una fila por categoría con su total; al tocarla se despliega en qué se gastó (cada inversión con su fecha)
  const grupos = new Map<string, { categoria: string; hist: bigint; nueva: bigint; items: (typeof movs)[number][] }>();
  for (const m of movs) {
    const g = grupos.get(m.categoria.nombre) ?? { categoria: m.categoria.nombre, hist: 0n, nueva: 0n, items: [] };
    if (historica(m)) g.hist += m.montoGs; else g.nueva += m.montoGs;
    g.items.push(m);
    grupos.set(m.categoria.nombre, g);
  }
  const filas = Array.from(grupos.values()).sort((a, b) => (b.hist + b.nueva > a.hist + a.nueva ? 1 : -1));
  const fechaTxt = (f: Date) => f.toISOString().slice(0, 10).split("-").reverse().join("/");
  const total = movs.reduce((s, m) => s + m.montoGs, 0n);
  const hist = movs.filter(historica).reduce((s, m) => s + m.montoGs, 0n);
  const granja = movs.filter(m => tipoUnidad.get(m.unidadId) === "GRANJA").reduce((s, m) => s + m.montoGs, 0n);
  const matrices = params?.matricesActivasManual ?? matricesHoy;
  const pct = (v: bigint) => (total > 0n ? `${(Number(v) * 100 / Number(total)).toLocaleString("es-PY", { maximumFractionDigits: 1 })} %` : "—");

  // Fichas de activo (amortización por activo): valor, vida, amortización acumulada al corte, valor neto
  const vida = (v: string | null) => v === "OBRA" ? (params?.vidaObraAnios ?? 20) * 12 : v === "EQUIPOS" ? (params?.vidaEquiposAnios ?? 10) * 12 : v === "MATRIZ" && params?.amortizarMatrices ? (params?.vidaMatrizMeses ?? 36) : 0;
  const mesesHasta = (f: Date) => Math.max(0, (corte.getUTCFullYear() - f.getUTCFullYear()) * 12 + corte.getUTCMonth() - f.getUTCMonth());
  const fichas = movs.filter(historica).map(m => {
    const v = vida(m.categoria.vidaUtil);
    const acumulada = v ? (m.montoGs * BigInt(Math.min(v, mesesHasta(m.fecha)))) / BigInt(v) : 0n;
    return { ...m, vidaMeses: v, acumulada, neto: m.montoGs - acumulada };
  });

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
        {([["Inversión histórica", gs(hist)], ["Nueva (prevista)", gs(total - hist)], ["Total", gs(total)], ["De la granja", gs(granja)], ["Común (terreno, electricidad, vehículos)", gs(total - granja)],
          ["Inversión por matriz", matrices ? gs(Number(total) / matrices) : "—"]] as const).map(([t, v]) => (
          <div key={t} style={{ ...tarjeta, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t}</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: "var(--text-primary)", fontVariantNumeric: "tabular-nums" }}>{v}</div>
          </div>
        ))}
      </div>
      <section style={{ ...tarjeta, padding: "12px 14px" }}>
        <h3 style={{ margin: 0, fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>¿Cuánto costó poner en marcha la granja?</h3>
        <p style={{ margin: "2px 0 8px", fontSize: 11.5, color: "var(--text-muted)" }}>Tocá una categoría para ver en qué se gastó.</p>
        {filas.length === 0 && <div style={{ padding: 8, fontSize: 12.5, color: "var(--text-muted)" }}>Sin inversiones cargadas. Se cargan en Movimientos con tipo «Inversión».</div>}
        {filas.map(f => (
          <details key={f.categoria} className="kp-desplegable" style={{ borderTop: "0.5px solid var(--border-default)" }}>
            <summary style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 2px", cursor: "pointer", listStyle: "none" }}>
              <span className="kp-flecha" aria-hidden style={{ fontSize: 10, color: "var(--text-muted)", width: 10 }}>▶</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: "var(--text-primary)" }}>{f.categoria} <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>· {f.items.length} {f.items.length === 1 ? "compra" : "compras"}</span></span>
              <span style={{ fontSize: 13, fontWeight: 500, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{gs(f.hist + f.nueva)}</span>
              <span style={{ fontSize: 11.5, color: "var(--text-muted)", width: 48, textAlign: "right" }}>{pct(f.hist + f.nueva)}</span>
            </summary>
            <div style={{ overflowX: "auto", paddingBottom: 8 }}>
              <table className="kp-table" style={{ minWidth: 560 }}>
                <thead><tr><th>Fecha</th><th>En qué</th><th>Detalle</th><th style={{ textAlign: "right" }}>Monto</th></tr></thead>
                <tbody>
                  {f.items.map(m => (
                    <tr key={m.id} style={{ color: historica(m) ? undefined : "var(--text-muted)" }}>
                      <td style={{ whiteSpace: "nowrap" }}>{fechaTxt(m.fecha)}{!historica(m) && " · prevista"}</td>
                      <td>{m.concepto}</td>
                      <td>{m.subcategoria || "—"}</td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{gs(m.montoGs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ))}
        {filas.length > 0 && (
          <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 2px 0", borderTop: "0.5px solid var(--border-default)", fontSize: 13, fontWeight: 600 }}>
            <span>Total</span><span style={{ fontVariantNumeric: "tabular-nums" }}>{gs(total)}</span>
          </div>
        )}
      </section>
      {fichas.length > 0 && (
        <div style={{ ...tarjeta, overflowX: "auto" }}>
          <div style={{ padding: "12px 14px 4px", fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>Fichas de activo</div>
          <table className="kp-table" style={{ minWidth: 800 }}>
            <thead><tr><th>Fecha</th><th>Activo</th><th style={{ textAlign: "right" }}>Valor</th><th style={{ textAlign: "right" }}>Vida útil</th><th style={{ textAlign: "right" }}>Amortización acumulada</th><th style={{ textAlign: "right" }}>Valor neto</th></tr></thead>
            <tbody>
              {fichas.map(f => (
                <tr key={f.id}>
                  <td>{f.fecha.toISOString().slice(0, 10).split("-").reverse().join("/")}</td>
                  <td><div style={{ color: "var(--text-primary)" }}>{f.concepto}</div><div style={{ fontSize: 11, color: "var(--text-muted)" }}>{f.categoria.nombre}</div></td>
                  <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{gs(f.montoGs)}</td>
                  <td style={{ textAlign: "right" }}>{f.vidaMeses ? `${f.vidaMeses / 12} años` : "No se amortiza"}</td>
                  <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{gs(f.acumulada)}</td>
                  <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 500 }}>{gs(f.neto)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
