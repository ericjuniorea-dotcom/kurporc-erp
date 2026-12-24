"use client";
// KurPorc Campo: la app del operador. Cuatro pestañas:
//   Hoy     → la orden de trabajo del módulo (qué hacer, con qué cerda y dónde); cada tarea abre su carga.
//   Cargar  → celo, servicio, vacuna y alimento; también hablando (micrófono arriba a la derecha).
//   Chat    → el chat de la granja (general y por módulo).
//   Hechas  → lo cargado hoy (con número de operación) y lo que espera señal para enviarse.
// Anda sin señal: muestra la última orden de trabajo guardada y manda las cargas pendientes solas.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  IconChecklist, IconCirclePlus, IconClock, IconChevronRight, IconFlame, IconDna2, IconVaccine, IconBowl, IconStethoscope, IconHeartPlus, IconCross, IconArrowsSplit2, IconTruckDelivery, IconClipboardCheck,
  IconCheck, IconBell, IconBellRinging, IconDownload, IconWifiOff, IconCloudUpload, IconAlertCircle, IconRefresh, IconMessageCircle, IconMicrophone,
  IconMenu2, IconWorld, IconLogout, IconUsersGroup, IconListDetails, IconDots, IconShare2, IconSquarePlus, IconApps,
} from "@tabler/icons-react";
import { signOut } from "@/lib/auth/sesion-cliente";
import { Conversacion, ListaChat, type CanalResumen } from "./chat";
import { CargarHablando } from "./voz";
import { FormDestete, FormDiagnostico, FormMuerte, FormParto, type InicialMaternidad } from "./cargas-maternidad";
import { Repartir } from "./repartir";
import { Plantel } from "./plantel";
import { FormTraslados } from "./traslados";
import { AlimentoMadres } from "./alimento-madres";
import { ConteoCampo } from "./conteo";
import type { Entendido } from "@/lib/campo/voz";
import type { TareaCampo, ModuloCampo } from "@/lib/campo/hoy";
import { ContextoDatos, FormAlimento, FormCelo, FormServicio, FormTarea, FormVacuna, Hoja, Seccion, cuando, type Cerda, type DatosCampo, type Listo } from "./cargas";
import { alCambiar, conCopia, descartar, envios as leerEnvios, guardar, hoyISO, leer, reintentar, sincronizar, type Envio } from "./almacen";
import "./campo.css";

type Props = {
  granja: string; nombre: string;
  modulos: { clave: ModuloCampo; etiqueta: string }[];
  puede: { servicio: boolean; vacuna: boolean; alimento: boolean; tarea: boolean; diagnostico: boolean; parto: boolean; muerte: boolean; destete: boolean; asignar: boolean; plantel: boolean };
  soloLectura: boolean;
};
type HojaAbierta =
  | { tipo: "servicio"; cerda?: Cerda; tareaId?: string; inicial?: { monta?: boolean; verraco?: string; fecha?: string } }
  | { tipo: "celo"; cerda?: Cerda; tareaId?: string; fecha?: string }
  | { tipo: "vacuna"; tarea?: TareaCampo } | { tipo: "alimento"; inicial?: { kg?: number; fecha?: string; texto?: string } }
  | { tipo: "diagnostico"; cerda?: Cerda; tareaId?: string; inicial?: InicialMaternidad } | { tipo: "parto"; cerda?: Cerda; tareaId?: string; inicial?: InicialMaternidad }
  | { tipo: "muerte"; farrowingId?: string; inicial?: InicialMaternidad } | { tipo: "destete"; farrowingId?: string; tareaId?: string; inicial?: InicialMaternidad }
  | { tipo: "tarea"; tarea: TareaCampo } | { tipo: "repartir" } | { tipo: "traslados" } | { tipo: "conteo" } | { tipo: "avisos" } | { tipo: "voz" } | { tipo: "menu" };
const DIAS = { hoy: 0, ayer: -1, anteayer: -2 } as const;

