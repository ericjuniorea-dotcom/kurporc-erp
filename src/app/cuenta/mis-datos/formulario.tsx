"use client";
import { useState, useTransition } from "react";
import { IconLoader2 } from "@tabler/icons-react";
import { Aviso } from "@/components/auth/marco-auth";
import { guardarMisDatos } from "@/app/acciones/mis-datos";

type Datos = { nombres: string; apellidos: string; fechaNacimiento: string; documento: string; celular: string };

export function FormMisDatos({ inicial, destino }: { inicial: Datos; destino: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const campo = (id: keyof Datos, etiqueta: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="kp-label" htmlFor={id}>{etiqueta}</label>
      <input id={id} name={id} defaultValue={inicial[id]} required className="kp-input" style={{ fontSize: 16 }} {...extra} />
    </div>
  );
  return (
    <form action={f => {
      setError(null);
      iniciar(async () => {
        const r = await guardarMisDatos({
          nombres: String(f.get("nombres") ?? ""), apellidos: String(f.get("apellidos") ?? ""), fechaNacimiento: String(f.get("fechaNacimiento") ?? ""),
          documento: String(f.get("documento") ?? ""), celular: String(f.get("celular") ?? ""),
        }).catch(() => ({ ok: false as const, error: "No se pudo guardar. Recargá la página y probá de nuevo." }));
        if (r.ok) window.location.href = destino; else setError(r.error);
      });
    }} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}>
        {campo("nombres", "Nombre", { autoComplete: "given-name", maxLength: 80 })}
        {campo("apellidos", "Apellido", { autoComplete: "family-name", maxLength: 80 })}
      </div>
      {campo("fechaNacimiento", "Fecha de nacimiento", { type: "date", autoComplete: "bday", max: new Date().toISOString().slice(0, 10) })}
      {campo("documento", "Cédula de identidad", { autoComplete: "off", maxLength: 20, placeholder: "Ej. 4.567.890" })}
      {campo("celular", "Celular", { type: "tel", autoComplete: "tel", maxLength: 20, placeholder: "Ej. 0981 123 456" })}
      <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}>Solo los ve el administrador de la granja. Tu nombre aparece en cada carga que hacés.</p>
      <button type="submit" disabled={pendiente} className="btn btn-primary" style={{ width: "100%", height: 40, justifyContent: "center" }}>
        {pendiente ? <IconLoader2 size={14} style={{ animation: "spin 1s linear infinite" }} aria-hidden /> : "Guardar y continuar"}
      </button>
    </form>
  );
}
