"use client";
// Gestación · Central de análisis → Análisis de servicios (por defecto, todos los servicios desde que arrancó la granja).
// Resumen y evolución, efectividad (tasa de parición por montas, ciclo, raza, empleado, reproductor, día), primerizas,
// reservicios, destetadas y el listado completo. Todo con el estilo de KurPorc, pensado también para el celular.
import { useCallback, useEffect, useState } from "react";
import { IconAlertTriangle, IconCircleCheck, IconInfoCircle, IconLoader2 } from "@tabler/icons-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CaravanaFicha } from "@/components/plantel/caravana-ficha";

type Grupo = { clave: string; n: number; pct: number; resueltos: number; parieron: number; tasa: number | null };
type Datos = {
  desde: string; inicioGranja: string; geneticas: string[];
  resumen: { total: number; metaPeriodo: number; tasa: number | null; resueltos: number; primerizasPct: number | null; primerizas: number; edadMedia: number | null; reserviciosPct: number | null; reservicios: number; diasEntreServicios: number | null; destetadasPct: number | null; destetadas: number; idsMedio: number | null; montasMedia: number | null; cicloMedio: number | null };
  evolucion: { periodo: string; total: number; primerizas: number; reservicios: number; destetadas: number; tasa: number | null }[];
  categorias: Record<"montas" | "ciclo" | "genetica" | "empleado" | "reproductor" | "diaSemana" | "tipo", Grupo[]>;
  primerizas: { edadMedia: number | null; porEdad: Grupo[]; histograma: { x: number; n: number }[]; porGenetica: Grupo[]; adaptacion: number | null };
  reservicios: { diasEntreServicios: number | null; porCausa: Grupo[]; porCiclo: Grupo[]; intervalo: Grupo[] };
  destetadas: { idsMedio: number | null; porIds: Grupo[]; histograma: { x: number; n: number }[] };
  lectura: { nivel: "alta" | "media" | "ok" | "info"; titulo: string; detalle: string }[];
  lista: { sowId: string; caravana: string; fecha: string; ciclo: number; servicioN: number; genetica: string; montas: number; tipo: string; reproductores: string; empleado: string; composicion: string; ids: number | null; resultado: string; resultadoTipo: string }[];
};

const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };
const n1 = (v: number | null, d = 1) => (v === null ? "—" : v.toLocaleString("es-PY", { maximumFractionDigits: d }));
const fch = (iso: string) => iso.split("-").reverse().join("/");
const iso = (d: Date) => d.toISOString().slice(0, 10);
const TOOLTIP = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: 8, fontSize: 12 };
const NIVEL = {
  alta: { color: "var(--danger-text)", fondo: "var(--danger-subtle)", Icono: IconAlertTriangle },
  media: { color: "var(--warning-text)", fondo: "var(--warning-subtle)", Icono: IconAlertTriangle },
  info: { color: "var(--info-text)", fondo: "var(--info-subtle)", Icono: IconInfoCircle },
  ok: { color: "var(--success-text)", fondo: "var(--success-subtle)", Icono: IconCircleCheck },
} as const;
const PESTANAS = [["resumen", "Resumen"], ["efectividad", "Efectividad"], ["primerizas", "Primerizas"], ["reservicios", "Reservicios"], ["destetadas", "Destetadas"], ["listado", "Listado"]] as const;
const CATEGORIAS: [keyof Datos["categorias"], string][] = [["empleado", "Quién sirvió"], ["reproductor", "Reproductor"], ["montas", "Montas o dosis por servicio"], ["ciclo", "Número de parto"], ["genetica", "Línea genética"], ["diaSemana", "Día de la semana"], ["tipo", "Tipo de servicio"]];

