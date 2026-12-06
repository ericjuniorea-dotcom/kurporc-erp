"use client";
// Gestación · Central de análisis → Desempeño de la gestación (desde / hasta). Servicios, pérdidas reproductivas,
// intervalos e índices complementarios; cada cantidad se toca para ver las cerdas; metas en color; lectura automática;
// filtro por línea genética y vista agrupada por línea, número de parto o reproductor.
import { Fragment, useCallback, useEffect, useState } from "react";
import { IconAlertTriangle, IconChevronDown, IconChevronUp, IconCircleCheck, IconInfoCircle, IconLoader2 } from "@tabler/icons-react";
import { CaravanaFicha } from "@/components/plantel/caravana-ficha";

type Fila = { clave: string; etiqueta: string; cantidad: number | null; pct: number | null; ayuda?: string; lista?: { sowId: string; caravana: string; fecha: string; texto: string }[]; meta?: string; estado?: "ok" | "mal" | null };
type Grupo = { grupo: string; servicios: number; pctHasta7: number | null; ids: number | null; repeticion: number | null; perdidas: number | null; primerizas: number };
type Datos = { servicios: Fila[]; perdidas: Fila[]; intervalos: Fila[]; indices: Fila[]; total: number; grupos: Grupo[]; geneticas: string[]; lectura: { nivel: "alta" | "media" | "ok" | "info"; titulo: string; detalle: string }[] };

const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };
const n = (v: number | null, d = 2) => (v === null ? "—" : v.toLocaleString("es-PY", { maximumFractionDigits: d, minimumFractionDigits: d > 0 && v % 1 ? 1 : 0 }));
const iso = (d: Date) => d.toISOString().slice(0, 10);
const NIVEL = {
  alta: { color: "var(--danger-text)", fondo: "var(--danger-subtle)", Icono: IconAlertTriangle },
  media: { color: "var(--warning-text)", fondo: "var(--warning-subtle)", Icono: IconAlertTriangle },
  info: { color: "var(--info-text)", fondo: "var(--info-subtle)", Icono: IconInfoCircle },
  ok: { color: "var(--success-text)", fondo: "var(--success-subtle)", Icono: IconCircleCheck },
} as const;

