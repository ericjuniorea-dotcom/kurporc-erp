"use client";
// KurPorc Campo · transferencias entre módulos. El módulo que entrega envía (la orden «Pasar a Maternidad» se crea
// sola unos días antes del parto, o Gestación manda una cerda cuando quiere); el que recibe acepta (cuántos llegaron
// y dónde quedaron) o rechaza con el motivo. Mismas reglas que la web; sin señal queda en el celular y se manda solo.
import { useEffect, useState } from "react";
import { IconArrowRight, IconChevronRight, IconTruckDelivery, IconInbox } from "@tabler/icons-react";
import type { FilaTransferencia } from "@/lib/transferencias/servidor";
import type { ModuloCampo } from "@/lib/campo/hoy";
import { InputNumero } from "@/components/ui/input-numero";
import { conCopia } from "./almacen";
import { ElegirCerda, Falla, Guardar, Hoja, Nota, Seccion, guardarCarga, type Base, type Cerda } from "./cargas";

type Panel = { filas: FilaTransferencia[]; puedeEnviar: boolean; puedeRecibir: boolean };
type Paso = { tipo: "lista" } | { tipo: "enviar"; t: FilaTransferencia } | { tipo: "recibir"; t: FilaTransferencia } | { tipo: "rechazar"; t: FilaTransferencia } | { tipo: "nueva" };

const quien = (t: FilaTransferencia) => (t.cerda ? `Cerda ${t.cerda.caravana}` : `${t.cantidad.toLocaleString("es-PY")} ${t.categoria === "LECHONES" ? "lechones" : t.categoria === "REPRODUCTORAS" ? "reproductoras" : "reproductores"}`);
const fechaTxt = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

