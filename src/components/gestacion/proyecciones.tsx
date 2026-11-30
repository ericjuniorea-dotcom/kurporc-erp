"use client";
// Gestación · Central de análisis → Proyecciones: partos, nacidos, destetes, lechones a la venta, ₲ y margen, jaulas de
// parto ocupadas y reposición, semana a semana o por mes, con los supuestos sacados del historial de la granja.
import { useEffect, useState } from "react";
import Link from "next/link";
import { IconAlertTriangle, IconLoader2 } from "@tabler/icons-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Semana = { inicio: string; semana: number; partosSeguros: number; partosEsperados: number; partosEstimados: number; nacidosVivos: number; destetes: number; lechonesDestetados: number; lechonesVenta: number; ingresosGs: number; margenGs: number | null; jaulas: number; estimado: boolean };
type Datos = {
  semanas: Semana[];
  supuestos: { lactancia: number; traslado: number; jaulasGranja: number; nvParto: number; pctDestete: number; supIni: number; diasVenta: number; precio: number; costoVenta: number | null; ritmo: number; pServicio: number; gestacion: number };
  reposicion: { cerdas: number; descartesAnio: number; tasaReposicion: number; porMes: number; disponibles: number; enDesarrollo: number; metaSemana: number; ritmo: number };
};

const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };
const n = (v: number, d = 0) => v.toLocaleString("es-PY", { maximumFractionDigits: d });
const gs = (v: number | null) => (v === null ? "—" : `${v < 0 ? "−" : ""}₲ ${n(Math.abs(Math.round(v)))}`);
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const corto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Junta semanas en meses (por el lunes de cada semana). */
function porMes(s: Semana[]): (Semana & { etiqueta: string })[] {
  const m = new Map<string, Semana & { etiqueta: string }>();
  for (const x of s) {
    const k = x.inicio.slice(0, 7);
    const a = m.get(k) ?? { ...x, etiqueta: `${MESES[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`, partosSeguros: 0, partosEsperados: 0, partosEstimados: 0, nacidosVivos: 0, destetes: 0, lechonesDestetados: 0, lechonesVenta: 0, ingresosGs: 0, margenGs: 0, jaulas: 0, estimado: false };
    a.partosSeguros += x.partosSeguros; a.partosEsperados += x.partosEsperados; a.partosEstimados += x.partosEstimados; a.nacidosVivos += x.nacidosVivos; a.destetes += x.destetes;
    a.lechonesDestetados += x.lechonesDestetados; a.lechonesVenta += x.lechonesVenta; a.ingresosGs += x.ingresosGs; a.margenGs = x.margenGs === null || a.margenGs === null ? null : a.margenGs + x.margenGs;
    a.jaulas = Math.max(a.jaulas, x.jaulas); a.estimado = a.estimado || x.estimado;
    m.set(k, a);
  }
  return Array.from(m.values());
}

