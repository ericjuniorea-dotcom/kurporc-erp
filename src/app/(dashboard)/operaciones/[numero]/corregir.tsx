"use client";
// Formulario de corrección de una operación: solo los campos que se pueden corregir, con motivo obligatorio.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { InputNumero } from "@/components/ui/input-numero";
import { corregirOperacion } from "@/app/acciones/operaciones";

type Campo = { clave: string; etiqueta: string; tipo: "fecha" | "entero" | "decimal" | "texto" | "select"; valor: string; opciones?: { valor: string; texto: string }[]; ayuda?: string };

export function Corregir({ numero, campos }: { numero: number; campos: Campo[] }) {
  const router = useRouter();
  const [valores, setValores] = useState<Record<string, string>>(Object.fromEntries(campos.map(c => [c.clave, c.valor])));
  const [motivo, setMotivo] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pendiente, iniciar] = useTransition();
  const cambiados = campos.filter(c => (valores[c.clave] ?? "") !== c.valor);
  const set = (k: string, v: string) => setValores(x => ({ ...x, [k]: v }));

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    iniciar(async () => {
      const r = await corregirOperacion({ numero, motivo, valores: Object.fromEntries(cambiados.map(c => [c.clave, valores[c.clave] ?? ""])) });
      if (!r.ok) { setMsg({ ok: false, t: r.error }); return; }
      setMsg({ ok: true, t: `Corrección guardada (${r.cambios} ${r.cambios === 1 ? "dato" : "datos"}). Quedó en el historial.` });
      setMotivo("");
      router.refresh();
    });
  }

  return (
    <form onSubmit={guardar} style={{ background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)", padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
      <h3 style={{ margin: 0, fontSize: 13.5, fontWeight: 500, color: "var(--text-primary)" }}>Corregir</h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
        {campos.map(c => (
          <label key={c.clave} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <span className="kp-label">{c.etiqueta}{(valores[c.clave] ?? "") !== c.valor && <span style={{ color: "var(--warning-text)" }}> · cambiado</span>}</span>
            {c.tipo === "select" ? (
              <select className="kp-input" value={valores[c.clave] ?? ""} onChange={e => set(c.clave, e.target.value)}>{c.opciones?.map(o => <option key={o.valor} value={o.valor}>{o.texto}</option>)}</select>
            ) : c.tipo === "fecha" ? (
              <input className="kp-input" type="date" value={valores[c.clave] ?? ""} onChange={e => set(c.clave, e.target.value)} />
            ) : c.tipo === "entero" ? (
              <InputNumero className="kp-input" inputMode="numeric" value={valores[c.clave] ?? ""} onChange={e => set(c.clave, e.target.value.replace(/\D/g, ""))} />
            ) : c.tipo === "decimal" ? (
              <input className="kp-input" inputMode="decimal" value={valores[c.clave] ?? ""} onChange={e => set(c.clave, e.target.value.replace(/[^\d.,]/g, ""))} />
            ) : (
              <input className="kp-input" value={valores[c.clave] ?? ""} onChange={e => set(c.clave, e.target.value)} maxLength={200} />
            )}
            {c.ayuda && <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{c.ayuda}</span>}
          </label>
        ))}
      </div>
      <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        <span className="kp-label">Motivo de la corrección (obligatorio)</span>
        <input className="kp-input" value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ej: la fecha se cargó mal, el destete fue el 03/12" maxLength={300} />
      </label>
      {msg && <div className={`kp-alert ${msg.ok ? "kp-alert-info" : "kp-alert-danger"}`} style={{ fontSize: 12.5 }}>{msg.t}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, alignItems: "center" }}>
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{cambiados.length ? `${cambiados.length} dato(s) para corregir` : "Cambiá algún dato"}</span>
        <button type="submit" className="btn btn-primary" disabled={pendiente || !cambiados.length || motivo.trim().length < 5}>{pendiente ? "Guardando…" : "Guardar corrección"}</button>
      </div>
    </form>
  );
}
