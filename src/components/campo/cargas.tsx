"use client";
// KurPorc Campo · las cargas (celo, servicio, vacuna, alimento, tarea hecha). Cada una en una hoja que sube desde abajo.
// Todas se guardan con cargar(): con señal se mandan ya; sin señal quedan en el celular y se mandan solas después.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { IconSearch, IconCheck, IconVaccine } from "@tabler/icons-react";
import { InputNumero } from "@/components/ui/input-numero";
import type { TareaCampo, ModuloCampo } from "@/lib/campo/hoy";
import type { DatosNutricionDia } from "@/lib/nutricion/dia";
import { cargar, conCopia, hoyISO } from "./almacen";
import type { TipoCarga, Respuesta } from "@/lib/campo/registrar";
import { normalizar } from "@/lib/campo/voz";

export type Cerda = { id: string; caravana: string; estado?: string; donde?: string | null; partos?: number; servida?: boolean };
export type Verraco = { id: string; codigo: string; genetica: string | null };
export type Camada = { id: string; sowId: string; caravana: string; lechones: number; nacidosVivos: number; dias: number; donde: string | null };
export type DatosCampo = { cerdas: Cerda[]; verracos: Verraco[]; camadas?: Camada[] };
export type Listo = Respuesta & { pendiente?: boolean };
export type Base = { onCerrar: () => void; onListo: (l: Listo) => void };

export const ContextoDatos = createContext<DatosCampo>({ cerdas: [], verracos: [] });
const fechaTxt = (iso: string) => iso.split("-").reverse().join("/");

/** Guarda la carga y arma lo que muestra la pantalla de «Guardado». Si el servidor la rechaza, devuelve el motivo. */
export async function guardarCarga(tipo: TipoCarga, datos: unknown, titulo: string, tareaId?: string): Promise<Listo | string> {
  const r = await cargar(tipo, datos, titulo, tareaId);
  if (r.estado === "error") return r.error;
  if (r.estado === "pendiente") return { titulo, codigo: null, pendiente: true, mensaje: "Sin señal: quedó guardado en el celular y se envía solo cuando vuelva la conexión." };
  return r.respuesta;
}

// ─── Piezas ──────────────────────────────────────────────────────────────────
export function Hoja({ titulo, onCerrar, pie, children }: { titulo: string; onCerrar: () => void; pie?: React.ReactNode; children: React.ReactNode }) {
  useEffect(() => {
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = o; window.removeEventListener("keydown", esc); };
  }, [onCerrar]);

  // Deslizar hacia abajo para cerrar: desde la barrita de arriba, o desde el contenido si ya está arriba del todo
  const velo = useRef<HTMLDivElement>(null), hoja = useRef<HTMLDivElement>(null), cuerpo = useRef<HTMLDivElement>(null);
  const arrastre = useRef<{ y0: number; t0: number; dy: number; activo: boolean; desdeBarra: boolean } | null>(null);
  const mover = (dy: number, animar: boolean) => {
    const h = hoja.current, v = velo.current;
    if (!h || !v) return;
    h.style.transition = v.style.transition = animar ? "transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.28s" : "none";
    h.style.transform = dy > 0 ? `translateY(${dy}px)` : "";
    v.style.backgroundColor = dy > 0 ? `rgba(0, 0, 0, ${Math.max(0, 0.12 * (1 - dy / 400))})` : "";
  };
  const alTocar = (e: React.TouchEvent) => {
    const desdeBarra = !!(e.target as HTMLElement).closest(".kpc-hoja-barra") && !(e.target as HTMLElement).closest("button");
    arrastre.current = { y0: e.touches[0].clientY, t0: Date.now(), dy: 0, activo: false, desdeBarra };
  };
  const alMover = (e: React.TouchEvent) => {
    const a = arrastre.current;
    if (!a) return;
    const dy = e.touches[0].clientY - a.y0;
    if (!a.activo) {
      // Solo arrastra si va hacia abajo y (empezó en la barra o el contenido está arriba del todo)
      if (dy > 6 && (a.desdeBarra || (cuerpo.current?.scrollTop ?? 0) <= 0)) a.activo = true;
      else if (Math.abs(dy) > 6) { arrastre.current = null; return; }
      else return;
    }
    a.dy = Math.max(0, dy);
    mover(a.dy, false);
  };
  const alSoltar = () => {
    const a = arrastre.current;
    arrastre.current = null;
    if (!a?.activo) return;
    const rapido = a.dy / Math.max(1, Date.now() - a.t0) > 0.6;
    if (a.dy > 120 || (a.dy > 40 && rapido)) { mover(window.innerHeight, true); setTimeout(onCerrar, 220); }
    else mover(0, true);
  };

  return (
    <div className="kpc-velo" ref={velo} onClick={e => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="kpc-hoja" ref={hoja} role="dialog" aria-modal="true" aria-label={titulo} onTouchStart={alTocar} onTouchMove={alMover} onTouchEnd={alSoltar} onTouchCancel={alSoltar}>
        <div className="kpc-hoja-barra">
          <button type="button" className="kpc-link" onClick={onCerrar}>Cancelar</button>
          <h2>{titulo}</h2>
          <span />
        </div>
        <div className="kpc-hoja-cuerpo" ref={cuerpo}><div>{children}</div></div>
        {pie && <div className="kpc-hoja-pie"><div>{pie}</div></div>}
      </div>
    </div>
  );
}

