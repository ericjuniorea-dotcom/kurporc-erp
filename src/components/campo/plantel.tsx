"use client";
// KurPorc Campo · Plantel: arriba los contadores (tocarlos filtra la tabla), después todas las hembras con su estado
// reproductivo y los días; cada fila abre la ficha con los datos y el historial. Sin señal muestra la última copia.
import { useEffect, useMemo, useState } from "react";
import { IconSearch, IconChevronRight, IconExternalLink } from "@tabler/icons-react";
import type { EstadoHembra, EventoFicha, FilaPlantel, ResumenPlantel } from "@/lib/campo/plantel";
import { conCopia } from "./almacen";
import { Hoja, Seccion } from "./cargas";

const COLOR: Record<EstadoHembra, string> = {
  Lactando: "#3b82f6", "Preñada": "var(--c-green)", Servida: "var(--c-orange)", "Servida sin confirmar": "var(--c-red)", Disponible: "var(--c-text2)", Cachorra: "#a855f7",
};
const POR_PAGINA = 50;
const fecha = (iso: string) => new Intl.DateTimeFormat("es-PY", { timeZone: "America/Asuncion", day: "2-digit", month: "2-digit", year: "2-digit" }).format(new Date(iso));
const n1 = (v: number | null) => (v == null ? "—" : v.toLocaleString("es-PY", { maximumFractionDigits: 1 }));

type Datos = { resumen: ResumenPlantel; hembras: FilaPlantel[] };

