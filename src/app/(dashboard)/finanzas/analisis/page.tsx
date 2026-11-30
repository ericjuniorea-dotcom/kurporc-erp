import prisma from "@/lib/db/prisma";
import { datosAnio, sanidadAnio } from "@/lib/finanzas/anio";
import { hojaCostos, sumaB, sumaN } from "@/lib/finanzas/hojas";
import { corteDelAnio, paginaFinanzas } from "@/lib/finanzas/pagina";
import { flujoReal, mesDeFecha } from "@/lib/finanzas/planificacion";
import { gs } from "@/lib/finanzas/calculos";
import { SelectorAnio, TablaMensual, anioDe } from "../tabla-mensual";
import { GraficoIngresosGastos } from "@/components/finanzas/grafico-ingresos-gastos";
import { nombreMes } from "@/lib/finanzas/calculos";
import { financierosPorMes } from "@/lib/finanzas/plan-datos";

export const metadata = { title: "Análisis del año · Finanzas · KurPorc" };

export default async function AnalisisPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { org, mesCorte } = await paginaFinanzas("finanzas.indicadores.ver");
  const anio = anioDe(await searchParams);
  const corte = corteDelAnio(anio, mesCorte);
  const [d, san, pagos, cuentas, fin] = await Promise.all([
    datosAnio(org, anio), sanidadAnio(org, anio),
    prisma.pagoMovimiento.findMany({ where: { movimiento: { organizacionId: org, estado: { not: "ANULADO" } } }, select: { fechaPago: true, montoGs: true, movimiento: { select: { signo: true, tipo: true, esInterno: true, categoria: { select: { nombre: true } } } } } }),
    prisma.cuentaFondos.aggregate({ where: { organizacionId: org }, _sum: { saldoInicialGs: true } }),
    financierosPorMes(org),
  ]);
  const c = hojaCostos(d.movs, d.inversiones, d.prod, d.matricesPorMes, d.params, anio, san.usadoPorMes, corte);
  const meses = Array.from({ length: 12 }, (_, i) => anio * 100 + i + 1);
  const porMes = (f: (m: (typeof d.movs)[number]) => boolean) => meses.map(mes => d.movs.filter(m => m.mes === mes && !m.esInterno && f(m)).reduce((s, m) => s + m.montoGs, 0n));
  const ingresos = porMes(m => m.tipo === "INGRESO");
  const balanceado = porMes(m => m.tipo === "GASTO" && m.categoria.grupoCosto === "ALIMENTACION");
  const resto = porMes(m => m.tipo === "GASTO" && m.categoria.grupoCosto !== "ALIMENTACION");
  const inversion = porMes(m => m.tipo === "INVERSION");
  const deuda = porMes(m => m.tipo === "FINANCIAMIENTO" && m.categoria.nombre === "Pago de cuota de préstamo");
  const lista = pagos.map(p => ({ fechaPago: p.fechaPago, montoGs: p.montoGs, signo: p.movimiento.signo, tipo: p.movimiento.tipo, categoria: p.movimiento.categoria.nombre, esInterno: p.movimiento.esInterno }));
  const primero = lista.length ? Math.min(...lista.map(p => mesDeFecha(p.fechaPago))) : anio * 100 + 1;
  const flujo = flujoReal(lista, Math.min(primero, anio * 100 + 1), anio * 100 + 12, cuentas._sum.saldoInicialGs ?? 0n).filter(m => Math.floor(m.mes / 100) === anio);
  // Distribución del gasto operativo del año por categoría
  const cats = new Map<string, bigint>();
  for (const m of d.movs) if (m.tipo === "GASTO" && !m.esInterno) cats.set(m.categoria.nombre, (cats.get(m.categoria.nombre) ?? 0n) + m.montoGs);
  const dist = Array.from(cats.entries()).sort((a, b) => (b[1] > a[1] ? 1 : -1));
  const totalGasto = dist.reduce((s, [, v]) => s + v, 0n);
  const max = dist[0]?.[1] ?? 0n;
  // Costo operativo = gastos de la granja (balanceado + el resto); sin inversiones ni cuotas de préstamos
  const operativo = meses.map((_, i) => balanceado[i] + resto[i]);
  const hastaMes = meses.filter(m => m <= corte);
  const totalIng = sumaB(ingresos) ?? 0n, totalOp = sumaB(operativo) ?? 0n;
  // Estado de resultados en escalones: el interés es gasto financiero; el capital devuelve deuda (no es gasto)
  const intereses = meses.map(m => (m <= corte ? fin.interes.get(m) ?? 0n : 0n));
  const capital = meses.map(m => (m <= corte ? fin.capital.get(m) ?? 0n : 0n));
  const cuotasMes = meses.map(m => (m <= corte ? fin.cuota.get(m) ?? 0n : 0n));
  const resOp = meses.map((_, i) => ingresos[i] - operativo[i]);
  const totalInt = sumaB(intereses), totalCuotas = sumaB(cuotasMes);
  const cobertura = (r: bigint, c: bigint) => (c > 0n ? Number(r) / Number(c) : null);
  const grafico = meses.filter(m => m <= corte).map((mes, i) => ({ mes: nombreMes(mes, true).slice(0, 3), ingresos: Number(ingresos[i]), gastos: Number(operativo[i]), resultado: Number(ingresos[i] - operativo[i]) }));
  const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };

  return (
    <>
      <SelectorAnio anio={anio} base="/finanzas/analisis" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
        {([["Ingresos del año", gs(totalIng)], ["Costo operativo del año", gs(totalOp)], ["Resultado operativo", gs(totalIng - totalOp)],
          ["Intereses de préstamos", gs(totalInt)], ["Resultado después de intereses", gs(totalIng - totalOp - totalInt)],
          ["Cobertura de la deuda", cobertura(totalIng - totalOp, totalCuotas) === null ? "—" : `${cobertura(totalIng - totalOp, totalCuotas)!.toLocaleString("es-PY", { maximumFractionDigits: 2 })} (meta 1,2)`],
          ["Costo operativo promedio por mes", hastaMes.length ? gs(totalOp / BigInt(hastaMes.length)) : "—"]] as const).map(([t, v]) => (
          <div key={t} style={{ ...tarjeta, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t}</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: t === "Resultado operativo" ? (totalIng >= totalOp ? "var(--success-text)" : "var(--danger-text)") : t === "Resultado después de intereses" ? (totalIng - totalOp - totalInt >= 0n ? "var(--success-text)" : "var(--danger-text)") : "var(--text-primary)", fontVariantNumeric: "tabular-nums" }}>{v}</div>
          </div>
        ))}
      </div>
      <section style={{ ...tarjeta, padding: 14 }}>
        <h3 style={{ margin: 0, fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>Lo que entra y lo que se gasta, mes a mes ({anio})</h3>
        <p style={{ margin: "2px 0 8px", fontSize: 11.5, color: "var(--text-muted)" }}>Costo operativo = balanceado + el resto de los gastos de la granja (sin inversiones ni cuotas de préstamos). La línea es el resultado de cada mes.</p>
        <GraficoIngresosGastos datos={grafico} />
      </section>
      <TablaMensual titulo={`Análisis ${anio}`} mesCorte={corte} filas={[
        { etiqueta: "Ingresos", valores: ingresos, total: sumaB(ingresos), formato: "gs" },
        { etiqueta: "Gastos de la granja sin balanceado", valores: resto, total: sumaB(resto), formato: "gs" },
        { etiqueta: "Balanceado", valores: balanceado, total: sumaB(balanceado), formato: "gs" },
        { etiqueta: "Costo operativo (balanceado + resto)", valores: operativo, total: sumaB(operativo), formato: "gs", nivel: "sub" },
        { etiqueta: "Resultado operativo (ingresos − costo operativo)", valores: resOp, total: totalIng - totalOp, formato: "gs" },
        { etiqueta: "Intereses de préstamos (gasto financiero)", valores: intereses, total: totalInt, formato: "gs" },
        { etiqueta: "Resultado después de intereses", valores: meses.map((_, i) => resOp[i] - intereses[i]), total: totalIng - totalOp - totalInt, formato: "gs", nivel: "sub" },
        { etiqueta: "Capital devuelto (baja la deuda, no es gasto)", valores: capital, total: sumaB(capital), formato: "gs" },
        { etiqueta: "Cobertura de la deuda (resultado operativo ÷ cuota; meta 1,2)", valores: meses.map((m, i) => (m <= corte ? cobertura(resOp[i], cuotasMes[i]) : null)), total: cobertura(totalIng - totalOp, totalCuotas), formato: "dec" },
        { etiqueta: "Inversión", valores: inversion, total: sumaB(inversion), formato: "gs" },
        { etiqueta: "Cuotas pagadas (capital + interés)", valores: deuda, total: sumaB(deuda), formato: "gs" },
        { etiqueta: "Flujo del mes (real)", valores: flujo.map(m => m.flujoNeto), total: sumaB(flujo.map(m => m.flujoNeto)), formato: "gs", nivel: "sub" },
        { etiqueta: "Saldo de caja", valores: flujo.map(m => m.saldoFinal), total: flujo.at(-1)?.saldoFinal ?? null, formato: "gs" },
        { etiqueta: "Lechones entregados", valores: d.prod.map(p => p.entregados), total: sumaN(d.prod.map(p => p.entregados)), formato: "num" },
        { etiqueta: "Costo por lechón", valores: c.unit.costoPorEntregado, total: null, formato: "gs" },
        { etiqueta: "Precio por lechón", valores: c.unit.precioPromedio, total: null, formato: "gs" },
      ]} />
      <div style={{ background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)", padding: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: "var(--text-primary)", marginBottom: 10 }}>Distribución del gasto operativo de {anio}</div>
        {dist.length === 0 ? <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Sin gastos en {anio}.</div> : (
          <table className="kp-table">
            <tbody>
              {dist.map(([nombre, v]) => (
                <tr key={nombre} title={`${nombre}: ${gs(v)}`}>
                  <td style={{ color: "var(--text-primary)", width: 220 }}>{nombre}</td>
                  <td aria-hidden><div style={{ height: 8, borderRadius: 4, background: "var(--accent)", opacity: 0.85, width: max > 0n ? `${Math.max(1, Number((v * 1000n) / max) / 10)}%` : 0 }} /></td>
                  <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{gs(v)}</td>
                  <td style={{ textAlign: "right", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{totalGasto > 0n ? `${(Number(v) * 100 / Number(totalGasto)).toLocaleString("es-PY", { maximumFractionDigits: 1 })} %` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
