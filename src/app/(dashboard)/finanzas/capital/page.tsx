// Finanzas · Plata invertida: toda la plata que entró a la granja desde el primer movimiento hasta hoy.
// Cada mes: lo que se invirtió + lo que costó operar y pagar cuotas − lo que entró por ventas = plata que tuvo que entrar
// (de préstamos o del bolsillo del dueño). Mientras los ingresos no cubren, se sigue metiendo plata; el punto de
// equilibrio es el mes desde el que los ingresos cubren el costo operativo (y después, también las cuotas).
import prisma from "@/lib/db/prisma";
import { paginaFinanzas } from "@/lib/finanzas/pagina";
import { gs, nombreMes } from "@/lib/finanzas/calculos";
import { GraficoPlataMetida } from "@/components/finanzas/grafico-plata-metida";
import { GraficoIngresosGastos } from "@/components/finanzas/grafico-ingresos-gastos";

export const metadata = { title: "Plata invertida · Finanzas · KurPorc" };
const tarjeta: React.CSSProperties = { background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: "var(--radius-lg)" };
const sig = (m: number) => (m % 100 === 12 ? (Math.floor(m / 100) + 1) * 100 + 1 : m + 1);

export default async function CapitalPage() {
  const { org, mesCorte } = await paginaFinanzas("finanzas.indicadores.ver");
  const movs = await prisma.movimiento.findMany({
    where: { organizacionId: org, estado: { not: "ANULADO" }, esInterno: false, mes: { lte: mesCorte } },
    select: { mes: true, tipo: true, montoGs: true, categoria: { select: { nombre: true } } },
  });
  if (!movs.length) return <div style={{ ...tarjeta, padding: 16, fontSize: 13, color: "var(--text-muted)" }}>Todavía no hay movimientos cargados.</div>;
  const primero = Math.min(...movs.map(m => m.mes));
  const meses: number[] = [];
  for (let m = primero; m <= mesCorte; m = sig(m)) meses.push(m);
  const fila = (mes: number) => {
    const de = movs.filter(m => m.mes === mes);
    const suma = (f: (m: (typeof movs)[number]) => boolean) => de.filter(f).reduce((s, m) => s + m.montoGs, 0n);
    const ingresos = suma(m => m.tipo === "INGRESO");
    const operativo = suma(m => m.tipo === "GASTO");
    const inversion = suma(m => m.tipo === "INVERSION");
    const cuotas = suma(m => m.categoria.nombre === "Pago de cuota de préstamo" || m.categoria.nombre === "Intereses y comisiones");
    const prestamos = suma(m => m.categoria.nombre === "Préstamo recibido");
    const aportes = suma(m => m.categoria.nombre === "Aporte de capital");
    return { mes, ingresos, operativo, inversion, cuotas, prestamos, aportes, resultado: ingresos - operativo, necesidad: inversion + operativo + cuotas - ingresos };
  };
  let acum = 0n, acumInv = 0n, acumOp = 0n, acumRes = 0n, minRes = 0n, maxAcum = 0n, mesMax = primero;
  const filas = meses.map(mes => {
    const f = fila(mes);
    acum += f.necesidad; acumInv += f.inversion; acumOp += f.operativo + f.cuotas - f.ingresos; acumRes += f.resultado;
    if (acumRes < minRes) minRes = acumRes;
    if (acum > maxAcum) { maxAcum = acum; mesMax = mes; }
    return { ...f, acumulado: acum, acumInv, acumOp };
  });
  const tot = (k: "ingresos" | "operativo" | "inversion" | "cuotas" | "prestamos" | "aportes") => filas.reduce((s, f) => s + f[k], 0n);
  // Punto de equilibrio: el primer mes desde el cual los ingresos cubren todos los meses siguientes (operativo y con cuotas)
  const desde = (ok: (f: (typeof filas)[number]) => boolean) => { for (let i = 0; i < filas.length; i++) if (filas.slice(i).every(ok) && filas[i].ingresos > 0n) return filas[i].mes; return null; };
  const eqOperativo = desde(f => f.ingresos >= f.operativo);
  const eqTotal = desde(f => f.ingresos >= f.operativo + f.cuotas);
  const ultimos3 = filas.slice(-3);
  const promedioFalta = ultimos3.length ? ultimos3.reduce((s, f) => s + (f.operativo + f.cuotas - f.ingresos), 0n) / BigInt(ultimos3.length) : 0n;
  const financiado = tot("prestamos") + tot("aportes");
  const corto = (m: number) => nombreMes(m, true);

  return (
    <>
      <div>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 500, color: "var(--text-primary)" }}>Plata invertida</h2>
        <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>
          Toda la plata que tuvo que entrar a la granja desde {nombreMes(primero)}: lo invertido más lo que los ingresos todavía no cubren para operar y pagar cuotas.
        </p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 10 }}>
        {([
          ["Plata metida hasta hoy", gs(acum), "Inversión + gastos + cuotas − ingresos"],
          ["Inversión", gs(tot("inversion")), "Obra, terreno, jaulas, matrices, equipos"],
          ["Para operar", gs(acum - tot("inversion")), "Gastos y cuotas que los ingresos no cubrieron"],
          ["Capital de trabajo necesario", gs(-minRes), "Lo más hondo que llegó la operación (ingresos − gastos) acumulada"],
          ["Punto más alto de plata metida", gs(maxAcum), nombreMes(mesMax)],
          ["Equilibrio operativo", eqOperativo ? nombreMes(eqOperativo) : "Todavía no", "Desde ese mes los ingresos cubren los gastos"],
          ["Equilibrio con cuotas", eqTotal ? nombreMes(eqTotal) : "Todavía no", "Ingresos cubren gastos y cuotas"],
          ["Falta por mes (últimos 3)", promedioFalta > 0n ? gs(promedioFalta) : "No falta", "Lo que hay que seguir metiendo por mes"],
        ] as const).map(([t, v, n]) => (
          <div key={t} style={{ ...tarjeta, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t}</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: "var(--text-primary)", fontVariantNumeric: "tabular-nums" }}>{v}</div>
            <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{n}</div>
          </div>
        ))}
      </div>

      <section style={{ ...tarjeta, padding: 14 }}>
        <h3 style={{ margin: 0, fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>Plata metida acumulada</h3>
        <p style={{ margin: "2px 0 8px", fontSize: 11.5, color: "var(--text-muted)" }}>Mientras la curva sube, la granja necesita plata de afuera. Cuando se aplana o baja, se sostiene sola.</p>
        <GraficoPlataMetida datos={filas.map(f => ({ mes: corto(f.mes), inversion: Number(f.acumInv), operacion: Number(f.acumOp) }))} />
      </section>

      <section style={{ ...tarjeta, padding: 14 }}>
        <h3 style={{ margin: 0, fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>Ingresos y costo operativo por mes</h3>
        <p style={{ margin: "2px 0 8px", fontSize: 11.5, color: "var(--text-muted)" }}>El punto de equilibrio operativo es cuando las barras de ingresos pasan a las de costo y se quedan arriba.</p>
        <GraficoIngresosGastos datos={filas.map(f => ({ mes: corto(f.mes), ingresos: Number(f.ingresos), gastos: Number(f.operativo), resultado: Number(f.resultado) }))} />
      </section>

      <section style={{ ...tarjeta, padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
        <h3 style={{ margin: 0, fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>¿De dónde salió la plata?</h3>
        {([["Préstamos recibidos", tot("prestamos")], ["Aportes de capital cargados", tot("aportes")], ["Sin registrar de dónde salió (bolsillo del dueño u otros)", acum - financiado > 0n ? acum - financiado : 0n]] as const).map(([t, v]) => (
          <div key={t} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13, padding: "4px 0", borderBottom: "0.5px solid var(--border-default)" }}>
            <span>{t}</span><span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 500 }}>{gs(v)}</span>
          </div>
        ))}
        <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Las cuotas ya pagadas suman {gs(tot("cuotas"))} y están dentro de «Para operar».</div>
      </section>

      <section style={{ ...tarjeta, overflowX: "auto" }}>
        <h3 style={{ margin: 0, padding: "12px 14px 4px", fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>Mes a mes</h3>
        <table className="kp-table" style={{ minWidth: 900 }}>
          <thead><tr><th>Mes</th><th style={{ textAlign: "right" }}>Ingresos</th><th style={{ textAlign: "right" }}>Costo operativo</th><th style={{ textAlign: "right" }}>Resultado operativo</th><th style={{ textAlign: "right" }}>Inversión</th><th style={{ textAlign: "right" }}>Cuotas</th><th style={{ textAlign: "right" }}>Plata que tuvo que entrar</th><th style={{ textAlign: "right" }}>Acumulado</th></tr></thead>
          <tbody>
            {filas.map(f => (
              <tr key={f.mes}>
                <td style={{ whiteSpace: "nowrap" }}>{nombreMes(f.mes, true)}</td>
                {[f.ingresos, f.operativo, f.resultado, f.inversion, f.cuotas, f.necesidad, f.acumulado].map((v, i) => (
                  <td key={i} style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", fontWeight: i === 6 ? 500 : undefined, color: (i === 2 || i === 5) && v !== 0n ? (i === 2 ? (v > 0n ? "var(--success-text)" : "var(--danger-text)") : (v > 0n ? "var(--danger-text)" : "var(--success-text)")) : undefined }}>{gs(v)}</td>
                ))}
              </tr>
            ))}
            <tr style={{ fontWeight: 600 }}>
              <td>Total</td>
              {[tot("ingresos"), tot("operativo"), tot("ingresos") - tot("operativo"), tot("inversion"), tot("cuotas"), acum, acum].map((v, i) => <td key={i} style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{gs(v)}</td>)}
            </tr>
          </tbody>
        </table>
      </section>
    </>
  );
}
