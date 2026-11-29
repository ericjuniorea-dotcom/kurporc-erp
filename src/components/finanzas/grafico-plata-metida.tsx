"use client";
// Finanzas · Plata invertida: cuánta plata tuvo que entrar a la granja, acumulada mes a mes, separada en inversión
// y en lo que faltó para operar (gastos y cuotas que los ingresos no cubrieron).
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Punto = { mes: string; inversion: number; operacion: number };

const gs = (v: number) => `${v < 0 ? "−" : ""}₲ ${Math.abs(Math.round(v)).toLocaleString("es-PY")}`;
const millones = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v / 1e6).toLocaleString("es-PY", { maximumFractionDigits: 0 })} M`;

export function GraficoPlataMetida({ datos }: { datos: Punto[] }) {
  if (!datos.length) return null;
  return (
    <div role="img" aria-label="Plata metida acumulada por mes: inversión y operación">
      <ResponsiveContainer width="100%" height={260}>
        <AreaChart data={datos} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border-default)" strokeDasharray="3 3" />
          <XAxis dataKey="mes" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} tickLine={false} axisLine={{ stroke: "var(--border-default)" }} minTickGap={12} />
          <YAxis tickFormatter={millones} tick={{ fontSize: 11, fill: "var(--text-secondary)" }} tickLine={false} axisLine={false} width={56} />
          <Tooltip
            contentStyle={{ background: "var(--bg-surface)", border: "0.5px solid var(--border-default)", borderRadius: 8, fontSize: 12, color: "var(--text-primary)" }}
            formatter={(v: number, n: string) => [gs(v), n]}
          />
          <Legend wrapperStyle={{ fontSize: 12, color: "var(--text-secondary)" }} iconType="circle" iconSize={9} />
          <Area type="monotone" dataKey="inversion" name="Inversión acumulada" stackId="1" stroke="var(--serie-1)" strokeWidth={2} fill="var(--serie-1)" fillOpacity={0.25} />
          <Area type="monotone" dataKey="operacion" name="Para operar (gastos y cuotas no cubiertos)" stackId="1" stroke="var(--serie-2)" strokeWidth={2} fill="var(--serie-2)" fillOpacity={0.25} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
