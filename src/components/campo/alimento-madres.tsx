"use client";
// KurPorc Campo · alimento en Maternidad, madre por madre (como la carga diaria de la web):
//   · Reproductora: el balanceado de lactación, con el teórico del plan.
//   · Lechones: cada balanceado es una fase con meta = lechones vivos × kg por lechón. Arranca en la fase en curso
//     (la primera que no llegó a su meta), la barra muestra lo consumido desde el parto y, al completarla, avisa
//     «pasar a …» la siguiente.
import { useEffect, useMemo, useState } from "react";
import { IconChevronRight, IconCircleCheck, IconArrowRight } from "@tabler/icons-react";
import type { DatosNutricionDia } from "@/lib/nutricion/dia";
import { InputNumero } from "@/components/ui/input-numero";
import { conCopia, hoyISO } from "./almacen";
import { Falla, Fecha, Guardar, Hoja, Seccion, guardarCarga, type Base, type Listo } from "./cargas";

type Cerda = DatosNutricionDia["cerdas"][number];
type Tipo = DatosNutricionDia["tipos"][number];
const kg = (n: number) => `${n.toLocaleString("es-PY", { maximumFractionDigits: 1 })} kg`;
const meta = (t: Tipo, c: Cerda) => (t.kgPorAnimal != null ? t.kgPorAnimal * c.lechones : null);
const completa = (t: Tipo, c: Cerda) => { const m = meta(t, c); return m != null && m > 0 && (c.consumido[t.id] ?? 0) >= m - 1e-9; };
const enCurso = (ls: Tipo[], c: Cerda) => ls.find(t => !completa(t, c)) ?? ls[ls.length - 1];

export function AlimentoMadres({ onCerrar, onListo }: Base) {
  const [datos, setDatos] = useState<DatosNutricionDia | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cerda, setCerda] = useState<Cerda | null>(null);
  useEffect(() => {
    conCopia<DatosNutricionDia>(`/api/nutricion/dia?fecha=${hoyISO()}`, "kp-campo-nutricion")
      .then(r => (r ? setDatos(r.datos) : setError("Abrí esta pantalla una vez con señal para tener las madres y los balanceados en el celular.")))
      .catch(e => setError(e instanceof Error ? e.message : "No se pudo cargar."));
  }, []);
  const hembra = datos?.tipos.find(t => t.modulo === "MATERNIDAD_HEMBRAS");
  const lechones = useMemo(() => (datos?.tipos ?? []).filter(t => t.modulo === "MATERNIDAD_LECHONES"), [datos]);

  if (cerda && datos) return <Madre c={cerda} datos={datos} hembra={hembra} lechones={lechones} onVolver={() => setCerda(null)} onListo={onListo} />;
  return (
    <Hoja titulo="Alimento · Maternidad" onCerrar={onCerrar}>
      {error && <div className="kpc-error">{error}</div>}
      {!datos && !error && <div className="kpc-vacio">Cargando…</div>}
      {datos && !datos.cerdas.length && <div className="kpc-nota">No hay madres con lechones en Maternidad.</div>}
      {datos && datos.cerdas.length > 0 && (
        <Seccion titulo={`Madres · ${datos.cerdas.length}`} pie="Tocá la madre: cargás la reproductora y los lechones según la fase en curso del protocolo.">
          {datos.cerdas.map((c, i) => {
            const t = lechones.length ? enCurso(lechones, c) : undefined;
            const m = t ? meta(t, c) : null;
            const pct = t && m ? Math.min(100, ((c.consumido[t.id] ?? 0) / m) * 100) : 0;
            return (
              <button key={c.farrowingId} type="button" className="kpc-fila" onClick={() => setCerda(c)} style={{ ["--sep-izq" as string]: "16px", ["--i" as string]: Math.min(i, 12) } as React.CSSProperties}>
                <span style={{ fontSize: 16, fontWeight: 600, minWidth: 50, fontVariantNumeric: "tabular-nums" }}>{c.caravana}</span>
                <span className="kpc-fila-cuerpo">
                  <span className="kpc-fila-titulo" style={{ display: "block", fontSize: 14 }}>{c.lechones} lechones · día {c.dias}</span>
                  {t && <span className="kpc-fila-sub">{t.nombre}{m ? ` · ${Math.round(pct)}%` : ""}</span>}
                  {t && m != null && <span className="kpc-barra" aria-hidden><span style={{ width: `${pct}%` }} /></span>}
                </span>
                <IconChevronRight size={17} className="kpc-chev" />
              </button>
            );
          })}
        </Seccion>
      )}
    </Hoja>
  );
}

