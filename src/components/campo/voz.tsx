"use client";
// KurPorc Campo · cargar hablando. El operador toca el micrófono y dice la carga ("celo de la 245", "inseminé la 1203
// con el verraco 12", "250 kilos de gestación"). La app muestra lo que entendió y abre el formulario ya completado:
// nada se guarda sin que la persona lo revise y toque Guardar.
// Usa el reconocimiento de voz del navegador (Chrome en Android, Safari en iPhone): gratis, sin servicios pagos.
// Si el celular no lo tiene, se puede escribir o dictar con el micrófono del teclado.
import { useEffect, useRef, useState } from "react";
import { IconMicrophone, IconPlayerStopFilled, IconFlame, IconDna2, IconVaccine, IconBowl, IconAlertCircle } from "@tabler/icons-react";
import { entender, EJEMPLOS, type Entendido, type VacunaVoz } from "@/lib/campo/voz";
import { Hoja, Seccion, type DatosCampo } from "./cargas";

type Reconocedor = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
};
const Reconocimiento = () => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const ETIQUETA = { celo: "Celo", servicio: "Servicio", vacuna: "Vacuna", alimento: "Alimento" } as const;
const ICONO = { celo: IconFlame, servicio: IconDna2, vacuna: IconVaccine, alimento: IconBowl } as const;
const FECHA = { hoy: "Hoy", ayer: "Ayer", anteayer: "Anteayer" } as const;