export function FormTraslados({ modulo, etiqueta, onCerrar, onListo }: Base & { modulo: ModuloCampo; etiqueta: string }) {
  const [panel, setPanel] = useState<{ p: Panel; copia: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paso, setPaso] = useState<Paso>({ tipo: "lista" });

  useEffect(() => {
    conCopia<Panel>(`/api/campo/traslados?modulo=${modulo}`, `kp-campo-traslados-${modulo}`)
      .then(r => (r ? setPanel({ p: r.datos, copia: r.copia }) : setError("Sin señal y todavía no hay una copia de las transferencias en este celular.")))
      .catch(e => setError(e instanceof Error ? e.message : "No se pudo cargar."));
  }, [modulo]);

  if (paso.tipo === "enviar") return <Enviar t={paso.t} onVolver={() => setPaso({ tipo: "lista" })} onListo={onListo} />;
  if (paso.tipo === "recibir") return <Recibir t={paso.t} onVolver={() => setPaso({ tipo: "lista" })} onRechazar={() => setPaso({ tipo: "rechazar", t: paso.t })} onListo={onListo} />;
  if (paso.tipo === "rechazar") return <Rechazar t={paso.t} onVolver={() => setPaso({ tipo: "lista" })} onListo={onListo} />;
  if (paso.tipo === "nueva") return <Nueva onVolver={() => setPaso({ tipo: "lista" })} onListo={onListo} />;

  const filas = panel?.p.filas ?? [];
  const enviar = filas.filter(t => t.estado === "ORDEN" && t.origen === modulo);
  const recibir = filas.filter(t => t.estado === "EN_CAMINO" && t.destino === modulo);
  const enCamino = filas.filter(t => t.estado === "EN_CAMINO" && t.origen === modulo);
  const resueltas = filas.filter(t => t.estado === "RECIBIDA" || t.estado === "RECHAZADA");
  const fila = (t: FilaTransferencia, i: number, accion?: () => void, fin?: string) => {
    const cuerpo = (
      <>
        <span className="kpc-tile">{t.destino === modulo ? <IconInbox size={18} stroke={1.5} /> : <IconTruckDelivery size={18} stroke={1.5} />}</span>
        <span className="kpc-fila-cuerpo">
          <span className="kpc-fila-titulo" style={{ display: "block" }}>{quien(t)}</span>
          <span className="kpc-fila-sub">{t.deDonde} <IconArrowRight size={11} style={{ verticalAlign: -1 }} /> {t.aDonde}{t.cerda?.ubicacion ? ` · ${t.cerda.ubicacion}` : ""} · {t.motivo}</span>
        </span>
        {fin && <span className="kpc-fila-fin">{fin}</span>}
        {accion && <IconChevronRight size={17} className="kpc-chev" />}
      </>
    );
    const estilo = { ["--sep-izq" as string]: "62px", ["--i" as string]: i } as React.CSSProperties;
    return accion ? <button key={t.id} type="button" className="kpc-fila" style={estilo} onClick={accion}>{cuerpo}</button> : <div key={t.id} className="kpc-fila" style={estilo}>{cuerpo}</div>;
  };

  return (
    <Hoja titulo={`Traslados · ${etiqueta}`} onCerrar={onCerrar}>
      {error && <div className="kpc-error">{error}</div>}
      {!panel && !error && <div className="kpc-vacio">Cargando…</div>}
      {panel?.copia && <div className="kpc-nota">Sin señal: es la última copia guardada. Lo que hagas se manda cuando vuelva la señal.</div>}
      {panel && (
        <>
          {modulo === "GESTACION" && panel.p.puedeEnviar && (
            <Seccion>
              <button type="button" className="kpc-fila" onClick={() => setPaso({ tipo: "nueva" })} style={{ ["--sep-izq" as string]: "62px" } as React.CSSProperties}>
                <span className="kpc-tile"><IconTruckDelivery size={18} stroke={1.5} /></span>
                <span className="kpc-fila-cuerpo"><span className="kpc-fila-titulo" style={{ display: "block" }}>Enviar una cerda a Maternidad</span><span className="kpc-fila-sub">Sin esperar la orden automática</span></span>
                <IconChevronRight size={17} className="kpc-chev" />
              </button>
            </Seccion>
          )}
          {(enviar.length > 0 || modulo === "GESTACION") && (
            <Seccion titulo={`Para enviar · ${enviar.length}`} pie={enviar.length ? "Cuando el animal sale, tocalo y confirmá: queda «por recibir» en el otro módulo." : "No hay órdenes para enviar."}>
              {enviar.map((t, i) => fila(t, i, panel.p.puedeEnviar ? () => setPaso({ tipo: "enviar", t }) : undefined, t.fechaProgramada ? fechaTxt(t.fechaProgramada) : undefined))}
            </Seccion>
          )}
          <Seccion titulo={`Por recibir · ${recibir.length}`} pie={recibir.length ? "Tocalo cuando llegue: confirmá cuántos llegaron y dónde quedaron, o rechazalo con el motivo." : "No hay nada en camino a este módulo."}>
            {recibir.map((t, i) => fila(t, i, panel.p.puedeRecibir ? () => setPaso({ tipo: "recibir", t }) : undefined, t.enviadaPor ?? undefined))}
          </Seccion>
          {enCamino.length > 0 && (
            <Seccion titulo={`Enviadas, esperando que las reciban · ${enCamino.length}`}>{enCamino.map((t, i) => fila(t, i, undefined, t.enviadaPor ?? undefined))}</Seccion>
          )}
          {resueltas.length > 0 && (
            <Seccion titulo="Última semana">
              {resueltas.map((t, i) => fila(t, i, undefined, `${t.estado === "RECIBIDA" ? "Recibida" : "Rechazada"} ${fechaTxt(t.resueltaEn)}`))}
            </Seccion>
          )}
        </>
      )}
    </Hoja>
  );
}

function Encabezado({ t }: { t: FilaTransferencia }) {
  return (
    <Seccion>
      <div className="kpc-fila" style={{ alignItems: "flex-start" }}>
        <span className="kpc-fila-cuerpo">
          <span className="kpc-fila-titulo" style={{ display: "block", fontSize: 17 }}>{quien(t)}</span>
          <span className="kpc-fila-sub" style={{ WebkitLineClamp: 4 }}>{t.deDonde} → {t.aDonde} · {t.motivo}{t.enviadaPor ? ` · envió ${t.enviadaPor}` : ""}</span>
        </span>
      </div>
    </Seccion>
  );
}

function Enviar({ t, onVolver, onListo }: { t: FilaTransferencia; onVolver: () => void; onListo: Base["onListo"] }) {
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function guardar() {
    setOcupado(true); setError(null);
    const r = await guardarCarga("traslado_enviar", { id: t.id, nota: nota || undefined, titulo: quien(t) }, `Enviada · ${quien(t)}`);
    if (typeof r === "string") { setError(r); setOcupado(false); } else onListo(r);
  }
  return (
    <Hoja titulo="Enviar" onCerrar={onVolver} pie={<Guardar ocupado={ocupado} texto={`Confirmar: salió hacia ${t.aDonde}`} onClick={() => void guardar()} />}>
      <Encabezado t={t} />
      <Seccion pie="Confirmá cuando el animal ya salió. Desde ese momento lo ve el otro módulo para recibirlo."><Nota valor={nota} onCambio={setNota} /></Seccion>
      <Falla texto={error} />
    </Hoja>
  );
}

