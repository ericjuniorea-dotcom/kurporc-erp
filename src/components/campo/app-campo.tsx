"use client";
// KurPorc Campo: la app del operador. Tres pantallas, pensadas para el pulgar:
//   Hoy     → la orden de trabajo del día del módulo (qué hacer, con qué cerda y dónde); cada tarea abre su carga.
//   Cargar  → celo, servicio, vacuna y alimento.
//   Hechas  → lo que cargó hoy en este celular, con su número de operación.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  IconListCheck, IconPlus, IconHistory, IconRefresh, IconMapPin, IconCheck, IconChevronRight, IconFlame, IconDna2,
  IconVaccine, IconBowl, IconAlertTriangle, IconLoader2, IconExternalLink, IconDownload,
} from "@tabler/icons-react";
import type { TareaCampo, ModuloCampo } from "@/lib/campo/hoy";
import { FormServicio, FormCelo, FormVacuna, FormAlimento, Hoja, hoyISO, pedir, botonGrande, type Cerda, type Listo } from "./cargas";

type Props = {
  granja: string; nombre: string; nombreCompleto: string;
  modulos: { clave: ModuloCampo; etiqueta: string }[];
  puede: { servicio: boolean; vacuna: boolean; alimento: boolean; tarea: boolean };
  soloLectura: boolean;
};
type HojaAbierta =
  | { tipo: "servicio"; cerda?: Cerda } | { tipo: "celo"; cerda?: Cerda }
  | { tipo: "vacuna"; tarea?: TareaCampo } | { tipo: "alimento" } | { tipo: "tilde"; tarea: TareaCampo };
type Hecha = { codigo: string | null; titulo: string; hora: string };

const GRUPOS: TareaCampo["grupo"][] = ["Servicios y celos", "Partos y destetes", "Vacunas", "Diagnósticos", "Traslados", "Otras tareas"];
const NIVEL = {
  atrasado: { color: "var(--danger)", texto: "var(--danger-text)", fondo: "var(--danger-subtle)" },
  hoy: { color: "var(--warning)", texto: "var(--warning-text)", fondo: "var(--warning-subtle)" },
  pronto: { color: "var(--border-strong, var(--border-default))", texto: "var(--text-secondary)", fondo: "var(--bg-overlay)" },
};
const cuando = (t: TareaCampo) => (t.nivel === "atrasado" ? `Atrasada ${-t.enDias} día${t.enDias === -1 ? "" : "s"}` : t.enDias <= 0 ? "Hoy" : t.enDias === 1 ? "Mañana" : `En ${t.enDias} días`);
const leer = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const guardar = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