function Bloque({ titulo, filas, col1, col2, unidad2 }: { titulo: string; filas: Fila[]; col1?: string; col2: string; unidad2?: string }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  return (
    <section style={{ ...tarjeta, overflow: "hidden" }}>
      <table className="kp-table" style={{ width: "100%" }}>
        <thead><tr><th style={{ fontSize: 12, letterSpacing: ".03em" }}>{titulo}</th>{col1 && <th style={{ textAlign: "right" }}>{col1}</th>}<th style={{ textAlign: "right" }}>{col2}</th></tr></thead>
        <tbody>
          {filas.map(f => {
            const total = f.clave === "total";
            const puedeAbrir = !!f.lista?.length;
            return (
              <Fragment key={f.clave}>
                <tr style={{ fontWeight: total ? 600 : undefined, background: total ? "var(--bg-elevated)" : undefined }}>
                  <td>
                    {f.etiqueta}
                    {f.ayuda && <span title={f.ayuda} aria-label={f.ayuda} style={{ marginLeft: 4, color: "var(--text-muted)", cursor: "help", verticalAlign: "middle" }}><IconInfoCircle size={13} /></span>}
                    {f.meta && <div style={{ fontSize: 10.5, color: f.estado === "mal" ? "var(--danger-text)" : f.estado === "ok" ? "var(--success-text)" : "var(--text-muted)" }}>{f.meta}</div>}
                  </td>
                  {col1 && (
                    <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {f.cantidad === null ? "—" : puedeAbrir ? (
                        <button type="button" onClick={() => setAbierta(abierta === f.clave ? null : f.clave)} style={{ background: "none", border: "none", padding: 0, color: "var(--accent-text)", cursor: "pointer", fontWeight: 600, fontSize: 13, display: "inline-flex", alignItems: "center", gap: 2 }}>
                          {f.cantidad}{abierta === f.clave ? <IconChevronUp size={13} /> : <IconChevronDown size={13} />}
                        </button>
                      ) : f.cantidad}
                    </td>
                  )}
                  <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: f.estado === "mal" ? "var(--danger-text)" : f.estado === "ok" ? "var(--success-text)" : undefined, fontWeight: f.estado ? 600 : undefined }}>
                    {f.pct === null ? "—" : `${n(f.pct)}${unidad2 ?? ""}`}
                    {!col1 && puedeAbrir && <button type="button" onClick={() => setAbierta(abierta === f.clave ? null : f.clave)} aria-label="Ver cerdas" style={{ background: "none", border: "none", padding: "0 0 0 4px", color: "var(--accent-text)", cursor: "pointer", verticalAlign: "middle" }}>{abierta === f.clave ? <IconChevronUp size={13} /> : <IconChevronDown size={13} />}</button>}
                  </td>
                </tr>
                {abierta === f.clave && f.lista && (
                  <tr><td colSpan={col1 ? 3 : 2} style={{ background: "var(--bg-base)", padding: "6px 10px" }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {f.lista.slice(0, 60).map((x, i) => (
                        <span key={`${x.sowId}-${i}`} style={{ fontSize: 11.5, padding: "3px 8px", borderRadius: 999, background: "var(--bg-surface)", border: "0.5px solid var(--border-default)" }}>
                          <CaravanaFicha sowId={x.sowId} caravana={x.caravana} /> <span style={{ color: "var(--text-muted)" }}>{x.fecha.split("-").reverse().join("/")} · {x.texto}</span>
                        </span>
                      ))}
                      {f.lista.length > 60 && <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>y {f.lista.length - 60} más</span>}
                    </div>
                  </td></tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function DesempenoGestacionKurporc() {
  const hoy = new Date();
  const [desde, setDesde] = useState(iso(new Date(hoy.getTime() - 90 * 86_400_000)));
  const [hasta, setHasta] = useState(iso(hoy));
  const [genetica, setGenetica] = useState("");
  const [agrupar, setAgrupar] = useState("");
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const cargar = useCallback(() => {
    setCargando(true); setError(null);
    fetch(`/api/gestacion/desempeno?desde=${desde}&hasta=${hasta}&genetica=${encodeURIComponent(genetica)}&agrupar=${agrupar}`, { cache: "no-store" })
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); setDatos(j); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "No se pudo cargar."))
      .finally(() => setCargando(false));
  }, [desde, hasta, genetica, agrupar]);
  useEffect(() => { cargar(); }, [cargar]);

  const rapido = (dias: number) => { setDesde(iso(new Date(Date.now() - dias * 86_400_000))); setHasta(iso(new Date())); };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 500, color: "var(--text-primary)" }}>Desempeño de la gestación</h2>
        <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>Servicios, pérdidas e intervalos entre dos fechas. Tocá una cantidad para ver qué cerdas son.</p>
      </div>
      <div className="kp-no-imprimir" style={{ ...tarjeta, padding: 12, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label style={{ flex: "1 1 140px" }}><span className="kp-label">Desde</span><input className="kp-input" type="date" value={desde} max={hasta} onChange={e => setDesde(e.target.value)} /></label>
        <label style={{ flex: "1 1 140px" }}><span className="kp-label">Hasta</span><input className="kp-input" type="date" value={hasta} min={desde} onChange={e => setHasta(e.target.value)} /></label>
        <label style={{ flex: "1 1 160px" }}><span className="kp-label">Línea genética</span>
          <select className="kp-input" value={genetica} onChange={e => setGenetica(e.target.value)}><option value="">Todas</option>{datos?.geneticas.map(g => <option key={g} value={g}>{g}</option>)}</select></label>
        <label style={{ flex: "1 1 160px" }}><span className="kp-label">Agrupar por</span>
          <select className="kp-input" value={agrupar} onChange={e => setAgrupar(e.target.value)}><option value="">Sin agrupar</option><option value="parto">Número de parto</option><option value="genetica">Línea genética</option><option value="reproductor">Reproductor</option></select></label>
        <div style={{ display: "flex", gap: 4 }}>
          {([[30, "30 días"], [90, "3 meses"], [180, "6 meses"], [365, "1 año"]] as const).map(([d, t]) => <button key={d} type="button" className="btn" style={{ height: 36, fontSize: 11.5 }} onClick={() => rapido(d)}>{t}</button>)}
        </div>
        {cargando && <IconLoader2 size={16} className="animate-spin" style={{ color: "var(--text-muted)", alignSelf: "center" }} aria-label="Cargando" />}
      </div>
      {error && <div className="kp-alert kp-alert-danger" style={{ fontSize: 13 }}>{error}</div>}
      {datos && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 12, alignItems: "start" }}>
            <Bloque titulo="SERVICIOS" filas={datos.servicios} col1="Cantidad" col2="%" />
            <Bloque titulo="PÉRDIDAS REPRODUCTIVAS" filas={datos.perdidas} col1="Cantidad" col2="% de los servicios" />
            <Bloque titulo="INTERVALOS" filas={datos.intervalos} col2="Días" />
            <Bloque titulo="ÍNDICES COMPLEMENTARIOS" filas={datos.indices} col2="Valor" />
          </div>
          {datos.grupos.length > 0 && (
            <section style={{ ...tarjeta, overflowX: "auto" }}>
              <table className="kp-table" style={{ minWidth: 620 }}>
                <thead><tr><th>{agrupar === "parto" ? "Número de parto" : agrupar === "genetica" ? "Línea genética" : "Reproductor"}</th><th style={{ textAlign: "right" }}>Servicios</th><th style={{ textAlign: "right" }}>Hasta 7 días del destete</th><th style={{ textAlign: "right" }}>Destete → servicio</th><th style={{ textAlign: "right" }}>Repetición</th><th style={{ textAlign: "right" }}>Pérdidas</th></tr></thead>
                <tbody>
                  {datos.grupos.map(g => (
                    <tr key={g.grupo}>
                      <td>{g.grupo}</td>
                      <td style={{ textAlign: "right" }}>{g.servicios}</td>
                      <td style={{ textAlign: "right" }}>{g.pctHasta7 === null ? "—" : `${n(g.pctHasta7, 1)} %`}</td>
                      <td style={{ textAlign: "right" }}>{g.ids === null ? "—" : `${n(g.ids, 1)} días`}</td>
                      <td style={{ textAlign: "right" }}>{g.repeticion === null ? "—" : `${n(g.repeticion, 1)} %`}</td>
                      <td style={{ textAlign: "right", fontWeight: 600, color: (g.perdidas ?? 0) > 25 ? "var(--danger-text)" : undefined }}>{g.perdidas === null ? "—" : `${n(g.perdidas, 1)} %`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <p style={{ margin: 0, fontSize: 11.5, color: "var(--text-muted)" }}>
            Servicios: los celos servidos entre las dos fechas (las montas o dosis del mismo celo cuentan una vez). Pérdidas: las que pasaron entre las dos fechas, aunque el servicio haya sido antes; el % es sobre los servicios del período.
            Intervalos: promedios de las cerdas servidas en el período. Pasá el cursor sobre la ⓘ para ver cómo se calcula cada dato.
          </p>
          {datos.lectura.length > 0 && (
            <section style={{ ...tarjeta, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 13.5, fontWeight: 500, color: "var(--text-primary)" }}>Lo que dicen los números</h3>
              {datos.lectura.map(d => { const nv = NIVEL[d.nivel]; return (
                <div key={d.titulo} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "8px 10px", borderRadius: "var(--radius-md)", background: nv.fondo }}>
                  <nv.Icono size={16} style={{ color: nv.color, flexShrink: 0, marginTop: 1 }} aria-hidden />
                  <div><div style={{ fontSize: 13, fontWeight: 500, color: nv.color }}>{d.titulo}</div><div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{d.detalle}</div></div>
                </div>
              ); })}
            </section>
          )}
        </>
      )}
    </div>
  );
}
