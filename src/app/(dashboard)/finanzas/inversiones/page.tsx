import prisma from "@/lib/db/prisma";
import { paginaFinanzas } from "@/lib/finanzas/pagina";
import Link from "next/link";
import { gs } from "@/lib/finanzas/calculos";

export const metadata = { title: "Inversiones · Finanzas · KurPorc" };
const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };

// Módulo de cada inversión: el detalle viene como «GESTACION / Techo»; sin módulo, por categoría o unidad
const NOMBRE_MODULO: Record<string, string> = { GESTACION: "Gestación", PARIDERA: "Maternidad (paridera)", MATERNIDAD: "Maternidad (paridera)", INICIACION: "Iniciación", ENGORDE: "Engorde", CASA: "Casa" };
function moduloYRubro(sub: string | null, categoria: string, comun: boolean): [string, string] {
  const m = /^\s*([^/]+?)\s*\/\s*(.+)$/.exec(sub ?? "");
  if (m) { const k = m[1].toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); return [NOMBRE_MODULO[k] ?? m[1], m[2]]; }
  if (categoria === "Matrices y reproductores") return ["Plantel reproductivo", sub || categoria];
  if (comun || categoria === "Terreno" || categoria === "Vehículos") return ["Común (terreno, vehículos)", sub || categoria];
  return ["General de la granja", sub || categoria];
}

export default async function InversionesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { org, corte } = await paginaFinanzas("finanzas.inversiones.ver");
  const porCategoria = (await searchParams).ver === "categoria";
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
  // Por módulo → rubro → cada compra
  const modulos = new Map<string, { modulo: string; total: bigint; rubros: Map<string, { rubro: string; total: bigint; items: (typeof movs)[number][] }> }>();
  for (const m of movs) {
    const [mod, rub] = moduloYRubro(m.subcategoria, m.categoria.nombre, tipoUnidad.get(m.unidadId) === "COMUN");
    const g = modulos.get(mod) ?? { modulo: mod, total: 0n, rubros: new Map() };
    const r = g.rubros.get(rub) ?? { rubro: rub, total: 0n, items: [] };
    r.total += m.montoGs; r.items.push(m); g.total += m.montoGs;
    g.rubros.set(rub, r); modulos.set(mod, g);
  }
  const listaModulos = Array.from(modulos.values()).sort((a, b) => (b.total > a.total ? 1 : -1));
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
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center", margin: "2px 0 8px" }}>
          <p style={{ margin: 0, fontSize: 11.5, color: "var(--text-muted)" }}>{porCategoria ? "Tocá una categoría para ver en qué se gastó." : "Tocá un módulo para ver sus rubros, y un rubro para ver cada compra."}</p>
          <div className="kp-no-imprimir" style={{ display: "flex", gap: 4 }}>
            <Link href="/finanzas/inversiones" className="btn" style={{ height: 28, fontSize: 11.5, borderColor: !porCategoria ? "var(--accent)" : undefined }}>Por módulo</Link>
            <Link href="/finanzas/inversiones?ver=categoria" className="btn" style={{ height: 28, fontSize: 11.5, borderColor: porCategoria ? "var(--accent)" : undefined }}>Por categoría</Link>
          </div>
        </div>
        {!porCategoria && listaModulos.map(g => (
          <details key={g.modulo} className="kp-desplegable" style={{ borderTop: "0.5px solid var(--border-default)" }}>
            <summary style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 2px", cursor: "pointer", listStyle: "none" }}>
              <span className="kp-flecha" aria-hidden style={{ fontSize: 10, color: "var(--text-muted)", width: 10 }}>▶</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 500, color: "var(--text-primary)" }}>{g.modulo} <span style={{ fontSize: 11.5, fontWeight: 400, color: "var(--text-muted)" }}>· {g.rubros.size} {g.rubros.size === 1 ? "rubro" : "rubros"}</span></span>
              <span style={{ fontSize: 13.5, fontWeight: 600, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{gs(g.total)}</span>
              <span style={{ fontSize: 11.5, color: "var(--text-muted)", width: 48, textAlign: "right" }}>{pct(g.total)}</span>
            </summary>
            <div style={{ paddingLeft: 18, paddingBottom: 6 }}>
              {Array.from(g.rubros.values()).sort((x, y) => (y.total > x.total ? 1 : -1)).map(r => (
                <details key={r.rubro} className="kp-desplegable" style={{ borderTop: "0.5px dashed var(--border-default)" }}>
                  <summary style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 2px", cursor: "pointer", listStyle: "none" }}>
                    <span className="kp-flecha" aria-hidden style={{ fontSize: 9, color: "var(--text-muted)", width: 10 }}>▶</span>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: "var(--text-primary)" }}>{r.rubro} <span style={{ fontSize: 11, color: "var(--text-muted)" }}>· {r.items.length} {r.items.length === 1 ? "compra" : "compras"}</span></span>
                    <span style={{ fontSize: 12.5, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{gs(r.total)}</span>
                    <span style={{ fontSize: 11, color: "var(--text-muted)", width: 48, textAlign: "right" }}>{pct(r.total)}</span>
                  </summary>
                  <div style={{ overflowX: "auto", paddingBottom: 6 }}>
                    <table className="kp-table" style={{ minWidth: 520 }}>
                      <thead><tr><th>Fecha</th><th>En qué</th><th>Categoría</th><th style={{ textAlign: "right" }}>Monto</th></tr></thead>
                      <tbody>
                        {r.items.map(m => (
                          <tr key={m.id}>
                            <td style={{ whiteSpace: "nowrap" }}>{fechaTxt(m.fecha)}</td><td>{m.concepto}</td><td>{m.categoria.nombre}</td>
                            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{gs(m.montoGs)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              ))}
            </div>
          </details>
        ))}
        {filas.length === 0 && <div style={{ padding: 8, fontSize: 12.5, color: "var(--text-muted)" }}>Sin inversiones cargadas. Se cargan en Movimientos con tipo «Inversión».</div>}
        {porCategoria && filas.map(f => (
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