export function AppCampo({ granja, nombre, nombreCompleto, modulos, puede, soloLectura }: Props) {
  const [modulo, setModulo] = useState<ModuloCampo | null>(modulos[0]?.clave ?? null);
  const [vista, setVista] = useState<"hoy" | "cargar" | "hechas">("hoy");
  const [tareas, setTareas] = useState<TareaCampo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [hoja, setHoja] = useState<HojaAbierta | null>(null);
  const [listo, setListo] = useState<(Listo & { repetir: HojaAbierta | null }) | null>(null);
  const [hechas, setHechas] = useState<Hecha[]>([]);
  const [instalar, setInstalar] = useState<{ prompt: () => Promise<void> } | null>(null);
  const claveHechas = `kp-campo-hechas-${hoyISO()}`;

  // Módulo recordado en este celular; lo hecho hoy
  useEffect(() => {
    const m = leer<string | null>("kp-campo-modulo", null);
    if (m && modulos.some(x => x.clave === m)) setModulo(m as ModuloCampo);
    setHechas(leer<Hecha[]>(claveHechas, []));
  }, [modulos, claveHechas]);

  // Instalar la app (Android/Chrome); el service worker la hace instalable
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/campo" }).catch(() => {});
    const f = (e: Event) => { e.preventDefault(); setInstalar({ prompt: () => (e as unknown as { prompt: () => Promise<void> }).prompt() }); };
    window.addEventListener("beforeinstallprompt", f);
    return () => window.removeEventListener("beforeinstallprompt", f);
  }, []);

  const cargar = useCallback(async () => {
    if (!modulo) return;
    setCargando(true); setError(null);
    try { setTareas((await pedir<{ tareas: TareaCampo[] }>(`/api/campo/hoy?modulo=${modulo}`)).tareas); }
    catch (e) { setError(e instanceof Error ? e.message : "No se pudo cargar."); }
    finally { setCargando(false); }
  }, [modulo]);
  useEffect(() => { setTareas(null); void cargar(); }, [cargar]);
  // Al volver a la app (desde otra o con el celular bloqueado), se actualiza sola
  useEffect(() => {
    const f = () => { if (document.visibilityState === "visible") void cargar(); };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [cargar]);

  function elegirModulo(m: ModuloCampo) { setModulo(m); guardar("kp-campo-modulo", m); }

  function terminado(l: Listo, repetir: HojaAbierta | null) {
    setHoja(null);
    setListo({ ...l, repetir });
    const nuevas = [{ codigo: l.codigo, titulo: l.titulo, hora: new Date().toISOString() }, ...hechas].slice(0, 100);
    setHechas(nuevas); guardar(claveHechas, nuevas);
    void cargar();
  }

  function abrirTarea(t: TareaCampo) {
    const a = t.accion;
    if (a.tipo === "servicio") setHoja({ tipo: "servicio", cerda: { id: a.sowId, caravana: a.caravana } });
    else if (a.tipo === "celo") setHoja({ tipo: "celo", cerda: { id: a.sowId, caravana: a.caravana } });
    else if (a.tipo === "vacuna") setHoja({ tipo: "vacuna", tarea: t });
    else if (a.tipo === "tilde") setHoja({ tipo: "tilde", tarea: t });
  }
  const puedeTarea = (t: TareaCampo) => !soloLectura && (t.accion.tipo === "servicio" || t.accion.tipo === "celo" ? puede.servicio : t.accion.tipo === "vacuna" ? puede.vacuna : t.accion.tipo === "tilde" ? puede.tarea : false);
  const etiquetaAccion = (t: TareaCampo) => ({ servicio: "Cargar el servicio", celo: "Cargar el celo", vacuna: "Aplicar la vacuna", tilde: "Marcar como hecha", web: "Abrir en la web" })[t.accion.tipo];

  if (!modulo) {
    return <Marco granja={granja}><div style={{ ...caja, padding: 20, fontSize: 14, color: "var(--text-secondary)" }}>Tu usuario todavía no tiene un módulo asignado (Gestación, Maternidad, Iniciación o Engorde). Pedile al administrador que te lo habilite en Equipo.</div></Marco>;
  }
  const vacunas = (tareas ?? []).filter(t => t.accion.tipo === "vacuna");
  const n = { atrasado: 0, hoy: 0, pronto: 0 };
  for (const t of tareas ?? []) n[t.nivel]++;

  return (
    <Marco granja={granja}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 8 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 600, color: "var(--text-primary)" }}>Hola, {nombre}</div>
          <div style={{ fontSize: 13, color: "var(--text-muted)", textTransform: "capitalize" }}>{new Intl.DateTimeFormat("es-PY", { timeZone: "America/Asuncion", weekday: "long", day: "numeric", month: "long" }).format(new Date())}</div>
        </div>
        {instalar && (
          <button type="button" className="btn" style={{ height: 34, fontSize: 12.5, display: "inline-flex", gap: 4, alignItems: "center" }} onClick={() => { void instalar.prompt(); setInstalar(null); }}>
            <IconDownload size={15} /> Instalar
          </button>
        )}
      </div>

      {modulos.length > 1 && (
        <div role="tablist" aria-label="Módulo" style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }}>
          {modulos.map(m => (
            <button key={m.clave} type="button" role="tab" aria-selected={modulo === m.clave} onClick={() => elegirModulo(m.clave)}
              style={{ flexShrink: 0, height: 36, padding: "0 14px", borderRadius: 99, fontSize: 13.5, fontWeight: 500, cursor: "pointer",
                border: `1px solid ${modulo === m.clave ? "var(--accent)" : "var(--border-default)"}`,
                background: modulo === m.clave ? "var(--accent)" : "var(--bg-surface)", color: modulo === m.clave ? "#fff" : "var(--text-secondary)" }}>
              {m.etiqueta}
            </button>
          ))}
        </div>
      )}
      {soloLectura && <div className="kp-alert kp-alert-warning" style={{ fontSize: 13 }}>Estás viendo en modo solo lectura: no se puede cargar.</div>}

      {vista === "hoy" && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {([["atrasado", "Atrasadas"], ["hoy", "Para hoy"], ["pronto", "Próximos días"]] as const).map(([k, t]) => (
              <div key={k} style={{ ...caja, padding: "10px 12px", borderTop: `3px solid ${NIVEL[k].color}` }}>
                <div style={{ fontSize: 24, fontWeight: 600, color: n[k] && k !== "pronto" ? NIVEL[k].texto : "var(--text-primary)", fontVariantNumeric: "tabular-nums" }}>{tareas ? n[k] : "–"}</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t}</div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h1 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Orden de trabajo</h1>
            <button type="button" onClick={() => void cargar()} disabled={cargando} aria-label="Actualizar"
              style={{ background: "none", border: "none", color: "var(--accent-text)", display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13, cursor: "pointer", padding: 6 }}>
              {cargando ? <IconLoader2 size={16} className="animate-spin" /> : <IconRefresh size={16} />} Actualizar
            </button>
          </div>
          {error && <div className="kp-alert kp-alert-danger" style={{ fontSize: 13 }}>{error}</div>}
          {!tareas && !error && <div style={{ ...caja, padding: 20, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>Cargando…</div>}
          {tareas && !tareas.length && (
            <div style={{ ...caja, padding: 24, textAlign: "center" }}>
              <IconCheck size={28} style={{ color: "var(--success)" }} aria-hidden />
              <div style={{ fontSize: 15, fontWeight: 600, marginTop: 6 }}>Todo al día</div>
              <div style={{ fontSize: 13, color: "var(--text-muted)" }}>No hay tareas pendientes en {modulos.find(m => m.clave === modulo)?.etiqueta}.</div>
            </div>
          )}
          {tareas && GRUPOS.map(g => {
            const xs = tareas.filter(t => t.grupo === g);
            if (!xs.length) return null;
            return (
              <section key={g} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <h2 style={{ margin: "4px 0 0", fontSize: 12, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>{g} ({xs.length})</h2>
                {xs.map(t => (
                  <article key={t.id} style={{ ...caja, borderLeft: `4px solid ${NIVEL[t.nivel].color}`, padding: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                      <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)", minWidth: 0 }}>{t.titulo}</div>
                      <span style={{ flexShrink: 0, fontSize: 11.5, fontWeight: 600, padding: "2px 8px", borderRadius: 99, background: NIVEL[t.nivel].fondo, color: NIVEL[t.nivel].texto }}>{cuando(t)}</span>
                    </div>
                    {t.detalle && <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>{t.detalle}</div>}
                    {t.donde && <div style={{ fontSize: 12.5, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 4 }}><IconMapPin size={14} aria-hidden />{t.donde}</div>}
                    {t.accion.tipo === "web" ? (
                      <Link href={t.accion.href} className="btn" style={{ ...botonTarea, textDecoration: "none" }}>Abrir en la web <IconExternalLink size={15} /></Link>
                    ) : puedeTarea(t) ? (
                      <button type="button" className="btn btn-primary" style={botonTarea} onClick={() => abrirTarea(t)}>{etiquetaAccion(t)} <IconChevronRight size={16} /></button>
                    ) : null}
                  </article>
                ))}
              </section>
            );
          })}
        </>
      )}

      {vista === "cargar" && (
        <>
          <h1 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>¿Qué querés cargar?</h1>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {modulo === "GESTACION" && puede.servicio && <Mosaico Icono={IconFlame} titulo="Celo" texto="Celo detectado o repetición" onClick={() => setHoja({ tipo: "celo" })} />}
            {modulo === "GESTACION" && puede.servicio && <Mosaico Icono={IconDna2} titulo="Servicio" texto="Inseminación o monta" onClick={() => setHoja({ tipo: "servicio" })} />}
            {puede.vacuna && <Mosaico Icono={IconVaccine} titulo="Vacuna" texto={vacunas.length ? `${vacunas.length} por aplicar` : "Vacunas programadas"} onClick={() => setHoja({ tipo: "vacuna" })} />}
            {puede.alimento && <Mosaico Icono={IconBowl} titulo="Alimento" texto="Entrega de balanceado" onClick={() => setHoja({ tipo: "alimento" })} />}
          </div>
          {soloLectura && <div style={{ fontSize: 13, color: "var(--text-muted)" }}>En solo lectura no se puede cargar.</div>}
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>Partos, destetes, muertes y diagnósticos se siguen cargando en la web por ahora. Cada carga recibe su número de operación.</p>
        </>
      )}

      {vista === "hechas" && (
        <>
          <h1 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Lo que cargaste hoy</h1>
          {!hechas.length && <div style={{ ...caja, padding: 20, textAlign: "center", fontSize: 13, color: "var(--text-muted)" }}>Todavía no cargaste nada hoy desde este celular.</div>}
          {hechas.map((h, i) => (
            <div key={`${h.hora}-${i}`} style={{ ...caja, padding: "10px 12px", display: "flex", gap: 10, alignItems: "center" }}>
              <IconCheck size={18} style={{ color: "var(--success)", flexShrink: 0 }} aria-hidden />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 500 }}>{h.titulo}</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{new Intl.DateTimeFormat("es-PY", { hour: "2-digit", minute: "2-digit" }).format(new Date(h.hora))}</div>
              </div>
              {h.codigo && <Link href={`/operaciones/${Number(h.codigo.slice(3))}`} style={{ fontSize: 12.5, fontWeight: 600, color: "var(--accent-text)", fontVariantNumeric: "tabular-nums" }}>{h.codigo}</Link>}
            </div>
          ))}
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>Si algo quedó mal, avisá al encargado con el número de operación: se corrige en Operaciones.</p>
        </>
      )}

      {/* Barra de abajo */}
      <nav aria-label="Secciones" style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 20, display: "grid", gridTemplateColumns: "repeat(3, 1fr)",
        background: "var(--bg-surface)", borderTop: "0.5px solid var(--border-default)", paddingBottom: "env(safe-area-inset-bottom)" }}>
        {([["hoy", "Hoy", IconListCheck, n.atrasado + n.hoy], ["cargar", "Cargar", IconPlus, 0], ["hechas", "Hechas", IconHistory, hechas.length]] as const).map(([k, t, Icono, c]) => (
          <button key={k} type="button" onClick={() => setVista(k)} aria-current={vista === k ? "page" : undefined}
            style={{ height: 60, background: "none", border: "none", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
              color: vista === k ? "var(--accent-text)" : "var(--text-muted)", fontSize: 12, fontWeight: vista === k ? 600 : 500, position: "relative" }}>
            <Icono size={24} aria-hidden />{t}
            {c > 0 && <span style={{ position: "absolute", top: 6, left: "calc(50% + 8px)", minWidth: 18, height: 18, borderRadius: 99, background: k === "hoy" ? "var(--accent)" : "var(--text-muted)", color: "#fff", fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px" }}>{c}</span>}
          </button>
        ))}
      </nav>

      {hoja?.tipo === "servicio" && <FormServicio cerdaInicial={hoja.cerda} onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "servicio", cerda: hoja.cerda })} />}
      {hoja?.tipo === "celo" && <FormCelo cerdaInicial={hoja.cerda} onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "celo" })} />}
      {hoja?.tipo === "vacuna" && <FormVacuna tarea={hoja.tarea} pendientes={vacunas} nombreCompleto={nombreCompleto} onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "vacuna" })} />}
      {hoja?.tipo === "alimento" && <FormAlimento modulo={modulo} onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "alimento" })} />}
      {hoja?.tipo === "tilde" && <Tilde tarea={hoja.tarea} onCerrar={() => setHoja(null)} onListo={l => terminado(l, null)} />}

      {listo && (
        <Hoja titulo="Guardado" onCerrar={() => setListo(null)}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, padding: "16px 0", textAlign: "center" }}>
            <div style={{ width: 64, height: 64, borderRadius: 99, background: "var(--success-subtle)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <IconCheck size={36} style={{ color: "var(--success)" }} aria-hidden />
            </div>
            <div style={{ fontSize: 17, fontWeight: 600 }}>{listo.titulo}</div>
            {listo.codigo && <div style={{ fontSize: 13, color: "var(--text-muted)" }}>Número de operación <strong style={{ fontSize: 16, color: "var(--text-primary)", fontVariantNumeric: "tabular-nums" }}>{listo.codigo}</strong></div>}
            {listo.mensaje && <div style={{ fontSize: 14, color: "var(--text-secondary)" }}>{listo.mensaje}</div>}
            {listo.avisos?.map(a => <div key={a} className="kp-alert kp-alert-warning" style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "flex-start", textAlign: "left" }}><IconAlertTriangle size={16} style={{ flexShrink: 0 }} />{a}</div>)}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {listo.siguiente && <button type="button" className="btn btn-primary" style={botonGrande} onClick={() => { const s = listo.siguiente!; setListo(null); setHoja({ tipo: "servicio", cerda: s.cerda }); }}>{listo.siguiente.etiqueta}</button>}
            {listo.repetir && <button type="button" className="btn" style={botonGrande} onClick={() => { const r = listo.repetir!; setListo(null); setHoja(r.tipo === "servicio" ? { tipo: "servicio" } : r); }}>Cargar otra</button>}
            <button type="button" className="btn" style={botonGrande} onClick={() => { setListo(null); setVista("hoy"); }}>Volver a Hoy</button>
          </div>
        </Hoja>
      )}
    </Marco>
  );
}

