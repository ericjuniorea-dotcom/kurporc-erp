"use client";
// KurPorc Campo · lo que se guarda en el celular para trabajar sin señal:
//   · la orden de trabajo, las cerdas, los verracos y los balanceados (la última copia que llegó con señal);
//   · las cargas: cada una con una clave única. Se mandan en el momento; si no hay señal quedan pendientes y se mandan
//     solas cuando vuelve (al abrir la app, al recuperar la conexión o cada 30 segundos). El servidor no repite una
//     carga que llegue dos veces.
import type { TipoCarga, Respuesta } from "@/lib/campo/registrar";

export type Envio = {
  clave: string; tipo: TipoCarga; datos: unknown; titulo: string; tareaId?: string; creada: string;
  estado: "pendiente" | "enviado" | "error"; respuesta?: Respuesta; error?: string;
};

const CLAVE_ENVIOS = "kp-campo-envios";
const EVENTO = "kp-campo-envios";

export function leer<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } }
export function guardar(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin espacio o sin almacenamiento */ } }
export const hoyISO = (offset = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion" }).format(new Date(Date.now() + offset * 86_400_000));

export function nuevaClave(): string {
  const c = globalThis.crypto as Crypto & { randomUUID?: () => string };
  if (typeof c.randomUUID === "function") return c.randomUUID();
  const b = new Uint8Array(16); c.getRandomValues(b); b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Las cargas de hoy y las que siguen pendientes o con error de días anteriores. */
export function envios(): Envio[] {
  const hoy = hoyISO();
  const dia = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion" }).format(new Date(iso));
  return leer<Envio[]>(CLAVE_ENVIOS, []).filter(e => e.estado !== "enviado" || dia(e.creada) === hoy);
}
function escribir(xs: Envio[]) { guardar(CLAVE_ENVIOS, xs.slice(0, 300)); window.dispatchEvent(new Event(EVENTO)); }
function actualizar(e: Envio) { escribir(leer<Envio[]>(CLAVE_ENVIOS, []).map(x => (x.clave === e.clave ? e : x))); }
export function descartar(clave: string) { escribir(leer<Envio[]>(CLAVE_ENVIOS, []).filter(x => x.clave !== clave)); }
export function alCambiar(f: () => void) { window.addEventListener(EVENTO, f); return () => window.removeEventListener(EVENTO, f); }

type Resultado = { estado: "enviado"; respuesta: Respuesta } | { estado: "pendiente" } | { estado: "error"; error: string };

async function mandar(e: Envio): Promise<Resultado> {
  let r: Response;
  try {
    r = await fetch("/api/campo/enviar", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify({ clave: e.clave, tipo: e.tipo, datos: e.datos }) });
  } catch { return { estado: "pendiente" }; } // sin señal
  const j = await r.json().catch(() => null);
  if (r.ok && j) return { estado: "enviado", respuesta: j as Respuesta };
  if (r.status === 409 || r.status === 401 || r.status >= 500 || !j) return { estado: "pendiente" }; // se reintenta
  return { estado: "error", error: typeof j.error === "string" ? j.error : "No se pudo guardar." };
}

/**
 * Guarda una carga: la manda ya; sin señal queda pendiente en el celular. Si el servidor la rechaza (dato mal cargado)
 * no queda en la lista y se devuelve el motivo para corregirlo en el formulario.
 */
export async function cargar(tipo: TipoCarga, datos: unknown, titulo: string, tareaId?: string): Promise<Resultado> {
  const e: Envio = { clave: nuevaClave(), tipo, datos, titulo, tareaId, creada: new Date().toISOString(), estado: "pendiente" };
  escribir([e, ...leer<Envio[]>(CLAVE_ENVIOS, [])]);
  const r = await mandar(e);
  if (r.estado === "error") { descartar(e.clave); return r; }
  if (r.estado === "enviado") actualizar({ ...e, estado: "enviado", respuesta: r.respuesta, titulo: r.respuesta.titulo });
  return r;
}

let sincronizando = false;
/** Manda las cargas pendientes, en el orden en que se hicieron. Devuelve cuántas se enviaron. */
export async function sincronizar(): Promise<number> {
  if (sincronizando) return 0;
  sincronizando = true;
  let n = 0;
  try {
    const pendientes = leer<Envio[]>(CLAVE_ENVIOS, []).filter(e => e.estado === "pendiente").reverse();
    for (const e of pendientes) {
      const r = await mandar(e);
      if (r.estado === "pendiente") break; // sigue sin señal: se prueba más tarde
      if (r.estado === "enviado") { actualizar({ ...e, estado: "enviado", respuesta: r.respuesta, titulo: r.respuesta.titulo }); n++; }
      else actualizar({ ...e, estado: "error", error: r.error });
    }
  } finally { sincronizando = false; }
  return n;
}
export function reintentar(clave: string) {
  const e = leer<Envio[]>(CLAVE_ENVIOS, []).find(x => x.clave === clave);
  if (e) { actualizar({ ...e, estado: "pendiente", error: undefined }); void sincronizar(); }
}

/** GET con copia en el celular: con señal trae lo nuevo y lo guarda; sin señal devuelve la última copia. */
export async function conCopia<T>(url: string, clave: string): Promise<{ datos: T; at: string; copia: boolean } | null> {
  try {
    const r = await fetch(url, { cache: "no-store" });
    if (r.status === 401) throw new Error("sesion");
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw Object.assign(new Error(typeof j?.error === "string" ? j.error : "No se pudo cargar."), { servidor: true });
    }
    const datos = (await r.json()) as T;
    const at = new Date().toISOString();
    guardar(clave, { datos, at });
    return { datos, at, copia: false };
  } catch (e) {
    if ((e as { servidor?: boolean }).servidor) throw e;
    const c = leer<{ datos: T; at: string } | null>(clave, null);
    return c ? { ...c, copia: true } : null;
  }
}