/** Tabla de grupos: cuántos servicios, qué parte y la tasa de parición de los que ya tuvieron tiempo de parir. */
function TablaGrupos({ titulo, grupos, metaTasa = 88, unidad = "servicios" }: { titulo: string; grupos: Grupo[]; metaTasa?: number; unidad?: string }) {
  const max = Math.max(1, ...grupos.map(g => g.n));
  return (
    <section style={{ ...tarjeta, overflowX: "auto" }}>
      <table className="kp-table" style={{ minWidth: 520 }}>
        <thead><tr><th>{titulo}</th><th style={{ textAlign: "right" }}>{unidad[0].toUpperCase() + unidad.slice(1)}</th><th style={{ width: "30%" }}>%</th><th style={{ textAlign: "right" }}>Tasa de parición</th></tr></thead>
        <tbody>
          {grupos.map(g => (
            <tr key={g.clave}>
              <td>{g.clave}</td>
              <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{g.n}</td>
              <td>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div aria-hidden style={{ flex: 1, height: 8, borderRadius: 4, background: "var(--bg-base)" }}><div style={{ width: `${(g.n / max) * 100}%`, height: 8, borderRadius: 4, background: "var(--serie-1)" }} /></div>
                  <span style={{ fontSize: 11.5, fontVariantNumeric: "tabular-nums", width: 44, textAlign: "right" }}>{n1(g.pct)} %</span>
                </div>
              </td>
              <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 600, color: g.tasa === null ? "var(--text-muted)" : g.tasa >= metaTasa ? "var(--success-text)" : g.tasa >= metaTasa - 15 ? "var(--warning-text)" : "var(--danger-text)" }}>
                {g.tasa === null ? "—" : `${n1(g.tasa, 0)} %`}<div style={{ fontSize: 10.5, fontWeight: 400, color: "var(--text-muted)" }}>{g.resueltos ? `${g.parieron} de ${g.resueltos}` : "sin resultado aún"}</div>
              </td>
            </tr>
          ))}
          {!grupos.length && <tr><td colSpan={4} style={{ padding: 14, textAlign: "center", color: "var(--text-muted)" }}>Sin datos en el período.</td></tr>}
        </tbody>
      </table>
    </section>
  );
}

function Histograma({ titulo, datos, eje }: { titulo: string; datos: { x: number; n: number }[]; eje: string }) {
  if (!datos.length) return null;
  return (
    <section style={{ ...tarjeta, padding: 12 }}>
      <h4 style={{ margin: "0 0 6px", fontSize: 13, fontWeight: 500 }}>{titulo}</h4>
      <div role="img" aria-label={titulo}>
        <ResponsiveContainer width="100%" height={180}>
          <AreaChart data={datos} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border-default)" strokeDasharray="3 3" />
            <XAxis dataKey="x" tick={{ fontSize: 10.5, fill: "var(--text-secondary)" }} tickLine={false} label={{ value: eje, position: "insideBottom", offset: -2, fontSize: 10.5, fill: "var(--text-muted)" }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 10.5, fill: "var(--text-secondary)" }} tickLine={false} axisLine={false} width={26} />
            <Tooltip contentStyle={TOOLTIP} formatter={(v: number) => [`${v} servicios`, "Cantidad"]} labelFormatter={l => `${eje}: ${l}`} />
            <Area type="monotone" dataKey="n" stroke="var(--serie-1)" strokeWidth={2} fill="var(--serie-1)" fillOpacity={0.25} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