export function Seccion({ titulo, pie, sinGrupo, children }: { titulo?: string; pie?: React.ReactNode; sinGrupo?: boolean; children: React.ReactNode }) {
  return (
    <section className="kpc-seccion">
      {titulo && <h3 className="kpc-seccion-h">{titulo}</h3>}
      {sinGrupo ? children : <div className="kpc-grupo">{children}</div>}
      {pie && <p className="kpc-seccion-pie">{pie}</p>}
    </section>
  );
}

export function Segmentado<T extends string>({ valor, onCambio, opciones }: { valor: T; onCambio: (v: T) => void; opciones: [T, string][] }) {
  return (
    <div className="kpc-seg" role="group">
      {opciones.map(([v, t]) => <button key={v} type="button" aria-pressed={valor === v} onClick={() => onCambio(v)}>{t}</button>)}
    </div>
  );
}

export function Fecha({ valor, onCambio }: { valor: string; onCambio: (v: string) => void }) {
  const [otra, setOtra] = useState(valor !== hoyISO() && valor !== hoyISO(-1));
  const modo = otra ? "otra" : valor === hoyISO() ? "hoy" : "ayer";
  return (
    <Seccion titulo="Fecha" sinGrupo>
      <Segmentado valor={modo} opciones={[["hoy", "Hoy"], ["ayer", "Ayer"], ["otra", "Otra fecha"]]}
        onCambio={m => { setOtra(m === "otra"); if (m === "hoy") onCambio(hoyISO()); if (m === "ayer") onCambio(hoyISO(-1)); }} />
      {otra && (
        <div className="kpc-grupo"><label className="kpc-campo"><span>Fecha</span>
          <input type="date" className="kpc-entrada" value={valor} max={hoyISO()} onChange={e => e.target.value && onCambio(e.target.value)} /></label></div>
      )}
    </Seccion>
  );
}

export function Nota({ valor, onCambio }: { valor: string; onCambio: (v: string) => void }) {
  return (
    <label className="kpc-campo" style={{ alignItems: "flex-start" }}>
      <textarea className="kpc-entrada" rows={2} maxLength={300} placeholder="Nota (opcional)" value={valor} onChange={e => onCambio(e.target.value)} />
    </label>
  );
}