function Tilde({ tarea, onCerrar, onListo }: { tarea: TareaCampo; onCerrar: () => void; onListo: (l: Listo) => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function hecha() {
    if (tarea.accion.tipo !== "tilde") return;
    setOcupado(true); setError(null);
    try { await pedir(`/api/tareas/${tarea.accion.tareaId}/completar`, { method: "POST", body: JSON.stringify({ notas: "Hecha desde KurPorc Campo" }) }); onListo({ titulo: tarea.titulo, codigo: null, mensaje: "La tarea quedó marcada como hecha." }); }
    catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar."); setOcupado(false); }
  }
  return (
    <Hoja titulo="Marcar como hecha" onCerrar={onCerrar} pie={<button type="button" className="btn btn-primary" style={botonGrande} disabled={ocupado} onClick={() => void hecha()}>{ocupado ? "Guardando…" : "Sí, ya la hice"}</button>}>
      <div style={{ fontSize: 16, fontWeight: 600 }}>{tarea.titulo}</div>
      {tarea.detalle && <div style={{ fontSize: 14, color: "var(--text-secondary)" }}>{tarea.detalle}</div>}
      {error && <div className="kp-alert kp-alert-danger" style={{ fontSize: 13 }}>{error}</div>}
    </Hoja>
  );
}

function Marco({ granja, children }: { granja: string; children: React.ReactNode }) {
  return (
    <>
      <header style={{ position: "sticky", top: 0, zIndex: 10, background: "var(--accent)", color: "#fff", padding: "calc(env(safe-area-inset-top) + 10px) 16px 10px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: "-0.01em" }}>KurPorc <span style={{ fontWeight: 400, opacity: 0.85 }}>Campo</span></span>
        <span style={{ fontSize: 12.5, opacity: 0.9, maxWidth: "55%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{granja}</span>
      </header>
      <main style={{ maxWidth: 560, margin: "0 auto", padding: "14px 16px calc(84px + env(safe-area-inset-bottom))", display: "flex", flexDirection: "column", gap: 12 }}>{children}</main>
    </>
  );
}

function Mosaico({ Icono, titulo, texto, onClick }: { Icono: typeof IconFlame; titulo: string; texto: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} style={{ ...caja, minHeight: 112, padding: 14, cursor: "pointer", textAlign: "left", display: "flex", flexDirection: "column", gap: 6, color: "var(--text-primary)" }}>
      <span style={{ width: 40, height: 40, borderRadius: 12, background: "var(--accent-subtle)", color: "var(--accent-text)", display: "flex", alignItems: "center", justifyContent: "center" }}><Icono size={22} aria-hidden /></span>
      <span style={{ fontSize: 16, fontWeight: 600 }}>{titulo}</span>
      <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{texto}</span>
    </button>
  );
}

const caja: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };
const botonTarea: React.CSSProperties = { height: 44, fontSize: 14, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4, marginTop: 2 };
