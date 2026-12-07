"use client";
// KurPorc Campo · diagnóstico de preñez, parto, muerte de lechones y destete. Usan la misma lógica que la web (mismas
// reglas, tareas automáticas y traslados) y, como el resto, sin señal quedan en el celular y se mandan solas.
import { useContext, useMemo, useState } from "react";
import { IconMinus, IconPlus, IconSearch } from "@tabler/icons-react";
import { InputNumero } from "@/components/ui/input-numero";
import { hoyISO } from "./almacen";
import { ContextoDatos, ElegirCerda, Falla, Fecha, Guardar, Hoja, Nota, Seccion, Segmentado, guardarCarga, type Base, type Camada, type Cerda } from "./cargas";

/** Número con − y + grandes para contar con los guantes puestos; también se puede escribir. */
function Contador({ etiqueta, valor, onCambio, max = 40, sub }: { etiqueta: string; valor: number; onCambio: (n: number) => void; max?: number; sub?: string }) {
  return (
    <div className="kpc-campo">
      <span style={{ flex: 1 }}>{etiqueta}{sub && <small style={{ display: "block", fontSize: 12, color: "var(--c-text2)" }}>{sub}</small>}</span>
      <div className="kpc-contador">
        <button type="button" aria-label={`Menos ${etiqueta}`} disabled={valor <= 0} onClick={() => onCambio(Math.max(0, valor - 1))}><IconMinus size={16} stroke={1.8} /></button>
        <input inputMode="numeric" aria-label={etiqueta} value={valor} onChange={e => { const n = Number(e.target.value.replace(/\D/g, "")); onCambio(Math.min(max, Number.isFinite(n) ? n : 0)); }} />
        <button type="button" aria-label={`Más ${etiqueta}`} disabled={valor >= max} onClick={() => onCambio(Math.min(max, valor + 1))}><IconPlus size={16} stroke={1.8} /></button>
      </div>
    </div>
  );
}

