"use client";
// KurPorc Campo · conteo de auditoría. Recorrés el galpón con el celular: en Plantel tocás «Está» o «No está» en cada
// caravana; en Maternidad anotás cuántos lechones ves con cada madre. Cada toque se guarda al instante. A ciegas, no se
// ve lo que dice el sistema (para no dejarse llevar): las diferencias se ven en la web al cerrar el conteo.
import { useCallback, useEffect, useMemo, useState } from "react";
import { IconChevronRight, IconSearch, IconMinus, IconPlus, IconClipboardCheck } from "@tabler/icons-react";
import type { DetalleConteo, FilaConteo } from "@/lib/auditoria/conteo";
import { Falla, Hoja, Seccion } from "./cargas";

const fh = (iso: string) => new Intl.DateTimeFormat("es-PY", { timeZone: "America/Asuncion", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export function ConteoCampo({ onCerrar }: { onCerrar: () => void }) {
  const [lista, setLista] = useState<{ conteos: FilaConteo[]; dirige: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const cargar = useCallback(() => {
    fetch("/api/auditoria/conteos", { cache: "no-store" }).then(r => r.json()).then(setLista).catch(() => setError("Sin señal: para contar hace falta conexión."));
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  async function nuevo(modulo: string) {
    setOcupado(true); setError(null);
    const r = await fetch("/api/auditoria/conteos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ modulo, ciego: true }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setOcupado(false);
    if (!r?.ok) { setError(j?.error ?? "No se pudo abrir."); return; }
    setAbierto(j.id);
  }

  if (abierto) return <Contar id={abierto} onVolver={() => { setAbierto(null); cargar(); }} />;
  const abiertos = (lista?.conteos ?? []).filter(c => c.estado === "ABIERTO");
  return (
    <Hoja titulo="Conteo de auditoría" onCerrar={onCerrar}>
      <p className="kpc-seccion-pie" style={{ margin: 0 }}>Contá lo que ves en el galpón; el sistema lo compara. Las diferencias se resuelven cargando lo que faltó (muerte, baja, traslado).</p>
      <Falla texto={error} />
      {!lista && !error && <div className="kpc-vacio">Cargando…</div>}
      {lista && (
        <Seccion titulo={`Conteos abiertos · ${abiertos.length}`} pie={!abiertos.length ? (lista.dirige ? "Abrí uno abajo." : "Cuando el jefe abra un conteo, aparece acá.") : undefined}>
          {abiertos.map((c, i) => (
            <button key={c.id} type="button" className="kpc-fila" onClick={() => setAbierto(c.id)} style={{ ["--sep-izq" as string]: "62px", ["--i" as string]: i } as React.CSSProperties}>
              <span className="kpc-tile"><IconClipboardCheck size={18} stroke={1.5} /></span>
              <span className="kpc-fila-cuerpo">
                <span className="kpc-fila-titulo" style={{ display: "block" }}>{c.codigo} · {c.etiquetaModulo}</span>
                <span className="kpc-fila-sub">{c.resumen.contados} de {c.resumen.renglones} contados · abierto {fh(c.abierto)}</span>
                <span className="kpc-barra" aria-hidden><span style={{ width: `${c.resumen.renglones ? (c.resumen.contados / c.resumen.renglones) * 100 : 0}%` }} /></span>
              </span>
              <IconChevronRight size={17} className="kpc-chev" />
            </button>
          ))}
        </Seccion>
      )}
      {lista?.dirige && (
        <Seccion titulo="Abrir un conteo nuevo (a ciegas)" pie="Recomendado: Maternidad cada semana y el plantel cada mes.">
          <button type="button" className="kpc-fila" disabled={ocupado} onClick={() => void nuevo("MATERNIDAD")} style={{ ["--sep-izq" as string]: "16px" } as React.CSSProperties}>
            <span className="kpc-fila-cuerpo"><span className="kpc-fila-titulo" style={{ display: "block" }}>Maternidad</span><span className="kpc-fila-sub">Los lechones de cada madre</span></span><IconChevronRight size={17} className="kpc-chev" />
          </button>
          <button type="button" className="kpc-fila" disabled={ocupado} onClick={() => void nuevo("PLANTEL")} style={{ ["--sep-izq" as string]: "16px" } as React.CSSProperties}>
            <span className="kpc-fila-cuerpo"><span className="kpc-fila-titulo" style={{ display: "block" }}>Plantel</span><span className="kpc-fila-sub">Cada hembra y verraco por caravana</span></span><IconChevronRight size={17} className="kpc-chev" />
          </button>
          <button type="button" className="kpc-fila" disabled={ocupado} onClick={() => void nuevo("INICIACION")} style={{ ["--sep-izq" as string]: "16px" } as React.CSSProperties}>
            <span className="kpc-fila-cuerpo"><span className="kpc-fila-titulo" style={{ display: "block" }}>Iniciación</span><span className="kpc-fila-sub">Los lechones de cada lote (corral)</span></span><IconChevronRight size={17} className="kpc-chev" />
          </button>
          <button type="button" className="kpc-fila" disabled={ocupado} onClick={() => void nuevo("ENGORDE")} style={{ ["--sep-izq" as string]: "16px" } as React.CSSProperties}>
            <span className="kpc-fila-cuerpo"><span className="kpc-fila-titulo" style={{ display: "block" }}>Engorde</span><span className="kpc-fila-sub">Los cerdos de cada lote (corral)</span></span><IconChevronRight size={17} className="kpc-chev" />
          </button>
        </Seccion>
      )}
    </Hoja>
  );
}

function Contar({ id, onVolver }: { id: string; onVolver: () => void }) {
  const [d, setD] = useState<DetalleConteo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [soloFaltan, setSoloFaltan] = useState(false);
  const [extra, setExtra] = useState("");
  const cargar = useCallback(() => {
    fetch(`/api/auditoria/conteos/${id}`, { cache: "no-store" }).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); setD(j); }).catch(e => setError(e instanceof Error ? e.message : "Sin señal."));
  }, [id]);
  useEffect(() => { cargar(); }, [cargar]);

  async function anotar(itemId: string, contado: number | null) {
    setD(x => (x ? { ...x, items: x.items.map(i => (i.id === itemId ? { ...i, contado } : i)) } : x));
    const r = await fetch(`/api/auditoria/conteos/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId, contado }) }).catch(() => null);
    if (!r?.ok) { setError("No se guardó (¿sin señal?). Tocá de nuevo cuando haya señal."); cargar(); } else setError(null);
  }
  async function agregarExtra() {
    const r = await fetch(`/api/auditoria/conteos/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "extra", etiqueta: extra.trim() }) }).catch(() => null);
    if (!r?.ok) { setError("No se pudo agregar."); return; }
    setExtra(""); cargar();
  }

  const items = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (d?.items ?? []).filter(i => i.tipo !== "EXTRA" && (!t || i.etiqueta.toLowerCase().includes(t)) && (!soloFaltan || i.contado === null));
  }, [d, q, soloFaltan]);

  if (!d) return <Hoja titulo="Conteo" onCerrar={onVolver}>{error ? <div className="kpc-error">{error}</div> : <div className="kpc-vacio">Cargando…</div>}</Hoja>;
  const camada = d.modulo !== "PLANTEL"; // una cantidad por renglón (madre o lote)
  const cerrado = d.estado !== "ABIERTO";
  const r = d.resumen;
  const extras = d.items.filter(i => i.tipo === "EXTRA");
  return (
    <Hoja titulo={`${d.codigo} · ${d.etiquetaModulo}`} onCerrar={onVolver}>
      <div className="kpc-nota" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
        <span><strong>{r.contados} de {r.renglones}</strong> contados{d.ciego ? " · a ciegas" : ""}{cerrado ? " · cerrado" : ""}</span>
        <span className="kpc-barra kpc-barra-grande" aria-hidden><span style={{ width: `${r.renglones ? (r.contados / r.renglones) * 100 : 0}%` }} /></span>
      </div>
      <Falla texto={error} />
      <label className="kpc-buscar"><IconSearch size={17} stroke={1.5} aria-hidden />
        <input type="search" inputMode="numeric" autoComplete="off" placeholder={camada && d.modulo !== "MATERNIDAD" ? "Buscar lote" : "Buscar caravana"} value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar caravana" />
      </label>
      <div className="kpc-seg" role="group">
        <button type="button" aria-pressed={!soloFaltan} onClick={() => setSoloFaltan(false)}>Todos</button>
        <button type="button" aria-pressed={soloFaltan} onClick={() => setSoloFaltan(true)}>Sin contar · {r.sinContar}</button>
      </div>
      <Seccion>
        {!items.length && <div className="kpc-vacio" style={{ padding: 16 }}>{soloFaltan ? "¡Ya contaste todos!" : "No hay caravanas con ese número."}</div>}
        {items.map((i, k) => (
          <div key={i.id} className="kpc-fila" style={{ ["--sep-izq" as string]: "16px", ["--i" as string]: Math.min(k, 12), flexWrap: "wrap" } as React.CSSProperties}>
            <span className="kpc-fila-cuerpo" style={{ minWidth: 110 }}>
              <span className="kpc-fila-titulo" style={{ display: "block", fontSize: 16, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{i.etiqueta}{i.tipo === "VERRACO" ? " · verraco" : ""}</span>
              {i.detalle && <span className="kpc-fila-sub">{i.detalle}</span>}
            </span>
            {camada ? (
              <span className="kpc-contador">
                <button type="button" aria-label={`Menos lechones de ${i.etiqueta}`} disabled={cerrado || !i.contado} onClick={() => void anotar(i.id, Math.max(0, (i.contado ?? 0) - 1))}><IconMinus size={16} stroke={1.8} /></button>
                <input inputMode="numeric" aria-label={`Lechones de ${i.etiqueta}`} disabled={cerrado} value={i.contado ?? ""} placeholder="—"
                  onChange={e => { const v = e.target.value.replace(/\D/g, ""); setD(x => (x ? { ...x, items: x.items.map(y => (y.id === i.id ? { ...y, contado: v === "" ? null : Number(v) } : y)) } : x)); }}
                  onBlur={e => { const v = e.target.value.replace(/\D/g, ""); void anotar(i.id, v === "" ? null : Number(v)); }} />
                <button type="button" aria-label={`Más lechones de ${i.etiqueta}`} disabled={cerrado} onClick={() => void anotar(i.id, (i.contado ?? 0) + 1)}><IconPlus size={16} stroke={1.8} /></button>
              </span>
            ) : (
              <span style={{ display: "inline-flex", gap: 6 }}>
                <button type="button" className="kpc-chip" disabled={cerrado} aria-pressed={i.contado === 1} onClick={() => void anotar(i.id, i.contado === 1 ? null : 1)} style={i.contado === 1 ? { borderColor: "var(--c-green)", color: "var(--c-green)" } : undefined}>Está</button>
                <button type="button" className="kpc-chip" disabled={cerrado} aria-pressed={i.contado === 0} onClick={() => void anotar(i.id, i.contado === 0 ? null : 0)} style={i.contado === 0 ? { borderColor: "var(--c-red)", color: "var(--c-red)" } : undefined}>No está</button>
              </span>
            )}
          </div>
        ))}
      </Seccion>
      {!camada && !cerrado && (
        <Seccion titulo="¿Un animal que no está en la lista?" pie={extras.length ? `Agregados: ${extras.map(x => x.etiqueta).join(", ")}` : undefined}>
          <div className="kpc-campo" style={{ paddingRight: 8 }}>
            <input className="kpc-entrada" style={{ textAlign: "left" }} value={extra} onChange={e => setExtra(e.target.value)} placeholder="Caravana" />
            <button type="button" className="kpc-chip" disabled={!extra.trim()} onClick={() => void agregarExtra()}>Agregar</button>
          </div>
        </Seccion>
      )}
      <p className="kpc-seccion-pie" style={{ margin: 0, textAlign: "center" }}>Cada toque se guarda solo. El jefe cierra el conteo en la web (Auditoría) y ahí se ven las diferencias y el acta.</p>
    </Hoja>
  );
}