export const Falla = ({ texto }: { texto: string | null }) => (texto ? <div role="alert" className="kpc-error">{texto}</div> : null);
export const Guardar = ({ ocupado, texto, onClick }: { ocupado: boolean; texto: string; onClick: () => void }) => (
  <button type="button" className="kpc-btn" disabled={ocupado} onClick={onClick}>{ocupado ? "Guardando…" : texto}</button>
);

/** Buscar la cerda por la caravana en la lista guardada en el celular (anda sin señal): alcanza con los últimos números. */
export function ElegirCerda({ valor, onCambio }: { valor: Cerda | null; onCambio: (c: Cerda | null) => void }) {
  const { cerdas } = useContext(ContextoDatos);
  const [q, setQ] = useState("");
  const lista = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    const rango = (c: Cerda) => { const k = c.caravana.toLowerCase(); return k === t ? 0 : k.endsWith(t) ? 1 : k.startsWith(t) ? 2 : 3; };
    return cerdas.filter(c => c.caravana.toLowerCase().includes(t)).sort((a, b) => rango(a) - rango(b)).slice(0, 8);
  }, [q, cerdas]);
  const sub = (c: Cerda) => [c.estado, c.partos !== undefined ? `${c.partos} parto${c.partos === 1 ? "" : "s"}` : null, c.donde].filter(Boolean).join(" · ");

  if (valor) {
    return (
      <Seccion titulo="Cerda">
        <div className="kpc-fila">
          <div className="kpc-fila-cuerpo">
            <div style={{ fontSize: 17, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{valor.caravana}</div>
            {sub(valor) && <div className="kpc-fila-sub">{sub(valor)}</div>}
          </div>
          <button type="button" className="kpc-link" onClick={() => { onCambio(null); setQ(""); }}>Cambiar</button>
        </div>
      </Seccion>
    );
  }
  return (
    <Seccion titulo="Cerda" sinGrupo>
      <label className="kpc-buscar">
        <IconSearch size={17} stroke={1.5} aria-hidden />
        <input type="search" inputMode="numeric" autoComplete="off" autoFocus placeholder="Caravana (alcanza con los últimos números)" value={q} onChange={e => setQ(e.target.value)} aria-label="Caravana" />
      </label>
      {q.trim() && (
        <div className="kpc-grupo">
          {!lista.length && <div className="kpc-vacio" style={{ padding: 16 }}>{cerdas.length ? `No hay una cerda activa con «${q.trim()}».` : "Todavía no se descargaron las cerdas: abrí la app una vez con señal."}</div>}
          {lista.map((c, i) => (
            <button key={c.id} type="button" className="kpc-fila" onClick={() => onCambio(c)} style={{ ["--i" as string]: i } as React.CSSProperties}>
              <span style={{ fontSize: 16, fontWeight: 600, minWidth: 56, fontVariantNumeric: "tabular-nums" }}>{c.caravana}</span>
              <span className="kpc-fila-cuerpo kpc-fila-sub" style={{ marginTop: 0 }}>{sub(c)}</span>
            </button>
          ))}
        </div>
      )}
    </Seccion>
  );
}

// ─── Servicio ────────────────────────────────────────────────────────────────
export function FormServicio({ cerdaInicial, tareaId, inicial, onCerrar, onListo }: Base & { cerdaInicial?: Cerda; tareaId?: string; inicial?: { monta?: boolean; verraco?: string; fecha?: string } }) {
  const { verracos } = useContext(ContextoDatos);
  const [cerda, setCerda] = useState<Cerda | null>(cerdaInicial ?? null);
  const [tipo, setTipo] = useState<"AI" | "NATURAL_MOUNT">(inicial?.monta ? "NATURAL_MOUNT" : "AI");
  const [verraco, setVerraco] = useState(() => { if (inicial?.verraco) return inicial.verraco; try { return localStorage.getItem("kp-campo-verraco") ?? ""; } catch { return ""; } });
  const [dosis, setDosis] = useState("");
  const [peso, setPeso] = useState("");
  const [fecha, setFecha] = useState(inicial?.fecha ?? hoyISO());
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function guardar() {
    if (!cerda) return setError("Elegí la cerda.");
    if (!verraco) return setError(tipo === "AI" ? "Elegí de qué verraco es el semen." : "Elegí el verraco.");
    setOcupado(true); setError(null);
    try { localStorage.setItem("kp-campo-verraco", verraco); } catch { /* sin almacenamiento */ }
    const r = await guardarCarga("servicio", { sowId: cerda.id, fecha, tipo, verraco, dosis: dosis || undefined, peso: peso ? Number(peso) : undefined, nota: nota || undefined },
      `${tipo === "AI" ? "Inseminación" : "Monta"} · ${cerda.caravana}`, tareaId);
    if (typeof r === "string") { setError(r); setOcupado(false); } else onListo(r);
  }

  return (
    <Hoja titulo="Servicio" onCerrar={onCerrar} pie={<Guardar ocupado={ocupado} texto="Guardar" onClick={() => void guardar()} />}>
      <ElegirCerda valor={cerda} onCambio={setCerda} />
      <Segmentado valor={tipo} onCambio={setTipo} opciones={[["AI", "Inseminación"], ["NATURAL_MOUNT", "Monta"]]} />
      <Seccion titulo={tipo === "AI" ? "Semen del verraco" : "Verraco"} sinGrupo>
        {!verracos.length ? <div className="kpc-nota">No hay verracos cargados en el plantel.</div> : (
          <div className="kpc-chips">
            {verracos.map(v => (
              <button key={v.id} type="button" className="kpc-chip" aria-pressed={verraco === v.codigo} onClick={() => setVerraco(v.codigo)}>
                {v.codigo}{v.genetica && <small>{v.genetica}</small>}
              </button>
            ))}
          </div>
        )}
      </Seccion>
      <Fecha valor={fecha} onCambio={setFecha} />
      <Seccion titulo="Más datos" pie="Cada dosis se carga aparte: la app te dice cuál del ciclo es. Queda a tu nombre.">
        {tipo === "AI" && <label className="kpc-campo"><span>Código de la dosis</span><input className="kpc-entrada" value={dosis} maxLength={60} onChange={e => setDosis(e.target.value)} placeholder="Opcional" /></label>}
        <label className="kpc-campo"><span>Peso (kg)</span><InputNumero className="kpc-entrada" value={peso} onChange={e => setPeso(e.target.value)} decimales placeholder="Opcional" /></label>
        <Nota valor={nota} onCambio={setNota} />
      </Seccion>
      <Falla texto={error} />
    </Hoja>
  );
}

// ─── Celo ────────────────────────────────────────────────────────────────────
export function FormCelo({ cerdaInicial, tareaId, fechaInicial, onCerrar, onListo }: Base & { cerdaInicial?: Cerda; tareaId?: string; fechaInicial?: string }) {
  const [cerda, setCerda] = useState<Cerda | null>(cerdaInicial ?? null);
  const [fecha, setFecha] = useState(fechaInicial ?? hoyISO());
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function guardar() {
    if (!cerda) return setError("Elegí la cerda.");
    setOcupado(true); setError(null);
    const r = await guardarCarga("celo", { sowId: cerda.id, fecha, nota: nota || undefined }, `Celo · ${cerda.caravana}`, tareaId);
    if (typeof r === "string") { setError(r); setOcupado(false); }
    else onListo({ ...r, siguiente: r.siguiente ?? { etiqueta: `Servir la ${cerda.caravana}`, cerda } });
  }
  return (
    <Hoja titulo="Celo" onCerrar={onCerrar} pie={<Guardar ocupado={ocupado} texto="Guardar" onClick={() => void guardar()} />}>
      <ElegirCerda valor={cerda} onCambio={setCerda} />
      {cerda?.servida && <div className="kpc-atencion">Está servida: se carga como <strong>repetición de celo</strong> y queda vacía para volver a servirla.</div>}
      <Fecha valor={fecha} onCambio={setFecha} />
      <Seccion><Nota valor={nota} onCambio={setNota} /></Seccion>
      <Falla texto={error} />
    </Hoja>
  );
}

// ─── Vacuna ──────────────────────────────────────────────────────────────────
type Lote = { id: string; numeroLote: string | null; cantidadActual: number; fechaVencimiento: string; vencido: boolean };
const COLOR_NIVEL = { atrasado: "var(--c-red)", hoy: "var(--c-orange)", pronto: "var(--c-text3)" };
export const cuando = (t: TareaCampo) => (t.nivel === "atrasado" ? `${-t.enDias} d atrasada` : t.enDias <= 0 ? "Hoy" : t.enDias === 1 ? "Mañana" : `En ${t.enDias} d`);

export function FormVacuna({ tarea, pendientes, onCerrar, onListo }: Base & { tarea?: TareaCampo; pendientes: TareaCampo[] }) {
  const [elegida, setElegida] = useState<TareaCampo | null>(tarea ?? null);
  const a = elegida?.accion.tipo === "vacuna" ? elegida.accion : null;
  const [dosis, setDosis] = useState(a ? String(a.dosis) : "");
  const [lotes, setLotes] = useState<Lote[] | null>(null);
  const [lote, setLote] = useState("");
  const [fecha, setFecha] = useState(hoyISO());
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!a) return;
    setDosis(String(a.dosis));
    conCopia<Lote[]>(`/api/sanidad/lotes?vacunaId=${encodeURIComponent(a.vacunaId)}`, `kp-campo-lotes-${a.vacunaId}`).then(r => {
      const usables = (r?.datos ?? []).filter(l => !l.vencido && l.cantidadActual > 0);
      setLotes(usables); if (usables.length === 1) setLote(usables[0].id);
    }).catch(() => setLotes([]));
  }, [a?.eventoId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function guardar() {
    if (!a || !elegida) return;
    const n = Number(dosis);
    if (!n || n <= 0) return setError("Cargá cuántas dosis aplicaste.");
    setOcupado(true); setError(null);
    const r = await guardarCarga("vacuna", { eventoId: a.eventoId, dosis: n, loteId: lote || undefined, fecha, nota: nota || undefined }, `${a.vacuna} · ${a.a}`, elegida.id);
    if (typeof r === "string") { setError(r); setOcupado(false); } else onListo(r);
  }

  if (!a) {
    return (
      <Hoja titulo="Vacunas" onCerrar={onCerrar}>
        <Seccion titulo="Por aplicar" pie="Las programa Sanidad según el protocolo de cada etapa.">
          {!pendientes.length && <div className="kpc-vacio">No hay vacunas programadas para estos días.</div>}
          {pendientes.map((t, i) => (
            <button key={t.id} type="button" className="kpc-fila" onClick={() => setElegida(t)} style={{ ["--sep-izq" as string]: "37px", ["--i" as string]: i } as React.CSSProperties}>
              <span className="kpc-punto" style={{ color: COLOR_NIVEL[t.nivel] }} />
              <span className="kpc-fila-cuerpo"><span className="kpc-fila-titulo">{t.titulo}</span><span className="kpc-fila-sub" style={{ display: "block" }}>{t.detalle}</span></span>
              <span className="kpc-fila-fin" style={{ color: t.nivel === "atrasado" ? "var(--c-red)" : undefined }}>{cuando(t)}</span>
            </button>
          ))}
        </Seccion>
      </Hoja>
    );
  }
  return (
    <Hoja titulo="Vacuna" onCerrar={onCerrar} pie={<Guardar ocupado={ocupado} texto="Guardar" onClick={() => void guardar()} />}>
      <Seccion>
        <div className="kpc-fila">
          <span className="kpc-tile"><IconVaccine size={18} stroke={1.5} /></span>
          <div className="kpc-fila-cuerpo"><div className="kpc-fila-titulo">{a.vacuna}</div><div className="kpc-fila-sub">{[a.a, elegida?.detalle].filter(Boolean).join(" · ")}</div></div>
        </div>
      </Seccion>
      <Seccion>
        <label className="kpc-campo"><span>Dosis aplicadas</span><InputNumero className="kpc-entrada" inputMode="numeric" value={dosis} onChange={e => setDosis(e.target.value)} /></label>
        <label className="kpc-campo"><span>Frasco</span>
          <select className="kpc-entrada" value={lote} onChange={e => setLote(e.target.value)}>
            <option value="">{lotes === null ? "Cargando…" : lotes.length ? "No descontar" : "Sin stock cargado"}</option>
            {(lotes ?? []).map(l => <option key={l.id} value={l.id}>{l.numeroLote ?? "Lote"} · quedan {l.cantidadActual.toLocaleString("es-PY")} · vence {fechaTxt(l.fechaVencimiento.slice(0, 10))}</option>)}
          </select>
        </label>
      </Seccion>
      <Fecha valor={fecha} onCambio={setFecha} />
      <Seccion><Nota valor={nota} onCambio={setNota} /></Seccion>
      <Falla texto={error} />
    </Hoja>
  );
}

