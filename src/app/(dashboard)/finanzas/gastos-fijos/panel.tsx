"use client";
// Finanzas · Gastos fijos: lo que se paga todos los meses (sueldos, internet, contadora…) y dónde se le paga a cada uno.
// Cada gasto fijo genera su cuenta en Por pagar el primer día del mes; las cuotas de préstamos salen solas de Deudas.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconPencil, IconPlus } from "@tabler/icons-react";
import { InputNumero } from "@/components/ui/input-numero";
import { gs, nombreMes } from "@/lib/finanzas/calculos";
import { activarGastoFijo, guardarDatosPago, guardarGastoFijo, guardarOperacionPrestamo } from "@/app/acciones/gastos-fijos";

type Fijo = { id: string; concepto: string; categoriaId: string; categoria: string; proveedor: string; montoGs: string; dia: number; activo: boolean };
type Contra = { id: string; nombre: string; tipo: string; ruc: string; banco: string; numeroCuenta: string; titularCuenta: string };
type Prestamo = { id: string; concepto: string; acreedor: string; operacion: string; cuotaGs: string; debito: boolean; pendientes: number };

const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };
const titulo: React.CSSProperties = { margin: 0, fontSize: 14, fontWeight: 500, color: "var(--text-primary)" };
const nota: React.CSSProperties = { margin: "2px 0 0", fontSize: 12, color: "var(--text-muted)" };
const VACIO = { id: "", concepto: "", categoriaId: "", proveedor: "", montoGs: "", dia: "5" };

