"use client";
// KurPorc Campo · cargar hablando. El operador toca el micrófono y dice la carga ("celo de la 245", "inseminé la 1203
// con el verraco 12", "250 kilos de gestación"). La app muestra lo que entendió y abre el formulario ya completado:
// nada se guarda sin que la persona lo revise y toque Guardar.
//  · Escucha hasta que la persona se calla (no corta en la primera pausa) y toma lo repetido una sola vez.
//  · De todo lo que pudo haber oído, se queda con la versión que más datos reconoce.
//  · Si un número no está en el plantel, sugiere las cerdas con el número más parecido.
//  · «Completar hablando»: lo que se dice después se suma a lo entendido (ej.: "celo" y después "la 13014").
// Usa el reconocimiento de voz del navegador (Chrome en Android, Safari en iPhone): gratis, sin servicios pagos.
import { useEffect, useRef, useState } from "react";
import { IconMicrophone, IconPlayerStopFilled, IconFlame, IconDna2, IconVaccine, IconBowl, IconAlertCircle, IconStethoscope, IconHeartPlus, IconCross, IconArrowsSplit2 } from "@tabler/icons-react";
import { entender, sumar, EJEMPLOS, type Entendido, type VacunaVoz } from "@/lib/campo/voz";
import { Hoja, Seccion, type DatosCampo } from "./cargas";

type Alternativa = { transcript: string };
type ResultadoVoz = ArrayLike<Alternativa> & { isFinal: boolean };
type Reconocedor = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ResultadoVoz> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
};
const Reconocimiento = () => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const ETIQUETA = { celo: "Celo", servicio: "Servicio", vacuna: "Vacuna", alimento: "Alimento", diagnostico: "Diagnóstico", parto: "Parto", muerte: "Muerte de lechones", destete: "Destete" } as const;
const ICONO = { celo: IconFlame, servicio: IconDna2, vacuna: IconVaccine, alimento: IconBowl, diagnostico: IconStethoscope, parto: IconHeartPlus, muerte: IconCross, destete: IconArrowsSplit2 } as const;
const CON_CERDA = new Set(["celo", "servicio", "diagnostico", "parto", "muerte", "destete"]);
const CAUSA: Record<string, string> = { CRUSHING: "Aplastado", WEAKNESS: "Débil", DIARRHEA: "Diarrea", HYPOTHERMIA: "Frío", DEFICIENT: "Desnutrido", DISEASE: "Enfermo", CONGENITAL: "Malformado", ACCIDENT: "Accidente", ELIMINATED: "Eliminado" };
const FECHA = { hoy: "Hoy", ayer: "Ayer", anteayer: "Anteayer" } as const;
const SILENCIO_MS = 2200, MAXIMO_MS = 25_000;

