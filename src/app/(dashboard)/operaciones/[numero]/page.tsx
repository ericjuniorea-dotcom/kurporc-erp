// Operación: detalle, corrección con motivo (si el tipo se puede corregir y la persona tiene permiso) e historial de cambios.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/config";
import { getPermisos } from "@/lib/permisos/servidor";
import { detalleOperacion } from "@/lib/operaciones/servicio";
import { TopbarOperaciones } from "../topbar";
import { Corregir } from "./corregir";

export const dynamic = "force-dynamic";
const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };
const fecha = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
const fechaHora = (iso: string) => new Intl.DateTimeFormat("es-PY", { timeZone: "America/Asuncion", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export async function generateMetadata({ params }: { params: Promise<{ numero: string }> }) {
  return { title: `OP-${String((await params).numero).padStart(6, "0")} · Operaciones · KurPorc` };
}

export default async function OperacionPage({ params }: { params: Promise<{ numero: string }> }) {
  const [session, permisos] = await Promise.all([getSession(), getPermisos()]);
  if (!session || !permisos) redirect("/login");
  const numero = Number((await params).numero);
  if (!Number.isInteger(numero) || numero <= 0) notFound();
  const op = await detalleOperacion(session.user.tenantId, permisos, numero);

  return (
    <>
      <TopbarOperaciones />
      <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 12, maxWidth: 820 }}>
        <Link href="/operaciones" style={{ fontSize: 12.5, color: "var(--accent-text)" }}>← Todas las operaciones</Link>
        {!op ? (
          <div style={{ ...tarjeta, padding: 16, fontSize: 13, color: "var(--text-muted)" }}>No existe la operación OP-{String(numero).padStart(6, "0")} o no tenés permiso para verla.</div>
        ) : (
          <>
            <section style={{ ...tarjeta, padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "baseline" }}>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: "var(--text-primary)", fontVariantNumeric: "tabular-nums" }}>{op.codigo}</h2>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{op.modulo} · {op.tipo}</span>
              </div>
              <div style={{ fontSize: 14, color: "var(--text-primary)" }}>{op.titulo}{op.anulada && <span style={{ color: "var(--danger-text)" }}> · anulada</span>}</div>
              {op.detalle && <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>{op.detalle}</div>}
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Fecha de la operación: {fecha(op.fecha)} · cargada el {fechaHora(op.creada)} por {op.quien ?? "— (sin registro: importación de planillas)"}</div>
              {op.href && <Link href={op.href} style={{ alignSelf: "flex-start", fontSize: 12.5, color: "var(--accent-text)" }}>Ir al módulo →</Link>}
            </section>

            {op.campos ? (
              <Corregir numero={op.numero} campos={op.campos} />
            ) : (
              op.motivoNoCorregible && <div className="kp-alert kp-alert-info" style={{ fontSize: 12.5 }}>{op.motivoNoCorregible}</div>
            )}

            <section style={{ ...tarjeta, padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 13.5, fontWeight: 500, color: "var(--text-primary)" }}>Historial de correcciones</h3>
              {!op.cambios.length && <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Sin correcciones: está como se cargó.</div>}
              {op.cambios.map((c, i) => (
                <div key={i} style={{ padding: "8px 10px", borderRadius: "var(--radius-md)", background: "var(--bg-base)", fontSize: 12.5 }}>
                  <div><strong>{c.campo}</strong>: <span style={{ textDecoration: "line-through", color: "var(--text-muted)" }}>{c.antes || "—"}</span> → <strong>{c.despues || "—"}</strong></div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{fechaHora(c.cuando)} · {c.quien} · «{c.motivo}»</div>
                </div>
              ))}
            </section>
          </>
        )}
      </div>
    </>
  );
}