const GRUPOS: TareaCampo["grupo"][] = ["Servicios y celos", "Partos y destetes", "Vacunas", "Diagnósticos", "Traslados", "Otras tareas"];
const CORTO: Record<TareaCampo["grupo"], string> = { "Servicios y celos": "Servicios", "Partos y destetes": "Partos y destetes", Vacunas: "Vacunas", "Diagnósticos": "Diagnósticos", Traslados: "Traslados", "Otras tareas": "Otras" };
const MOSTRAR = 15; // con cientos de animales se muestran de a 15 por tipo
const COLOR = { atrasado: "var(--c-red)", hoy: "var(--c-orange)", pronto: "var(--c-text3)" };
const hora = (iso: string) => new Intl.DateTimeFormat("es-PY", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export function AppCampo({ granja, nombre, modulos, puede, soloLectura }: Props) {
  const [modulo, setModulo] = useState<ModuloCampo | null>(modulos[0]?.clave ?? null);
  const [vista, setVista] = useState<"hoy" | "cargar" | "plantel" | "chat" | "hechas">("hoy");
  const [canales, setCanales] = useState<CanalResumen[] | null>(null);
  const [charla, setCharla] = useState<{ canal: string; etiqueta: string } | null>(null);
  const [tareas, setTareas] = useState<{ lista: (TareaCampo & { asignadaA?: string[] })[]; at: string; copia: boolean; jefe: boolean } | null>(null);
  const [filtro, setFiltro] = useState<TareaCampo["grupo"] | null>(null);
  const [verTodo, setVerTodo] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [datos, setDatos] = useState<DatosCampo>({ cerdas: [], verracos: [] });
  const [hoja, setHoja] = useState<HojaAbierta | null>(null);
  const [listo, setListo] = useState<(Listo & { repetir: HojaAbierta | null }) | null>(null);
  const [envios, setEnvios] = useState<Envio[]>([]);
  const [enLinea, setEnLinea] = useState(true);
  const [instalar, setInstalar] = useState<{ prompt: () => Promise<void> } | null>(null);
  const [avisosActivos, setAvisosActivos] = useState(false);

  // Inicio: módulo recordado, cargas guardadas, service worker, instalar, señal
  useEffect(() => {
    const m = leer<string | null>("kp-campo-modulo", null);
    if (m && modulos.some(x => x.clave === m)) setModulo(m as ModuloCampo);
    setEnvios(leerEnvios());
    setEnLinea(navigator.onLine);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/campo" }).then(async reg => {
        let s = await reg.pushManager?.getSubscription().catch(() => null);
        const permitido = typeof Notification !== "undefined" && Notification.permission === "granted";
        // Con el permiso dado, la suscripción del celular se vuelve a mandar al servidor cada vez que se abre la app:
        // si el celular la cambió (reinstalar la app, actualización del sistema) el servidor no se queda con la vieja.
        if (permitido && reg.pushManager) {
          try {
            if (!s) {
              const { publica } = await (await fetch("/api/campo/avisos", { cache: "no-store" })).json();
              s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveBytes(publica) });
            }
            await fetch("/api/campo/avisos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s.toJSON()) });
          } catch { /* sin señal: se reintenta la próxima vez */ }
        }
        setAvisosActivos(!!s && permitido);
      }).catch(() => {});
    }
    const inst = (e: Event) => { e.preventDefault(); setInstalar({ prompt: () => (e as unknown as { prompt: () => Promise<void> }).prompt() }); };
    const on = () => setEnLinea(true), off = () => setEnLinea(false);
    window.addEventListener("beforeinstallprompt", inst);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    const quitar = alCambiar(() => setEnvios(leerEnvios()));
    return () => { window.removeEventListener("beforeinstallprompt", inst); window.removeEventListener("online", on); window.removeEventListener("offline", off); quitar(); };
  }, [modulos]);

  const cargarTodo = useCallback(async () => {
    if (!modulo) return;
    setCargando(true); setError(null);
    try {
      const [t, d] = await Promise.all([
        conCopia<{ tareas: (TareaCampo & { asignadaA?: string[] })[]; jefe?: boolean }>(`/api/campo/hoy?modulo=${modulo}`, `kp-campo-hoy-${modulo}`),
        conCopia<DatosCampo>("/api/campo/datos", "kp-campo-datos"),
      ]);
      if (t) setTareas({ lista: t.datos.tareas, at: t.at, copia: t.copia, jefe: !!t.datos.jefe });
      else setError("Sin señal y todavía no hay una lista guardada en este celular.");
      if (d) setDatos(d.datos);
    } catch (e) { setError(e instanceof Error && e.message !== "sesion" ? e.message : "Tu sesión se cerró: volvé a ingresar."); }
    finally { setCargando(false); }
  }, [modulo]);

  // Mandar lo pendiente y actualizar: al abrir, al volver la señal, al volver a la app y cada 30 s si queda algo
  const sincronizarYCargar = useCallback(async () => {
    const n = await sincronizar();
    await cargarTodo();
    return n;
  }, [cargarTodo]);
  useEffect(() => { setTareas(null); setFiltro(null); setVerTodo(new Set()); void sincronizarYCargar(); }, [sincronizarYCargar]);
  useEffect(() => {
    const vis = () => { if (document.visibilityState === "visible") void sincronizarYCargar(); };
    const on = () => void sincronizarYCargar();
    document.addEventListener("visibilitychange", vis); window.addEventListener("online", on);
    return () => { document.removeEventListener("visibilitychange", vis); window.removeEventListener("online", on); };
  }, [sincronizarYCargar]);
  const pendientes = envios.filter(e => e.estado === "pendiente").length;
  useEffect(() => {
    if (!pendientes) return;
    const t = setInterval(() => { void sincronizar().then(n => { if (n) void cargarTodo(); }); }, 30_000);
    return () => clearInterval(t);
  }, [pendientes, cargarTodo]);

  // Chat: los canales y los sin leer (al abrir, al volver a la app y cada 20 s con la app a la vista)
  const cargarCanales = useCallback(async () => {
    const c = await conCopia<{ canales: CanalResumen[] }>("/api/campo/chat", "kp-campo-chat-canales").catch(() => null);
    if (c) setCanales(c.datos.canales);
  }, []);
  useEffect(() => {
    void cargarCanales();
    const t = setInterval(() => { if (document.visibilityState === "visible") void cargarCanales(); }, 20_000);
    const vis = () => { if (document.visibilityState === "visible") void cargarCanales(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [cargarCanales]);
  // Al tocar un aviso de chat se abre esa conversación (/campo?chat=CANAL, o un mensaje del service worker si la app ya estaba abierta)
  useEffect(() => {
    const abrirCanal = (url: string) => {
      const k = new URL(url, location.origin).searchParams.get("chat");
      if (!k) return;
      setVista("chat");
      setCharla({ canal: k, etiqueta: k === "GENERAL" ? "Toda la granja" : (modulos.find(m => m.clave === k)?.etiqueta ?? k) });
    };
    abrirCanal(location.href);
    if (location.search) history.replaceState(null, "", "/campo");
    const msj = (e: MessageEvent) => { if (e.data?.tipo === "abrir" && typeof e.data.url === "string") abrirCanal(e.data.url); };
    navigator.serviceWorker?.addEventListener("message", msj);
    return () => navigator.serviceWorker?.removeEventListener("message", msj);
  }, [modulos]);
  const cerrarCharla = useCallback(() => { setCharla(null); void cargarCanales(); }, [cargarCanales]);
  const sinLeer = (canales ?? []).reduce((s, c) => s + c.sinLeer, 0);

  // Cargar hablando: lo entendido abre el formulario ya completado (se revisa y se guarda ahí)
  function seguirVoz(e: Entendido) {
    const fecha = hoyISO(DIAS[e.fecha]);
    const cerda = e.cerda ? (datos.cerdas.find(c => c.id === e.cerda!.id) ?? e.cerda) : undefined;
    if (e.tipo === "celo") setHoja({ tipo: "celo", cerda, fecha });
    else if (e.tipo === "servicio") setHoja({ tipo: "servicio", cerda, inicial: { monta: e.monta, verraco: e.verraco?.codigo, fecha } });
    else if (e.tipo === "vacuna") setHoja({ tipo: "vacuna", tarea: e.vacuna ? vacunas.find(t => t.id === e.vacuna!.id) : undefined });
    else if (e.tipo === "alimento") setHoja({ tipo: "alimento", inicial: { kg: e.kg, fecha, texto: e.textoBalanceado } });
    else {
      const inicial: InicialMaternidad = { resultado: e.resultado, vivos: e.vivos, muertos: e.muertos, momificados: e.momificados, cantidad: e.cantidad, causa: e.causa, destetados: e.destetados, kg: e.kg, fecha };
      const farrowingId = cerda ? datos.camadas?.find(c => c.sowId === cerda.id)?.id : undefined;
      if (e.tipo === "diagnostico") setHoja({ tipo: "diagnostico", cerda, inicial });
      else if (e.tipo === "parto") setHoja({ tipo: "parto", cerda, inicial });
      else if (e.tipo === "muerte") setHoja({ tipo: "muerte", farrowingId, inicial });
      else if (e.tipo === "destete") setHoja({ tipo: "destete", farrowingId, inicial });
    }
  }

  function elegirModulo(m: ModuloCampo) { setModulo(m); guardar("kp-campo-modulo", m); }
  function terminado(l: Listo, repetir: HojaAbierta | null) { setHoja(null); setListo({ ...l, repetir }); if (!l.pendiente) void cargarTodo(); }

  // Las tareas ya resueltas desde este celular (aunque estén esperando señal) no se muestran
  const resueltas = useMemo(() => new Set(envios.filter(e => e.estado !== "error" && e.tareaId).map(e => e.tareaId!)), [envios]);
  const lista = (tareas?.lista ?? []).filter(t => !resueltas.has(t.id));
  const vacunas = lista.filter(t => t.accion.tipo === "vacuna");
  const n = { atrasado: 0, hoy: 0, pronto: 0 };
  for (const t of lista) n[t.nivel]++;

  const accionable = (t: TareaCampo) => !soloLectura && (t.accion.tipo === "servicio" || t.accion.tipo === "celo" ? puede.servicio : t.accion.tipo === "vacuna" ? puede.vacuna : t.accion.tipo === "tilde" ? puede.tarea
    : t.accion.tipo === "traslados" ? true
    : t.accion.tipo === "diagnostico" ? puede.diagnostico : t.accion.tipo === "parto" ? puede.parto : t.accion.tipo === "destete" ? puede.destete : false);
  function abrir(t: TareaCampo) {
    const a = t.accion;
    if (a.tipo === "servicio") setHoja({ tipo: "servicio", cerda: datos.cerdas.find(c => c.id === a.sowId) ?? { id: a.sowId, caravana: a.caravana }, tareaId: t.id });
    else if (a.tipo === "celo") setHoja({ tipo: "celo", cerda: datos.cerdas.find(c => c.id === a.sowId) ?? { id: a.sowId, caravana: a.caravana }, tareaId: t.id });
    else if (a.tipo === "vacuna") setHoja({ tipo: "vacuna", tarea: t });
    else if (a.tipo === "tilde") setHoja({ tipo: "tarea", tarea: t });
    else if (a.tipo === "traslados") setHoja({ tipo: "traslados" });
    else if (a.tipo === "diagnostico") setHoja({ tipo: "diagnostico", cerda: datos.cerdas.find(c => c.id === a.sowId) ?? { id: a.sowId, caravana: a.caravana }, tareaId: t.id });
    else if (a.tipo === "parto") setHoja({ tipo: "parto", cerda: datos.cerdas.find(c => c.id === a.sowId) ?? { id: a.sowId, caravana: a.caravana }, tareaId: t.id });
    else if (a.tipo === "destete") setHoja({ tipo: "destete", farrowingId: a.farrowingId, tareaId: t.id });
  }

  const hechasHoy = envios.filter(e => e.estado === "enviado");
  const porEnviar = envios.filter(e => e.estado !== "enviado");
  const etiquetaModulo = modulos.find(m => m.clave === modulo)?.etiqueta ?? "";

  return (
    <ContextoDatos.Provider value={datos}>
      <div className="kpc">
        <header className="kpc-top">
          <button type="button" className="kpc-marca-kp kpc-menu-btn" aria-label="Menú" onClick={() => setHoja({ tipo: "menu" })}>
            <IconMenu2 size={19} stroke={1.5} style={{ color: "var(--c-text)", flexShrink: 0 }} /><i aria-hidden /><b>KurPorc</b><span>{granja}</span>
          </button>
          <span className="kpc-top-acciones">
            {!soloLectura && modulo && <button type="button" className="kpc-icono-btn" aria-label="Cargar hablando" onClick={() => setHoja({ tipo: "voz" })}><IconMicrophone size={20} stroke={1.5} /></button>}
            <button type="button" className="kpc-icono-btn" aria-label="Avisos" onClick={() => setHoja({ tipo: "avisos" })}>{avisosActivos ? <IconBellRinging size={21} stroke={1.5} /> : <IconBell size={21} stroke={1.5} />}</button>
          </span>
        </header>

        <Cielo />
        <main className="kpc-main" key={`${vista}-${modulo}`}>
          <div>
            <h1 className="kpc-grande">{vista === "hoy" ? "Hoy" : vista === "cargar" ? "Cargar" : vista === "chat" ? "Chat" : vista === "plantel" ? "Plantel" : "Hechas"}</h1>
            {vista === "hoy" && <div className="kpc-fecha" style={{ textTransform: "capitalize" }}>{new Intl.DateTimeFormat("es-PY", { timeZone: "America/Asuncion", weekday: "long", day: "numeric", month: "long" }).format(new Date())} · {nombre}</div>}
          </div>

          {vista === "plantel" ? (
            puede.plantel ? <Plantel /> : <div className="kpc-nota">Tu usuario no tiene permiso para ver el plantel.</div>
          ) : vista === "chat" ? (
            <ListaChat canales={canales} onAbrir={c => setCharla({ canal: c.canal, etiqueta: c.etiqueta })} />
          ) : !modulo ? (
            <div className="kpc-nota">Tu usuario todavía no tiene un módulo (Gestación, Maternidad, Iniciación o Engorde). Pedile al administrador que te lo habilite en Equipo.</div>
          ) : (
            <>
              {modulos.length > 1 && (vista === "hoy" || vista === "cargar") && (
                <div className="kpc-seg" role="tablist" aria-label="Módulo">
                  {modulos.map(m => <button key={m.clave} type="button" role="tab" aria-selected={modulo === m.clave} onClick={() => elegirModulo(m.clave)}>{m.etiqueta}</button>)}
                </div>
              )}
              {soloLectura && <div className="kpc-nota">Modo solo lectura: no se puede cargar.</div>}
              {(!enLinea || tareas?.copia) && <div className="kpc-nota"><IconWifiOff size={17} stroke={1.8} aria-hidden /><span><strong>Sin señal.</strong> {tareas ? `Lista guardada a las ${hora(tareas.at)}.` : ""} Podés cargar igual.</span></div>}
              {pendientes > 0 && <button type="button" className="kpc-nota" style={{ border: 0, width: "100%", textAlign: "left", cursor: "pointer" }} onClick={() => setVista("hechas")}><IconCloudUpload size={17} stroke={1.8} aria-hidden style={{ color: "var(--c-orange)" }} /><span><strong>{pendientes} por enviar.</strong> Se mandan solas cuando haya señal.</span></button>}

              {vista === "hoy" && (
                <>
                  <div className="kpc-grupo kpc-resumen">
                    {([["atrasado", "Atrasadas"], ["hoy", "Para hoy"], ["pronto", "Próximas"]] as const).map(([k, t]) => (
                      <div key={k}><div className="kpc-num">{tareas ? n[k] : "–"}</div><div className="kpc-num-et"><span className="kpc-punto" style={{ color: COLOR[k] }} />{t}</div></div>
                    ))}
                  </div>
                  {error && <div className="kpc-error">{error}</div>}
                  {!tareas && !error && <div className="kpc-vacio">Cargando…</div>}
                  {tareas && !lista.length && (
                    <div className="kpc-grupo kpc-vacio"><IconCheck size={26} stroke={2} style={{ color: "var(--c-green)" }} aria-hidden /><div style={{ fontWeight: 600, color: "var(--c-text)", marginTop: 4 }}>Todo al día</div><div>No hay pendientes en {etiquetaModulo}.</div></div>
                  )}
                  {lista.length > 0 && GRUPOS.filter(g => lista.some(t => t.grupo === g)).length > 1 && (
                    <div className="kpc-filtros" role="group" aria-label="Filtrar por tipo">
                      <button type="button" className="kpc-chip" aria-pressed={!filtro} onClick={() => setFiltro(null)}>Todas<small>{lista.length}</small></button>
                      {GRUPOS.map(g => { const c = lista.filter(t => t.grupo === g).length; return c ? (
                        <button key={g} type="button" className="kpc-chip" aria-pressed={filtro === g} onClick={() => setFiltro(f => (f === g ? null : g))}>{CORTO[g]}<small>{c}</small></button>
                      ) : null; })}
                    </div>
                  )}
                  {GRUPOS.filter(g => !filtro || g === filtro).map(g => {
                    const todas = lista.filter(t => t.grupo === g);
                    if (!todas.length) return null;
                    const xs = verTodo.has(g) ? todas : todas.slice(0, MOSTRAR);
                    const a = todas.find(t => t.asignadaA)?.asignadaA;
                    return (
                      <Seccion key={g} titulo={`${g} · ${todas.length}${tareas?.jefe && a ? ` · a ${a.join(", ")}` : ""}`}
                        pie={todas.length > xs.length ? <button type="button" className="kpc-link" style={{ fontSize: 13.5, padding: "4px 0" }} onClick={() => setVerTodo(v => new Set(v).add(g))}>Ver las {todas.length - xs.length} restantes</button> : undefined}>
                        {xs.map((t, i) => {
                          const cuerpo = (
                            <>
                              <span className="kpc-punto" style={{ color: COLOR[t.nivel] }} data-vivo={t.nivel === "atrasado" ? "" : undefined} />
                              <span className="kpc-fila-cuerpo">
                                <span className="kpc-fila-titulo" style={{ display: "block" }}>{t.titulo}</span>
                                {(t.detalle || t.donde) && <span className="kpc-fila-sub">{[t.donde, t.detalle].filter(Boolean).join(" · ")}</span>}
                              </span>
                              <span className="kpc-fila-fin" style={{ color: t.nivel === "atrasado" ? "var(--c-red)" : t.nivel === "hoy" ? "var(--c-orange)" : undefined }}>{cuando(t)}</span>
                            </>
                          );
                          const estilo = { ["--sep-izq" as string]: "37px", ["--i" as string]: i } as React.CSSProperties;
                          if (t.accion.tipo === "web") return <Link key={t.id} href={t.accion.href} className="kpc-fila" style={estilo}>{cuerpo}<IconChevronRight size={17} className="kpc-chev" /></Link>;
                          if (accionable(t)) return <button key={t.id} type="button" className="kpc-fila" style={estilo} onClick={() => abrir(t)}>{cuerpo}<IconChevronRight size={17} className="kpc-chev" /></button>;
                          return <div key={t.id} className="kpc-fila" style={estilo}>{cuerpo}</div>;
                        })}
                      </Seccion>
                    );
                  })}
                  {tareas && (
                    <button type="button" className="kpc-link" style={{ alignSelf: "center", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 4, color: "var(--c-text2)" }} onClick={() => void sincronizarYCargar()} disabled={cargando}>
                      <IconRefresh size={14} stroke={1.8} className={cargando ? "animate-spin" : undefined} /> Actualizado {hora(tareas.at)}
                    </button>
                  )}
                </>
              )}

              {vista === "cargar" && (
                <>
                  {!soloLectura && (
                    <Seccion>
                      <Opcion i={0} Icono={IconMicrophone} titulo="Hablando" sub="Decí la carga y la app la completa" onClick={() => setHoja({ tipo: "voz" })} />
                    </Seccion>
                  )}
                  <Seccion pie="Sin señal se guarda en el celular y se envía después. Cada carga queda con tu nombre y su número de operación.">
                    {modulo === "GESTACION" && puede.servicio && <Opcion i={0} Icono={IconFlame} titulo="Celo" sub="Detectado o repetición" onClick={() => setHoja({ tipo: "celo" })} />}
                    {modulo === "GESTACION" && puede.servicio && <Opcion i={1} Icono={IconDna2} titulo="Servicio" sub="Inseminación o monta" onClick={() => setHoja({ tipo: "servicio" })} />}
                    {puede.vacuna && <Opcion i={2} Icono={IconVaccine} titulo="Vacuna" sub="Programadas por Sanidad" fin={vacunas.length ? String(vacunas.length) : undefined} onClick={() => setHoja({ tipo: "vacuna" })} />}
                    {modulo === "GESTACION" && puede.diagnostico && <Opcion i={2} Icono={IconStethoscope} titulo="Diagnóstico" sub="Ecografía: preñada, vacía o dudosa" onClick={() => setHoja({ tipo: "diagnostico" })} />}
                    {modulo === "MATERNIDAD" && puede.parto && <Opcion i={0} Icono={IconHeartPlus} titulo="Parto" sub="Nacidos vivos, muertos y momificados" onClick={() => setHoja({ tipo: "parto" })} />}
                    {modulo === "MATERNIDAD" && puede.muerte && <Opcion i={1} Icono={IconCross} titulo="Muerte de lechones" sub="Cuántos y la causa" onClick={() => setHoja({ tipo: "muerte" })} />}
                    {modulo === "MATERNIDAD" && puede.destete && <Opcion i={2} Icono={IconArrowsSplit2} titulo="Destete" sub="Destetados, peso y a dónde va la madre" onClick={() => setHoja({ tipo: "destete" })} />}
                    <Opcion i={5} Icono={IconClipboardCheck} titulo="Conteo de auditoría" sub="Contar animales y compararlos con el sistema" onClick={() => setHoja({ tipo: "conteo" })} />
                    <Opcion i={4} Icono={IconTruckDelivery} titulo="Traslados" sub={modulo === "GESTACION" ? "Enviar a Maternidad y recibir" : "Enviar y recibir animales"} onClick={() => setHoja({ tipo: "traslados" })} />
                    {puede.alimento && <Opcion i={3} Icono={IconBowl} titulo="Alimento" sub="Entrega de balanceado" onClick={() => setHoja({ tipo: "alimento" })} />}
                  </Seccion>
                </>
              )}
            </>
          )}

          {vista === "hechas" && (
            <>
              {porEnviar.length > 0 && (
                <Seccion titulo="Por enviar" pie="Se mandan solas cuando hay señal. Si una no se pudo guardar, corregila o descartala.">
                  {porEnviar.map(e => (
                    <div key={e.clave} className="kpc-fila" style={{ ["--sep-izq" as string]: "48px" } as React.CSSProperties}>
                      {e.estado === "error" ? <IconAlertCircle size={20} stroke={1.8} style={{ color: "var(--c-red)", flexShrink: 0 }} /> : <IconClock size={20} stroke={1.8} style={{ color: "var(--c-orange)", flexShrink: 0 }} />}
                      <div className="kpc-fila-cuerpo">
                        <div className="kpc-fila-titulo">{e.titulo}</div>
                        <div className="kpc-fila-sub" style={{ color: e.estado === "error" ? "var(--c-red)" : undefined }}>{e.estado === "error" ? e.error : `Guardada a las ${hora(e.creada)} · esperando señal`}</div>
                        {e.estado === "error" && (
                          <div style={{ display: "flex", gap: 12 }}>
                            <button type="button" className="kpc-link" style={{ fontSize: 13.5, padding: "4px 0" }} onClick={() => reintentar(e.clave)}>Reintentar</button>
                            <button type="button" className="kpc-link" style={{ fontSize: 13.5, padding: "4px 0", color: "var(--c-red)" }} onClick={() => descartar(e.clave)}>Descartar</button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </Seccion>
              )}
              <HechasHoy enviadasAca={hechasHoy.length} />
            </>
          )}
        </main>

        <nav className="kpc-tabs" aria-label="Secciones">
          {([["hoy", "Hoy", IconChecklist, n.atrasado + n.hoy], ["cargar", "Cargar", IconCirclePlus, 0], ["plantel", "Plantel", IconListDetails, 0], ["chat", "Chat", IconMessageCircle, sinLeer], ["hechas", "Hechas", IconClock, pendientes]] as const).map(([k, t, Icono, c]) => (
            <button key={k} type="button" onClick={() => setVista(k)} aria-current={vista === k ? "page" : undefined}>
              <Icono size={24} stroke={1.4} aria-hidden />{t}
              {c > 0 && <span className="kpc-insignia" style={k === "hechas" ? { color: "var(--c-orange)" } : undefined}>{c > 99 ? "99+" : c}</span>}
            </button>
          ))}
        </nav>

        {hoja?.tipo === "menu" && (
          <Hoja titulo="Menú" onCerrar={() => setHoja(null)}>
            <Seccion>
              <a href="/dashboard" className="kpc-fila" style={{ ["--sep-izq" as string]: "62px", ["--i" as string]: 0 } as React.CSSProperties}>
                <span className="kpc-tile"><IconWorld size={18} stroke={1.5} /></span>
                <span className="kpc-fila-cuerpo"><span className="kpc-fila-titulo" style={{ display: "block" }}>Ir a KurPorc web</span><span className="kpc-fila-sub">Todos los módulos, informes y configuración</span></span>
                <IconChevronRight size={17} className="kpc-chev" />
              </a>
              {puede.asignar && !soloLectura && (
                <button type="button" className="kpc-fila" onClick={() => setHoja({ tipo: "repartir" })} style={{ ["--sep-izq" as string]: "62px", ["--i" as string]: 1 } as React.CSSProperties}>
                  <span className="kpc-tile"><IconUsersGroup size={18} stroke={1.5} /></span>
                  <span className="kpc-fila-cuerpo"><span className="kpc-fila-titulo" style={{ display: "block" }}>Repartir tareas</span><span className="kpc-fila-sub">Quién hace cada tipo de tarea en cada módulo</span></span>
                  <IconChevronRight size={17} className="kpc-chev" />
                </button>
              )}
              <button type="button" className="kpc-fila" onClick={() => setHoja({ tipo: "avisos" })} style={{ ["--sep-izq" as string]: "62px", ["--i" as string]: 2 } as React.CSSProperties}>
                <span className="kpc-tile">{avisosActivos ? <IconBellRinging size={18} stroke={1.5} /> : <IconBell size={18} stroke={1.5} />}</span>
                <span className="kpc-fila-cuerpo"><span className="kpc-fila-titulo" style={{ display: "block" }}>Avisos</span><span className="kpc-fila-sub">{avisosActivos ? "Activados en este celular" : "Orden de trabajo y chat en el celular"}</span></span>
                <IconChevronRight size={17} className="kpc-chev" />
              </button>
            </Seccion>
            <Instalar prompt={instalar} onUsado={() => setInstalar(null)} />
            <Seccion>
              <button type="button" className="kpc-fila" onClick={() => void signOut({ callbackUrl: "/login?next=/campo" })} style={{ ["--sep-izq" as string]: "62px" } as React.CSSProperties}>
                <span className="kpc-tile"><IconLogout size={18} stroke={1.5} /></span>
                <span className="kpc-fila-cuerpo kpc-fila-titulo">Cerrar sesión</span>
              </button>
            </Seccion>
          </Hoja>
        )}
        {hoja?.tipo === "voz" && (
          <CargarHablando
            datos={datos}
            vacunas={vacunas.flatMap(t => (t.accion.tipo === "vacuna" ? [{ id: t.id, vacuna: t.accion.vacuna, a: t.accion.a }] : []))}
            permitido={{ celo: puede.servicio, servicio: puede.servicio, vacuna: puede.vacuna, alimento: puede.alimento, diagnostico: puede.diagnostico, parto: puede.parto, muerte: puede.muerte, destete: puede.destete }}
            onCerrar={() => setHoja(null)} onSeguir={seguirVoz}
          />
        )}
        {hoja?.tipo === "servicio" && <FormServicio cerdaInicial={hoja.cerda} tareaId={hoja.tareaId} inicial={hoja.inicial} onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "servicio" })} />}
        {hoja?.tipo === "celo" && <FormCelo cerdaInicial={hoja.cerda} tareaId={hoja.tareaId} fechaInicial={hoja.fecha} onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "celo" })} />}
        {hoja?.tipo === "vacuna" && <FormVacuna tarea={hoja.tarea} pendientes={vacunas} onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "vacuna" })} />}
        {/* Maternidad: madre por madre, con la fase de los lechones según el protocolo (lo dictado por voz va al formulario simple) */}
        {hoja?.tipo === "alimento" && modulo === "MATERNIDAD" && !hoja.inicial && <AlimentoMadres onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "alimento" })} />}
        {hoja?.tipo === "alimento" && modulo && (modulo !== "MATERNIDAD" || hoja.inicial) && <FormAlimento modulo={modulo} inicial={hoja.inicial} onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "alimento" })} />}
        {hoja?.tipo === "diagnostico" && <FormDiagnostico cerdaInicial={hoja.cerda} tareaId={hoja.tareaId} inicial={hoja.inicial} onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "diagnostico" })} />}
        {hoja?.tipo === "parto" && <FormParto cerdaInicial={hoja.cerda} tareaId={hoja.tareaId} inicial={hoja.inicial} onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "parto" })} />}
        {hoja?.tipo === "muerte" && <FormMuerte farrowingInicial={hoja.farrowingId} inicial={hoja.inicial} onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "muerte" })} />}
        {hoja?.tipo === "destete" && <FormDestete farrowingInicial={hoja.farrowingId} tareaId={hoja.tareaId} inicial={hoja.inicial} onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "destete" })} />}
        {hoja?.tipo === "conteo" && <ConteoCampo onCerrar={() => setHoja(null)} />}
        {hoja?.tipo === "traslados" && modulo && <FormTraslados modulo={modulo} etiqueta={etiquetaModulo} onCerrar={() => setHoja(null)} onListo={l => terminado(l, { tipo: "traslados" })} />}
        {hoja?.tipo === "repartir" && <Repartir modulos={modulos} inicial={modulo} onCerrar={() => { setHoja(null); void cargarTodo(); }} />}
        {hoja?.tipo === "tarea" && <FormTarea tarea={hoja.tarea} onCerrar={() => setHoja(null)} onListo={l => terminado(l, null)} />}
        {charla && <Conversacion key={charla.canal} canal={charla.canal} etiqueta={charla.etiqueta} soloLectura={soloLectura} onCerrar={cerrarCharla} />}
        {hoja?.tipo === "avisos" &&<Avisos activos={avisosActivos} onCambio={setAvisosActivos} onCerrar={() => setHoja(null)} />}

        {listo && (
          <Hoja titulo="" onCerrar={() => setListo(null)} pie={
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {listo.siguiente && <button type="button" className="kpc-btn" onClick={() => { const s = listo.siguiente!; setListo(null); setHoja({ tipo: "servicio", cerda: datos.cerdas.find(c => c.id === s.cerda.id) ?? s.cerda }); }}>{listo.siguiente.etiqueta}</button>}
              {listo.repetir && <button type="button" className={listo.siguiente ? "kpc-btn kpc-btn-2" : "kpc-btn kpc-btn-2"} onClick={() => { const r = listo.repetir!; setListo(null); setHoja(r); }}>Cargar otra</button>}
              <button type="button" className="kpc-link" style={{ alignSelf: "center" }} onClick={() => { setListo(null); setVista("hoy"); }}>Listo</button>
            </div>
          }>
            <div className="kpc-listo">
              <Trazo color={listo.pendiente ? "var(--c-orange)" : "var(--c-green)"} figura={listo.pendiente ? "nube" : "tilde"} />
              <h3>{listo.pendiente ? "Guardado en el celular" : "Guardado"}</h3>
              <div style={{ fontSize: 15, color: "var(--c-text)" }}>{listo.titulo}</div>
              {listo.codigo && <span className="kpc-op">{listo.codigo}</span>}
              {listo.mensaje && <p style={{ margin: "8px 0 0", fontSize: 14, color: "var(--c-text2)", maxWidth: 360 }}>{listo.mensaje}</p>}
            </div>
            {listo.avisos?.map(a => <div key={a} className="kpc-atencion">{a}</div>)}
          </Hoja>
        )}
      </div>
    </ContextoDatos.Provider>
  );
}