export function PanelGastosFijos(p: {
  puedeEditar: boolean; puedeDatosPago: boolean; puedePrestamos: boolean;
  categorias: { id: string; nombre: string }[]; fijos: Fijo[]; contrapartes: Contra[]; prestamos: Prestamo[];
  cuotasMes: string; cuotasProximo: string; mes: number; proximo: number;
}) {
  const router = useRouter();
  const [form, setForm] = useState<typeof VACIO | null>(null);
  const [datos, setDatos] = useState<Contra | null>(null);
  const [op, setOp] = useState<{ id: string; valor: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const activos = p.fijos.filter(f => f.activo);
  const totalFijos = activos.reduce((s, f) => s + BigInt(f.montoGs), 0n);
  const correr = (f: () => Promise<{ ok: true } | { ok: false; error: string }>, despues: () => void) => {
    setError(null);
    iniciar(async () => { const r = await f(); if (!r.ok) { setError(r.error); return; } despues(); router.refresh(); });
  };

  return (
    <>
      <div>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 500, color: "var(--text-primary)" }}>Gastos fijos</h2>
        <p style={nota}>
          Cargá acá lo que pagás todos los meses por el mismo monto: sueldos, internet, contadora, alquiler. Cada uno aparece solo en <strong>Por pagar</strong> el primer día del mes.
          Las cuotas de préstamos ya salen solas de Deudas. Los gastos variables (balanceado, sanidad, combustible) no van acá: se cargan cuando se compran y la proyección los estima con el historial.
        </p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
        {([["Gastos fijos por mes", totalFijos], [`Cuotas de ${nombreMes(p.mes)}`, BigInt(p.cuotasMes)], [`Cuotas de ${nombreMes(p.proximo)}`, BigInt(p.cuotasProximo)],
          [`Fijos + cuotas de ${nombreMes(p.proximo)}`, totalFijos + BigInt(p.cuotasProximo)]] as const).map(([t, v]) => (
          <div key={t} style={{ ...tarjeta, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t}</div>
            <div style={{ fontSize: 17, fontWeight: 600, color: "var(--text-primary)", fontVariantNumeric: "tabular-nums" }}>{gs(v)}</div>
          </div>
        ))}
      </div>

      {error && <div className="kp-alert kp-alert-danger" style={{ fontSize: 13 }}>{error}</div>}

      <section style={{ ...tarjeta, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <h3 style={titulo}>Lo que se paga todos los meses</h3>
          {p.puedeEditar && !form && <button type="button" className="btn btn-primary kp-no-imprimir" onClick={() => setForm({ ...VACIO })}><IconPlus size={14} /> Agregar gasto fijo</button>}
        </div>
        {form && (
          <form className="kp-no-imprimir" onSubmit={e => { e.preventDefault(); correr(() => guardarGastoFijo({ id: form.id || undefined, concepto: form.concepto, categoriaId: form.categoriaId, proveedor: form.proveedor, montoGs: form.montoGs, diaVencimiento: Number(form.dia) }), () => setForm(null)); }}
            style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, borderRadius: "var(--radius-md)", background: "var(--bg-base)" }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <label style={{ flex: "2 1 200px" }}><span className="kp-label">Qué se paga</span>
                <input className="kp-input" value={form.concepto} onChange={e => setForm({ ...form, concepto: e.target.value })} placeholder="Ej: Sueldo del encargado de maternidad" required maxLength={120} /></label>
              <label style={{ flex: "1 1 170px" }}><span className="kp-label">Categoría</span>
                <select className="kp-input" value={form.categoriaId} onChange={e => setForm({ ...form, categoriaId: e.target.value })} required>
                  <option value="">Elegí…</option>
                  {p.categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select></label>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <label style={{ flex: "2 1 180px" }}><span className="kp-label">A quién (proveedor o persona)</span>
                <input className="kp-input" list="kp-proveedores" value={form.proveedor} onChange={e => setForm({ ...form, proveedor: e.target.value })} maxLength={120} />
                <datalist id="kp-proveedores">{p.contrapartes.map(c => <option key={c.id} value={c.nombre} />)}</datalist></label>
              <label style={{ flex: "1 1 130px" }}><span className="kp-label">Monto por mes (₲)</span>
                <InputNumero className="kp-input" inputMode="numeric" value={form.montoGs} onChange={e => setForm({ ...form, montoGs: e.target.value.replace(/\D/g, "") })} required /></label>
              <label style={{ flex: "0 1 110px" }}><span className="kp-label">Vence el día</span>
                <input className="kp-input" type="number" min={1} max={31} value={form.dia} onChange={e => setForm({ ...form, dia: e.target.value })} required /></label>
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={() => setForm(null)}>Cancelar</button>
              <button type="submit" className="btn btn-primary" disabled={pendiente}>{pendiente ? "Guardando…" : "Guardar"}</button>
            </div>
            {form.id && <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>El cambio vale desde el mes que viene: lo que ya está en Por pagar de este mes no cambia.</div>}
          </form>
        )}
        <div style={{ overflowX: "auto" }}>
          <table className="kp-table" style={{ minWidth: 620 }}>
            <thead><tr><th>Qué se paga</th><th>A quién</th><th>Categoría</th><th>Vence</th><th style={{ textAlign: "right" }}>Por mes</th><th className="kp-no-imprimir"></th></tr></thead>
            <tbody>
              {p.fijos.map(f => (
                <tr key={f.id} style={{ opacity: f.activo ? 1 : 0.55 }}>
                  <td>{f.concepto}{!f.activo && <span style={{ fontSize: 11, color: "var(--text-muted)" }}> · dado de baja</span>}</td>
                  <td>{f.proveedor || "—"}</td>
                  <td>{f.categoria}</td>
                  <td style={{ whiteSpace: "nowrap" }}>día {f.dia}</td>
                  <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{gs(f.montoGs)}</td>
                  <td className="kp-no-imprimir" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    {p.puedeEditar && <>
                      {f.activo && <button type="button" className="btn" style={{ height: 26, fontSize: 11 }} aria-label={`Editar ${f.concepto}`}
                        onClick={() => setForm({ id: f.id, concepto: f.concepto, categoriaId: f.categoriaId, proveedor: f.proveedor, montoGs: f.montoGs, dia: String(f.dia) })}><IconPencil size={13} /></button>}{" "}
                      <button type="button" className="btn" style={{ height: 26, fontSize: 11 }} disabled={pendiente} onClick={() => correr(() => activarGastoFijo(f.id, !f.activo), () => {})}>{f.activo ? "Dar de baja" : "Reactivar"}</button>
                    </>}
                  </td>
                </tr>
              ))}
              {p.fijos.length === 0 && <tr><td colSpan={6} style={{ padding: 18, textAlign: "center", color: "var(--text-muted)" }}>Todavía no cargaste gastos fijos. Empezá por los sueldos, internet y la contadora.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section style={{ ...tarjeta, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        <div>
          <h3 style={titulo}>Préstamos: número de operación</h3>
          <p style={nota}>Se muestra en Por pagar junto a cada cuota, para pagarla en el banco.</p>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="kp-table" style={{ minWidth: 560 }}>
            <thead><tr><th>Préstamo</th><th>Banco o acreedor</th><th style={{ textAlign: "right" }}>Cuota</th><th>Cuotas que faltan</th><th>Nº de operación</th></tr></thead>
            <tbody>
              {p.prestamos.map(x => (
                <tr key={x.id}>
                  <td>{x.concepto}{x.debito && <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Débito automático</div>}</td>
                  <td>{x.acreedor}</td>
                  <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{gs(x.cuotaGs)}</td>
                  <td>{x.pendientes}</td>
                  <td>
                    {op?.id === x.id ? (
                      <form className="kp-no-imprimir" style={{ display: "flex", gap: 6 }} onSubmit={e => { e.preventDefault(); correr(() => guardarOperacionPrestamo(x.id, op.valor), () => setOp(null)); }}>
                        <input className="kp-input" style={{ width: 140 }} value={op.valor} onChange={e => setOp({ id: x.id, valor: e.target.value })} maxLength={60} autoFocus aria-label="Número de operación" />
                        <button type="submit" className="btn btn-primary" style={{ height: 30 }} disabled={pendiente}>OK</button>
                      </form>
                    ) : (
                      <span>{x.operacion || <span style={{ color: "var(--text-muted)" }}>—</span>}{" "}
                        {p.puedePrestamos && <button type="button" className="btn kp-no-imprimir" style={{ height: 24, fontSize: 11 }} aria-label="Editar número de operación" onClick={() => setOp({ id: x.id, valor: x.operacion })}><IconPencil size={12} /></button>}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {p.prestamos.length === 0 && <tr><td colSpan={5} style={{ padding: 18, textAlign: "center", color: "var(--text-muted)" }}>No hay préstamos vigentes.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section style={{ ...tarjeta, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        <div>
          <h3 style={titulo}>Datos para pagar</h3>
          <p style={nota}>Banco y número de cuenta de cada proveedor, persona o acreedor. Aparecen en Por pagar y en lo que descargás en PDF o Excel.</p>
        </div>
        {datos && (
          <form className="kp-no-imprimir" onSubmit={e => { e.preventDefault(); correr(() => guardarDatosPago({ contraparteId: datos.id, banco: datos.banco, numeroCuenta: datos.numeroCuenta, titularCuenta: datos.titularCuenta, ruc: datos.ruc }), () => setDatos(null)); }}
            style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, borderRadius: "var(--radius-md)", background: "var(--bg-base)" }}>
            <strong style={{ fontSize: 13 }}>{datos.nombre}</strong>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {([["banco", "Banco", "Ej: Banco Continental"], ["numeroCuenta", "Nº de cuenta", ""], ["titularCuenta", "A nombre de", ""], ["ruc", "RUC o CI", ""]] as const).map(([k, t, ph]) => (
                <label key={k} style={{ flex: "1 1 160px" }}><span className="kp-label">{t}</span>
                  <input className="kp-input" value={datos[k]} placeholder={ph} onChange={e => setDatos({ ...datos, [k]: e.target.value })} maxLength={120} /></label>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={() => setDatos(null)}>Cancelar</button>
              <button type="submit" className="btn btn-primary" disabled={pendiente}>{pendiente ? "Guardando…" : "Guardar"}</button>
            </div>
          </form>
        )}
        <div style={{ overflowX: "auto" }}>
          <table className="kp-table" style={{ minWidth: 640 }}>
            <thead><tr><th>Proveedor o acreedor</th><th>Banco</th><th>Nº de cuenta</th><th>A nombre de</th><th>RUC o CI</th><th className="kp-no-imprimir"></th></tr></thead>
            <tbody>
              {p.contrapartes.map(c => (
                <tr key={c.id}>
                  <td>{c.nombre}</td><td>{c.banco || "—"}</td><td>{c.numeroCuenta || "—"}</td><td>{c.titularCuenta || "—"}</td><td>{c.ruc || "—"}</td>
                  <td className="kp-no-imprimir" style={{ textAlign: "right" }}>
                    {p.puedeDatosPago && <button type="button" className="btn" style={{ height: 26, fontSize: 11 }} aria-label={`Editar datos de pago de ${c.nombre}`} onClick={() => setDatos(c)}><IconPencil size={13} /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
