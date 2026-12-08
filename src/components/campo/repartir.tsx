"use client";
// KurPorc Campo · repartir tareas (jefe de producción). Por módulo y por tipo de tarea, se toca a la persona que la hace.
// Cada operador ve en «Hoy» solo lo suyo. Un tipo sin nadie asignado lo ve todo el módulo hasta que se reparta.
import { useCallback, useEffect, useState } from "react";
import { IconCheck } from "@tabler/icons-react";
import type { ModuloCampo, TareaCampo } from "@/lib/campo/hoy";
import { Falla, Hoja, Seccion, Segmentado } from "./cargas";

type Datos = { grupos: TareaCampo["grupo"][]; miembros: { id: string; nombre: string; rol: string }[]; asignaciones: Record<string, string[]> };

export function Repartir({ modulos, inicial, onCerrar }: { modulos: { clave: ModuloCampo; etiqueta: string }[]; inicial: ModuloCampo | null; onCerrar: () => void }) {
  const [modulo, setModulo] = useState<ModuloCampo | null>(inicial ?? modulos[0]?.clave ?? null);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!modulo) return;
    setDatos(null); setError(null);
    const r = await fetch(`/api/campo/asignaciones?modulo=${modulo}`, { cache: "no-store" }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (!r?.ok || !j) { setError(j?.error ?? "Sin señal: para repartir tareas hace falta conexión."); return; }
    setDatos(j as Datos);
  }, [modulo]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function cambiar(grupo: string, usuarioId: string, asignado: boolean) {
    if (!modulo || !datos) return;
    const k = `${grupo}:${usuarioId}`;
    setOcupado(k); setError(null);
    // Se ve al instante; si el servidor no lo guarda, vuelve atrás
    const antes = datos.asignaciones;
    setDatos({ ...datos, asignaciones: { ...antes, [grupo]: asignado ? [...(antes[grupo] ?? []), usuarioId] : (antes[grupo] ?? []).filter(x => x !== usuarioId) } });
    const r = await fetch("/api/campo/asignaciones", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ modulo, grupo, usuarioId, asignado }) }).catch(() => null);
    if (!r?.ok) { setDatos(d => (d ? { ...d, asignaciones: antes } : d)); setError((await r?.json().catch(() => null))?.error ?? "No se pudo guardar (¿sin señal?)."); }
    setOcupado(null);
  }

  return (
    <Hoja titulo="Repartir tareas" onCerrar={onCerrar}>
      {modulos.length > 1 && <Segmentado valor={modulo ?? modulos[0].clave} onCambio={setModulo} opciones={modulos.map(m => [m.clave, m.etiqueta] as [ModuloCampo, string])} />}
      <p className="kpc-seccion-pie" style={{ margin: 0 }}>Tocá a la persona que hace cada tipo de tarea. Cada uno ve en «Hoy» solo lo suyo; vos ves todo. Si un tipo no tiene a nadie, lo ve todo el módulo.</p>
      <Falla texto={error} />
      {!datos && !error && <div className="kpc-vacio">Cargando…</div>}
      {datos && !datos.miembros.length && <div className="kpc-nota">Nadie del equipo tiene este módulo habilitado. Se habilita en la web, en Equipo.</div>}
      {datos && datos.miembros.length > 0 && datos.grupos.map(g => {
        const asignados = datos.asignaciones[g] ?? [];
        return (
          <Seccion key={g} titulo={g} sinGrupo pie={asignados.length ? undefined : "Sin asignar: lo ve todo el módulo."}>
            <div className="kpc-chips">
              {datos.miembros.map(m => {
                const si = asignados.includes(m.id);
                return (
                  <button key={m.id} type="button" className="kpc-chip" aria-pressed={si} disabled={ocupado === `${g}:${m.id}`} onClick={() => void cambiar(g, m.id, !si)} title={m.rol}>
                    {si && <IconCheck size={13} stroke={2.2} style={{ marginRight: 4, verticalAlign: -2 }} />}{m.nombre.split(" ").slice(0, 2).join(" ")}{m.rol && <small>{m.rol}</small>}
                  </button>
                );
              })}
            </div>
          </Seccion>
        );
      })}
    </Hoja>
  );
}