function Opcion({ Icono, titulo, sub, fin, onClick, i = 0 }: { Icono: typeof IconFlame; titulo: string; sub: string; fin?: string; onClick: () => void; i?: number }) {
  return (
    <button type="button" className="kpc-fila" onClick={onClick} style={{ ["--sep-izq" as string]: "62px", ["--i" as string]: i } as React.CSSProperties}>
      <span className="kpc-tile"><Icono size={18} stroke={1.5} /></span>
      <span className="kpc-fila-cuerpo"><span className="kpc-fila-titulo" style={{ display: "block" }}>{titulo}</span><span className="kpc-fila-sub">{sub}</span></span>
      {fin && <span className="kpc-fila-fin">{fin}</span>}
      <IconChevronRight size={17} className="kpc-chev" />
    </button>
  );
}

// ─── Hechas hoy (según la base: desde cualquier celular, la web o el bot) ─────
type OpHoy = { codigo: string; numero: number; titulo: string; detalle: string; modulo: string; quien: string | null; cargada: string; anulada: boolean };
function HechasHoy({ enviadasAca }: { enviadasAca: number }) {
  const [quien, setQuien] = useState<"mias" | "todas">("mias");
  const [filas, setFilas] = useState<{ xs: OpHoy[]; copia: boolean } | null>(null);
  useEffect(() => {
    setFilas(null);
    conCopia<{ filas: OpHoy[] }>(`/api/campo/hechas?quien=${quien}`, `kp-campo-hechas-${quien}`)
      .then(r => setFilas(r ? { xs: r.datos.filas, copia: r.copia } : { xs: [], copia: true }))
      .catch(() => setFilas({ xs: [], copia: true }));
  }, [quien, enviadasAca]);
  return (
    <>
      <div className="kpc-seg" role="tablist" aria-label="De quién">
        <button type="button" role="tab" aria-selected={quien === "mias"} onClick={() => setQuien("mias")}>Mías</button>
        <button type="button" role="tab" aria-selected={quien === "todas"} onClick={() => setQuien("todas")}>Toda la granja</button>
      </div>
      <Seccion titulo={`Cargadas hoy${filas ? ` · ${filas.xs.length}` : ""}`} pie="Todo lo cargado hoy desde cualquier celular, la web o el bot. Si algo quedó mal, se corrige o se anula en Operaciones con su número.">
        {!filas && <div className="kpc-vacio">Cargando…</div>}
        {filas?.copia && <div className="kpc-nota" style={{ margin: 10 }}>Sin señal: es la última copia guardada.</div>}
        {filas && !filas.xs.length && <div className="kpc-vacio">{quien === "mias" ? "Todavía no cargaste nada hoy." : "Hoy todavía no se cargó nada."}</div>}
        {filas?.xs.map((o, i) => (
          <a key={o.numero} href={`/operaciones/${o.numero}`} className="kpc-fila" style={{ ["--sep-izq" as string]: "48px", ["--i" as string]: Math.min(i, 12) } as React.CSSProperties}>
            {o.anulada ? <IconAlertCircle size={20} stroke={1.8} style={{ color: "var(--c-text3)", flexShrink: 0 }} /> : <IconCheck size={20} stroke={2} style={{ color: "var(--c-green)", flexShrink: 0 }} />}
            <span className="kpc-fila-cuerpo">
              <span className="kpc-fila-titulo" style={{ display: "block", textDecoration: o.anulada ? "line-through" : undefined }}>{o.titulo}</span>
              <span className="kpc-fila-sub">{[hora(o.cargada), o.modulo, quien === "todas" ? o.quien ?? "Sin registro" : null, o.anulada ? "Anulada" : null, o.detalle].filter(Boolean).join(" · ")}</span>
            </span>
            <span className="kpc-fila-fin" style={{ color: "var(--c-accent)", fontWeight: 600 }}>{o.codigo}</span>
          </a>
        ))}
      </Seccion>
    </>
  );
}

