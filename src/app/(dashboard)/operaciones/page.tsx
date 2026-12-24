// Operaciones: todas las cargas de todos los módulos, cada una con su número (OP-000123). Buscar por número, cerda,
// lote, concepto o tipo; filtrar por módulo y fecha; abrir una para ver su detalle y corregirla con motivo.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/config";
import { getPermisos } from "@/lib/permisos/servidor";
import { esOrdenOp, listarOperaciones, ORDENES_OP, puedeVer, type OrdenOp } from "@/lib/operaciones/servicio";
import { TopbarOperaciones } from "./topbar";

export const dynamic = "force-dynamic";
export const metadata = { title: "Operaciones · KurPorc" };
const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };
const fecha = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");

const fechaHora = (iso: string) => new Intl.DateTimeFormat("es-PY", { timeZone: "America/Asuncion", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export default async function OperacionesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [session, permisos] = await Promise.all([getSession(), getPermisos()]);
  if (!session || !permisos) redirect("/login");
  if (!puedeVer(permisos, "produccion") && !puedeVer(permisos, "finanzas")) redirect("/dashboard");
  const sp = await searchParams;
  const pagina = Math.max(0, Number(sp.pagina) || 0);
  // «OP-1234» va directo a la operación; un número solo busca la operación y todo lo que lo mencione (caravana, lote…)
  const conPrefijo = /^op-?0*(\d{1,7})$/i.exec((sp.q ?? "").trim())?.[1];
  if (conPrefijo) redirect(`/operaciones/${Number(conPrefijo)}`);
  const orden: OrdenOp = esOrdenOp(sp.orden) ? sp.orden : "fecha_desc";
  const r = await listarOperaciones(session.user.tenantId, permisos, { q: sp.q, modulo: sp.modulo, desde: sp.desde, hasta: sp.hasta, pagina, orden });
  const paginas = Math.max(1, Math.ceil(r.total / r.porPagina));
  const qs = (p: number) => new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.modulo ? { modulo: sp.modulo } : {}), ...(sp.desde ? { desde: sp.desde } : {}), ...(sp.hasta ? { hasta: sp.hasta } : {}), ...(orden !== "fecha_desc" ? { orden } : {}), pagina: String(p) }).toString();
  // Tocar el título de la columna ordena por ella; tocarlo de nuevo invierte el orden
  const ordenarPor = (campo: "fecha" | "carga") => {
    const nuevo: OrdenOp = orden === `${campo}_desc` ? `${campo}_asc` : `${campo}_desc`;
    return `/operaciones?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.modulo ? { modulo: sp.modulo } : {}), ...(sp.desde ? { desde: sp.desde } : {}), ...(sp.hasta ? { hasta: sp.hasta } : {}), orden: nuevo }).toString()}`;
  };
  const flecha = (campo: "fecha" | "carga") => (orden === `${campo}_desc` ? " ↓" : orden === `${campo}_asc` ? " ↑" : "");

  return (
    <>
      <TopbarOperaciones />
      <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 12, maxWidth: 1180 }}>
        <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>
          Cada carga de cualquier módulo tiene su número de operación. Escribí el número (por ejemplo OP-1352) para ir directo, o buscá por cerda, lote, concepto o tipo. Abrí una operación para ver su detalle y corregirla: queda el historial de quién, cuándo, qué cambió y por qué.
        </p>
        <form method="get" style={{ ...tarjeta, padding: 12, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label style={{ flex: "2 1 220px" }}><span className="kp-label">Número u otra cosa</span>
            <input className="kp-input" name="q" defaultValue={sp.q ?? ""} placeholder="Ej: OP-1352 · 13014 · destete · balanceado" autoComplete="off" /></label>
          <label style={{ flex: "1 1 150px" }}><span className="kp-label">Módulo</span>
            <select className="kp-input" name="modulo" defaultValue={sp.modulo ?? ""}>
              <option value="">Todos</option>
              {r.modulos.map(m => <option key={m.modulo} value={m.modulo}>{m.modulo} ({m.n.toLocaleString("es-PY")})</option>)}
            </select></label>
          <label style={{ flex: "1 1 130px" }}><span className="kp-label">Desde</span><input className="kp-input" type="date" name="desde" defaultValue={sp.desde ?? ""} /></label>
          <label style={{ flex: "1 1 130px" }}><span className="kp-label">Hasta</span><input className="kp-input" type="date" name="hasta" defaultValue={sp.hasta ?? ""} /></label>
          <label style={{ flex: "1 1 200px" }}><span className="kp-label">Ordenar</span>
            <select className="kp-input" name="orden" defaultValue={orden}>
              {Object.entries(ORDENES_OP).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select></label>
          <button type="submit" className="btn btn-primary" style={{ height: 36 }}>Buscar</button>
          {(sp.q || sp.modulo || sp.desde || sp.hasta || sp.orden) && <Link href="/operaciones" className="btn" style={{ height: 36 }}>Limpiar</Link>}
        </form>

        <section style={{ ...tarjeta, overflowX: "auto" }}>
          <table className="kp-table" style={{ minWidth: 760 }}>
            <thead><tr><th>Nº</th>
              <th><Link href={ordenarPor("fecha")} style={{ color: "inherit" }} title="Ordenar por la fecha de la operación">Fecha{flecha("fecha")}</Link></th>
              <th>Módulo</th><th>Operación</th>
              <th><Link href={ordenarPor("carga")} style={{ color: "inherit" }} title="Ordenar por cuándo se cargó">Cargó{flecha("carga")}</Link></th><th></th></tr></thead>
            <tbody>
              {r.filas.map(f => (
                <tr key={f.numero} style={{ opacity: f.anulada ? 0.55 : 1, background: r.exacto === f.numero ? "var(--info-subtle)" : undefined }}>
                  <td style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}><Link href={`/operaciones/${f.numero}`} style={{ color: "var(--accent-text)", fontWeight: 600 }}>{f.codigo}</Link></td>
                  <td style={{ whiteSpace: "nowrap" }}>{fecha(f.fecha)}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{f.modulo}<div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{f.tipo}</div></td>
                  <td>
                    <div style={{ color: "var(--text-primary)" }}>{f.titulo}{f.anulada && <span style={{ fontSize: 10.5, color: "var(--danger-text)" }}> · anulada</span>}</div>
                    {f.detalle && <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{f.detalle}</div>}
                  </td>
                  <td style={{ fontSize: 12, whiteSpace: "nowrap" }}>{f.quien ?? <span style={{ color: "var(--text-muted)" }} title="Cargada antes de que se registrara quién carga (importación de planillas)">Sin registro</span>}<div style={{ fontSize: 10.5, color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{fechaHora(f.cargada)}</div></td>
                  <td style={{ whiteSpace: "nowrap", fontSize: 11 }}>{f.cambios > 0 && <span style={{ padding: "1px 6px", borderRadius: 999, background: "var(--warning-subtle)", color: "var(--warning-text)" }}>{f.cambios} corrección{f.cambios > 1 ? "es" : ""}</span>}</td>
                </tr>
              ))}
              {!r.filas.length && <tr><td colSpan={6} style={{ padding: 18, textAlign: "center", color: "var(--text-muted)" }}>No hay operaciones con esa búsqueda.</td></tr>}
            </tbody>
          </table>
        </section>
        {paginas > 1 && (
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, alignItems: "center", fontSize: 12, color: "var(--text-muted)" }}>
            {r.total.toLocaleString("es-PY")} operaciones · página {pagina + 1} de {paginas}
            {pagina > 0 && <Link className="btn" style={{ height: 28, fontSize: 12 }} href={`/operaciones?${qs(pagina - 1)}`}>Anterior</Link>}
            {pagina < paginas - 1 && <Link className="btn" style={{ height: 28, fontSize: 12 }} href={`/operaciones?${qs(pagina + 1)}`}>Siguiente</Link>}
          </div>
        )}
      </div>
    </>
  );
}
