"use client";
// KurPorc Campo · chat de la granja. Lista de canales (Toda la granja + un canal por módulo) y la conversación.
// Con la conversación abierta busca mensajes nuevos cada 4 segundos; con la app cerrada llega un aviso al celular.
// Sin señal el mensaje queda en el celular («sin enviar») y se manda solo cuando vuelve.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { IconChevronLeft, IconChevronRight, IconArrowUp, IconClock, IconMessageCircle } from "@tabler/icons-react";
import type { MensajeChat } from "@/lib/campo/chat";
import { guardar, leer, nuevaClave } from "./almacen";
import { Seccion } from "./cargas";

export type CanalResumen = { canal: string; etiqueta: string; sinLeer: number; ultimo: { autor: string; texto: string; at: string } | null };
type Local = MensajeChat & { estado?: "enviando" | "sin-enviar" };

const horaCorta = (iso: string) => {
  const d = new Date(iso), f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-PY", { timeZone: "America/Asuncion", ...o }).format(d);
  const dia = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion" }).format(x);
  if (dia(d) === dia(new Date())) return f({ hour: "2-digit", minute: "2-digit" });
  if (dia(d) === dia(new Date(Date.now() - 86_400_000))) return "Ayer";
  return f({ day: "2-digit", month: "2-digit" });
};
const hhmm = (iso: string) => new Intl.DateTimeFormat("es-PY", { timeZone: "America/Asuncion", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const diaLargo =(iso: string) => new Intl.DateTimeFormat("es-PY", { timeZone: "America/Asuncion", weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));
const diaClave = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion" }).format(new Date(iso));

/** Lista de canales con el último mensaje y los sin leer. */
export function ListaChat({ canales, onAbrir }: { canales: CanalResumen[] | null; onAbrir: (c: CanalResumen) => void }) {
  if (!canales) return <div className="kpc-vacio">Cargando…</div>;
  return (
    <Seccion pie="«Toda la granja» lo ven todos los integrantes; el canal de cada módulo, solo quienes trabajan en él.">
      {canales.map((c, i) => (
        <button key={c.canal} type="button" className="kpc-fila" onClick={() => onAbrir(c)} style={{ ["--sep-izq" as string]: "62px", ["--i" as string]: i } as React.CSSProperties}>
          <span className="kpc-tile"><IconMessageCircle size={18} stroke={1.5} /></span>
          <span className="kpc-fila-cuerpo">
            <span className="kpc-fila-titulo" style={{ display: "block", fontWeight: c.sinLeer ? 600 : 500 }}>{c.etiqueta}</span>
            <span className="kpc-fila-sub" style={{ WebkitLineClamp: 1, color: c.sinLeer ? "var(--c-text)" : undefined }}>{c.ultimo ? `${c.ultimo.autor}: ${c.ultimo.texto}` : "Sin mensajes todavía"}</span>
          </span>
          <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
            {c.ultimo && <span className="kpc-fila-fin">{horaCorta(c.ultimo.at)}</span>}
            {c.sinLeer > 0 && <span className="kpc-burbuja-n">{c.sinLeer > 99 ? "99+" : c.sinLeer}</span>}
          </span>
          <IconChevronRight size={17} className="kpc-chev" />
        </button>
      ))}
    </Seccion>
  );
}

/** La conversación de un canal, a pantalla completa. */
export function Conversacion({ canal, etiqueta, soloLectura, onCerrar }: { canal: string; etiqueta: string; soloLectura: boolean; onCerrar: () => void }) {
  const claveCopia = `kp-campo-chat-${canal}`, claveCola = `kp-campo-chat-cola-${canal}`;
  const [mensajes, setMensajes] = useState<Local[]>(() => [...leer<Local[]>(claveCopia, []), ...leer<Local[]>(claveCola, []).map(m => ({ ...m, estado: "sin-enviar" as const }))]);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copia, setCopia] = useState(false);
  const lista = useRef<HTMLDivElement>(null);
  const abajo = useRef(true);
  const ultimo = useRef<string | null>(null);

  const traer = useCallback(async (todo = false) => {
    const desde = !todo && ultimo.current ? `&desde=${encodeURIComponent(ultimo.current)}` : "";
    try {
      const r = await fetch(`/api/campo/chat?canal=${canal}${desde}`, { cache: "no-store" });
      if (!r.ok) { const j = await r.json().catch(() => ({})); setError(typeof j.error === "string" ? j.error : "No se pudo cargar el chat."); return; }
      const { mensajes: nuevos } = (await r.json()) as { mensajes: MensajeChat[] };
      setCopia(false); setError(null);
      setMensajes(prev => {
        const base = todo ? [] : prev.filter(m => !m.estado);
        const vistos = new Set(base.map(m => m.id));
        const servidor = [...base, ...nuevos.filter(m => !vistos.has(m.id))];
        const enServidor = new Set(servidor.map(m => m.id));
        const locales = prev.filter(m => m.estado && !enServidor.has(m.id));
        guardar(claveCopia, servidor.slice(-80));
        return [...servidor, ...locales];
      });
      const ult = nuevos.at(-1)?.at;
      if (ult) ultimo.current = ult;
    } catch { setCopia(true); }
  }, [canal, claveCopia]);

  // Manda lo que quedó sin enviar, en orden
  const enviarCola = useCallback(async () => {
    for (const m of leer<Local[]>(claveCola, [])) {
      setMensajes(p => p.map(x => (x.id === m.id ? { ...x, estado: "enviando" } : x)));
      let r: Response;
      try { r = await fetch("/api/campo/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: m.id, canal, texto: m.texto }) }); }
      catch { setMensajes(p => p.map(x => (x.id === m.id ? { ...x, estado: "sin-enviar" } : x))); return; }
      const j = await r.json().catch(() => ({}));
      if (r.status >= 500 || r.status === 401) { setMensajes(p => p.map(x => (x.id === m.id ? { ...x, estado: "sin-enviar" } : x))); return; }
      guardar(claveCola, leer<Local[]>(claveCola, []).filter(x => x.id !== m.id));
      if (!r.ok) { setMensajes(p => p.filter(x => x.id !== m.id)); setError(typeof j.error === "string" ? j.error : "No se pudo enviar."); continue; }
      setMensajes(p => p.map(x => (x.id === m.id ? { ...x, estado: undefined, at: j.at ?? x.at } : x)));
    }
    void traer();
  }, [canal, claveCola, traer]);

  useEffect(() => {
    ultimo.current = null;
    void traer(true).then(() => void enviarCola());
    const t = setInterval(() => { if (document.visibilityState === "visible") void traer(); }, 4000);
    const on = () => void enviarCola();
    window.addEventListener("online", on);
    return () => { clearInterval(t); window.removeEventListener("online", on); };
  }, [traer, enviarCola]);

  // Bajar al último mensaje cuando llegan nuevos (si ya estaba abajo)
  useLayoutEffect(() => { const el = lista.current; if (el && abajo.current) el.scrollTop = el.scrollHeight; }, [mensajes]);
  useEffect(() => {
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = o; window.removeEventListener("keydown", esc); };
  }, [onCerrar]);

  function enviar() {
    const t = texto.trim();
    if (!t || soloLectura) return;
    if (t.length > 2000) { setError("El mensaje es muy largo (máximo 2.000 letras)."); return; }
    const m: Local = { id: nuevaClave(), canal: canal as MensajeChat["canal"], autor: "Vos", autorId: "", yo: true, texto: t, at: new Date().toISOString(), estado: "enviando" };
    guardar(claveCola, [...leer<Local[]>(claveCola, []), m]);
    setMensajes(p => [...p, m]); setTexto(""); abajo.current = true; setError(null);
    void enviarCola();
  }

  return (
    <div className="kpc-conv" role="dialog" aria-modal="true" aria-label={`Chat ${etiqueta}`}>
      <header className="kpc-conv-top">
        <button type="button" className="kpc-link" onClick={onCerrar} style={{ display: "inline-flex", alignItems: "center", gap: 2, paddingLeft: 0 }}><IconChevronLeft size={20} stroke={1.6} />Chat</button>
        <h2>{etiqueta}</h2>
        <span />
      </header>
      <div className="kpc-conv-lista" ref={lista} onScroll={e => { const el = e.currentTarget; abajo.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        <div className="kpc-conv-ancho">
          {copia && <div className="kpc-nota">Sin señal: estos son los últimos mensajes guardados.</div>}
          {!mensajes.length && <div className="kpc-vacio"><IconMessageCircle size={26} stroke={1.4} aria-hidden /><div>Todavía no hay mensajes.</div><div style={{ fontSize: 13 }}>Escribí el primero.</div></div>}
          {mensajes.map((m, i) => {
            const prev = mensajes[i - 1];
            const nuevoDia = !prev || diaClave(prev.at) !== diaClave(m.at);
            const mismo = !nuevoDia && prev && prev.autorId === m.autorId && prev.yo === m.yo && +new Date(m.at) - +new Date(prev.at) < 5 * 60_000;
            return (
              <div key={m.id} style={{ display: "contents" }}>
                {nuevoDia && <div className="kpc-conv-dia">{diaLargo(m.at)}</div>}
                <div className={`kpc-msj${m.yo ? " kpc-msj-yo" : ""}${mismo ? " kpc-msj-seguido" : ""}`}>
                  {!m.yo && !mismo && <div className="kpc-msj-autor">{m.autor}{m.rol && <span> · {m.rol}</span>}</div>}
                  <div className="kpc-msj-burbuja">
                    <span className="kpc-msj-texto">{m.texto}</span>
                    <span className="kpc-msj-hora">{m.estado === "sin-enviar" ? <><IconClock size={11} stroke={2} /> sin enviar</> : m.estado === "enviando" ? "enviando…" : hhmm(m.at)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="kpc-conv-pie">
        <div className="kpc-conv-ancho">
          {error && <div className="kpc-error" style={{ marginBottom: 8 }}>{error}</div>}
          {soloLectura ? <div className="kpc-nota">Modo solo lectura: no se puede escribir.</div> : (
            <form className="kpc-conv-form" onSubmit={e => { e.preventDefault(); enviar(); }}>
              <textarea className="kpc-conv-entrada" rows={1} placeholder="Mensaje" value={texto} maxLength={2000}
                onChange={e => { setTexto(e.target.value); e.currentTarget.style.height = "auto"; e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 120)}px`; }}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(hover: hover)").matches) { e.preventDefault(); enviar(); } }} />
              <button type="submit" className="kpc-conv-enviar" aria-label="Enviar" disabled={!texto.trim()}><IconArrowUp size={18} stroke={2} /></button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
