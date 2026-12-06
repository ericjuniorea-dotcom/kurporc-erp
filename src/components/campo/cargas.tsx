"use client";
// KurPorc Campo · las cargas: celo, servicio, vacuna y alimento. Cada una en una hoja a pantalla completa, con botones
// grandes; al guardar devuelve el número de operación.
import { useEffect, useState } from "react";
import { IconX, IconSearch, IconMapPin } from "@tabler/icons-react";
import { InputNumero } from "@/components/ui/input-numero";
import { registrarConsumo } from "@/app/acciones/nutricion";
import type { TareaCampo, ModuloCampo } from "@/lib/campo/hoy";
import type { DatosNutricionDia } from "@/lib/nutricion/dia";

export type Cerda = { id: string; caravana: string; estado?: string; donde?: string | null; partos?: number; servida?: boolean };
export type Listo = { titulo: string; codigo: string | null; mensaje?: string; avisos?: string[]; siguiente?: { etiqueta: string; cerda: Cerda } };
type Base = { onCerrar: () => void; onListo: (l: Listo) => void };

export const botonGrande: React.CSSProperties = { height: 50, fontSize: 15, fontWeight: 600, width: "100%" };
const etiqueta: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: "var(--text-secondary)", display: "block", marginBottom: 6 };
const campo: React.CSSProperties = { height: 48, fontSize: 16, width: "100%" }; // 16 px: el iPhone no hace zoom al tocar
const caja: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };

export const hoyISO = (offset = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion" }).format(new Date(Date.now() + offset * 86_400_000));
const fechaTxt = (iso: string) => iso.split("-").reverse().join("/");

/** fetch con JSON: devuelve el cuerpo o tira el mensaje de error en castellano. */
export async function pedir<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try { r = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } }); }
  catch { throw new Error("Sin conexión. Revisá la señal y probá de nuevo."); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) throw new Error("Tu sesión se cerró: volvé a ingresar.");
  if (!r.ok) throw new Error(typeof j?.error === "string" ? j.error : "No se pudo guardar. Probá de nuevo.");
  return j as T;
}

export function Hoja({ titulo, onCerrar, pie, children }: { titulo: string; onCerrar: () => void; pie?: React.ReactNode; children: React.ReactNode }) {
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = o; }; }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label={titulo} style={{ position: "fixed", inset: 0, zIndex: 40, background: "var(--bg-base)", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "calc(env(safe-area-inset-top) + 8px) 8px 8px 16px", background: "var(--bg-surface)", borderBottom: "0.5px solid var(--border-default)" }}>
        <h2 style={{ margin: 0, flex: 1, fontSize: 17, fontWeight: 600 }}>{titulo}</h2>
        <button type="button" onClick={onCerrar} aria-label="Cerrar" style={{ width: 44, height: 44, background: "none", border: "none", cursor: "pointer", color: "var(--text-secondary)", display: "flex", alignItems: "center", justifyContent: "center" }}><IconX size={24} /></button>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
        <div style={{ maxWidth: 560, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>{children}</div>
      </div>
      {pie && <div style={{ padding: "10px 16px calc(10px + env(safe-area-inset-bottom))", background: "var(--bg-surface)", borderTop: "0.5px solid var(--border-default)" }}><div style={{ maxWidth: 560, margin: "0 auto" }}>{pie}</div></div>}
    </div>
  );
}