/** Elegir la camada (cerda en Maternidad con lechones) de la lista guardada en el celular. */
function ElegirCamada({ valor, onCambio }: { valor: Camada | null; onCambio: (c: Camada | null) => void }) {
  const { camadas = [] } = useContext(ContextoDatos);
  const [q, setQ] = useState("");
  const lista = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (t ? camadas.filter(c => c.caravana.toLowerCase().includes(t)) : camadas).slice(0, 30);
  }, [q, camadas]);
  const sub = (c: Camada) => [`${c.lechones} lechones`, `${c.dias} días`, c.donde].filter(Boolean).join(" · ");
  if (valor) {
    return (
      <Seccion titulo="Camada">
        <div className="kpc-fila">
          <div className="kpc-fila-cuerpo"><div style={{ fontSize: 17, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{valor.caravana}</div><div className="kpc-fila-sub">{sub(valor)}</div></div>
          <button type="button" className="kpc-link" onClick={() => { onCambio(null); setQ(""); }}>Cambiar</button>
        </div>
      </Seccion>
    );
  }
  return (
    <Seccion titulo="Camada" sinGrupo>
      {camadas.length > 6 && (
        <label className="kpc-buscar"><IconSearch size={17} stroke={1.5} aria-hidden />
          <input type="search" inputMode="numeric" autoComplete="off" placeholder="Caravana de la madre" value={q} onChange={e => setQ(e.target.value)} aria-label="Caravana de la madre" />
        </label>
      )}
      <div className="kpc-grupo">
        {!lista.length && <div className="kpc-vacio" style={{ padding: 16 }}>{camadas.length ? `No hay una camada de «${q.trim()}».` : "No hay camadas con lechones en Maternidad (o falta abrir la app con señal)."}</div>}
        {lista.map((c, i) => (
          <button key={c.id} type="button" className="kpc-fila" onClick={() => onCambio(c)} style={{ ["--i" as string]: i } as React.CSSProperties}>
            <span style={{ fontSize: 16, fontWeight: 600, minWidth: 56, fontVariantNumeric: "tabular-nums" }}>{c.caravana}</span>
            <span className="kpc-fila-cuerpo kpc-fila-sub" style={{ marginTop: 0 }}>{sub(c)}</span>
          </button>
        ))}
      </div>
    </Seccion>
  );
}

// ─── Diagnóstico de preñez ───────────────────────────────────────────────────
export type InicialMaternidad = { resultado?: "Positivo" | "Negativo" | "Dudoso"; vivos?: number; muertos?: number; momificados?: number; cantidad?: number; causa?: string; destetados?: number; kg?: number; fecha?: string };
export function FormDiagnostico({ cerdaInicial, tareaId, inicial, onCerrar, onListo }: Base & { cerdaInicial?: Cerda; tareaId?: string; inicial?: InicialMaternidad }) {
  const [cerda, setCerda] = useState<Cerda | null>(cerdaInicial ?? null);
  const [resultado, setResultado] = useState<"Positivo" | "Negativo" | "Dudoso">(inicial?.resultado ?? "Positivo");
  const [metodo, setMetodo] = useState<"Ecografía" | "Visual">("Ecografía");
  const [fecha, setFecha] = useState(inicial?.fecha ?? hoyISO());
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function guardar() {
    if (!cerda) return setError("Elegí la cerda.");
    setOcupado(true); setError(null);
    const r = await guardarCarga("diagnostico", { sowId: cerda.id, fecha, resultado, metodo, nota: nota || undefined }, `Diagnóstico ${resultado.toLowerCase()} · ${cerda.caravana}`, tareaId);
    if (typeof r === "string") { setError(r); setOcupado(false); } else onListo(r);
  }
  return (
    <Hoja titulo="Diagnóstico" onCerrar={onCerrar} pie={<Guardar ocupado={ocupado} texto="Guardar" onClick={() => void guardar()} />}>
      <ElegirCerda valor={cerda} onCambio={setCerda} />
      {cerda && cerda.servida === false && <div className="kpc-atencion">La {cerda.caravana} figura como no servida: solo se diagnostica una cerda con servicio.</div>}
      <Seccion titulo="Resultado" sinGrupo>
        <Segmentado valor={resultado} onCambio={setResultado} opciones={[["Positivo", "Preñada"], ["Negativo", "Vacía"], ["Dudoso", "Dudoso"]]} />
      </Seccion>
      <Seccion titulo="Cómo" sinGrupo>
        <Segmentado valor={metodo} onCambio={setMetodo} opciones={[["Ecografía", "Ecografía"], ["Visual", "Visual"]]} />
      </Seccion>
      <Fecha valor={fecha} onCambio={setFecha} />
      <Seccion pie={resultado === "Negativo" ? "Vacía: queda para volver a servirla y se crea la tarea." : resultado === "Dudoso" ? "Dudoso: se programa otro diagnóstico en 7 días." : "Preñada: se programan sus tareas hasta el parto."}><Nota valor={nota} onCambio={setNota} /></Seccion>
      <Falla texto={error} />
    </Hoja>
  );
}

// ─── Parto ───────────────────────────────────────────────────────────────────
const TIPOS_PARTO: [string, string][] = [["NORMAL", "Normal"], ["ASSISTED", "Asistido"], ["DYSTOCIA", "Distocia"], ["CESAREAN", "Cesárea"]];
export function FormParto({ cerdaInicial, tareaId, inicial, onCerrar, onListo }: Base & { cerdaInicial?: Cerda; tareaId?: string; inicial?: InicialMaternidad }) {
  const [cerda, setCerda] = useState<Cerda | null>(cerdaInicial ?? null);
  const [vivos, setVivos] = useState(inicial?.vivos ?? 0);
  const [muertos, setMuertos] = useState(inicial?.muertos ?? 0);
  const [momias, setMomias] = useState(inicial?.momificados ?? 0);
  const [peso, setPeso] = useState(inicial?.kg ? String(inicial.kg) : "");
  const [tipo, setTipo] = useState("NORMAL");
  const [fecha, setFecha] = useState(inicial?.fecha ?? hoyISO());
  const [hora, setHora] = useState(() => new Intl.DateTimeFormat("en-GB", { timeZone: "America/Asuncion", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date()));
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const total = vivos + muertos + momias;
  async function guardar() {
    if (!cerda) return setError("Elegí la cerda.");
    if (!total) return setError("Cargá cuántos lechones nacieron.");
    setOcupado(true); setError(null);
    const r = await guardarCarga("parto", { sowId: cerda.id, fecha, hora, tipo, vivos, muertos, momificados: momias, pesoTotal: peso ? Number(peso) : undefined, nota: nota || undefined },
      `Parto · ${cerda.caravana} · ${vivos} vivos`, tareaId);
    if (typeof r === "string") { setError(r); setOcupado(false); } else onListo(r);
  }
  return (
    <Hoja titulo="Parto" onCerrar={onCerrar} pie={<Guardar ocupado={ocupado} texto={total ? `Guardar · ${total} nacidos` : "Guardar"} onClick={() => void guardar()} />}>
      <ElegirCerda valor={cerda} onCambio={setCerda} />
      <Seccion titulo="Nacidos" pie={total ? `${total} en total` : undefined}>
        <Contador etiqueta="Vivos" valor={vivos} onCambio={setVivos} />
        <Contador etiqueta="Muertos" valor={muertos} onCambio={setMuertos} />
        <Contador etiqueta="Momificados" valor={momias} onCambio={setMomias} />
        <label className="kpc-campo"><span>Peso de la camada (kg)</span><InputNumero className="kpc-entrada" value={peso} onChange={e => setPeso(e.target.value)} decimales placeholder="Opcional" /></label>
      </Seccion>
      <Seccion titulo="Tipo de parto" sinGrupo><Segmentado valor={tipo} onCambio={setTipo} opciones={TIPOS_PARTO} /></Seccion>
      <Fecha valor={fecha} onCambio={setFecha} />
      <Seccion><label className="kpc-campo"><span>Hora de inicio</span><input type="time" className="kpc-entrada" value={hora} onChange={e => setHora(e.target.value)} /></label><Nota valor={nota} onCambio={setNota} /></Seccion>
      <Falla texto={error} />
    </Hoja>
  );
}

// ─── Muerte de lechones ──────────────────────────────────────────────────────
const CAUSAS: [string, string][] = [["CRUSHING", "Aplastado"], ["WEAKNESS", "Débil"], ["DIARRHEA", "Diarrea"], ["HYPOTHERMIA", "Frío"], ["DEFICIENT", "Desnutrido"], ["DISEASE", "Enfermo"], ["CONGENITAL", "Malformado"], ["ACCIDENT", "Accidente"], ["ELIMINATED", "Eliminado"], ["OTHER", "Otra"]];
export function FormMuerte({ farrowingInicial, inicial, onCerrar, onListo }: Base & { farrowingInicial?: string; inicial?: InicialMaternidad }) {
  const { camadas = [] } = useContext(ContextoDatos);
  const [camada, setCamada] = useState<Camada | null>(() => camadas.find(c => c.id === farrowingInicial) ?? null);
  const [cantidad, setCantidad] = useState(inicial?.cantidad ?? 1);
  const [causa, setCausa] = useState(inicial?.causa ?? "");
  const [fecha, setFecha] = useState(inicial?.fecha ?? hoyISO());
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function guardar() {
    if (!camada) return setError("Elegí la camada.");
    if (!causa) return setError("Elegí la causa.");
    if (cantidad < 1) return setError("Cargá cuántos murieron.");
    if (cantidad > camada.lechones) return setError(`La ${camada.caravana} tiene ${camada.lechones} lechones.`);
    setOcupado(true); setError(null);
    const r = await guardarCarga("muerte", { farrowingId: camada.id, fecha, cantidad, causa, nota: nota || undefined }, `${cantidad} muerto${cantidad === 1 ? "" : "s"} · ${camada.caravana}`);
    if (typeof r === "string") { setError(r); setOcupado(false); } else onListo(r);
  }
  return (
    <Hoja titulo="Muerte de lechones" onCerrar={onCerrar} pie={<Guardar ocupado={ocupado} texto="Guardar" onClick={() => void guardar()} />}>
      <ElegirCamada valor={camada} onCambio={setCamada} />
      <Seccion><Contador etiqueta="Cuántos" valor={cantidad} onCambio={setCantidad} max={camada?.lechones ?? 30} /></Seccion>
      <Seccion titulo="Causa" sinGrupo>
        <div className="kpc-chips">{CAUSAS.map(([k, t]) => <button key={k} type="button" className="kpc-chip" aria-pressed={causa === k} onClick={() => setCausa(k)}>{t}</button>)}</div>
      </Seccion>
      <Fecha valor={fecha} onCambio={setFecha} />
      <Seccion><Nota valor={nota} onCambio={setNota} /></Seccion>
      <Falla texto={error} />
    </Hoja>
  );
}

// ─── Destete ─────────────────────────────────────────────────────────────────
export function FormDestete({ farrowingInicial, tareaId, inicial, onCerrar, onListo }: Base & { farrowingInicial?: string; tareaId?: string; inicial?: InicialMaternidad }) {
  const { camadas = [] } = useContext(ContextoDatos);
  const [camada, setCamada] = useState<Camada | null>(() => camadas.find(c => c.id === farrowingInicial) ?? null);
  const [destetados, setDestetados] = useState(() => inicial?.destetados ?? camadas.find(c => c.id === farrowingInicial)?.lechones ?? 0);
  const [peso, setPeso] = useState(inicial?.kg ? String(inicial.kg) : "");
  const [destino, setDestino] = useState<"GESTATION" | "CULL" | "OTHER">("GESTATION");
  const [fecha, setFecha] = useState(inicial?.fecha ?? hoyISO());
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const prom = destetados && Number(peso) ? Number(peso) / destetados : null;
  async function guardar() {
    if (!camada) return setError("Elegí la camada.");
    if (destetados < 1) return setError("Cargá cuántos lechones se destetan.");
    if (!Number(peso)) return setError("Cargá el peso total de la camada (kg).");
    setOcupado(true); setError(null);
    const r = await guardarCarga("destete", { farrowingId: camada.id, fecha, destetados, pesoTotal: Number(peso), destino, nota: nota || undefined }, `Destete · ${camada.caravana} · ${destetados} lechones`, tareaId);
    if (typeof r === "string") { setError(r); setOcupado(false); } else onListo(r);
  }
  return (
    <Hoja titulo="Destete" onCerrar={onCerrar} pie={<Guardar ocupado={ocupado} texto="Guardar" onClick={() => void guardar()} />}>
      <ElegirCamada valor={camada} onCambio={c => { setCamada(c); if (c) setDestetados(c.lechones); }} />
      <Seccion pie={prom ? `${prom.toLocaleString("es-PY", { maximumFractionDigits: 2 })} kg promedio por lechón` : "Pesá la camada entera en la balanza."}>
        <Contador etiqueta="Destetados" valor={destetados} onCambio={setDestetados} max={camada?.lechones ?? 40} sub={camada ? `tiene ${camada.lechones}` : undefined} />
        <label className="kpc-campo"><span>Peso total (kg)</span><InputNumero className="kpc-entrada" value={peso} onChange={e => setPeso(e.target.value)} decimales placeholder="0" style={{ fontSize: 18, fontWeight: 600 }} /></label>
      </Seccion>
      <Seccion titulo="La madre va a" sinGrupo>
        <Segmentado valor={destino} onCambio={setDestino} opciones={[["GESTATION", "Gestación"], ["CULL", "Descarte"], ["OTHER", "Otro"]]} />
      </Seccion>
      <Fecha valor={fecha} onCambio={setFecha} />
      <Seccion pie="Los lechones quedan «por recibir» en Iniciación."><Nota valor={nota} onCambio={setNota} /></Seccion>
      <Falla texto={error} />
    </Hoja>
  );
}