// ─── Instalar en el celular ──────────────────────────────────────────────────
function Instalar({ prompt, onUsado }: { prompt: { prompt: () => Promise<void> } | null; onUsado: () => void }) {
  const [entorno, setEntorno] = useState<{ ios: boolean; instalada: boolean } | null>(null);
  const [pasos, setPasos] = useState(false);
  useEffect(() => {
    setEntorno({
      ios: /iPhone|iPad|iPod/.test(navigator.userAgent),
      instalada: window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true,
    });
  }, []);
  if (!entorno) return null;
  if (entorno.instalada) {
    return (
      <Seccion titulo="Instalar en el celular" pie="Ya está instalada: la abrís desde el ícono KurPorc de la pantalla de inicio.">
        <div className="kpc-fila" style={{ ["--sep-izq" as string]: "62px" } as React.CSSProperties}>
          <span className="kpc-tile"><IconCheck size={18} stroke={1.8} /></span><span className="kpc-fila-cuerpo kpc-fila-titulo">Instalada</span>
        </div>
      </Seccion>
    );
  }
  // Android con Chrome: instala con un toque. iPhone: Apple no deja instalar con un botón, se hace desde Safari (pasos).
  const lista: { Icono: typeof IconDots; texto: React.ReactNode }[] = entorno.ios ? [
    { Icono: IconDots, texto: <>Abajo a la derecha, tocá <strong>los tres puntitos (•••)</strong>. En iPhone más viejos, el botón <strong>Compartir</strong> (cuadrado con flecha hacia arriba).</> },
    { Icono: IconShare2, texto: <>Tocá <strong>Compartir</strong>.</> },
    { Icono: IconSquarePlus, texto: <>Bajá un poco y tocá <strong>«Agregar a inicio»</strong> (si no aparece, tocá «Ver más»).</> },
    { Icono: IconApps, texto: <>Tocá <strong>Agregar</strong>. Listo: aparece el ícono <strong>KurPorc</strong> en la pantalla de inicio y desde ahí se abre como app (también los avisos).</> },
  ] : [
    { Icono: IconDots, texto: <>Arriba a la derecha de Chrome, tocá <strong>los tres puntitos (⋮)</strong>.</> },
    { Icono: IconSquarePlus, texto: <>Tocá <strong>«Instalar app»</strong> o <strong>«Agregar a la pantalla principal»</strong>.</> },
    { Icono: IconApps, texto: <>Confirmá con <strong>Instalar</strong>. Aparece el ícono <strong>KurPorc</strong> entre tus apps.</> },
  ];
  return (
    <Seccion titulo="Instalar en el celular" pie={entorno.ios && !pasos ? "En iPhone Apple no permite instalar con un botón: se hace en 4 toques desde Safari." : undefined}>
      <button type="button" className="kpc-fila" aria-expanded={pasos} onClick={() => { if (prompt && !entorno.ios) { void prompt.prompt(); onUsado(); } else setPasos(p => !p); }} style={{ ["--sep-izq" as string]: "62px" } as React.CSSProperties}>
        <span className="kpc-tile"><IconDownload size={18} stroke={1.5} /></span>
        <span className="kpc-fila-cuerpo"><span className="kpc-fila-titulo" style={{ display: "block" }}>{prompt && !entorno.ios ? "Instalar KurPorc Campo" : "Agregar a la pantalla de inicio"}</span><span className="kpc-fila-sub">{prompt && !entorno.ios ? "Un toque y queda como app" : pasos ? "Seguí estos pasos" : "Tocá para ver cómo"}</span></span>
        <IconChevronRight size={17} className="kpc-chev" style={{ transform: pasos ? "rotate(90deg)" : undefined }} />
      </button>
      {pasos && lista.map((p, i) => (
        <div key={i} className="kpc-fila" style={{ ["--sep-izq" as string]: "62px", ["--i" as string]: i, alignItems: "flex-start" } as React.CSSProperties}>
          <span className="kpc-tile" style={{ fontSize: 13, fontWeight: 600 }}>{i + 1}</span>
          <span className="kpc-fila-cuerpo" style={{ fontSize: 14, lineHeight: 1.4, paddingTop: 6 }}>{p.texto}</span>
          <p.Icono size={20} stroke={1.4} style={{ color: "var(--c-text2)", flexShrink: 0, marginTop: 7 }} aria-hidden />
        </div>
      ))}
    </Seccion>
  );
}

