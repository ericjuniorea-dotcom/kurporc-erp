"use client";
// Gestación · Central de análisis → Mapa de servicios. Cada tanda de cerdas servidas (semana o mes) seguida durante la
// gestación: cuántas se perdieron y en qué semana, cuántas van a parir y con qué tasa; lo que dice el mapa (diagnóstico),
// lo que hay que hacer esta semana, las madres servidas de cada tanda y la previsión de partos. Pensado para el celular.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { IconAlertTriangle, IconChevronDown, IconChevronUp, IconCircleCheck, IconInfoCircle, IconLoader2 } from "@tabler/icons-react";
import { CaravanaFicha } from "@/components/plantel/caravana-ficha";

type Resultado = { tipo: "PARIO" | "PERDIDA" | "EN_CURSO" | "ATRASADA"; fecha: string | null; dia: number | null; causa: string | null; texto: string };
type Servida = {
  sowId: string; caravana: string; estado: string; ciclo: number; servicioN: number; fecha: string; reproductores: string; empleado: string; ultimaOperacion: string;
  ids: number | null; prevParto: string; diasGestacion: number; resultado: Resultado; tanda: string; semanaPerdida: number | null;
  parto: { fecha: string; diasGest: number; vivos: number; muertos: number; momias: number; pesoMedio: number | null } | null;
};
type Tanda = { clave: string; etiqueta: string; desde: string; hasta: string; servidas: number; perdidasPorSemana: number[]; perdidas: number; parieron: number; enCurso: number; atrasadas: number; previstos: number; tasa: number | null; completa: boolean; metaPeriodo: number };
type Datos = { tandas: Tanda[]; servidas: Servida[]; metaSemana: number; metaTasa: number; gestacion: number; cerdasActivas: number; diagnostico: { nivel: "alta" | "media" | "ok" | "info"; titulo: string; detalle: string }[]; acciones: Record<string, number> };

const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };
const f = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
const n1 = (v: number) => v.toLocaleString("es-PY", { maximumFractionDigits: 1 });
const pct = (v: number | null) => (v === null ? "—" : `${n1(v * 100)} %`);
const NIVEL = {
  alta: { color: "var(--danger-text)", fondo: "var(--danger-subtle)", Icono: IconAlertTriangle },
  media: { color: "var(--warning-text)", fondo: "var(--warning-subtle)", Icono: IconAlertTriangle },
  info: { color: "var(--info-text)", fondo: "var(--info-subtle)", Icono: IconInfoCircle },
  ok: { color: "var(--success-text)", fondo: "var(--success-subtle)", Icono: IconCircleCheck },
} as const;
const COLOR_RES: Record<Resultado["tipo"], string> = { PARIO: "var(--success-text)", PERDIDA: "var(--danger-text)", EN_CURSO: "var(--text-secondary)", ATRASADA: "var(--warning-text)" };
const ACCIONES: [string, string][] = [["celo", "Revisar celo de retorno"], ["diagnostico", "Ecografías de preñez"], ["traslado", "Pasar a Maternidad"], ["servicio", "Cerdas para servir"]];
const POR_PAGINA = 8;

/** Franja de las 16 semanas de gestación: rojo donde hubo pérdidas; punteado lo que todavía no pasó. */
function Franja({ t, semanaHoy, elegida, onElegir }: { t: Tanda; semanaHoy: number; elegida: number | null; onElegir: (s: number | null) => void }) {
  const max = Math.max(1, ...t.perdidasPorSemana);
  return (
    <div className="kp-franja" role="group" aria-label="Pérdidas por semana de gestación">
      {t.perdidasPorSemana.map((v, i) => {
        const futura = i + 1 > semanaHoy;
        const activa = elegida === i + 1;
        return (
          <button key={i} type="button" disabled={!v} onClick={() => onElegir(activa ? null : i + 1)}
            title={`Semana ${i + 1} (días ${i * 7 + 1}–${i === 15 ? "106+" : (i + 1) * 7}): ${v} pérdida(s)`}
            style={{ height: 54, borderRadius: 5, padding: "3px 0", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", fontVariantNumeric: "tabular-nums", cursor: v ? "pointer" : "default",
              border: activa ? "2px solid var(--text-primary)" : futura ? "1px dashed var(--border-strong, var(--border-default))" : "0.5px solid var(--border-default)",
              background: v ? `color-mix(in srgb, var(--danger) ${30 + (v / max) * 60}%, var(--bg-surface))` : futura ? "transparent" : "var(--bg-base)",
              color: v ? "#fff" : "var(--text-muted)" }}>
            <span style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1, lineHeight: 1 }}>
              <span style={{ fontSize: 9.5, fontWeight: 700, opacity: v ? 1 : 0.85 }}>S{i + 1}</span>
              <span style={{ fontSize: 8.5, fontStyle: "italic", opacity: v ? 0.9 : 0.75 }}>{i === 15 ? "106+" : `${i * 7 + 1}-${(i + 1) * 7}`}</span>
            </span>
            <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1 }}>{v || (futura ? "" : "0")}</span>
          </button>
        );
      })}
    </div>
  );
}