function Opciones<T extends string>({ valor, onCambio, opciones }: { valor: T; onCambio: (v: T) => void; opciones: [T, string][] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${opciones.length}, 1fr)`, gap: 6 }}>
      {opciones.map(([v, t]) => (
        <button key={v} type="button" onClick={() => onCambio(v)} aria-pressed={valor === v}
          style={{ height: 46, borderRadius: "var(--radius-md)", fontSize: 14.5, fontWeight: 600, cursor: "pointer",
            border: `1.5px solid ${valor === v ? "var(--accent)" : "var(--border-default)"}`, background: valor === v ? "var(--accent-subtle)" : "var(--bg-surface)", color: valor === v ? "var(--accent-text)" : "var(--text-secondary)" }}>{t}</button>
      ))}
    </div>
  );
}

function Fecha({ valor, onCambio }: { valor: string; onCambio: (v: string) => void }) {
  const otra = valor !== hoyISO() && valor !== hoyISO(-1);
  return (
    <div>
      <span style={etiqueta}>Fecha</span>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.3fr", gap: 6 }}>
        {([[hoyISO(), "Hoy"], [hoyISO(-1), "Ayer"]] as const).map(([v, t]) => (
          <button key={t} type="button" onClick={() => onCambio(v)} aria-pressed={valor === v}
            style={{ height: 46, borderRadius: "var(--radius-md)", fontSize: 14.5, fontWeight: 600, cursor: "pointer", border: `1.5px solid ${valor === v ? "var(--accent)" : "var(--border-default)"}`,
              background: valor === v ? "var(--accent-subtle)" : "var(--bg-surface)", color: valor === v ? "var(--accent-text)" : "var(--text-secondary)" }}>{t}</button>
        ))}
        <input type="date" className="kp-input" aria-label="Otra fecha" value={valor} max={hoyISO()} onChange={e => e.target.value && onCambio(e.target.value)}
          style={{ height: 46, fontSize: 15, borderColor: otra ? "var(--accent)" : undefined }} />
      </div>
    </div>
  );
}

function Nota({ valor, onCambio }: { valor: string; onCambio: (v: string) => void }) {
  return (
    <label>
      <span style={etiqueta}>Nota (opcional)</span>
      <textarea className="kp-input" rows={2} maxLength={300} value={valor} onChange={e => onCambio(e.target.value)} style={{ width: "100%", fontSize: 16, padding: 10, resize: "vertical" }} />
    </label>
  );
}

function Falla({ texto }: { texto: string | null }) {
  return texto ? <div role="alert" className="kp-alert kp-alert-danger" style={{ fontSize: 14 }}>{texto}</div> : null;
}

/** Buscar la cerda por la caravana: alcanza con los últimos números. */
function ElegirCerda({ valor, onCambio }: { valor: Cerda | null; onCambio: (c: Cerda | null) => void }) {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<Cerda[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (valor || !q.trim()) { setLista(null); return; }
    const t = setTimeout(() => {
      pedir<{ cerdas: Cerda[] }>(`/api/campo/cerdas?q=${encodeURIComponent(q.trim())}`).then(r => { setLista(r.cerdas); setError(null); }).catch(e => setError(e instanceof Error ? e.message : "No se pudo buscar."));
    }, 250);
    return () => clearTimeout(t);
  }, [q, valor]);

  if (valor) {
    return (
      <div>
        <span style={etiqueta}>Cerda</span>
        <div style={{ ...caja, padding: "10px 12px", display: "flex", alignItems: "center", gap: 10, borderColor: "var(--accent)" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 20, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{valor.caravana}</div>
            {(valor.estado || valor.donde) && <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{[valor.estado, valor.partos !== undefined ? `${valor.partos} parto${valor.partos === 1 ? "" : "s"}` : null, valor.donde].filter(Boolean).join(" · ")}</div>}
          </div>
          <button type="button" className="btn" style={{ height: 40, fontSize: 13 }} onClick={() => { onCambio(null); setQ(""); }}>Cambiar</button>
        </div>
      </div>
    );
  }
  return (
    <div>
      <label htmlFor="kp-campo-cerda" style={etiqueta}>Cerda (caravana)</label>
      <div style={{ position: "relative" }}>
        <IconSearch size={18} style={{ position: "absolute", left: 12, top: 15, color: "var(--text-muted)" }} aria-hidden />
        <input id="kp-campo-cerda" className="kp-input" type="search" inputMode="numeric" autoComplete="off" autoFocus placeholder="Ej.: 1446 o solo 46"
          value={q} onChange={e => setQ(e.target.value)} style={{ ...campo, paddingLeft: 38 }} />
      </div>
      <Falla texto={error} />
      {lista && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
          {!lista.length && <div style={{ fontSize: 13.5, color: "var(--text-muted)", padding: 8 }}>No hay una cerda activa con «{q}».</div>}
          {lista.map(c => (
            <button key={c.id} type="button" onClick={() => onCambio(c)}
              style={{ ...caja, padding: "10px 12px", minHeight: 56, display: "flex", alignItems: "center", gap: 12, cursor: "pointer", textAlign: "left", color: "var(--text-primary)" }}>
              <span style={{ fontSize: 19, fontWeight: 700, minWidth: 64, fontVariantNumeric: "tabular-nums" }}>{c.caravana}</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: "var(--text-secondary)" }}>
                {c.estado}{c.partos !== undefined ? ` · ${c.partos} parto${c.partos === 1 ? "" : "s"}` : ""}
                {c.donde && <span style={{ display: "flex", alignItems: "center", gap: 3, color: "var(--text-muted)" }}><IconMapPin size={12} aria-hidden />{c.donde}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Servicio ────────────────────────────────────────────────────────────────
type Verraco = { id: string; identCode: string; caravanaCode: string | null; erpCode: string | null; geneticLine: string | null; plantelState: string | null; isActive?: boolean };

export function FormServicio({ cerdaInicial, onCerrar, onListo }: Base & { cerdaInicial?: Cerda }) {
  const [cerda, setCerda] = useState<Cerda | null>(cerdaInicial ?? null);
  const [tipo, setTipo] = useState<"AI" | "NATURAL_MOUNT">("AI");
  const [verracos, setVerracos] = useState<Verraco[] | null>(null);
  const [verraco, setVerraco] = useState("");
  const [dosis, setDosis] = useState("");
  const [peso, setPeso] = useState("");
  const [fecha, setFecha] = useState(hoyISO());
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    try { const v = localStorage.getItem("kp-campo-verraco"); if (v) setVerraco(v); } catch { /* sin almacenamiento */ }
    pedir<Verraco[]>("/api/plantel/verracos").then(xs => setVerracos(xs.filter(v => v.isActive !== false && v.plantelState !== "CULLED" && v.plantelState !== "DEAD"))).catch(() => setVerracos([]));
  }, []);
  const codigo = (v: Verraco) => v.caravanaCode || v.identCode;

  async function guardar() {
    if (!cerda) return setError("Elegí la cerda.");
    if (!verraco) return setError(tipo === "AI" ? "Elegí de qué verraco es el semen." : "Elegí el verraco de la monta.");
    setOcupado(true); setError(null);
    try {
      const r = await pedir<{ codigo: string | null; mensaje: string; avisos: string[] }>("/api/campo/servicio", { method: "POST",
        body: JSON.stringify({ sowId: cerda.id, fecha, tipo, verraco, dosis: dosis || undefined, peso: peso ? Number(peso) : undefined, nota: nota || undefined }) });
      try { localStorage.setItem("kp-campo-verraco", verraco); } catch { /* sin almacenamiento */ }
      onListo({ titulo: `${tipo === "AI" ? "Inseminación" : "Monta"} de la ${cerda.caravana}`, codigo: r.codigo, mensaje: r.mensaje, avisos: r.avisos });
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar."); setOcupado(false); }
  }

  return (
    <Hoja titulo="Servicio" onCerrar={onCerrar} pie={<button type="button" className="btn btn-primary" style={botonGrande} disabled={ocupado} onClick={() => void guardar()}>{ocupado ? "Guardando…" : "Guardar el servicio"}</button>}>
      <ElegirCerda valor={cerda} onCambio={setCerda} />
      <div><span style={etiqueta}>Tipo</span><Opciones valor={tipo} onCambio={setTipo} opciones={[["AI", "Inseminación"], ["NATURAL_MOUNT", "Monta"]]} /></div>
      <div>
        <span style={etiqueta}>{tipo === "AI" ? "Semen del verraco" : "Verraco"}</span>
        {verracos === null ? <div style={{ fontSize: 13, color: "var(--text-muted)" }}>Cargando verracos…</div>
          : !verracos.length ? <div style={{ fontSize: 13, color: "var(--text-muted)" }}>No hay verracos cargados en el plantel. Pedile al encargado que los cargue.</div>
          : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 6 }}>
              {verracos.map(v => (
                <button key={v.id} type="button" onClick={() => setVerraco(codigo(v))} aria-pressed={verraco === codigo(v)}
                  style={{ minHeight: 52, borderRadius: "var(--radius-md)", cursor: "pointer", padding: "6px 4px", border: `1.5px solid ${verraco === codigo(v) ? "var(--accent)" : "var(--border-default)"}`,
                    background: verraco === codigo(v) ? "var(--accent-subtle)" : "var(--bg-surface)", color: verraco === codigo(v) ? "var(--accent-text)" : "var(--text-primary)" }}>
                  <div style={{ fontSize: 15.5, fontWeight: 700 }}>{codigo(v)}</div>
                  {v.geneticLine && <div style={{ fontSize: 11, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{v.geneticLine}</div>}
                </button>
              ))}
            </div>
          )}
      </div>
      <Fecha valor={fecha} onCambio={setFecha} />
      {tipo === "AI" && (
        <label><span style={etiqueta}>Código de la dosis (opcional)</span>
          <input className="kp-input" value={dosis} maxLength={60} onChange={e => setDosis(e.target.value)} style={campo} placeholder="El que trae el pomo" /></label>
      )}
      <label><span style={etiqueta}>Peso de la cerda en kg (opcional)</span>
        <InputNumero className="kp-input" value={peso} onChange={e => setPeso(e.target.value)} decimales style={campo} placeholder="Ej.: 180" /></label>
      <Nota valor={nota} onCambio={setNota} />
      <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>Cada dosis se carga aparte: la app te dice cuál del ciclo es. Queda a tu nombre como quien sirvió.</p>
      <Falla texto={error} />
    </Hoja>
  );
}

// ─── Celo ────────────────────────────────────────────────────────────────────
export function FormCelo({ cerdaInicial, onCerrar, onListo }: Base & { cerdaInicial?: Cerda }) {
  const [cerda, setCerda] = useState<Cerda | null>(cerdaInicial ?? null);
  const [fecha, setFecha] = useState(hoyISO());
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function guardar() {
    if (!cerda) return setError("Elegí la cerda.");
    setOcupado(true); setError(null);
    try {
      const r = await pedir<{ codigo: string | null; mensaje: string; repeticion: boolean }>("/api/campo/celo", { method: "POST", body: JSON.stringify({ sowId: cerda.id, fecha, nota: nota || undefined }) });
      onListo({ titulo: r.repeticion ? `Repetición de celo de la ${cerda.caravana}` : `Celo de la ${cerda.caravana}`, codigo: r.codigo, mensaje: r.mensaje,
        siguiente: { etiqueta: `Servir la ${cerda.caravana} ahora`, cerda } });
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar."); setOcupado(false); }
  }
  return (
    <Hoja titulo="Celo" onCerrar={onCerrar} pie={<button type="button" className="btn btn-primary" style={botonGrande} disabled={ocupado} onClick={() => void guardar()}>{ocupado ? "Guardando…" : "Guardar el celo"}</button>}>
      <ElegirCerda valor={cerda} onCambio={setCerda} />
      {cerda?.servida && <div className="kp-alert kp-alert-warning" style={{ fontSize: 13.5 }}>Esta cerda está servida: se va a cargar como <strong>repetición de celo</strong> y queda vacía para volver a servirla.</div>}
      <Fecha valor={fecha} onCambio={setFecha} />
      <Nota valor={nota} onCambio={setNota} />
      <Falla texto={error} />
    </Hoja>
  );
}

// ─── Vacuna ──────────────────────────────────────────────────────────────────
type Lote = { id: string; numeroLote: string | null; cantidadActual: number; fechaVencimiento: string; vencido: boolean };

export function FormVacuna({ tarea, pendientes, nombreCompleto, onCerrar, onListo }: Base & { tarea?: TareaCampo; pendientes: TareaCampo[]; nombreCompleto: string }) {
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
    pedir<Lote[]>(`/api/sanidad/lotes?vacunaId=${encodeURIComponent(a.vacunaId)}`).then(xs => {
      const usables = xs.filter(l => !l.vencido && l.cantidadActual > 0);
      setLotes(usables); if (usables.length === 1) setLote(usables[0].id);
    }).catch(() => setLotes([]));
  }, [a?.eventoId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function guardar() {
    if (!a || !elegida) return;
    const n = Number(dosis);
    if (!n || n <= 0) return setError("Cargá cuántas dosis aplicaste.");
    setOcupado(true); setError(null);
    try {
      const r = await pedir<{ codigo: string | null }>(`/api/sanidad/eventos/${a.eventoId}/aplicar`, { method: "POST",
        body: JSON.stringify({ dosisAplicadas: n, responsable: nombreCompleto, fechaAplicacion: `${fecha}T12:00:00Z`, loteVacunaId: lote || undefined, observaciones: nota ? `${nota} (KurPorc Campo)` : "KurPorc Campo" }) });
      onListo({ titulo: `${a.vacuna} · ${a.a}`, codigo: r.codigo, mensaje: `${n} dosis aplicadas.` });
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar."); setOcupado(false); }
  }

  if (!a) {
    return (
      <Hoja titulo="Vacunas por aplicar" onCerrar={onCerrar}>
        {!pendientes.length && <div style={{ ...caja, padding: 20, fontSize: 14, color: "var(--text-muted)", textAlign: "center" }}>No hay vacunas programadas para estos días en este módulo. Las programa Sanidad según el protocolo.</div>}
        {pendientes.map(t => (
          <button key={t.id} type="button" onClick={() => setElegida(t)} style={{ ...caja, padding: 12, textAlign: "left", cursor: "pointer", color: "var(--text-primary)", display: "flex", flexDirection: "column", gap: 3,
            borderLeft: `4px solid ${t.nivel === "atrasado" ? "var(--danger)" : t.nivel === "hoy" ? "var(--warning)" : "var(--border-default)"}` }}>
            <span style={{ fontSize: 15, fontWeight: 600 }}>{t.titulo}</span>
            <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>{t.detalle}{t.nivel === "atrasado" ? ` · atrasada ${-t.enDias} días` : t.enDias > 0 ? ` · en ${t.enDias} días` : " · hoy"}</span>
          </button>
        ))}
      </Hoja>
    );
  }
  return (
    <Hoja titulo="Aplicar vacuna" onCerrar={onCerrar} pie={<button type="button" className="btn btn-primary" style={botonGrande} disabled={ocupado} onClick={() => void guardar()}>{ocupado ? "Guardando…" : "Guardar la vacunación"}</button>}>
      <div style={{ ...caja, padding: 12 }}>
        <div style={{ fontSize: 17, fontWeight: 700 }}>{a.vacuna}</div>
        <div style={{ fontSize: 14, color: "var(--text-secondary)" }}>{a.a}</div>
        {elegida?.detalle && <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 2 }}>{elegida.detalle}</div>}
      </div>
      <label><span style={etiqueta}>Dosis aplicadas</span>
        <InputNumero className="kp-input" inputMode="numeric" value={dosis} onChange={e => setDosis(e.target.value)} style={campo} /></label>
      <label><span style={etiqueta}>Frasco / lote del botiquín</span>
        <select className="kp-input" value={lote} onChange={e => setLote(e.target.value)} style={{ ...campo, appearance: "auto" }}>
          <option value="">{lotes === null ? "Cargando…" : lotes.length ? "Sin descontar del botiquín" : "No hay lotes con stock"}</option>
          {(lotes ?? []).map(l => <option key={l.id} value={l.id}>{l.numeroLote ?? "Lote"} · quedan {l.cantidadActual.toLocaleString("es-PY")} · vence {fechaTxt(l.fechaVencimiento.slice(0, 10))}</option>)}
        </select>
      </label>
      <Fecha valor={fecha} onCambio={setFecha} />
      <Nota valor={nota} onCambio={setNota} />
      <Falla texto={error} />
    </Hoja>
  );
}

// ─── Alimento ────────────────────────────────────────────────────────────────
const NUTRICION: Record<ModuloCampo, string[]> = {
  GESTACION: ["GESTACION"], MATERNIDAD: ["MATERNIDAD_HEMBRAS", "MATERNIDAD_LECHONES"], INICIACION: ["INICIACION"], ENGORDE: ["ENGORDE"],
};

export function FormAlimento({ modulo, onCerrar, onListo }: Base & { modulo: ModuloCampo }) {
  const [fecha, setFecha] = useState(hoyISO());
  const [datos, setDatos] = useState<DatosNutricionDia | null>(null);
  const [tipoId, setTipoId] = useState("");
  const [camada, setCamada] = useState("");
  const [kg, setKg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    setDatos(null);
    pedir<DatosNutricionDia>(`/api/nutricion/dia?fecha=${fecha}`).then(setDatos).catch(e => setError(e instanceof Error ? e.message : "No se pudo cargar."));
  }, [fecha]);
  const tipos = (datos?.tipos ?? []).filter(t => NUTRICION[modulo].includes(t.modulo));
  useEffect(() => { if (tipos.length === 1 && !tipoId) setTipoId(tipos[0].id); }, [tipos, tipoId]);
  const tipo = tipos.find(t => t.id === tipoId);
  const yaHoy = (datos?.registros ?? []).filter(r => r.feedTypeId === tipoId && !r.anulado).reduce((s, r) => s + r.kg, 0);

  async function guardar() {
    if (!tipo) return setError("Elegí el balanceado.");
    const n = Number(kg);
    if (!n || n <= 0) return setError("Cargá cuántos kg entregaste.");
    setOcupado(true); setError(null);
    const r = await registrarConsumo({ fecha, feedTypeId: tipo.id, farrowingId: camada || null, kg: n }).catch(() => ({ ok: false as const, error: "No se pudo guardar. Revisá la señal." }));
    if (!r.ok) { setError(r.error); setOcupado(false); return; }
    const cerda = datos?.cerdas.find(c => c.farrowingId === camada);
    onListo({ titulo: `${n.toLocaleString("es-PY")} kg de ${tipo.nombre}${cerda ? ` · cerda ${cerda.caravana}` : ""}`, codigo: r.codigo ?? null, mensaje: "Se descontó del inventario.", avisos: r.aviso ? [r.aviso] : undefined });
  }

  return (
    <Hoja titulo="Entrega de alimento" onCerrar={onCerrar} pie={<button type="button" className="btn btn-primary" style={botonGrande} disabled={ocupado || !datos} onClick={() => void guardar()}>{ocupado ? "Guardando…" : "Guardar la entrega"}</button>}>
      {!datos && !error && <div style={{ fontSize: 13, color: "var(--text-muted)" }}>Cargando balanceados…</div>}
      {datos && !tipos.length && <div style={{ ...caja, padding: 16, fontSize: 14, color: "var(--text-muted)" }}>No hay balanceados configurados para este módulo. Se configuran en Sanidad y Nutrición → Plan de alimentación.</div>}
      {tipos.length > 0 && (
        <div>
          <span style={etiqueta}>Balanceado</span>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {tipos.map(t => (
              <button key={t.id} type="button" onClick={() => setTipoId(t.id)} aria-pressed={tipoId === t.id}
                style={{ minHeight: 54, borderRadius: "var(--radius-md)", cursor: "pointer", padding: "8px 12px", textAlign: "left", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8,
                  border: `1.5px solid ${tipoId === t.id ? "var(--accent)" : "var(--border-default)"}`, background: tipoId === t.id ? "var(--accent-subtle)" : "var(--bg-surface)", color: "var(--text-primary)" }}>
                <span style={{ fontSize: 15, fontWeight: 600 }}>{t.nombre}</span>
                <span style={{ fontSize: 12, color: t.stockKg > 0 ? "var(--text-muted)" : "var(--danger-text)", flexShrink: 0 }}>{t.stockKg > 0 ? `quedan ${Math.round(t.stockKg).toLocaleString("es-PY")} kg` : "sin stock"}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {tipo?.modulo === "MATERNIDAD_HEMBRAS" && (datos?.cerdas.length ?? 0) > 0 && (
        <label><span style={etiqueta}>Cerda (opcional)</span>
          <select className="kp-input" value={camada} onChange={e => setCamada(e.target.value)} style={{ ...campo, appearance: "auto" }}>
            <option value="">Toda la sala</option>
            {datos!.cerdas.map(c => <option key={c.farrowingId} value={c.farrowingId}>{c.caravana} · {c.lechones} lechones · día {c.dias}</option>)}
          </select>
        </label>
      )}
      <label><span style={etiqueta}>Kilos entregados</span>
        <InputNumero className="kp-input" value={kg} onChange={e => setKg(e.target.value)} decimales style={{ ...campo, fontSize: 20, fontWeight: 600 }} placeholder="0" /></label>
      {tipo && yaHoy > 0 && <div style={{ fontSize: 13, color: "var(--text-muted)" }}>Ese día ya se entregaron {yaHoy.toLocaleString("es-PY")} kg de {tipo.nombre}.</div>}
      <Fecha valor={fecha} onCambio={setFecha} />
      <Falla texto={error} />
    </Hoja>
  );
}