export function CargarHablando({ datos, vacunas, permitido, onCerrar, onSeguir }: {
  datos: DatosCampo; vacunas: VacunaVoz[];
  permitido: Record<NonNullable<Entendido["tipo"]>, boolean>;
  onCerrar: () => void; onSeguir: (e: Entendido) => void;
}) {
  const [soporta, setSoporta] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [texto, setTexto] = useState("");
  const [parcial, setParcial] = useState("");
  const [res, setRes] = useState<Entendido | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Reconocedor | null>(null);

  useEffect(() => { setSoporta(!!Reconocimiento()); return () => rec.current?.abort(); }, []);

  function interpretar(alternativas: string[]) {
    const ctx = { cerdas: datos.cerdas, verracos: datos.verracos, vacunas };
    // De lo que pudo haber oído, la versión que más datos reconoce
    const puntaje = (e: Entendido) => (e.tipo ? 4 : 0) + (e.cerda ? 2 : 0) + (e.verraco ? 1 : 0) + (e.kg ? 1 : 0) + (e.vacuna ? 1 : 0);
    let mejor = { t: alternativas[0] ?? "", e: entender(alternativas[0] ?? "", ctx) };
    for (const t of alternativas.slice(1)) { const e = entender(t, ctx); if (puntaje(e) > puntaje(mejor.e)) mejor = { t, e }; }
    setTexto(mejor.t); setRes(mejor.e);
  }

  function escuchar() {
    const R = Reconocimiento();
    if (!R) return;
    setError(null); setRes(null); setParcial(""); setTexto("");
    const r = new R();
    r.lang = "es-PY"; r.interimResults = true; r.continuous = false; r.maxAlternatives = 4;
    let finales: string[] = [];
    r.onresult = e => {
      let p = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const x = e.results[i];
        if (x.isFinal) finales = Array.from({ length: x.length }, (_, k) => x[k].transcript.trim());
        else p += x[0].transcript;
      }
      setParcial(p);
    };
    r.onerror = e => {
      setError(e.error === "not-allowed" || e.error === "service-not-allowed" ? "No hay permiso para usar el micrófono. Habilitalo en los ajustes del celular (Micrófono → KurPorc)."
        : e.error === "no-speech" ? "No se escuchó nada. Tocá el micrófono y hablá cerca del celular."
        : e.error === "network" ? "Para entender la voz hace falta señal. Sin señal, escribí la carga abajo." : "No se pudo escuchar. Probá de nuevo.");
    };
    r.onend = () => { setEscuchando(false); setParcial(""); if (finales.length) interpretar(finales); };
    rec.current = r;
    try { r.start(); setEscuchando(true); } catch { setError("No se pudo abrir el micrófono."); }
  }

  const listo = res?.tipo && permitido[res.tipo];
  const faltas: string[] = [];
  if (res?.tipo === "celo" || res?.tipo === "servicio") { if (!res.cerda) faltas.push(res.cerdaDicha ? `La cerda ${res.cerdaDicha} no está en el plantel activo: elegila en el paso siguiente.` : "No dijiste la cerda: la elegís en el paso siguiente."); }
  if (res?.tipo === "servicio" && !res.verraco) faltas.push("No reconocí el verraco: lo elegís en el paso siguiente.");
  if (res?.tipo === "alimento" && !res.kg) faltas.push("No dijiste los kilos: los cargás en el paso siguiente.");
  if (res?.tipo === "vacuna" && !res.vacuna) faltas.push("Elegí cuál vacuna en el paso siguiente.");

  return (
    <Hoja titulo="Cargar hablando" onCerrar={onCerrar} pie={res ? (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {listo && <button type="button" className="kpc-btn" onClick={() => onSeguir(res)}>Revisar y guardar</button>}
        <button type="button" className="kpc-link" style={{ alignSelf: "center" }} onClick={() => { setRes(null); setTexto(""); }}>Decirlo de nuevo</button>
      </div>
    ) : undefined}>
      {!res && (
        <>
          {soporta && (
            <div className="kpc-voz">
              <button type="button" className="kpc-voz-mic" data-activo={escuchando ? "" : undefined} aria-label={escuchando ? "Dejar de escuchar" : "Hablar"} onClick={() => (escuchando ? rec.current?.stop() : escuchar())}>
                <span /><span /><span />
                {escuchando ? <IconPlayerStopFilled size={26} /> : <IconMicrophone size={30} stroke={1.4} />}
              </button>
              <div className="kpc-voz-texto">{escuchando ? (parcial || "Te escucho…") : "Tocá y decí la carga"}</div>
            </div>
          )}
          {error && <div className="kpc-error">{error}</div>}
          <Seccion titulo={soporta ? "O escribila" : "Escribí o dictá la carga"} pie={soporta ? undefined : "Este navegador no reconoce la voz: usá el micrófono del teclado del celular para dictar."}>
            <form onSubmit={e => { e.preventDefault(); if (texto.trim()) interpretar([texto]); }} className="kpc-campo" style={{ paddingRight: 8 }}>
              <input className="kpc-entrada" style={{ textAlign: "left" }} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Ej.: celo de la 245" enterKeyHint="go" />
              <button type="submit" className="kpc-chip" disabled={!texto.trim()}>Entender</button>
            </form>
          </Seccion>
          <Seccion titulo="Podés decir, por ejemplo" sinGrupo>
            <div className="kpc-chips">{EJEMPLOS.map(x => <span key={x} className="kpc-chip" style={{ cursor: "default", display: "inline-flex", alignItems: "center" }}>«{x}»</span>)}</div>
          </Seccion>
        </>
      )}

      {res && (
        <>
          <div className="kpc-voz-dicho">«{texto}»</div>
          {!res.tipo ? (
            <div className="kpc-error" style={{ display: "flex", gap: 8 }}><IconAlertCircle size={18} stroke={1.8} style={{ flexShrink: 0 }} />No entendí qué carga es. Empezá diciendo celo, servicio (o inseminé, monta), vacuna o los kilos de alimento.</div>
          ) : (
            <Seccion titulo="Entendí">
              <Fila et="Carga" val={<span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{(() => { const I = ICONO[res.tipo]; return <I size={16} stroke={1.6} />; })()}{res.tipo === "servicio" ? (res.monta ? "Servicio · monta" : "Servicio · inseminación") : ETIQUETA[res.tipo]}</span>} />
              {(res.tipo === "celo" || res.tipo === "servicio") && <Fila et="Cerda" val={res.cerda ? `${res.cerda.caravana}${res.cerda.estado ? ` · ${res.cerda.estado}` : ""}` : "—"} falta={!res.cerda} />}
              {res.tipo === "servicio" && <Fila et="Verraco" val={res.verraco ? `${res.verraco.codigo}${res.verraco.genetica ? ` · ${res.verraco.genetica}` : ""}` : "—"} falta={!res.verraco} />}
              {res.tipo === "alimento" && <Fila et="Kilos" val={res.kg ? `${res.kg.toLocaleString("es-PY")} kg` : "—"} falta={!res.kg} />}
              {res.tipo === "vacuna" && <Fila et="Vacuna" val={res.vacuna ? `${res.vacuna.vacuna} · ${res.vacuna.a}` : "—"} falta={!res.vacuna} />}
              {res.tipo !== "vacuna" && <Fila et="Fecha" val={FECHA[res.fecha]} />}
            </Seccion>
          )}
          {res.tipo && !permitido[res.tipo] && <div className="kpc-error">Tu usuario no tiene permiso para cargar {ETIQUETA[res.tipo].toLowerCase()}.</div>}
          {listo && faltas.map(f => <div key={f} className="kpc-atencion">{f}</div>)}
          {listo && <p className="kpc-seccion-pie" style={{ textAlign: "center" }}>Todavía no se guardó: en el paso siguiente revisás y tocás Guardar.</p>}
        </>
      )}
    </Hoja>
  );
}

function Fila({ et, val, falta }: { et: string; val: React.ReactNode; falta?: boolean }) {
  return (
    <div className="kpc-campo">
      <span style={{ color: "var(--c-text2)" }}>{et}</span>
      <span style={{ flex: 1, textAlign: "right", fontWeight: 500, color: falta ? "var(--c-orange)" : "var(--c-text)" }}>{val}</span>
    </div>
  );
}