function FilaServida({ s }: { s: Servida }) {
  return (
    <tr>
      <td style={{ whiteSpace: "nowrap" }}>
        <CaravanaFicha sowId={s.sowId} caravana={s.caravana} />
        <span style={{ marginLeft: 6, padding: "1px 6px", borderRadius: 5, fontSize: 10.5, fontWeight: 700, background: "var(--success-subtle, var(--bg-overlay))", color: "var(--success-text)" }}>{s.ciclo} | {s.servicioN}</span>
        <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{s.estado}</div>
      </td>
      <td style={{ whiteSpace: "nowrap" }}>{f(s.fecha)}</td>
      <td>{s.reproductores}<div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{s.empleado !== "—" ? `por ${s.empleado}` : ""}</div></td>
      <td style={{ fontSize: 11.5 }}>{s.ultimaOperacion}{s.ids !== null && <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>IDS {s.ids} días</div>}</td>
      <td style={{ whiteSpace: "nowrap" }}>{f(s.prevParto)}</td>
      <td style={{ color: COLOR_RES[s.resultado.tipo], fontSize: 12 }}>
        {s.resultado.texto}
        {s.parto && <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{s.parto.vivos} vivos · {s.parto.muertos} muertos · {s.parto.momias} momias{s.parto.pesoMedio ? ` · ${n1(s.parto.pesoMedio)} kg` : ""}</div>}
      </td>
    </tr>
  );
}

function TablaServidas({ lista, vacio }: { lista: Servida[]; vacio: string }) {
  const [pagina, setPagina] = useState(0);
  useEffect(() => setPagina(0), [lista]);
  const paginas = Math.ceil(lista.length / 15);
  const ver = lista.slice(pagina * 15, (pagina + 1) * 15);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ overflowX: "auto" }}>
        <table className="kp-table" style={{ minWidth: 720 }}>
          <thead><tr><th>Cerda · ciclo | servicio</th><th>Servicio</th><th>Reproductor</th><th>Viene de</th><th>Parto previsto</th><th>Qué pasó</th></tr></thead>
          <tbody>
            {ver.map(s => <FilaServida key={`${s.sowId}-${s.fecha}`} s={s} />)}
            {!lista.length && <tr><td colSpan={6} style={{ padding: 14, textAlign: "center", color: "var(--text-muted)" }}>{vacio}</td></tr>}
          </tbody>
        </table>
      </div>
      {paginas > 1 && (
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, fontSize: 12, alignItems: "center", color: "var(--text-muted)" }}>
          {lista.length} cerdas · {pagina + 1}/{paginas}
          <button type="button" className="btn" style={{ height: 26, fontSize: 11.5 }} disabled={!pagina} onClick={() => setPagina(p => p - 1)}>Anterior</button>
          <button type="button" className="btn" style={{ height: 26, fontSize: 11.5 }} disabled={pagina >= paginas - 1} onClick={() => setPagina(p => p + 1)}>Siguiente</button>
        </div>
      )}
    </div>
  );
}

