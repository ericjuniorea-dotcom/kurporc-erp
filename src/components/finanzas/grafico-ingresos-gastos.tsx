"use client";
// Finanzas · Análisis del año: lo que entra y lo que se gasta (costo operativo) mes a mes, y el resultado de cada mes.
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Mes = { mes: string; ingresos: number; gastos: number; resultado: number };

const gs = (v: number) => `${v < 0 ? "−" : ""}₲ ${Math.abs(Math.round(v)).toLocaleString("es-PY")}`;
const millones = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v / 1e6).toLocaleString("es-PY", { maximumFractionDigits: 0 })} M`;

export function GraficoIngresosGastos({ datos }: { datos: Mes[] }) {
  const hay = datos.some(d => d.ingresos || d.gastos);
  if (!hay) return <div style={{ fontSize: 12, color: "var(--text-muted)", padding: 8 }}>Sin ingresos ni gastos cargados en el año.</div>;
  return (
    <div role="img" aria-label="Ingresos y costos operativos por mes">
      <ResponsiveContainer width="100%" height={260}>
        <ComposedChart data={datos} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
          <CartesianGrid vertical={false} stroke="var(--border-default)" strokeDasharray="3 3" />
          <XAxis dataKey="mes" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} tickLine={false} axisLine={{ stroke: "var(--border-default)" }} />
          <YAxis tickFormatter={millones} tick={{ fontSize: 11, fill: "var(--text-secondary)" }} tickLine={false} axisLine={false} width={52} />
          <Tooltip
            cursor={{ fill: "var(--bg-overlay)" }}
            contentStyle={{ background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: 8, fontSize: 12, color: "var(--text-primary)" }}
            formatter={(v: number, n: string) => [gs(v), n]}
          />
          <Legend wrapperStyle={{ fontSize: 12, color: "var(--text-secondary)" }} iconType="circle" iconSize={9} />
          <Bar dataKey="ingresos" name="Ingresos" fill="var(--serie-1)" radius={[4, 4, 0, 0]} maxBarSize={22} />
          <Bar dataKey="gastos" name="Costo operativo" fill="var(--serie-2)" radius={[4, 4, 0, 0]} maxBarSize={22} />
          <Line dataKey="resultado" name="Resultado del mes" stroke="var(--text-primary)" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
