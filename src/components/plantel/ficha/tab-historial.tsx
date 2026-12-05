"use client";
// Ficha de la cerda → Historial: cada evento con su ciclo (parto | servicio), fecha, cantidad y el complemento
// (reproductor y montas, IDS, peso, pérdidas, días de gestación, causa de muerte, receptora, lote…). Paginado.
import { useEffect, useState } from "react";
import { IconHistory, IconLoader2 } from "@tabler/icons-react";

type Fila = { ciclo: number; servicio: number; fecha: string; evento: string; cantidad: number | null; complemento: string; tipo: string; operacion?: number | null };

const POR_PAGINA = 20;
const fecha = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const COLOR: Record<string, string> = { REPETICION: "var(--danger-text)", VACIA: "var(--danger-text)", ABORTO: "var(--danger-text)", DESCARTE: "var(--danger-text)", MUERTE: "var(--warning-text)" };

export function TabHistorial({ sowId }: { sowId: string }) {
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [error, setError] = useState(false);
  const [pagina, setPagina] = useState(0);
  useEffect(() => {
    setFilas(null); setError(false); setPagina(0);
    fetch(`/api/plantel/animales/${sowId}/historial`, { cache: "no-store" })
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then((d: { filas: Fila[] }) => setFilas(d.filas))
      .catch(() => setError(true));
  }, [sowId]);

  if (error) return <div style={{ fontSize: 13, color: "var(--danger-text)" }}>No se pudo cargar el historial.</div>;
  if (!filas) return <div style={{ display: "flex", justifyContent: "center", gap: 8, padding: 32, color: "var(--text-muted)", fontSize: 12 }}><IconLoader2 size={16} className="animate-spin" aria-hidden /> Cargando historial…</div>;
  if (!filas.length) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: "40px 0", background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" }}>
        <IconHistory size={26} style={{ color: "var(--text-muted)" }} aria-hidden />
        <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>Sin eventos registrados</div>
      </div>
    );
  }
  const paginas = Math.ceil(filas.length / POR_PAGINA);
  const visibles = filas.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Ciclo: número de parto | número de servicio dentro del ciclo (un servicio que repitió cuenta en el ciclo del parto siguiente).</div>
      <div style={{ overflowX: "auto", background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-md)" }}>
        <table className="kp-table" style={{ minWidth: 700 }}>
          <thead><tr><th>Ciclo</th><th>Fecha</th><th>Evento</th><th style={{ textAlign: "right" }}>Cantidad</th><th>Complemento</th><th>Operación</th></tr></thead>
          <tbody>
            {visibles.map((f, i) => (
              <tr key={`${f.fecha}-${f.tipo}-${i}`}>
                <td>
                  <span style={{ display: "inline-block", padding: "1px 7px", borderRadius: 5, fontSize: 11, fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap",
                    background: f.ciclo === 0 ? "var(--bg-overlay)" : "var(--success-subtle, var(--bg-overlay))", color: f.ciclo === 0 ? "var(--text-secondary)" : "var(--success-text)" }}>
                    {f.ciclo} | {f.servicio}
                  </span>
                </td>
                <td style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{fecha(f.fecha)}</td>
                <td style={{ color: COLOR[f.tipo] ?? "var(--text-primary)", whiteSpace: "nowrap" }}>{f.evento}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{f.cantidad ?? "–"}</td>
                <td style={{ color: "var(--text-secondary)", minWidth: 220 }}>{f.complemento}</td>
                <td style={{ whiteSpace: "nowrap", fontSize: 11.5 }}>{f.operacion ? <a href={`/operaciones/${f.operacion}`} style={{ color: "var(--accent-text)" }} title="Ver o corregir esta operación">OP-{String(f.operacion).padStart(6, "0")}</a> : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {paginas > 1 && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "var(--text-muted)" }}>
          <span>{filas.length} eventos · página {pagina + 1} de {paginas}</span>
          <span style={{ display: "flex", gap: 6 }}>
            <button type="button" className="btn" style={{ height: 28, fontSize: 12 }} disabled={pagina === 0} onClick={() => setPagina(p => p - 1)}>Anterior</button>
            <button type="button" className="btn" style={{ height: 28, fontSize: 12 }} disabled={pagina >= paginas - 1} onClick={() => setPagina(p => p + 1)}>Siguiente</button>
          </span>
        </div>
      )}
    </div>
  );
}