export function MapaServicios() {
  const [agrupar, setAgrupar] = useState<"semana" | "mes">("mes");
  const [meses, setMeses] = useState(6);
  const [vista, setVista] = useState<"mapa" | "partos">("mapa");
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [semana, setSemana] = useState<number | null>(null);
  const [filtro, setFiltro] = useState<"todas" | "perdidas" | "curso" | "parieron">("todas");
  const [pagina, setPagina] = useState(0);
  const [verComo, setVerComo] = useState(false);

  const cargar = useCallback(() => {
    setDatos(null); setError(null);
    fetch(`/api/gestacion/mapa-servicios?agrupar=${agrupar}&meses=${meses}`, { cache: "no-store" })
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); setDatos(j); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "No se pudo cargar."));
  }, [agrupar, meses]);
  useEffect(() => { cargar(); setPagina(0); setAbierta(null); }, [cargar]);

  if (error) return <div className="kp-alert kp-alert-danger" style={{ fontSize: 13 }}>{error}</div>;
  if (!datos) return <div style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--text-muted)", fontSize: 13, padding: 16 }}><IconLoader2 size={15} className="animate-spin" /> Armando el mapa…</div>;

  const resueltas = datos.servidas.filter(s => s.resultado.tipo === "PARIO" || s.resultado.tipo === "PERDIDA");
  const perdidasTot = datos.servidas.filter(s => s.resultado.tipo === "PERDIDA").length;
  const tasa = resueltas.length ? (resueltas.length - resueltas.filter(s => s.resultado.tipo === "PERDIDA").length) / resueltas.length : null;
  const enCurso = datos.servidas.filter(s => s.resultado.tipo === "EN_CURSO");
  const metaPeriodo = datos.tandas[0]?.metaPeriodo ?? datos.metaSemana;
  const paginas = Math.ceil(datos.tandas.length / POR_PAGINA);
  const tandasVer = datos.tandas.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);
  const hoy = Date.now();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 500, color: "var(--text-primary)" }}>Mapa de servicios</h2>
        <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>
          Cada tanda de cerdas servidas seguida durante la gestación: cuántas se perdieron, en qué semana y por qué, y cuántas van a parir.{" "}
          <button type="button" onClick={() => setVerComo(v => !v)} style={{ background: "none", border: "none", padding: 0, color: "var(--accent-text)", cursor: "pointer", fontSize: 12.5 }}>{verComo ? "Ocultar cómo se lee" : "¿Cómo se lee?"}</button>
        </p>
      </div>
      {verComo && (
        <div style={{ ...tarjeta, padding: 12, fontSize: 12.5, color: "var(--text-secondary)", display: "flex", flexDirection: "column", gap: 4 }}>
          <span>• Cada tarjeta es una tanda: las cerdas servidas en esa {agrupar}. Las 16 casillas son las semanas de la gestación; el número rojo es cuántas se perdieron esa semana. Tocá una casilla para ver cuáles.</span>
          <span>• <strong>Semana 1 a 4:</strong> el servicio no prendió (celo, momento de inseminación, semen, verraco). <strong>Semana 5 y 6:</strong> pérdida del embrión (estrés, calor, alimento). <strong>Aborto registrado:</strong> sanitario. Una repetición o vacía <strong>después del día 45</strong> es una cerda que quedó vacía al principio y no se detectó.</span>
          <span>• <strong>Van a parir</strong> = servidas − perdidas. <strong>Tasa</strong> = van a parir ÷ servidas. Las casillas punteadas son semanas que todavía no pasaron.</span>
          <span>• <strong>Meta de servicios</strong>: {n1(datos.metaSemana)} por semana = {datos.cerdasActivas} cerdas × partos por cerda por año ÷ tasa de parición meta ({datos.metaTasa} %) ÷ 52. Podés fijarla en Configuración → Gestación → Metas.</span>
        </div>
      )}

      <div className="kp-no-imprimir" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 4 }}>
          {(["mapa", "partos"] as const).map(v => <button key={v} type="button" className="btn" onClick={() => setVista(v)} style={{ height: 30, fontSize: 12, borderColor: vista === v ? "var(--accent)" : undefined }}>{v === "mapa" ? "Mapa" : "Previsión de partos"}</button>)}
        </div>
        <select className="kp-input" style={{ width: "auto", height: 30, fontSize: 12 }} value={agrupar} onChange={e => setAgrupar(e.target.value as "semana" | "mes")} aria-label="Agrupar"><option value="mes">Por mes</option><option value="semana">Por semana</option></select>
        <select className="kp-input" style={{ width: "auto", height: 30, fontSize: 12 }} value={meses} onChange={e => setMeses(Number(e.target.value))} aria-label="Período">
          {[3, 6, 12].map(m => <option key={m} value={m}>Últimos {m} meses</option>)}
        </select>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
        {([["Servidas", String(datos.servidas.length), `meta ${n1(metaPeriodo)} por ${agrupar}`], ["Tasa de parición", pct(tasa), `meta ${datos.metaTasa} % · ${resueltas.length} con resultado`],
          ["Perdidas", String(perdidasTot), "repitieron, vacías, abortos, descartes"], ["Gestando ahora", String(enCurso.length), "van a parir si no se pierden"]] as const).map(([t, v, s]) => (
          <div key={t} style={{ ...tarjeta, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t}</div>
            <div style={{ fontSize: 19, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: t === "Tasa de parición" && tasa !== null ? (tasa * 100 >= datos.metaTasa ? "var(--success-text)" : "var(--danger-text)") : "var(--text-primary)" }}>{v}</div>
            <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{s}</div>
          </div>
        ))}
      </div>

      {vista === "mapa" && (
        <>
          <section style={{ ...tarjeta, padding: 12, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <h3 style={{ margin: 0, fontSize: 13.5, fontWeight: 500, color: "var(--text-primary)" }}>Para hacer esta semana</h3>
              <Link href="/gestacion" style={{ fontSize: 12.5, color: "var(--accent-text)" }}>Ir a Órdenes de trabajo →</Link>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 6 }}>
              {ACCIONES.map(([k, t]) => (
                <div key={k} style={{ padding: "8px 10px", borderRadius: "var(--radius-md)", background: "var(--bg-base)" }}>
                  <div style={{ fontSize: 18, fontWeight: 600, color: datos.acciones[k] ? "var(--text-primary)" : "var(--text-muted)" }}>{datos.acciones[k] ?? 0}</div>
                  <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>{t}</div>
                </div>
              ))}
            </div>
          </section>

          {tandasVer.map(t => {
            const semanaHoy = Math.min(16, Math.max(0, Math.floor((hoy - new Date(`${t.desde}T00:00:00Z`).getTime()) / 86_400_000 / 7)));
            const abiertaEsta = abierta === t.clave;
            const deTanda = datos.servidas.filter(s => s.tanda === t.clave);
            const lista = semana && abiertaEsta ? deTanda.filter(s => s.semanaPerdida === semana)
              : filtro === "perdidas" ? deTanda.filter(s => s.resultado.tipo === "PERDIDA") : filtro === "curso" ? deTanda.filter(s => s.resultado.tipo === "EN_CURSO" || s.resultado.tipo === "ATRASADA")
              : filtro === "parieron" ? deTanda.filter(s => s.resultado.tipo === "PARIO") : deTanda;
            const bajo = t.metaPeriodo > 0 && t.servidas < t.metaPeriodo * 0.8;
            return (
              <article key={t.clave} style={{ ...tarjeta, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 500, color: "var(--text-primary)" }}>{t.etiqueta}</div>
                    <div style={{ fontSize: 12, color: bajo ? "var(--warning-text)" : "var(--text-secondary)" }}>
                      <strong style={{ fontSize: 15 }}>{t.servidas}</strong> servidas · meta {n1(t.metaPeriodo)} ({t.metaPeriodo ? Math.round((t.servidas / t.metaPeriodo) * 100) : 0} %)
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{t.completa ? "Parieron" : "Van a parir"}</div>
                    <div style={{ fontSize: 17, fontWeight: 600, color: "var(--text-primary)" }}>{t.completa ? t.parieron : t.previstos}
                      <span style={{ fontSize: 12, fontWeight: 500, color: t.tasa !== null && t.tasa * 100 < datos.metaTasa ? "var(--danger-text)" : "var(--success-text)" }}> · {pct(t.tasa)}</span>
                    </div>
                    {t.atrasadas > 0 && <div style={{ fontSize: 10.5, color: "var(--warning-text)" }}>{t.atrasadas} sin registrar el parto</div>}
                  </div>
                </div>
                <Franja t={t} semanaHoy={semanaHoy} elegida={abiertaEsta ? semana : null} onElegir={s => { setAbierta(t.clave); setSemana(s); }} />
                <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>S1 a S16 = semanas de gestación (S1 días 1–7 · S3 días 15–21 · S16 desde el día 106). En rojo, las cerdas perdidas esa semana; punteado, lo que todavía no pasó.</div>
                <button type="button" onClick={() => { setAbierta(abiertaEsta ? null : t.clave); setSemana(null); setFiltro("todas"); }}
                  style={{ alignSelf: "flex-start", background: "none", border: "none", padding: 0, color: "var(--accent-text)", fontSize: 12.5, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 3 }}>
                  {abiertaEsta ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />} {abiertaEsta ? "Ocultar las cerdas" : `Ver las ${t.servidas} cerdas`}
                </button>
                {abiertaEsta && (
                  <>
                    {semana ? (
                      <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Perdidas en la semana {semana} · <button type="button" onClick={() => setSemana(null)} style={{ background: "none", border: "none", padding: 0, color: "var(--accent-text)", cursor: "pointer", fontSize: 12 }}>ver todas</button></div>
                    ) : (
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                        {([["todas", "Todas"], ["perdidas", `Perdidas (${t.perdidas})`], ["curso", `Gestando (${t.enCurso + t.atrasadas})`], ["parieron", `Parieron (${t.parieron})`]] as const).map(([k, l]) => (
                          <button key={k} type="button" className="btn" onClick={() => setFiltro(k)} style={{ height: 26, fontSize: 11.5, borderColor: filtro === k ? "var(--accent)" : undefined }}>{l}</button>
                        ))}
                      </div>
                    )}
                    <TablaServidas lista={lista} vacio="No hay cerdas con ese filtro." />
                  </>
                )}
              </article>
            );
          })}
          {!datos.tandas.length && <div style={{ ...tarjeta, padding: 16, fontSize: 13, color: "var(--text-muted)" }}>No hay servicios en el período.</div>}
          {paginas > 1 && (
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, fontSize: 12, alignItems: "center", color: "var(--text-muted)" }}>
              Página {pagina + 1} de {paginas}
              <button type="button" className="btn" style={{ height: 28, fontSize: 12 }} disabled={!pagina} onClick={() => setPagina(p => p - 1)}>Más nuevas</button>
              <button type="button" className="btn" style={{ height: 28, fontSize: 12 }} disabled={pagina >= paginas - 1} onClick={() => setPagina(p => p + 1)}>Más viejas</button>
            </div>
          )}

          {datos.diagnostico.length > 0 && (
            <section style={{ ...tarjeta, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 13.5, fontWeight: 500, color: "var(--text-primary)" }}>Lo que dice el mapa</h3>
              {datos.diagnostico.map(d => { const nv = NIVEL[d.nivel]; return (
                <div key={d.titulo} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "8px 10px", borderRadius: "var(--radius-md)", background: nv.fondo }}>
                  <nv.Icono size={16} style={{ color: nv.color, flexShrink: 0, marginTop: 1 }} aria-hidden />
                  <div><div style={{ fontSize: 13, fontWeight: 500, color: nv.color }}>{d.titulo}</div><div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{d.detalle}</div></div>
                </div>
              ); })}
            </section>
          )}
        </>
      )}

      {vista === "partos" && (
        <section style={{ ...tarjeta, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 13.5, fontWeight: 500, color: "var(--text-primary)" }}>Previsión de partos</h3>
          <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}>Las cerdas gestando, por fecha de parto previsto ({datos.gestacion} días desde el servicio). Las que ya pasaron la fecha sin registro aparecen primero.</p>
          <TablaServidas
            lista={datos.servidas.filter(s => s.resultado.tipo === "EN_CURSO" || s.resultado.tipo === "ATRASADA").sort((a, b) => (a.resultado.tipo === "ATRASADA" ? -1 : 0) - (b.resultado.tipo === "ATRASADA" ? -1 : 0) || a.prevParto.localeCompare(b.prevParto))}
            vacio="No hay cerdas gestando en el período." />
          <h3 style={{ margin: "8px 0 0", fontSize: 13.5, fontWeight: 500, color: "var(--text-primary)" }}>Partos del período</h3>
          <TablaServidas lista={datos.servidas.filter(s => s.resultado.tipo === "PARIO").sort((a, b) => (b.parto?.fecha ?? "").localeCompare(a.parto?.fecha ?? ""))} vacio="Todavía no hubo partos de estos servicios." />
        </section>
      )}
    </div>
  );
}