export function CargarHablando({ datos, vacunas, permitido, onCerrar, onSeguir }: {
  datos: DatosCampo; vacunas: VacunaVoz[];
  permitido: Record<NonNullable<Entendido["tipo"]>, boolean>;
  onCerrar: () => void; onSeguir: (e: Entendido) => void;
}) {
  const [soporta, setSoporta] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [texto, setTexto] = useState("");
  const [dicho, setDicho] = useState<string[]>([]);
  const [parcial, setParcial] = useState("");
  const [res, setRes] = useState<Entendido | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Reconocedor | null>(null);
  const relojes = useRef<{ silencio?: ReturnType<typeof setTimeout>; maximo?: ReturnType<typeof setTimeout> }>({});

  useEffect(() => {
    setSoporta(!!Reconocimiento());
    const r = relojes.current;
    return () => { rec.current?.abort(); clearTimeout(r.silencio); clearTimeout(r.maximo); };
  }, []);

  const ctx = { cerdas: datos.cerdas, verracos: datos.verracos, vacunas };
  const puntaje = (e: Entendido) => (e.tipo ? 4 : 0) + (e.cerda ? 3 : 0) + (e.verraco ? 2 : 0) + (e.kg ? 2 : 0) + (e.vacuna ? 2 : 0) + (e.sugeridas?.length ? 1 : 0);

  /** De todo lo que pudo haber oído, la versión que más reconoce; si es un segundo intento, se suma a lo anterior. */
  function interpretar(versiones: string[], base: Entendido | null) {
    let mejor = { t: versiones[0] ?? "", e: entender(versiones[0] ?? "", ctx) };
    for (const t of versiones.slice(1)) { const e = entender(t, ctx); if (puntaje(e) > puntaje(mejor.e)) mejor = { t, e }; }
    setDicho(d => (base ? [...d, mejor.t] : [mejor.t]));
    setRes(base ? sumar(base, mejor.e) : mejor.e);
  }

  function escuchar(base: Entendido | null) {
    const R = Reconocimiento();
    if (!R) return;
    setError(null); setParcial(""); if (!base) { setRes(null); setDicho([]); }
    const r = new R();
    r.lang = "es-PY"; r.interimResults = true; r.continuous = true; r.maxAlternatives = 5;
    // Cada tramo final con sus alternativas. Algunos Android repiten el tramo anterior completo: se reemplaza, no se suma.
    const tramos: string[][] = [];
    const callar = () => { clearTimeout(relojes.current.silencio); relojes.current.silencio = setTimeout(() => r.stop(), SILENCIO_MS); };
    r.onresult = e => {
      let p = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const x = e.results[i];
        if (x.isFinal) {
          const alts = Array.from({ length: x.length }, (_, k) => x[k].transcript.trim()).filter(Boolean);
          const ult = tramos.at(-1)?.[0];
          if (ult && alts[0]?.toLowerCase().startsWith(ult.toLowerCase())) tramos[tramos.length - 1] = alts; else tramos.push(alts);
        } else p += x[0].transcript;
      }
      setParcial([...tramos.map(t => t[0]), p].join(" ").trim());
      callar();
    };
    r.onerror = e => {
      if (e.error === "aborted") return;
      setError(e.error === "not-allowed" || e.error === "service-not-allowed" ? "No hay permiso para usar el micrófono. Habilitalo en los ajustes del celular (Micrófono → KurPorc o Chrome)."
        : e.error === "no-speech" ? "No se escuchó nada. Tocá el micrófono y hablá cerca del celular."
        : e.error === "network" ? "Para entender la voz hace falta señal. Sin señal, escribí la carga abajo." : "No se pudo escuchar. Probá de nuevo.");
    };
    r.onend = () => {
      clearTimeout(relojes.current.silencio); clearTimeout(relojes.current.maximo);
      setEscuchando(false); setParcial("");
      if (!tramos.length) return;
      // Versiones: todo con la primera alternativa, y cambiando de a un tramo por sus otras alternativas
      const primera = tramos.map(t => t[0]);
      const versiones = [primera.join(" ")];
      tramos.forEach((t, i) => t.slice(1).forEach(alt => versiones.push(primera.map((x, j) => (j === i ? alt : x)).join(" "))));
      interpretar(versiones, base);
    };
    rec.current = r;
    try {
      r.start(); setEscuchando(true);
      callar(); relojes.current.maximo = setTimeout(() => r.stop(), MAXIMO_MS);
    } catch { setError("No se pudo abrir el micrófono."); }
  }

  const listo = res?.tipo && permitido[res.tipo];
  const faltas: string[] = [];
  const camada = res?.cerda ? datos.camadas?.find(c => c.sowId === res.cerda!.id) : undefined;
  if ((res?.tipo === "muerte" || res?.tipo === "destete") && res.cerda && !camada) faltas.push(`La ${res.cerda.caravana} no tiene una camada con lechones en Maternidad.`);
  if (res?.tipo === "parto" && !res.vivos && !res.muertos) faltas.push("No dijiste cuántos nacieron.");
  if (res?.tipo === "muerte" && !res.causa) faltas.push("No dijiste la causa.");
  if (res?.tipo === "destete" && !res.kg) faltas.push("No dijiste el peso de la camada.");
  if (res && res.tipo && CON_CERDA.has(res.tipo) && !res.cerda) faltas.push(res.cerdaDicha ? `La cerda ${res.cerdaDicha} no está en el plantel activo.` : "No dijiste la cerda.");
  if (res?.tipo === "servicio" && !res.verraco) faltas.push("No reconocí el verraco.");
  if (res?.tipo === "alimento" && !res.kg) faltas.push("No dijiste los kilos.");
  if (res?.tipo === "vacuna" && !res.vacuna) faltas.push("No reconocí cuál vacuna.");
  const microfono = (base: Entendido | null) => (
    <div className="kpc-voz">
      <button type="button" className="kpc-voz-mic" data-activo={escuchando ? "" : undefined} aria-label={escuchando ? "Listo, dejar de escuchar" : "Hablar"} onClick={() => (escuchando ? rec.current?.stop() : escuchar(base))}>
        <span /><span /><span />
        {escuchando ? <IconPlayerStopFilled size={26} /> : <IconMicrophone size={30} stroke={1.4} />}
      </button>
      <div className="kpc-voz-texto">{escuchando ? (parcial || "Te escucho… hablá tranquilo, espero a que termines") : base ? "Tocá y decí lo que falta o lo que hay que corregir" : "Tocá y decí la carga"}</div>
    </div>
  );

  return (
    <Hoja titulo="Cargar hablando" onCerrar={onCerrar} pie={res && !escuchando ? (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {listo && <button type="button" className="kpc-btn" onClick={() => onSeguir(res)}>Revisar y guardar</button>}
        {soporta && <button type="button" className="kpc-btn kpc-btn-2" onClick={() => escuchar(res)}><IconMicrophone size={17} stroke={1.6} />Completar hablando</button>}
        <button type="button" className="kpc-link" style={{ alignSelf: "center" }} onClick={() => { setRes(null); setDicho([]); setTexto(""); }}>Empezar de nuevo</button>
      </div>
    ) : undefined}>
      {!res && (
        <>
          {soporta && microfono(null)}
          {error && <div className="kpc-error">{error}</div>}
          <Seccion titulo={soporta ? "O escribila" : "Escribí o dictá la carga"} pie={soporta ? undefined : "Este navegador no reconoce la voz: usá el micrófono del teclado del celular para dictar."}>
            <form onSubmit={e => { e.preventDefault(); if (texto.trim()) interpretar([texto], null); }} className="kpc-campo" style={{ paddingRight: 8 }}>
              <input className="kpc-entrada" style={{ textAlign: "left" }} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Ej.: celo de la 245" enterKeyHint="go" />
              <button type="submit" className="kpc-chip" disabled={!texto.trim()}>Entender</button>
            </form>
          </Seccion>
          <Seccion titulo="Podés decir, por ejemplo" sinGrupo>
            <div className="kpc-chips">{EJEMPLOS.map(x => <span key={x} className="kpc-chip" style={{ cursor: "default", display: "inline-flex", alignItems: "center" }}>«{x}»</span>)}</div>
          </Seccion>
        </>
      )}

      {res && escuchando && microfono(res)}
      {res && !escuchando && (
        <>
          <div className="kpc-voz-dicho">{dicho.map((d, i) => <div key={i}>«{d}»</div>)}</div>
          {error && <div className="kpc-error">{error}</div>}
          {!res.tipo ? (
            <div className="kpc-atencion" style={{ display: "flex", gap: 8 }}><IconAlertCircle size={18} stroke={1.8} style={{ flexShrink: 0 }} />No entendí qué carga es. Tocá «Completar hablando» y decí celo, servicio (o inseminé, monta), diagnóstico, parto, murió, destete, vacuna o los kilos de alimento.</div>
          ) : (
            <Seccion titulo="Entendí">
              <Fila et="Carga" val={<span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{(() => { const I = ICONO[res.tipo]; return <I size={16} stroke={1.6} />; })()}{res.tipo === "servicio" ? (res.monta ? "Servicio · monta" : "Servicio · inseminación") : ETIQUETA[res.tipo]}</span>} />
              {CON_CERDA.has(res.tipo) && <Fila et="Cerda" val={res.cerda ? `${res.cerda.caravana}${res.cerda.estado ? ` · ${res.cerda.estado}` : ""}` : res.cerdaDicha ? `${res.cerdaDicha} (no está)` : "—"} falta={!res.cerda} />}
              {res.tipo === "servicio" && <Fila et="Verraco" val={res.verraco ? `${res.verraco.codigo}${res.verraco.genetica ? ` · ${res.verraco.genetica}` : ""}` : "—"} falta={!res.verraco} />}
              {res.tipo === "diagnostico" && <Fila et="Resultado" val={res.resultado === "Positivo" ? "Preñada" : res.resultado === "Negativo" ? "Vacía" : "Dudoso"} />}
              {res.tipo === "parto" && <Fila et="Nacidos" val={`${res.vivos ?? 0} vivos · ${res.muertos ?? 0} muertos${res.momificados ? ` · ${res.momificados} momificados` : ""}`} falta={!res.vivos && !res.muertos} />}
              {res.tipo === "muerte" && <Fila et="Cuántos" val={String(res.cantidad ?? 1)} />}
              {res.tipo === "muerte" && <Fila et="Causa" val={res.causa ? CAUSA[res.causa] ?? "Otra" : "—"} falta={!res.causa} />}
              {res.tipo === "destete" && <Fila et="Destetados" val={res.destetados ? String(res.destetados) : camada ? `${camada.lechones} (todos)` : "—"} />}
              {(res.tipo === "destete" || res.tipo === "parto") && <Fila et="Peso" val={res.kg ? `${res.kg.toLocaleString("es-PY")} kg` : "—"} falta={res.tipo === "destete" && !res.kg} />}
              {res.tipo === "alimento" && <Fila et="Kilos" val={res.kg ? `${res.kg.toLocaleString("es-PY")} kg` : "—"} falta={!res.kg} />}
              {res.tipo === "vacuna" && <Fila et="Vacuna" val={res.vacuna ? `${res.vacuna.vacuna} · ${res.vacuna.a}` : "—"} falta={!res.vacuna} />}
              {res.tipo !== "vacuna" && <Fila et="Fecha" val={FECHA[res.fecha]} />}
            </Seccion>
          )}
          {!res.cerda && !!res.sugeridas?.length && (!res.tipo || CON_CERDA.has(res.tipo)) && (
            <Seccion titulo="¿Era alguna de estas?" sinGrupo>
              <div className="kpc-chips">{res.sugeridas.map(c => (
                <button key={c.id} type="button" className="kpc-chip" onClick={() => setRes({ ...res, cerda: c, cerdaDicha: undefined, sugeridas: undefined })}>{c.caravana}{c.estado && <small>{c.estado}</small>}</button>
              ))}</div>
            </Seccion>
          )}
          {res.tipo === "servicio" && !res.verraco && !!res.verracosSugeridos?.length && (
            <Seccion titulo="¿Era alguno de estos verracos?" sinGrupo>
              <div className="kpc-chips">{res.verracosSugeridos.map(v => (
                <button key={v.id} type="button" className="kpc-chip" onClick={() => setRes({ ...res, verraco: v, verracosSugeridos: undefined })}>{v.codigo}{v.genetica && <small>{v.genetica}</small>}</button>
              ))}</div>
            </Seccion>
          )}
          {res.tipo && !permitido[res.tipo] && <div className="kpc-error">Tu usuario no tiene permiso para cargar {ETIQUETA[res.tipo].toLowerCase()}.</div>}
          {listo && faltas.length > 0 && <div className="kpc-atencion">{faltas.join(" ")} Decilo con «Completar hablando» o elegilo en el paso siguiente.</div>}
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