export function Plantel() {
  const [datos, setDatos] = useState<{ d: Datos; copia: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<EstadoHembra | "Servidas" | null>(null);
  const [q, setQ] = useState("");
  const [cuantas, setCuantas] = useState(POR_PAGINA);
  const [ficha, setFicha] = useState<FilaPlantel | null>(null);

  useEffect(() => {
    conCopia<Datos>("/api/campo/plantel", "kp-campo-plantel")
      .then(r => (r ? setDatos({ d: r.datos, copia: r.copia }) : setError("Sin señal y todavía no hay una copia del plantel en este celular.")))
      .catch(e => setError(e instanceof Error && e.message !== "sesion" ? e.message : "Tu sesión se cerró: volvé a ingresar."));
  }, []);
  useEffect(() => setCuantas(POR_PAGINA), [filtro, q]);

  const lista = useMemo(() => {
    if (!datos) return [];
    const t = q.trim().toLowerCase();
    return datos.d.hembras.filter(h =>
      (!filtro || (filtro === "Servidas" ? h.estado === "Servida" || h.estado === "Servida sin confirmar" : h.estado === filtro)) && (!t || h.caravana.toLowerCase().includes(t)));
  }, [datos, filtro, q]);

  if (error) return <div className="kpc-error">{error}</div>;
  if (!datos) return <div className="kpc-vacio">Cargando…</div>;
  const r = datos.d.resumen;
  const contadores: [string, number, EstadoHembra | "Servidas" | null, string?][] = [
    ["Stock", r.stock, null], ["Preñadas", r.preñadas, "Preñada", COLOR["Preñada"]], ["Servidas", r.servidas, "Servidas", COLOR.Servida],
    ["Disponibles", r.disponibles, "Disponible", COLOR.Disponible], ["Lactando", r.lactando, "Lactando", COLOR.Lactando],
    ...(r.cachorras ? [["Cachorras", r.cachorras, "Cachorra", COLOR.Cachorra] as [string, number, EstadoHembra, string]] : []),
  ];

  return (
    <>
      {datos.copia && <div className="kpc-nota">Sin señal: es la última copia guardada.</div>}
      <div className="kpc-grupo kpc-contadores">
        {contadores.map(([t, v, f, c]) => (
          <button key={t} type="button" aria-pressed={filtro === f && f !== null} onClick={() => setFiltro(x => (x === f ? null : f))}>
            <span className="kpc-num">{v.toLocaleString("es-PY")}</span>
            <span className="kpc-num-et">{c && <span className="kpc-punto" style={{ color: c }} />}{t}</span>
          </button>
        ))}
        <div><span className="kpc-num">{r.lechones.toLocaleString("es-PY")}</span><span className="kpc-num-et">Lechones lactantes</span></div>
        <div><span className="kpc-num">{r.reproductores.toLocaleString("es-PY")}</span><span className="kpc-num-et">Reproductores</span></div>
      </div>

      <label className="kpc-buscar">
        <IconSearch size={17} stroke={1.5} aria-hidden />
        <input type="search" inputMode="numeric" autoComplete="off" placeholder="Buscar caravana" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar caravana" />
      </label>

      <Seccion titulo={`${filtro ? (filtro === "Servidas" ? "Servidas" : filtro) : "Todas las hembras"} · ${lista.length.toLocaleString("es-PY")}`}
        pie={lista.length > cuantas ? <button type="button" className="kpc-link" style={{ fontSize: 13.5, padding: "4px 0" }} onClick={() => setCuantas(c => c + POR_PAGINA)}>Ver {Math.min(POR_PAGINA, lista.length - cuantas)} más (quedan {lista.length - cuantas})</button> : undefined}>
        <div className="kpc-tabla-h"><span>Caravana</span><span>Estado</span><span>Días</span><span /></div>
        {!lista.length && <div className="kpc-vacio" style={{ padding: 16 }}>No hay hembras con ese filtro.</div>}
        {lista.slice(0, cuantas).map((h, i) => (
          <button key={h.id} type="button" className="kpc-fila kpc-tabla-f" onClick={() => setFicha(h)} style={{ ["--i" as string]: Math.min(i, 12) } as React.CSSProperties} aria-label={`Ficha de ${h.caravana}`}>
            <span className="kpc-tabla-car">{h.caravana}</span>
            <span className="kpc-tabla-est"><span className="kpc-punto" style={{ color: COLOR[h.estado] }} />{h.estado}</span>
            <span className="kpc-tabla-dias">{h.dias ?? "—"}</span>
            <IconChevronRight size={16} className="kpc-chev" />
          </button>
        ))}
      </Seccion>
      <p className="kpc-seccion-pie" style={{ margin: 0 }}>Días: de servida, de gestación (preñada), vacía (disponible) o de lactancia. Servida sin confirmar = 28 días o más sin diagnóstico. Tocá un contador para filtrar.</p>

      {ficha && <Ficha fila={ficha} onCerrar={() => setFicha(null)} />}
    </>
  );
}

type FichaDatos = {
  caravana: string; tatuaje: string | null; raza: string | null; nacimiento: string | null; ingreso: string; partos: number; donde: string | null; peso: number | null; origen: string | null; nota: string | null;
  produccion: { vivosPromedio: number | null; totalesPromedio: number | null; destetadosPromedio: number | null; lactanciaPromedio: number | null };
  historial: EventoFicha[];
};

function Ficha({ fila, onCerrar }: { fila: FilaPlantel; onCerrar: () => void }) {
  const [f, setF] = useState<FichaDatos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cuantos, setCuantos] = useState(20);
  useEffect(() => {
    conCopia<FichaDatos>(`/api/campo/plantel?id=${encodeURIComponent(fila.id)}`, `kp-campo-ficha-${fila.id}`)
      .then(r => (r ? setF(r.datos) : setError("Sin señal: abrí esta ficha una vez con conexión.")))
      .catch(e => setError(e instanceof Error ? e.message : "No se pudo cargar."));
  }, [fila.id]);
  const dato = (et: string, v: React.ReactNode) => <div className="kpc-campo"><span style={{ color: "var(--c-text2)" }}>{et}</span><span style={{ flex: 1, textAlign: "right", fontWeight: 500 }}>{v}</span></div>;
  return (
    <Hoja titulo={`Hembra ${fila.caravana}`} onCerrar={onCerrar}>
      <div className="kpc-listo" style={{ paddingTop: 8 }}>
        <div style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums" }}>{fila.caravana}</div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14 }}><span className="kpc-punto" style={{ color: COLOR[fila.estado] }} />{fila.estado}{fila.dias != null && <span style={{ color: "var(--c-text2)" }}> · {fila.dias} días {fila.diasQue}</span>}</div>
      </div>
      {error && <div className="kpc-error">{error}</div>}
      {!f && !error && <div className="kpc-vacio">Cargando…</div>}
      {f && (
        <>
          <Seccion titulo="Datos">
            {dato("Partos", f.partos)}
            {f.raza && dato("Raza / genética", f.raza)}
            {f.nacimiento && dato("Nacimiento", fecha(f.nacimiento))}
            {dato("Ingreso", fecha(f.ingreso))}
            {f.donde && dato("Ubicación", f.donde)}
            {f.peso != null && dato("Último peso", `${n1(f.peso)} kg`)}
            {f.tatuaje && dato("Tatuaje", f.tatuaje)}
            {f.origen && dato("Origen", f.origen)}
          </Seccion>
          {f.partos > 0 && (
            <Seccion titulo="Producción (promedio por parto)">
              {dato("Nacidos totales", n1(f.produccion.totalesPromedio))}
              {dato("Nacidos vivos", n1(f.produccion.vivosPromedio))}
              {dato("Destetados", n1(f.produccion.destetadosPromedio))}
              {dato("Días de lactancia", n1(f.produccion.lactanciaPromedio))}
            </Seccion>
          )}
          <Seccion titulo={`Historial · ${f.historial.length}`} pie={f.historial.length > cuantos ? <button type="button" className="kpc-link" style={{ fontSize: 13.5, padding: "4px 0" }} onClick={() => setCuantos(c => c + 20)}>Ver más</button> : undefined}>
            {!f.historial.length && <div className="kpc-vacio" style={{ padding: 16 }}>Sin eventos registrados.</div>}
            {f.historial.slice(0, cuantos).map((e, i) => (
              <div key={i} className="kpc-fila" style={{ ["--sep-izq" as string]: "16px" } as React.CSSProperties}>
                <span className="kpc-fila-cuerpo"><span className="kpc-fila-titulo" style={{ display: "block", fontSize: 14 }}>{e.tipo}</span><span className="kpc-fila-sub">{e.texto}</span></span>
                <span className="kpc-fila-fin">{fecha(e.fecha)}</span>
              </div>
            ))}
          </Seccion>
          {f.nota && <div className="kpc-nota">{f.nota}</div>}
          <a href={`/plantel?cerda=${encodeURIComponent(fila.id)}`} className="kpc-link" style={{ alignSelf: "center", display: "inline-flex", alignItems: "center", gap: 4, fontSize: 14 }}>Ver la ficha completa en la web <IconExternalLink size={14} /></a>
        </>
      )}
    </Hoja>
  );
}
