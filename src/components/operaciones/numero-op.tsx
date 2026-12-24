"use client";
// Número de operación (OP-000123) en cualquier lista: la lista pide de una vez los números de sus filas con
// useNumerosOp(tabla, ids) y muestra cada uno con <NumeroOp numero={…} />, que abre la operación.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

const cache = new Map<string, number | null>();

export function useNumerosOp(tabla: string, ids: (string | null | undefined)[]): Record<string, number> {
  const lista = useMemo(() => [...new Set(ids.filter((x): x is string => !!x))].sort(), [ids]);
  const clave = lista.join(",");
  const [, refrescar] = useState(0);
  useEffect(() => {
    const faltan = lista.filter(id => !cache.has(`${tabla}:${id}`));
    if (!faltan.length) return;
    let vivo = true;
    fetch("/api/operaciones/numeros", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tabla, ids: faltan.slice(0, 1000) }) })
      .then(r => (r.ok ? r.json() : { numeros: {} }))
      .then((j: { numeros: Record<string, number> }) => {
        for (const id of faltan) cache.set(`${tabla}:${id}`, j.numeros[id] ?? null);
        if (vivo) refrescar(n => n + 1);
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [tabla, clave]); // eslint-disable-line react-hooks/exhaustive-deps
  const out: Record<string, number> = {};
  for (const id of lista) { const n = cache.get(`${tabla}:${id}`); if (n) out[id] = n; }
  return out;
}

export const codigoOp = (n: number) => `OP-${String(n).padStart(6, "0")}`;

export function NumeroOp({ numero, chico }: { numero?: number | null; chico?: boolean }) {
  if (!numero) return <span style={{ color: "var(--text-muted)" }}>—</span>;
  return (
    <Link href={`/operaciones/${numero}`} title="Ver la operación" style={{ color: "var(--accent-text, var(--accent))", fontWeight: 600, fontSize: chico ? 11 : 12, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
      {codigoOp(numero)}
    </Link>
  );
}