export function AnalisisServiciosKurporc() {
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState(iso(new Date()));
  const [genetica, setGenetica] = useState("");
  const [cicloMin, setCicloMin] = useState("0");
  const [cicloMax, setCicloMax] = useState("20");
  const [periodo, setPeriodo] = useState<"semana" | "mes" | "trimestre" | "anio">("mes");
  const [pestana, setPestana] = useState<(typeof PESTANAS)[number][0]>("resumen");
  const [categoria, setCategoria] = useState<keyof Datos["categorias"]>("empleado");
  const [pagina, setPagina] = useState(0);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const cargar = useCallback(() => {
    setCargando(true); setError(null);
    const q = new URLSearchParams({ hasta, periodo, cicloMin, cicloMax, ...(desde ? { desde } : {}), ...(genetica ? { genetica } : {}) });
    fetch(`/api/gestacion/analisis-servicios?${q}`, { cache: "no-store" })
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); setDatos(j); setPagina(0); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "No se pudo cargar."))
      .finally(() => setCargando(false));
  }, [desde, hasta, genetica, cicloMin, cicloMax, periodo]);
  useEffect(() => { cargar(); }, [cargar]);

  const r = datos?.resumen;
  const POR_PAG = 20;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 500, color: "var(--text-primary)" }}>Análisis de servicios</h2>
        <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>
          Todos los servicios {desde ? "entre las fechas elegidas" : `desde que arrancó la granja${datos ? ` (${fch(datos.inicioGranja)})` : ""}`}. La tasa de parición se mide con los servicios de más de 120 días, que ya tuvieron tiempo de parir.
        </p>
      </div>

      <div className="kp-no-imprimir" style={{ ...tarjeta, padding: 12, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label style={{ flex: "1 1 135px" }}><span className="kp-label">Desde</span><input className="kp-input" type="date" value={desde} max={hasta} onChange={e => setDesde(e.target.value)} /></label>
        <label style={{ flex: "1 1 135px" }}><span className="kp-label">Hasta</span><input className="kp-input" type="date" value={hasta} onChange={e => setHasta(e.target.value)} /></label>
        <label style={{ flex: "1 1 140px" }}><span className="kp-label">Raza o línea</span>
          <select className="kp-input" value={genetica} onChange={e => setGenetica(e.target.value)}><option value="">Todas</option>{datos?.geneticas.map(g => <option key={g} value={g}>{g}</option>)}</select></label>
        <label style={{ flex: "0 1 150px" }}><span className="kp-label">Partos entre</span>
          <span style={{ display: "flex", gap: 4, alignItems: "center" }}>
            <input className="kp-input" type="number" min={0} max={20} value={cicloMin} onChange={e => setCicloMin(e.target.value)} style={{ width: 60 }} aria-label="Partos desde" /> y
            <input className="kp-input" type="number" min={0} max={20} value={cicloMax} onChange={e => setCicloMax(e.target.value)} style={{ width: 60 }} aria-label="Partos hasta" />
          </span></label>
        <button type="button" className="btn" style={{ height: 36, fontSize: 12 }} onClick={() => { setDesde(""); setHasta(iso(new Date())); }}>Desde el inicio</button>
        {cargando && <IconLoader2 size={16} className="animate-spin" style={{ color: "var(--text-muted)", alignSelf: "center" }} aria-label="Cargando" />}
      </div>
      {error && <div className="kp-alert kp-alert-danger" style={{ fontSize: 13 }}>{error}</div>}

      {datos && r && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
            {([["Servicios", String(r.total), `meta del período ${n1(r.metaPeriodo, 0)}`, null], ["Tasa de parición", r.tasa === null ? "—" : `${n1(r.tasa, 0)} %`, `${r.resueltos} servicios con resultado · meta 88 %`, r.tasa === null ? null : r.tasa >= 88],
              ["Primerizas", `${n1(r.primerizasPct)} %`, `${r.primerizas} · edad media ${n1(r.edadMedia, 0)} días`, null], ["Reservicios", `${n1(r.reserviciosPct)} %`, `${r.reservicios} · ${n1(r.diasEntreServicios, 0)} días entre servicios`, null],
              ["Destetadas", `${n1(r.destetadasPct)} %`, `${r.destetadas} · IDS medio ${n1(r.idsMedio)} días`, null]] as const).map(([t, v, s, ok]) => (
              <div key={t} style={{ ...tarjeta, padding: "10px 12px" }}>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t}</div>
                <div style={{ fontSize: 22, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: ok === null ? "var(--text-primary)" : ok ? "var(--success-text)" : "var(--danger-text)" }}>{v}</div>
                <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{s}</div>
              </div>
            ))}
          </div>

          {datos.lectura.length > 0 && (
            <section style={{ ...tarjeta, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 13.5, fontWeight: 500 }}>Lo que dicen los servicios</h3>
              {datos.lectura.map(d => { const nv = NIVEL[d.nivel]; return (
                <div key={d.titulo} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "8px 10px", borderRadius: "var(--radius-md)", background: nv.fondo }}>
                  <nv.Icono size={16} style={{ color: nv.color, flexShrink: 0, marginTop: 1 }} aria-hidden />
                  <div><div style={{ fontSize: 13, fontWeight: 500, color: nv.color }}>{d.titulo}</div><div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{d.detalle}</div></div>
                </div>
              ); })}
            </section>
          )}

          <nav className="kp-no-imprimir" aria-label="Secciones" style={{ display: "flex", gap: 2, overflowX: "auto", borderBottom: "0.5px solid var(--border-default)" }}>
            {PESTANAS.map(([k, t]) => (
              <button key={k} type="button" onClick={() => setPestana(k)} style={{ background: "none", border: "none", padding: "8px 12px", fontSize: 13, cursor: "pointer", whiteSpace: "nowrap",
                color: pestana === k ? "var(--accent-text)" : "var(--text-secondary)", borderBottom: pestana === k ? "2px solid var(--accent)" : "2px solid transparent", fontWeight: pestana === k ? 600 : 400 }}>{t}</button>
            ))}
          </nav>

          {pestana === "resumen" && (
            <>
              <div style={{ display: "flex", gap: 4 }} className="kp-no-imprimir">
                {([["semana", "Semana"], ["mes", "Mes"], ["trimestre", "Trimestre"], ["anio", "Año"]] as const).map(([k, t]) => <button key={k} type="button" className="btn" onClick={() => setPeriodo(k)} style={{ height: 28, fontSize: 12, borderColor: periodo === k ? "var(--accent)" : undefined }}>{t}</button>)}
              </div>
              <section style={{ ...tarjeta, padding: 12 }}>
                <h4 style={{ margin: "0 0 6px", fontSize: 13, fontWeight: 500 }}>Servicios por {periodo === "anio" ? "año" : periodo}</h4>
                <div role="img" aria-label="Servicios por período">
                  <ResponsiveContainer width="100%" height={200}>
                    <BarChart data={datos.evolucion} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--border-default)" strokeDasharray="3 3" />
                      <XAxis dataKey="periodo" tick={{ fontSize: 10.5, fill: "var(--text-secondary)" }} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10.5, fill: "var(--text-secondary)" }} tickLine={false} axisLine={false} width={28} />
                      <Tooltip contentStyle={TOOLTIP} cursor={{ fill: "var(--bg-overlay)" }} formatter={(v: number) => [`${v} servicios`, "Servicios"]} />
                      <Bar dataKey="total" fill="var(--serie-1)" radius={[4, 4, 0, 0]} maxBarSize={30} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
              <section style={{ ...tarjeta, padding: 12 }}>
                <h4 style={{ margin: "0 0 6px", fontSize: 13, fontWeight: 500 }}>Composición de los servicios (%)</h4>
                <div role="img" aria-label="Composición de los servicios por período">
                  <ResponsiveContainer width="100%" height={210}>
                    <LineChart data={datos.evolucion} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--border-default)" strokeDasharray="3 3" />
                      <XAxis dataKey="periodo" tick={{ fontSize: 10.5, fill: "var(--text-secondary)" }} tickLine={false} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10.5, fill: "var(--text-secondary)" }} tickLine={false} axisLine={false} width={30} unit="%" />
                      <Tooltip contentStyle={TOOLTIP} formatter={(v: number, k: string) => [`${n1(v)} %`, k]} />
                      <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={9} />
                      <Line dataKey="primerizas" name="Primerizas" stroke="var(--serie-1)" strokeWidth={2} dot={{ r: 3 }} />
                      <Line dataKey="reservicios" name="Reservicios" stroke="var(--serie-2)" strokeWidth={2} dot={{ r: 3 }} />
                      <Line dataKey="destetadas" name="Destetadas" stroke="var(--text-secondary)" strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </section>
              <section style={{ ...tarjeta, overflowX: "auto" }}>
                <table className="kp-table" style={{ minWidth: 560 }}>
                  <thead><tr><th>Período</th><th style={{ textAlign: "right" }}>Servicios</th><th style={{ textAlign: "right" }}>Primerizas</th><th style={{ textAlign: "right" }}>Reservicios</th><th style={{ textAlign: "right" }}>Destetadas</th><th style={{ textAlign: "right" }}>Tasa de parición</th></tr></thead>
                  <tbody>{datos.evolucion.map(e => (
                    <tr key={e.periodo}><td>{e.periodo}</td><td style={{ textAlign: "right" }}>{e.total}</td><td style={{ textAlign: "right" }}>{n1(e.primerizas)} %</td><td style={{ textAlign: "right" }}>{n1(e.reservicios)} %</td><td style={{ textAlign: "right" }}>{n1(e.destetadas)} %</td>
                      <td style={{ textAlign: "right", fontWeight: 600, color: e.tasa === null ? "var(--text-muted)" : e.tasa >= 88 ? "var(--success-text)" : "var(--danger-text)" }}>{e.tasa === null ? "aún no" : `${n1(e.tasa, 0)} %`}</td></tr>
                  ))}</tbody>
                </table>
              </section>
            </>
          )}

          {pestana === "efectividad" && (
            <>
              <div className="kp-no-imprimir" style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {CATEGORIAS.map(([k, t]) => <button key={k} type="button" className="btn" onClick={() => setCategoria(k)} style={{ height: 28, fontSize: 12, borderColor: categoria === k ? "var(--accent)" : undefined }}>{t}</button>)}
              </div>
              <TablaGrupos titulo={CATEGORIAS.find(c => c[0] === categoria)![1]} grupos={datos.categorias[categoria]} />
              <p style={{ margin: 0, fontSize: 11.5, color: "var(--text-muted)" }}>Tasa de parición = parieron ÷ servicios con resultado (los de más de 120 días). Verde: en la meta (88 %); amarillo: hasta 15 puntos abajo; rojo: más abajo. Con pocos servicios la tasa todavía no es firme.</p>
            </>
          )}

          {pestana === "primerizas" && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                {([["Edad media al 1.er servicio", `${n1(datos.primerizas.edadMedia, 0)} días`, "meta 220 a 240"], ["Adaptación (entrada → servicio)", `${n1(datos.primerizas.adaptacion, 0)} días`, "lo habitual: 30 a 60"]] as const).map(([t, v, s]) => (
                  <div key={t} style={{ ...tarjeta, padding: "10px 12px" }}><div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t}</div><div style={{ fontSize: 19, fontWeight: 600 }}>{v}</div><div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{s}</div></div>
                ))}
              </div>
              <TablaGrupos titulo="Edad al primer servicio (días)" grupos={datos.primerizas.porEdad} unidad="primerizas" />
              <Histograma titulo="Primerizas servidas por edad" datos={datos.primerizas.histograma} eje="Edad (días)" />
              <TablaGrupos titulo="Línea genética" grupos={datos.primerizas.porGenetica} unidad="primerizas" />
            </>
          )}

          {pestana === "reservicios" && (
            <>
              <TablaGrupos titulo="Por qué se volvió a servir" grupos={datos.reservicios.porCausa} unidad="reservicios" />
              <TablaGrupos titulo="Días desde el servicio anterior" grupos={datos.reservicios.intervalo} unidad="reservicios" />
              <p style={{ margin: 0, fontSize: 11.5, color: "var(--text-muted)" }}>18 a 24 días es el retorno normal del celo (se detectó a tiempo). 36 a 48 es el segundo retorno. 49 o más: la cerda estuvo vacía semanas sin que se detecte.</p>
              <TablaGrupos titulo="Número de parto" grupos={datos.reservicios.porCiclo} unidad="reservicios" />
            </>
          )}

          {pestana === "destetadas" && (
            <>
              <TablaGrupos titulo="Días del destete al servicio (IDS)" grupos={datos.destetadas.porIds} unidad="destetadas" />
              <Histograma titulo="Destetadas servidas según el IDS" datos={datos.destetadas.histograma} eje="IDS (días)" />
              <p style={{ margin: 0, fontSize: 11.5, color: "var(--text-muted)" }}>Lo ideal: la mayoría entre 3 y 6 días. Más de 7 días suele ser condición corporal baja al destete o poca estimulación con el macho.</p>
            </>
          )}

          {pestana === "listado" && (
            <section style={{ ...tarjeta, overflowX: "auto" }}>
              <table className="kp-table" style={{ minWidth: 980 }}>
                <thead><tr><th>Cerda</th><th>Fecha</th><th style={{ textAlign: "right" }}>Partos</th><th>Raza</th><th style={{ textAlign: "right" }}>Montas</th><th>Reproductor</th><th>Quién sirvió</th><th>Composición</th><th style={{ textAlign: "right" }}>IDS</th><th>Qué pasó</th></tr></thead>
                <tbody>
                  {datos.lista.slice(pagina * POR_PAG, (pagina + 1) * POR_PAG).map((s, i) => (
                    <tr key={`${s.sowId}-${s.fecha}-${i}`}>
                      <td><CaravanaFicha sowId={s.sowId} caravana={s.caravana} /></td>
                      <td style={{ whiteSpace: "nowrap" }}>{fch(s.fecha)}</td>
                      <td style={{ textAlign: "right" }}>{s.ciclo}</td>
                      <td>{s.genetica}</td>
                      <td style={{ textAlign: "right" }}>{s.montas}<div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{s.tipo === "IA" ? "IA" : s.tipo === "MONTA" ? "monta" : "mixto"}</div></td>
                      <td>{s.reproductores}</td>
                      <td>{s.empleado}</td>
                      <td>{s.composicion}{s.servicioN > 1 ? ` (${s.servicioN}.º)` : ""}</td>
                      <td style={{ textAlign: "right" }}>{s.ids ?? "—"}</td>
                      <td style={{ fontSize: 12, color: s.resultadoTipo === "PARIO" ? "var(--success-text)" : s.resultadoTipo === "PERDIDA" ? "var(--danger-text)" : "var(--text-secondary)" }}>{s.resultado}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {datos.lista.length > POR_PAG && (
                <div className="kp-no-imprimir" style={{ display: "flex", justifyContent: "flex-end", gap: 6, alignItems: "center", fontSize: 12, color: "var(--text-muted)", padding: 10 }}>
                  {datos.lista.length} servicios · página {pagina + 1} de {Math.ceil(datos.lista.length / POR_PAG)}
                  <button type="button" className="btn" style={{ height: 28, fontSize: 12 }} disabled={!pagina} onClick={() => setPagina(p => p - 1)}>Anterior</button>
                  <button type="button" className="btn" style={{ height: 28, fontSize: 12 }} disabled={(pagina + 1) * POR_PAG >= datos.lista.length} onClick={() => setPagina(p => p + 1)}>Siguiente</button>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