export function Proyecciones() {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [agrupar, setAgrupar] = useState<"semana" | "mes">("semana");
  useEffect(() => {
    fetch("/api/gestacion/proyeccion", { cache: "no-store" }).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); setDatos(j); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "No se pudo cargar."));
  }, []);
  if (error) return <div className="kp-alert kp-alert-danger" style={{ fontSize: 13 }}>{error}</div>;
  if (!datos) return <div style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--text-muted)", fontSize: 13, padding: 16 }}><IconLoader2 size={15} className="animate-spin" /> Proyectando…</div>;

  const { supuestos: s, reposicion: r } = datos;
  const filas = agrupar === "mes" ? porMes(datos.semanas) : datos.semanas.map(x => ({ ...x, etiqueta: `S${x.semana} · ${corto(x.inicio)}` }));
  const total = (k: number) => datos.semanas.slice(0, k).reduce((a, x) => ({ partos: a.partos + x.partosEsperados + x.partosEstimados, venta: a.venta + x.lechonesVenta, gs: a.gs + x.ingresosGs, margen: a.margen + (x.margenGs ?? 0) }), { partos: 0, venta: 0, gs: 0, margen: 0 });
  const t13 = total(13), t26 = total(26);
  const jaulasMax = Math.max(...datos.semanas.map(x => x.jaulas));
  const faltanJaulas = s.jaulasGranja > 0 && jaulasMax > s.jaulasGranja;
  const metaMes = r.metaSemana * 4.33, ritmoMes = r.ritmo * 4.33;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 500, color: "var(--text-primary)" }}>Proyecciones de producción</h2>
        <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>Lo que viene en los próximos 6 meses: partos, destetes, lechones para vender y lo que van a dejar, con los números reales de tu granja. Lo marcado con * sale de servicios que todavía no se hicieron.</p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
        {([["Partos (3 meses)", n(t13.partos, 1), `6 meses: ${n(t26.partos, 1)}`], ["Lechones a la venta (3 meses)", n(t13.venta), `6 meses: ${n(t26.venta)}`],
          ["Ingresos por lechones (3 meses)", gs(t13.gs), `6 meses: ${gs(t26.gs)}`], ["Margen (3 meses)", gs(s.costoVenta === null ? null : t13.margen), `precio ${gs(s.precio)} − costo ${gs(s.costoVenta)}`]] as const).map(([t, v, d]) => (
          <div key={t} style={{ ...tarjeta, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t}</div>
            <div style={{ fontSize: 18, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: "var(--text-primary)" }}>{v}</div>
            <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{d}</div>
          </div>
        ))}
      </div>

      {(faltanJaulas || r.ritmo < r.metaSemana * 0.8 || s.pServicio < 0.75) && (
        <section style={{ ...tarjeta, padding: 12, display: "flex", flexDirection: "column", gap: 6 }}>
          {faltanJaulas && <Aviso texto={`En alguna semana vas a necesitar ${n(jaulasMax, 1)} jaulas de parto y tenés ${s.jaulasGranja}.`} />}
          {r.ritmo < r.metaSemana * 0.8 && <Aviso texto={`Servís ${n(ritmoMes, 1)} cerdas por mes y la meta es ${n(metaMes, 1)}: los partos de dentro de 4 meses van a bajar. Tenés ${r.disponibles} cerdas vacías o listas para servir.`} />}
          {s.pServicio < 0.75 && <Aviso texto={`De cada 100 cerdas que servís hoy, con tu tasa actual paren ${n(s.pServicio * 100)}. Subirla a 85 % son ${n(r.ritmo * 4.33 * (0.85 - s.pServicio) * s.nvParto * s.pctDestete, 0)} lechones más por mes sin servir una cerda más (ver Mapa de servicios).`} />}
        </section>
      )}

      <section style={{ ...tarjeta, padding: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <h3 style={{ margin: 0, fontSize: 13.5, fontWeight: 500, color: "var(--text-primary)" }}>Lechones para vender</h3>
          <select className="kp-input kp-no-imprimir" style={{ width: "auto", height: 30, fontSize: 12 }} value={agrupar} onChange={e => setAgrupar(e.target.value as "semana" | "mes")} aria-label="Agrupar"><option value="semana">Por semana</option><option value="mes">Por mes</option></select>
        </div>
        <div role="img" aria-label="Lechones para vender por período" style={{ marginTop: 6 }}>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={filas.map(f => ({ p: agrupar === "mes" ? f.etiqueta : corto(f.inicio), v: Math.round(f.lechonesVenta) }))} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border-default)" strokeDasharray="3 3" />
              <XAxis dataKey="p" tick={{ fontSize: 10.5, fill: "var(--text-secondary)" }} tickLine={false} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 10.5, fill: "var(--text-secondary)" }} tickLine={false} axisLine={false} width={30} allowDecimals={false} />
              <Tooltip cursor={{ fill: "var(--bg-overlay)" }} contentStyle={{ background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: 8, fontSize: 12 }} formatter={(v: number) => [`${v} lechones`, "A la venta"]} />
              <Bar dataKey="v" fill="var(--serie-1)" radius={[4, 4, 0, 0]} maxBarSize={26} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section style={{ ...tarjeta, overflowX: "auto" }}>
        <table className="kp-table" style={{ minWidth: 900 }}>
          <thead><tr>
            <th>{agrupar === "mes" ? "Mes" : "Semana"}</th><th style={{ textAlign: "right" }}>Partos</th><th style={{ textAlign: "right" }}>Nacidos vivos</th><th style={{ textAlign: "right" }}>Destetes</th>
            <th style={{ textAlign: "right" }}>Lechones a la venta</th><th style={{ textAlign: "right" }}>Ingresos</th><th style={{ textAlign: "right" }}>Margen</th><th style={{ textAlign: "right" }}>Jaulas de parto</th>
          </tr></thead>
          <tbody>
            {filas.map(f => (
              <tr key={f.inicio + f.etiqueta}>
                <td style={{ whiteSpace: "nowrap" }}>{f.etiqueta}{f.estimado ? " *" : ""}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{f.partosSeguros || f.partosEstimados ? <>{n(f.partosEsperados + f.partosEstimados, 1)}{f.partosSeguros ? <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{f.partosSeguros} servidas</div> : null}</> : "—"}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{f.nacidosVivos ? n(f.nacidosVivos) : "—"}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{f.destetes ? <>{n(f.lechonesDestetados)}<div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{n(f.destetes, 1)} camadas</div></> : "—"}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 500 }}>{f.lechonesVenta ? n(f.lechonesVenta) : "—"}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{f.ingresosGs ? gs(f.ingresosGs) : "—"}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: (f.margenGs ?? 0) < 0 ? "var(--danger-text)" : undefined }}>{f.lechonesVenta ? gs(f.margenGs) : "—"}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: s.jaulasGranja && f.jaulas > s.jaulasGranja ? "var(--danger-text)" : undefined }}>{f.jaulas ? `${n(f.jaulas, 1)}${s.jaulasGranja ? ` de ${s.jaulasGranja}` : ""}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section style={{ ...tarjeta, padding: 12, display: "flex", flexDirection: "column", gap: 6 }}>
        <h3 style={{ margin: 0, fontSize: 13.5, fontWeight: 500, color: "var(--text-primary)" }}>Reposición</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 6 }}>
          {([["Cerdas en el plantel", n(r.cerdas)], ["Descartes (12 meses)", `${n(r.descartesAnio)} · ${n(r.tasaReposicion * 100, 1)} %`], ["Reposición por mes", n(r.porMes, 1)],
            ["Vacías o listas para servir", n(r.disponibles)], ["Reposición en desarrollo", n(r.enDesarrollo)]] as const).map(([t, v]) => (
            <div key={t} style={{ padding: "8px 10px", borderRadius: "var(--radius-md)", background: "var(--bg-base)" }}>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t}</div>
              <div style={{ fontSize: 16, fontWeight: 600, color: "var(--text-primary)" }}>{v}</div>
            </div>
          ))}
        </div>
        <p style={{ margin: 0, fontSize: 12, color: "var(--text-secondary)" }}>
          Las granjas que mejor producen reponen entre el 35 y el 45 % de las cerdas por año: sacan las que producen poco (pocos destetados, repeticiones, más de 6–7 partos) y entran primerizas mejores. Con {r.cerdas} cerdas eso son unas {n(r.cerdas * 0.4 / 12, 1)} cerdas por mes; hoy reponés {n(r.porMes, 1)}.
        </p>
      </section>

      <section style={{ ...tarjeta, padding: 12, fontSize: 12, color: "var(--text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
        <h4 style={{ margin: 0, fontSize: 12, color: "var(--text-secondary)", fontWeight: 500 }}>Cómo se calcula (con tu historial)</h4>
        <span>• Partos: cada cerda gestando × probabilidad de llegar al parto según el día en que está (tus pérdidas reales). Una cerda que recién se sirve pare en el {n(s.pServicio * 100)} % de los casos. Más adelante, servicios al ritmo de las últimas 8 semanas ({n(s.ritmo, 1)} por semana) *.</span>
        <span>• Nacidos vivos: {n(s.nvParto, 1)} por parto (últimos partos). Al destete llega el {n(s.pctDestete * 100)} %, a los {n(s.lactancia)} días de lactancia (tu promedio real).</span>
        <span>• Venta: {s.diasVenta} días en Iniciación después del destete (tu promedio al vender), con {n((1 - s.supIni) * 100, 1)} % de mortalidad en Iniciación; a {gs(s.precio)} por lechón (precio promedio de tus ventas). Margen contra el costo de un lechón a la venta ({gs(s.costoVenta)}, ver <Link href="/finanzas/costo-produccion" style={{ color: "var(--accent-text)" }}>Costo de producción</Link>).</span>
        <span>• Jaulas de parto: cerdas en Maternidad cada semana, desde {s.traslado} días antes del parto hasta el destete{s.jaulasGranja ? `, contra las ${s.jaulasGranja} jaulas de la granja` : ". Cargá cuántas jaulas tenés en Configuración → Maternidad → Metas para ver si alcanzan"}.</span>
        <span>• Estos lechones también alimentan la proyección de caja de Finanzas (modo «calendario de partos»).</span>
      </section>
    </div>
  );
}

function Aviso({ texto }: { texto: string }) {
  return <div style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "8px 10px", borderRadius: "var(--radius-md)", background: "var(--warning-subtle)", color: "var(--warning-text)", fontSize: 12.5 }}><IconAlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden />{texto}</div>;
}