function Madre({ c, datos, hembra, lechones, onVolver, onListo }: { c: Cerda; datos: DatosNutricionDia; hembra?: Tipo; lechones: Tipo[]; onVolver: () => void; onListo: (l: Listo) => void }) {
  const [tipoL, setTipoL] = useState(() => (lechones.length ? enCurso(lechones, c).id : ""));
  const [kgH, setKgH] = useState("");
  const [kgL, setKgL] = useState("");
  const [fecha, setFecha] = useState(hoyISO());
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const tL = lechones.find(t => t.id === tipoL);
  const hoyDe = (t?: Tipo) => (t ? datos.registros.filter(r => r.feedTypeId === t.id && r.farrowingId === c.farrowingId && !r.anulado).reduce((s, r) => s + r.kg, 0) : 0);

  async function guardar() {
    const items = [
      ...(hembra && Number(kgH) > 0 ? [{ t: hembra, kg: Number(kgH), de: "reproductora" }] : []),
      ...(tL && Number(kgL) > 0 ? [{ t: tL, kg: Number(kgL), de: "lechones" }] : []),
    ];
    if (!items.length) return setError("Cargá los kg de la reproductora o de los lechones.");
    setOcupado(true); setError(null);
    const hechos: Listo[] = [];
    for (const it of items) {
      const r = await guardarCarga("alimento", { feedTypeId: it.t.id, farrowingId: c.farrowingId, kg: it.kg, fecha, nombre: it.t.nombre },
        `${kg(it.kg)} · ${it.t.nombre} · ${c.caravana} (${it.de})`);
      if (typeof r === "string") { setError(hechos.length ? `Se guardó lo de la reproductora, pero no lo de los lechones: ${r}` : r); setOcupado(false); return; }
      hechos.push(r);
    }
    onListo({
      titulo: `Alimento · ${c.caravana}`, codigo: hechos.map(h => h.codigo).filter(Boolean).join(" · ") || null, pendiente: hechos.some(h => h.pendiente),
      mensaje: items.map(i => `${i.de === "reproductora" ? "Reproductora" : "Lechones"}: ${kg(i.kg)} de ${i.t.nombre}`).join(" · "),
      avisos: hechos.flatMap(h => h.avisos ?? []),
    });
  }

  const consumido = tL ? c.consumido[tL.id] ?? 0 : 0;
  const m = tL ? meta(tL, c) : null;
  const listo = tL ? completa(tL, c) : false;
  const pct = m ? Math.min(100, (consumido / m) * 100) : 0;
  const siguiente = tL ? lechones[lechones.indexOf(tL) + 1] : undefined;

  return (
    <Hoja titulo={`Madre ${c.caravana}`} onCerrar={onVolver} pie={<Guardar ocupado={ocupado} texto="Guardar" onClick={() => void guardar()} />}>
      <div className="kpc-nota" style={{ justifyContent: "space-between" }}><span><strong>{c.lechones} lechones</strong> con la madre</span><span>día {c.dias} de lactancia</span></div>

      <Seccion titulo={`Reproductora${hembra ? ` · ${hembra.nombre}` : ""}`} pie={hembra ? [hembra.kgPorAnimal != null ? `Teórico ${kg(hembra.kgPorAnimal)} por día` : null, hoyDe(hembra) ? `hoy ya: ${kg(hoyDe(hembra))}` : null].filter(Boolean).join(" · ") || undefined : "Sin balanceado de lactación en el plan."}>
        {hembra && <label className="kpc-campo"><span>Kilos</span><InputNumero className="kpc-entrada" value={kgH} onChange={e => setKgH(e.target.value)} decimales placeholder="0" style={{ fontSize: 18, fontWeight: 600 }} /></label>}
      </Seccion>

      <Seccion titulo="Lechones" sinGrupo>
        {!lechones.length ? <div className="kpc-nota">Sin balanceados de lechones en el plan.</div> : (
          <>
            <div className="kpc-chips">
              {lechones.map(t => (
                <button key={t.id} type="button" className="kpc-chip" aria-pressed={tipoL === t.id} onClick={() => setTipoL(t.id)}>
                  {completa(t, c) && <IconCircleCheck size={13} stroke={2} style={{ marginRight: 4, verticalAlign: -2, color: "var(--c-green)" }} />}{t.nombre}
                </button>
              ))}
            </div>
            {tL && (
              <div className="kpc-grupo" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 6, borderColor: listo ? "color-mix(in srgb, var(--c-green) 55%, transparent)" : undefined }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13.5 }}>
                  <span style={{ color: "var(--c-text2)" }}>Consumido de {tL.nombre}</span>
                  <strong style={{ fontVariantNumeric: "tabular-nums" }}>{m != null ? `${kg(consumido)} de ${kg(m)}` : kg(consumido)}</strong>
                </div>
                {m != null && <span className="kpc-barra kpc-barra-grande" aria-hidden><span style={{ width: `${pct}%` }} /></span>}
                <span style={{ fontSize: 12, color: "var(--c-text2)" }}>
                  {m != null ? `Meta: ${c.lechones} lechones × ${tL.kgPorAnimal} kg${!listo && m > consumido ? ` · faltan ${kg(m - consumido)}` : ""}` : "Sin meta en el plan (a gusto)."}
                </span>
                {listo && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13.5, fontWeight: 600, color: "var(--c-green)" }}>
                    <IconCircleCheck size={16} /> Completado{siguiente ? ` · pasar a ${siguiente.nombre}` : " · última fase de maternidad"}
                    {siguiente && <button type="button" className="kpc-chip" onClick={() => setTipoL(siguiente.id)} style={{ height: 30 }}>Pasar a {siguiente.nombre} <IconArrowRight size={13} style={{ verticalAlign: -2 }} /></button>}
                  </div>
                )}
              </div>
            )}
            {tL && (
              <div className="kpc-grupo">
                <label className="kpc-campo"><span>Kilos de {tL.nombre}</span><InputNumero className="kpc-entrada" value={kgL} onChange={e => setKgL(e.target.value)} decimales placeholder="0" style={{ fontSize: 18, fontWeight: 600 }} /></label>
              </div>
            )}
            {tL && hoyDe(tL) > 0 && <p className="kpc-seccion-pie" style={{ margin: 0 }}>Hoy ya se entregaron {kg(hoyDe(tL))} de {tL.nombre} a esta camada.</p>}
          </>
        )}
      </Seccion>
      <Fecha valor={fecha} onCambio={setFecha} />
      <Falla texto={error} />
    </Hoja>
  );
}