// ─── Avisos en el celular ────────────────────────────────────────────────────
function claveBytes(b64: string) {
  const s = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(s); const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function Avisos({ activos, onCambio, onCerrar }: { activos: boolean; onCambio: (v: boolean) => void; onCerrar: () => void }) {
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const soporta = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && typeof Notification !== "undefined";
  const esIOS = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
  const instalada = typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
  const bloqueados = soporta && Notification.permission === "denied";

  async function activar() {
    setOcupado(true); setMsg(null);
    try {
      const permiso = await Notification.requestPermission();
      if (permiso !== "granted") throw new Error("No se dio permiso para los avisos.");
      const reg = await navigator.serviceWorker.ready;
      const { publica } = await (await fetch("/api/campo/avisos", { cache: "no-store" })).json();
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveBytes(publica) });
      const r = await fetch("/api/campo/avisos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      if (!r.ok) throw new Error("No se pudo guardar la suscripción.");
      onCambio(true); setMsg({ ok: true, texto: "Listo: vas a recibir la orden de trabajo cada mañana a las 6." });
    } catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "No se pudieron activar." }); }
    finally { setOcupado(false); }
  }
  async function desactivar() {
    setOcupado(true);
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await fetch("/api/campo/avisos", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
    onCambio(false); setOcupado(false); setMsg(null);
  }
  async function probar() {
    setOcupado(true); setMsg(null);
    const r = await fetch("/api/campo/avisos/probar", { method: "POST" }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setMsg(r?.ok ? { ok: true, texto: "Aviso enviado: tiene que aparecer en unos segundos. Si no aparece, revisá en los ajustes del celular que las notificaciones de KurPorc estén permitidas y que no esté en modo Concentración / No molestar." }
      : { ok: false, texto: !r ? "Sin señal: probá de nuevo con conexión." : j?.error ?? "No se pudo enviar el aviso de prueba." });
    if (r && !r.ok && /volvé a activarlos|no está suscripto/.test(j?.error ?? "")) onCambio(false);
    setOcupado(false);
  }

  return (
    <Hoja titulo="Avisos" onCerrar={onCerrar} pie={
      soporta && !bloqueados && !(esIOS && !instalada) ? (
        activos
          ? <div style={{ display: "flex", flexDirection: "column", gap: 8 }}><button type="button" className="kpc-btn kpc-btn-2" disabled={ocupado} onClick={() => void probar()}>Mandar un aviso de prueba</button><button type="button" className="kpc-link" style={{ alignSelf: "center", color: "var(--c-red)" }} disabled={ocupado} onClick={() => void desactivar()}>Desactivar en este celular</button></div>
          : <button type="button" className="kpc-btn" disabled={ocupado} onClick={() => void activar()}>{ocupado ? "Activando…" : "Activar avisos"}</button>
      ) : undefined
    }>
      <div className="kpc-listo" style={{ paddingTop: 12 }}>
        <Trazo color={activos ? "var(--c-green)" : "var(--c-text)"} figura="campana" />
        <h3>{activos ? "Avisos activados" : "Avisos en el celular"}</h3>
        <p style={{ margin: 0, fontSize: 14, color: "var(--c-text2)", maxWidth: 380 }}>Te llega: la orden de trabajo cada mañana a las 6, los mensajes nuevos del chat y los animales que te envían para recibir. Funciona sin Play Store ni App Store: en Android y en iPhone con la app agregada a la pantalla de inicio. Hay que activarlo una vez en cada celular.</p>
      </div>
      {!soporta && !esIOS && <div className="kpc-nota">Este navegador no permite avisos. Usá Chrome en Android.</div>}
      {esIOS && !instalada && <div className="kpc-nota">En iPhone, primero agregá la app a la pantalla de inicio (Safari → Compartir → Agregar a inicio) y abrila desde el ícono. Ahí aparece la opción de activar los avisos.</div>}
      {bloqueados && <div className="kpc-nota">Los avisos están bloqueados para esta app. Habilitalos en los ajustes del celular (Notificaciones → KurPorc) y volvé a entrar.</div>}
      {msg && <div className={msg.ok ? "kpc-nota" : "kpc-error"}>{msg.texto}</div>}
    </Hoja>
  );
}

/** Fondo: puntitos de contorno que suben despacio (posiciones fijas para que el servidor y el celular coincidan). */
const PUNTOS = [[6, 22, 0, 4, 14], [14, 30, -9, 6, -20], [23, 26, -3, 3, 10], [31, 34, -17, 7, -12], [40, 24, -6, 4, 18], [48, 38, -22, 5, -16], [57, 28, -12, 3, 12],
  [65, 32, -2, 6, -10], [72, 25, -19, 4, 16], [80, 36, -8, 5, -18], [88, 29, -14, 3, 8], [94, 33, -25, 6, -14]];
function Cielo() {
  return (
    <div className="kpc-cielo" aria-hidden>
      {PUNTOS.map(([izq, dur, ret, tam, x], i) => <span key={i} style={{ left: `${izq}%`, ["--d" as string]: `${dur}s`, ["--r" as string]: `${ret}s`, ["--t" as string]: `${tam}px`, ["--x" as string]: `${x}px` } as React.CSSProperties} />)}
    </div>
  );
}

/** Ícono que se dibuja solo: un círculo y adentro una tilde, una nube con flecha o una campana. */
function Trazo({ color, figura }: { color: string; figura: "tilde" | "nube" | "campana" }) {
  const d = figura === "tilde" ? "M23 37 L32 46 L50 27" : figura === "nube" ? "M36 46 V28 M28 35 L36 27 L44 35" : "M28 42 V33 a8 8 0 0 1 16 0 V42 L46 45 H26 Z M33 48 a3 3 0 0 0 6 0";
  return (
    <svg className="kpc-listo-icono" viewBox="0 0 72 72" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="36" cy="36" r="34" />
      <path d={d} strokeWidth={2} />
    </svg>
  );
}