function Recibir({ t, onVolver, onRechazar, onListo }: { t: FilaTransferencia; onVolver: () => void; onRechazar: () => void; onListo: Base["onListo"] }) {
  const [cantidad, setCantidad] = useState(String(t.cantidad));
  const [peso, setPeso] = useState("");
  const [ubicacion, setUbicacion] = useState(t.ubicacion ?? "");
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const lechones = t.categoria === "LECHONES";
  async function guardar() {
    const n = Number(cantidad);
    if (!n || n < 1) return setError("¿Cuántos llegaron?");
    if (n > t.cantidad) return setError(`Se enviaron ${t.cantidad}: no pueden llegar más.`);
    setOcupado(true); setError(null);
    const r = await guardarCarga("traslado_recibir", { id: t.id, cantidad: n, peso: peso ? Number(peso) : undefined, ubicacion: ubicacion.trim() || undefined, nota: nota || undefined, titulo: quien(t) }, `Recibida · ${quien(t)}`);
    if (typeof r === "string") { setError(r); setOcupado(false); } else onListo(r);
  }
  return (
    <Hoja titulo="Recibir" onCerrar={onVolver} pie={
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <Guardar ocupado={ocupado} texto="Recibir" onClick={() => void guardar()} />
        <button type="button" className="kpc-link" style={{ alignSelf: "center", color: "var(--c-red)" }} onClick={onRechazar}>No la recibo (rechazar)</button>
      </div>
    }>
      <Encabezado t={t} />
      <Seccion>
        {t.cantidad > 1 && <label className="kpc-campo"><span>Llegaron</span><InputNumero className="kpc-entrada" inputMode="numeric" value={cantidad} onChange={e => setCantidad(e.target.value)} /></label>}
        <label className="kpc-campo"><span>{t.destino === "MATERNIDAD" ? "Sala / jaula" : "Dónde quedó"}</span><input className="kpc-entrada" value={ubicacion} maxLength={120} onChange={e => setUbicacion(e.target.value)} placeholder="Opcional" /></label>
        {lechones && <label className="kpc-campo"><span>Peso total (kg)</span><InputNumero className="kpc-entrada" value={peso} onChange={e => setPeso(e.target.value)} decimales placeholder="Opcional" /></label>}
        <Nota valor={nota} onCambio={setNota} />
      </Seccion>
      <Falla texto={error} />
    </Hoja>
  );
}

function Rechazar({ t, onVolver, onListo }: { t: FilaTransferencia; onVolver: () => void; onListo: Base["onListo"] }) {
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function guardar() {
    if (motivo.trim().length < 3) return setError("Contá por qué no la recibís.");
    setOcupado(true); setError(null);
    const r = await guardarCarga("traslado_rechazar", { id: t.id, motivo: motivo.trim(), titulo: quien(t) }, `Rechazada · ${quien(t)}`);
    if (typeof r === "string") { setError(r); setOcupado(false); } else onListo(r);
  }
  return (
    <Hoja titulo="Rechazar" onCerrar={onVolver} pie={<Guardar ocupado={ocupado} texto="Rechazar" onClick={() => void guardar()} />}>
      <Encabezado t={t} />
      <Seccion titulo="Motivo" pie="Le llega a quien la envió para que lo resuelva."><Nota valor={motivo} onCambio={setMotivo} /></Seccion>
      <Falla texto={error} />
    </Hoja>
  );
}

function Nueva({ onVolver, onListo }: { onVolver: () => void; onListo: Base["onListo"] }) {
  const [cerda, setCerda] = useState<Cerda | null>(null);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function guardar() {
    if (!cerda) return setError("Elegí la cerda.");
    setOcupado(true); setError(null);
    const r = await guardarCarga("traslado_nuevo", { sowId: cerda.id, nota: nota || undefined }, `Enviada a Maternidad · ${cerda.caravana}`);
    if (typeof r === "string") { setError(r); setOcupado(false); } else onListo(r);
  }
  return (
    <Hoja titulo="Enviar a Maternidad" onCerrar={onVolver} pie={<Guardar ocupado={ocupado} texto="Enviar a Maternidad" onClick={() => void guardar()} />}>
      <ElegirCerda valor={cerda} onCambio={setCerda} />
      <Seccion pie="Queda «por recibir» en Maternidad hasta que la acepten. Si ya tenía la orden automática, se usa esa."><Nota valor={nota} onCambio={setNota} /></Seccion>
      <Falla texto={error} />
    </Hoja>
  );
}
