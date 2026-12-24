"use client";
// Auditoría de la granja (web): los conteos, abrir uno nuevo, contar, ver diferencias con qué hacer, resolverlas con
// el número de la operación que las explica, cerrar e imprimir la planilla y el acta.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { IconPrinter, IconPlus, IconLoader2, IconCheck, IconAlertTriangle, IconArrowLeft, IconSearch } from "@tabler/icons-react";
import type { DetalleConteo, FilaConteo } from "@/lib/auditoria/conteo";

const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };
const fh = (iso: string | null) => (iso ? new Intl.DateTimeFormat("es-PY", { timeZone: "America/Asuncion", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "—");
const n = (x: number) => x.toLocaleString("es-PY");
const MODULO: Record<string, string> = { PLANTEL: "Plantel", MATERNIDAD: "Maternidad", INICIACION: "Iniciación", ENGORDE: "Engorde" };
const unidad = (m: string) => (m === "ENGORDE" ? "Cerdos" : m === "PLANTEL" ? "Animales" : "Lechones");
const mesTxt = (m: string) => new Intl.DateTimeFormat("es-PY", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-15T12:00:00Z`));
type NoCont = { mes: string; modulo: string; faltan: number; sinResolver: number; conteos: number };

export function PanelAuditoria({ inicial, soloLectura }: { inicial: string | null; soloLectura: boolean }) {
  const [lista, setLista] = useState<{ conteos: FilaConteo[]; dirige: boolean; noContabilizados: NoCont[] } | null>(null);
  const [abierto, setAbierto] = useState<string | null>(inicial);
  const [error, setError] = useState<string | null>(null);
  const cargar = useCallback(() => {
    fetch("/api/auditoria/conteos", { cache: "no-store" }).then(r => r.json()).then(setLista).catch(() => setError("No se pudo cargar."));
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  if (abierto) return <Conteo id={abierto} soloLectura={soloLectura} onVolver={() => { setAbierto(null); cargar(); history.replaceState(null, "", "/auditoria"); }} />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)", maxWidth: 820 }}>
        Contá lo que hay en la granja y comparalo con el sistema. Lo ideal: que cuente alguien distinto de quien carga y <strong>a ciegas</strong> (sin ver lo que dice el sistema).
        Recomendado: <strong>Maternidad cada semana</strong> y el <strong>plantel cada mes</strong>. Las diferencias no se acomodan: se carga lo que faltó (la muerte, la baja, el traslado) y se anota su número de operación.
      </p>
      {error && <div className="kp-alert kp-alert-error">{error}</div>}
      {lista?.dirige && !soloLectura && <Nuevo onAbierto={id => setAbierto(id)} />}
      {lista && lista.noContabilizados.length > 0 && (
        <section style={{ ...tarjeta, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "baseline" }}>
            <h3 style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>Animales no contabilizados</h3>
            <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Los que faltaron en los conteos cerrados · la meta es 0 sin resolver</span>
          </div>
          <table className="kp-table">
            <thead><tr><th>Mes</th><th>Módulo</th><th style={{ textAlign: "right" }}>Conteos</th><th style={{ textAlign: "right" }}>Faltaron</th><th style={{ textAlign: "right" }}>Sin explicar</th></tr></thead>
            <tbody>{lista.noContabilizados.map(f => (
              <tr key={`${f.mes}-${f.modulo}`}>
                <td style={{ textTransform: "capitalize" }}>{mesTxt(f.mes)}</td><td>{MODULO[f.modulo] ?? f.modulo}</td>
                <td style={{ textAlign: "right" }}>{f.conteos}</td><td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{n(f.faltan)}</td>
                <td style={{ textAlign: "right", fontWeight: 600, color: f.sinResolver ? "var(--danger-text)" : "var(--success-text)" }}>{f.sinResolver ? n(f.sinResolver) : "0 ✓"}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      )}
      <section style={{ ...tarjeta, overflowX: "auto" }}>
        <table className="kp-table" style={{ minWidth: 760 }}>
          <thead><tr><th>Conteo</th><th>Módulo</th><th>Abierto</th><th>Estado</th><th style={{ textAlign: "right" }}>Contados</th><th style={{ textAlign: "right" }}>Diferencias</th><th /></tr></thead>
          <tbody>
            {!lista && <tr><td colSpan={7} style={{ padding: 18, textAlign: "center", color: "var(--text-muted)" }}><IconLoader2 size={15} className="animate-spin" /> Cargando…</td></tr>}
            {lista && !lista.conteos.length && <tr><td colSpan={7} style={{ padding: 18, textAlign: "center", color: "var(--text-muted)" }}>Todavía no se hizo ningún conteo.</td></tr>}
            {lista?.conteos.map(c => (
              <tr key={c.id} style={{ cursor: "pointer" }} onClick={() => setAbierto(c.id)}>
                <td style={{ fontWeight: 600, color: "var(--accent-text)", whiteSpace: "nowrap" }}>{c.codigo}</td>
                <td>{c.etiquetaModulo}{c.ciego && <span style={{ fontSize: 10.5, color: "var(--text-muted)" }}> · a ciegas</span>}</td>
                <td style={{ fontSize: 12, whiteSpace: "nowrap" }}>{fh(c.abierto)}<div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{c.creadoPor}</div></td>
                <td>{c.estado === "ABIERTO" ? <span className="badge badge-warn">Contando</span> : <span className="badge badge-ok">Cerrado {fh(c.cerrado).slice(0, 10)}</span>}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{n(c.resumen.contados)} de {n(c.resumen.renglones)}</td>
                <td style={{ textAlign: "right", fontWeight: 600, color: c.resumen.diferencias ? "var(--danger-text)" : "var(--success-text)" }}>{c.resumen.diferencias ? n(c.resumen.diferencias) : c.resumen.contados ? "Coincide" : "—"}</td>
                <td style={{ textAlign: "right" }}><span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Abrir ›</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Nuevo({ onAbierto }: { onAbierto: (id: string) => void }) {
  const [modulo, setModulo] = useState("MATERNIDAD");
  const [ciego, setCiego] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function abrir() {
    setOcupado(true); setError(null);
    const r = await fetch("/api/auditoria/conteos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ modulo, ciego }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setOcupado(false);
    if (!r?.ok) { setError(j?.error ?? "No se pudo abrir."); return; }
    onAbierto(j.id);
  }
  return (
    <section style={{ ...tarjeta, padding: 14, display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
      <label style={{ flex: "1 1 220px" }}><span className="kp-label">Qué contar</span>
        <select className="kp-input" value={modulo} onChange={e => setModulo(e.target.value)}>
          <option value="MATERNIDAD">Maternidad: los lechones de cada madre</option>
          <option value="PLANTEL">Plantel: cada hembra y verraco por caravana</option>
          <option value="INICIACION">Iniciación: los lechones de cada lote</option>
          <option value="ENGORDE">Engorde: los cerdos de cada lote</option>
        </select></label>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, paddingBottom: 8 }}>
        <input type="checkbox" checked={ciego} onChange={e => setCiego(e.target.checked)} /> A ciegas (quien cuenta no ve lo que dice el sistema)
      </label>
      <button type="button" className="btn btn-primary" style={{ height: 36 }} disabled={ocupado} onClick={() => void abrir()}>
        {ocupado ? <IconLoader2 size={13} className="animate-spin" /> : <IconPlus size={13} />} Abrir conteo
      </button>
      {error && <div className="kp-alert kp-alert-error" style={{ width: "100%" }}>{error}</div>}
    </section>
  );
}

function Conteo({ id, soloLectura, onVolver }: { id: string; soloLectura: boolean; onVolver: () => void }) {
  const [d, setD] = useState<(DetalleConteo & { dirige: boolean }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<"todos" | "diferencias" | "sin">("todos");
  const [q, setQ] = useState("");
  const [extra, setExtra] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const cargar = useCallback(() => {
    fetch(`/api/auditoria/conteos/${id}`, { cache: "no-store" }).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); setD(j); }).catch(e => setError(e instanceof Error ? e.message : "No se pudo cargar."));
  }, [id]);
  useEffect(() => { cargar(); }, [cargar]);

  const abiertoYPuedo = d?.estado === "ABIERTO" && !soloLectura;
  async function anotar(itemId: string, contado: number | null) {
    setD(x => (x ? { ...x, items: x.items.map(i => (i.id === itemId ? { ...i, contado } : i)) } : x));
    const r = await fetch(`/api/auditoria/conteos/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId, contado }) }).catch(() => null);
    if (!r?.ok) setError("No se pudo guardar un conteo. Revisá la señal y volvé a intentar.");
    cargar();
  }
  async function accion(cuerpo: object, ok?: () => void) {
    setOcupado(true); setError(null);
    const r = await fetch(`/api/auditoria/conteos/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setOcupado(false);
    if (!r?.ok) { setError(j?.error ?? "No se pudo."); return; }
    ok?.(); cargar();
  }

  const items = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (d?.items ?? []).filter(i => (!t || i.etiqueta.toLowerCase().includes(t)) && (filtro === "todos" || (filtro === "diferencias" ? !!i.diferencia : i.contado === null)));
  }, [d, q, filtro]);

  if (error && !d) return <div className="kp-alert kp-alert-error">{error}</div>;
  if (!d) return <div style={{ padding: 24, color: "var(--text-muted)" }}><IconLoader2 size={15} className="animate-spin" /> Cargando…</div>;
  const r = d.resumen;
  const esCamada = d.modulo !== "PLANTEL"; // se cuenta una cantidad por renglón (madre o lote)
  const u = unidad(d.modulo);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" className="btn" onClick={onVolver}><IconArrowLeft size={13} /> Conteos</button>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{d.codigo} · {d.etiquetaModulo}</h2>
        {d.estado === "ABIERTO" ? <span className="badge badge-warn">Contando</span> : <span className="badge badge-ok">Cerrado</span>}
        {d.ciego && <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>a ciegas</span>}
        <span style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" }}>
          <a className="btn" href={`/imprimir/auditoria/${d.id}?tipo=planilla`} target="_blank" rel="noopener"><IconPrinter size={13} /> Planilla{d.ciego ? " a ciegas" : ""}</a>
          {d.dirige && d.ciego && <a className="btn" href={`/imprimir/auditoria/${d.id}?tipo=planilla&numeros=1`} target="_blank" rel="noopener"><IconPrinter size={13} /> Planilla con números</a>}
          {d.estado === "CERRADO" && <a className="btn btn-primary" href={`/imprimir/auditoria/${d.id}?tipo=acta`} target="_blank" rel="noopener"><IconPrinter size={13} /> Acta</a>}
        </span>
      </div>
      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
        Abierto el {fh(d.abierto)} por {d.creadoPor}{d.contaron.length ? ` · contaron: ${d.contaron.join(", ")}` : ""}{d.cerrado ? ` · cerrado el ${fh(d.cerrado)} por ${d.cerradoPor}` : ""}
      </div>
      {error && <div className="kp-alert kp-alert-error">{error}</div>}

      <section style={{ ...tarjeta, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
        {[["Contados", `${n(r.contados)} de ${n(r.renglones)}`], [`${u} según sistema`, d.ocultaEsperado ? "oculto" : n(r.esperadoTotal)], [esCamada ? `${u} contados` : "Animales vistos", n(r.contadoTotal)],
          ["Diferencias", d.ocultaEsperado ? "al cerrar" : n(r.diferencias)], ["Faltan", d.ocultaEsperado ? "—" : n(r.faltan)], ["Sobran", d.ocultaEsperado ? "—" : n(r.sobran)]].map(([t, v], i) => (
          <div key={t} style={{ padding: "10px 14px", borderLeft: i ? "0.5px solid var(--border-default)" : "none" }}>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t}</div>
            <div style={{ fontSize: 20, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: t === "Faltan" && r.faltan && !d.ocultaEsperado ? "var(--danger-text)" : undefined }}>{v}</div>
          </div>
        ))}
      </section>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ position: "relative", flex: "1 1 200px", maxWidth: 280 }}>
          <IconSearch size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
          <input className="kp-input" type="search" placeholder="Buscar caravana" value={q} onChange={e => setQ(e.target.value)} style={{ paddingLeft: 30 }} />
        </div>
        {([["todos", "Todos"], ["diferencias", "Con diferencia"], ["sin", "Sin contar"]] as const).map(([k, t]) => (
          <button key={k} type="button" className="btn" aria-pressed={filtro === k} style={{ height: 30, fontSize: 12, borderColor: filtro === k ? "var(--text-primary)" : undefined }} onClick={() => setFiltro(k)}>{t}</button>
        ))}
        {d.ocultaEsperado && <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>A ciegas: las diferencias se ven al cerrar.</span>}
      </div>

      <section style={{ ...tarjeta, overflowX: "auto" }}>
        <table className="kp-table" style={{ minWidth: 760 }}>
          <thead><tr><th>{d.modulo === "INICIACION" || d.modulo === "ENGORDE" ? "Lote" : "Caravana"}</th><th>Según el sistema</th>{!d.ocultaEsperado && <th style={{ textAlign: "right" }}>Sistema</th>}<th>Contado</th><th>Diferencia y qué hacer</th></tr></thead>
          <tbody>
            {items.map(i => (
              <tr key={i.id} style={{ background: i.diferencia ? "var(--danger-subtle)" : undefined }}>
                <td style={{ fontWeight: 600, whiteSpace: "nowrap" }}>{i.etiqueta}{i.tipo === "VERRACO" && <span style={{ fontSize: 10.5, color: "var(--text-muted)", fontWeight: 400 }}> verraco</span>}</td>
                <td style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>{i.detalle}</td>
                {!d.ocultaEsperado && <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{i.tipo === "EXTRA" ? "—" : esCamada ? i.esperado : "Está"}</td>}
                <td style={{ whiteSpace: "nowrap" }}>
                  {esCamada || i.tipo === "EXTRA" ? (
                    abiertoYPuedo && i.tipo !== "EXTRA" ? <input className="kp-input" type="number" min={0} inputMode="numeric" value={i.contado ?? ""} placeholder="—" style={{ width: 80, height: 30 }}
                      onChange={e => setD(x => (x ? { ...x, items: x.items.map(y => (y.id === i.id ? { ...y, contado: e.target.value === "" ? null : Number(e.target.value) } : y)) } : x))}
                      onBlur={e => void anotar(i.id, e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value))))} />
                      : <span style={{ fontVariantNumeric: "tabular-nums" }}>{i.contado ?? "—"}</span>
                  ) : abiertoYPuedo ? (
                    <span style={{ display: "inline-flex", gap: 4 }}>
                      <button type="button" className="btn" style={{ height: 28, fontSize: 11.5, borderColor: i.contado === 1 ? "var(--success)" : undefined, color: i.contado === 1 ? "var(--success-text)" : undefined }} onClick={() => void anotar(i.id, i.contado === 1 ? null : 1)}>Está</button>
                      <button type="button" className="btn" style={{ height: 28, fontSize: 11.5, borderColor: i.contado === 0 ? "var(--danger)" : undefined, color: i.contado === 0 ? "var(--danger-text)" : undefined }} onClick={() => void anotar(i.id, i.contado === 0 ? null : 0)}>No está</button>
                    </span>
                  ) : <span>{i.contado === null ? "—" : i.contado ? "Está" : "No está"}</span>}
                  {i.contadoPor && <div style={{ fontSize: 10, color: "var(--text-muted)" }}>{i.contadoPor}</div>}
                </td>
                <td style={{ fontSize: 12 }}>
                  {i.diferencia ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      <span style={{ color: "var(--danger-text)", fontWeight: 500, display: "inline-flex", gap: 4, alignItems: "center" }}><IconAlertTriangle size={13} /> {i.diferencia.texto}</span>
                      <span style={{ color: "var(--text-secondary)" }}>{i.diferencia.sugerencia}</span>
                      <Resolver itemId={i.id} op={i.resueltoOp} puede={d.dirige && !soloLectura} onResolver={(op, ok) => void accion({ accion: "resolver", itemId: i.id, op }, ok)} />
                    </div>
                  ) : i.contado !== null && !d.ocultaEsperado ? <span style={{ color: "var(--success-text)", display: "inline-flex", gap: 4, alignItems: "center" }}><IconCheck size={13} /> Coincide</span> : null}
                </td>
              </tr>
            ))}
            {!items.length && <tr><td colSpan={5} style={{ padding: 18, textAlign: "center", color: "var(--text-muted)" }}>Nada para mostrar con ese filtro.</td></tr>}
          </tbody>
        </table>
      </section>

      {abiertoYPuedo && d.modulo === "PLANTEL" && (
        <section style={{ ...tarjeta, padding: 12, display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <label style={{ flex: "1 1 200px", maxWidth: 260 }}><span className="kp-label">¿Apareció un animal que no está en la lista?</span>
            <input className="kp-input" value={extra} onChange={e => setExtra(e.target.value)} placeholder="Caravana" /></label>
          <button type="button" className="btn" style={{ height: 36 }} disabled={ocupado || !extra.trim()} onClick={() => void accion({ accion: "extra", etiqueta: extra.trim() }, () => setExtra(""))}>Agregar</button>
        </section>
      )}
      {abiertoYPuedo && d.dirige && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary" disabled={ocupado} onClick={() => {
            if (!window.confirm(r.sinContar ? `Quedan ${r.sinContar} sin contar: van a figurar «sin contar» en el acta. ¿Cerrar igual?` : "¿Cerrar el conteo? Después no se puede modificar.")) return;
            void accion({ accion: "cerrar" });
          }}>Cerrar conteo y generar el acta</button>
          <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Al cerrar se ven todas las diferencias y queda el acta para imprimir y firmar.</span>
        </div>
      )}
      <p style={{ margin: 0, fontSize: 11.5, color: "var(--text-muted)" }}>
        Para resolver una diferencia cargá lo que faltó en su módulo (muerte, baja, adopción…) y anotá acá su número de operación. Ver <Link href="/operaciones" style={{ color: "inherit" }}>Operaciones</Link>.
      </p>
    </div>
  );
}

function Resolver({ itemId, op, puede, onResolver }: { itemId: string; op: number | null; puede: boolean; onResolver: (op: number | null, ok: () => void) => void }) {
  const [v, setV] = useState("");
  if (op) return <span style={{ color: "var(--success-text)" }}>Resuelta con <Link href={`/operaciones/${op}`} style={{ fontWeight: 600 }}>OP-{String(op).padStart(6, "0")}</Link>{puede && <button type="button" onClick={() => onResolver(null, () => {})} style={{ marginLeft: 6, background: "none", border: 0, color: "var(--text-muted)", cursor: "pointer", fontSize: 11 }}>quitar</button>}</span>;
  if (!puede) return null;
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }} key={itemId}>
      <input className="kp-input" placeholder="Nº de operación" inputMode="numeric" value={v} onChange={e => setV(e.target.value.replace(/\D/g, ""))} style={{ width: 130, height: 28, fontSize: 12 }} />
      <button type="button" className="btn" style={{ height: 28, fontSize: 11.5 }} disabled={!v} onClick={() => onResolver(Number(v), () => setV(""))}>Resuelta</button>
    </span>
  );
}