// ─── Alimento ────────────────────────────────────────────────────────────────
const NUTRICION: Record<ModuloCampo, string[]> = {
  GESTACION: ["GESTACION"], MATERNIDAD: ["MATERNIDAD_HEMBRAS", "MATERNIDAD_LECHONES"], INICIACION: ["INICIACION"], ENGORDE: ["ENGORDE"],
};

export function FormAlimento({ modulo, inicial, onCerrar, onListo }: Base & { modulo: ModuloCampo; inicial?: { kg?: number; fecha?: string; texto?: string } }) {
  const [fecha, setFecha] = useState(inicial?.fecha ?? hoyISO());
  const [datos, setDatos] = useState<DatosNutricionDia | null>(null);
  const [sinDatos, setSinDatos] = useState(false);
  const [tipoId, setTipoId] = useState("");
  const [camada, setCamada] = useState("");
  const [kg, setKg] = useState(inicial?.kg ? String(inicial.kg) : "");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    conCopia<DatosNutricionDia>(`/api/nutricion/dia?fecha=${hoyISO()}`, "kp-campo-nutricion")
      .then(r => { if (r) setDatos(r.datos); else setSinDatos(true); })
      .catch(e => setError(e instanceof Error ? e.message : "No se pudo cargar."));
  }, []);
  const tipos = useMemo(() => (datos?.tipos ?? []).filter(t => NUTRICION[modulo].includes(t.modulo)), [datos, modulo]);
  useEffect(() => {
    if (tipoId || !tipos.length) return;
    // Dicho por voz: el balanceado cuyo nombre aparece en lo que dijo (si es uno solo)
    const dicho = inicial?.texto ? normalizar(inicial.texto) : "";
    const porNombre = dicho ? tipos.filter(t => normalizar(t.nombre).split(" ").some(w => w.length >= 4 && dicho.includes(w))) : [];
    if (porNombre.length === 1) setTipoId(porNombre[0].id);
    else if (tipos.length === 1) setTipoId(tipos[0].id);
  }, [tipos, tipoId, inicial?.texto]);
  const tipo = tipos.find(t => t.id === tipoId);
  const yaHoy = datos && datos.fecha === fecha ? datos.registros.filter(r => r.feedTypeId === tipoId && !r.anulado).reduce((s, r) => s + r.kg, 0) : 0;

  async function guardar() {
    if (!tipo) return setError("Elegí el balanceado.");
    const n = Number(kg);
    if (!n || n <= 0) return setError("Cargá cuántos kg entregaste.");
    setOcupado(true); setError(null);
    const cerda = datos?.cerdas.find(c => c.farrowingId === camada);
    const r = await guardarCarga("alimento", { feedTypeId: tipo.id, farrowingId: camada || null, kg: n, fecha, nombre: tipo.nombre },
      `${n.toLocaleString("es-PY")} kg · ${tipo.nombre}${cerda ? ` · ${cerda.caravana}` : ""}`);
    if (typeof r === "string") { setError(r); setOcupado(false); } else onListo(r);
  }

  return (
    <Hoja titulo="Alimento" onCerrar={onCerrar} pie={<Guardar ocupado={ocupado || !datos} texto="Guardar" onClick={() => void guardar()} />}>
      {!datos && !error && !sinDatos && <div className="kpc-vacio">Cargando…</div>}
      {sinDatos && <div className="kpc-nota">Abrí esta pantalla una vez con señal para tener la lista de balanceados en el celular.</div>}
      {datos && (
        <Seccion titulo="Balanceado" pie={!tipos.length ? "No hay balanceados para este módulo: se configuran en Sanidad y Nutrición." : undefined}>
          {tipos.map(t => (
            <button key={t.id} type="button" className="kpc-fila" onClick={() => setTipoId(t.id)} aria-pressed={tipoId === t.id}>
              <span className="kpc-fila-cuerpo kpc-fila-titulo">{t.nombre}</span>
              <span className="kpc-fila-fin" style={{ color: t.stockKg > 0 ? undefined : "var(--c-red)" }}>{t.stockKg > 0 ? `${Math.round(t.stockKg).toLocaleString("es-PY")} kg` : "sin stock"}</span>
              <span style={{ width: 20, display: "inline-flex" }}>{tipoId === t.id && <IconCheck size={18} stroke={2.2} className="kpc-marca" />}</span>
            </button>
          ))}
        </Seccion>
      )}
      <Seccion pie={tipo && yaHoy > 0 ? `Ese día ya se entregaron ${yaHoy.toLocaleString("es-PY")} kg de ${tipo.nombre}.` : undefined}>
        <label className="kpc-campo"><span>Kilos</span><InputNumero className="kpc-entrada" value={kg} onChange={e => setKg(e.target.value)} decimales placeholder="0" style={{ fontSize: 20, fontWeight: 600 }} /></label>
        {tipo?.modulo === "MATERNIDAD_HEMBRAS" && (datos?.cerdas.length ?? 0) > 0 && (
          <label className="kpc-campo"><span>Cerda</span>
            <select className="kpc-entrada" value={camada} onChange={e => setCamada(e.target.value)}>
              <option value="">Toda la sala</option>
              {datos!.cerdas.map(c => <option key={c.farrowingId} value={c.farrowingId}>{c.caravana} · {c.lechones} lechones</option>)}
            </select>
          </label>
        )}
      </Seccion>
      <Fecha valor={fecha} onCambio={setFecha} />
      <Falla texto={error} />
    </Hoja>
  );
}

// ─── Tarea hecha ─────────────────────────────────────────────────────────────
export function FormTarea({ tarea, onCerrar, onListo }: Base & { tarea: TareaCampo }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function hecha() {
    if (tarea.accion.tipo !== "tilde") return;
    setOcupado(true); setError(null);
    const r = await guardarCarga("tarea", { tareaId: tarea.accion.tareaId, titulo: tarea.titulo }, tarea.titulo, tarea.id);
    if (typeof r === "string") { setError(r); setOcupado(false); } else onListo(r);
  }
  return (
    <Hoja titulo="Tarea" onCerrar={onCerrar} pie={<Guardar ocupado={ocupado} texto="Marcar como hecha" onClick={() => void hecha()} />}>
      <Seccion>
        <div className="kpc-fila"><div className="kpc-fila-cuerpo">
          <div className="kpc-fila-titulo">{tarea.titulo}</div>
          {tarea.detalle && <div className="kpc-fila-sub" style={{ WebkitLineClamp: "unset" }}>{tarea.detalle}</div>}
        </div></div>
      </Seccion>
      <Falla texto={error} />
    </Hoja>
  );
}
