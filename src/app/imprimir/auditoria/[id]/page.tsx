// Auditoría · hoja para imprimir (A4) con membrete: la planilla de conteo (a ciegas o con lo que dice el sistema) o el
// acta de cierre con el resumen, las diferencias y cómo se resolvieron. Firmas al pie.
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/config";
import { getPermisos } from "@/lib/permisos/servidor";
import prisma from "@/lib/db/prisma";
import { detalleConteo, puedeDirigir } from "@/lib/auditoria/conteo";
import { BotonImprimir } from "./boton";

export const dynamic = "force-dynamic";
const fh = (d: Date | string) => new Intl.DateTimeFormat("es-PY", { timeZone: "America/Asuncion", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(d));

export default async function ImprimirConteo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tipo?: string; numeros?: string }> }) {
  const [session, permisos] = await Promise.all([getSession(), getPermisos()]);
  if (!session || !permisos) redirect("/login");
  const { id } = await params;
  const sp = await searchParams;
  const dirige = puedeDirigir(permisos);
  const d = await detalleConteo(session.user.tenantId, id, dirige);
  if (!d) notFound();
  const acta = sp.tipo === "acta" && d.estado === "CERRADO";
  const conNumeros = acta || !d.ciego || (sp.numeros === "1" && dirige);
  const org = await prisma.tenant.findUnique({ where: { id: session.user.tenantId }, select: { farmName: true } });
  const granja = session.user.farmName || org?.farmName || "Granja";
  const esCamada = d.modulo !== "PLANTEL"; // una cantidad por renglón (madre o lote)
  const esLote = d.modulo === "INICIACION" || d.modulo === "ENGORDE";
  const u = d.modulo === "ENGORDE" ? "Cerdos" : d.modulo === "PLANTEL" ? "Animales" : "Lechones";
  const r = d.resumen;
  const difs = d.items.filter(i => i.diferencia);

  return (
    <div className="hoja">
      <style>{`
        @page { size: A4; margin: 14mm 12mm; }
        html, body { background: #fff !important; }
        .hoja { max-width: 800px; margin: 0 auto; padding: 20px; color: #111; font-family: -apple-system, "Segoe UI", Roboto, Arial, sans-serif; font-size: 11.5px; }
        .membrete { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #a31621; padding-bottom: 10px; margin-bottom: 12px; }
        .membrete img { height: 34px; }
        .membrete h1 { margin: 6px 0 0; font-size: 17px; }
        .meta { text-align: right; font-size: 11px; line-height: 1.5; color: #333; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; }
        th, td { border: 1px solid #999; padding: 5px 6px; text-align: left; vertical-align: top; }
        th { background: #f1f1f1; font-size: 10.5px; text-transform: uppercase; letter-spacing: .03em; }
        tr { page-break-inside: avoid; }
        .casilla { width: 70px; } .obs { width: 32%; }
        .resumen { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 8px 0; }
        .resumen div { border: 1px solid #bbb; border-radius: 4px; padding: 6px 8px; } .resumen b { display: block; font-size: 15px; }
        .firmas { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 46px; }
        .firmas div { border-top: 1px solid #333; padding-top: 4px; font-size: 11px; }
        .nota { font-size: 10.5px; color: #444; margin-top: 8px; }
        .no-imprimir { margin-bottom: 14px; display: flex; gap: 8px; }
        @media print { .no-imprimir { display: none; } .hoja { padding: 0; } }
      `}</style>
      <div className="no-imprimir"><BotonImprimir /></div>

      <header className="membrete">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="KurPorc" />
          <h1>{acta ? "Acta de auditoría" : "Planilla de conteo"} · {d.etiquetaModulo}</h1>
          <div style={{ fontSize: 12, marginTop: 2 }}>{granja}</div>
        </div>
        <div className="meta">
          <div><b>{d.codigo}</b>{d.ciego && !conNumeros ? " · conteo a ciegas" : ""}</div>
          <div>Impreso: {fh(new Date())}</div>
          <div>Abierto: {fh(d.abierto)} · {d.creadoPor}</div>
          {d.cerrado && <div>Cerrado: {fh(d.cerrado)} · {d.cerradoPor}</div>}
        </div>
      </header>

      {acta && (
        <>
          <div className="resumen">
            <div>Contados<b>{r.contados} de {r.renglones}</b></div>
            <div>{u} según sistema<b>{r.esperadoTotal}</b></div>
            <div>{esCamada ? `${u} contados` : "Animales vistos"}<b>{r.contadoTotal}</b></div>
            <div>Diferencias<b>{r.diferencias}</b></div>
            <div>Faltan<b>{r.faltan}</b></div>
            <div>Sobran / no registrados<b>{r.sobran}</b></div>
          </div>
          {r.sinContar > 0 && <div className="nota">Quedaron {r.sinContar} renglones sin contar.</div>}
          {d.contaron.length > 0 && <div className="nota">Contaron: {d.contaron.join(", ")}.</div>}
          <h3 style={{ margin: "14px 0 0", fontSize: 13 }}>Diferencias</h3>
          {!difs.length ? <p>Sin diferencias: lo contado coincide con el sistema.</p> : (
            <table>
              <thead><tr><th>Caravana</th><th>Diferencia</th><th>Qué revisar</th><th>Resuelta con</th></tr></thead>
              <tbody>{difs.map(i => (
                <tr key={i.id}><td><b>{i.etiqueta}</b></td><td>{i.diferencia!.texto}</td><td>{i.diferencia!.sugerencia}</td><td>{i.resueltoOp ? `OP-${String(i.resueltoOp).padStart(6, "0")}` : "Pendiente"}</td></tr>
              ))}</tbody>
            </table>
          )}
          <h3 style={{ margin: "14px 0 0", fontSize: 13 }}>Detalle del conteo</h3>
        </>
      )}

      <table>
        <thead><tr>
          <th style={{ width: 28 }}>Nº</th><th>{esLote ? "Lote" : "Caravana"}</th><th>{esLote ? "Fase / corral" : esCamada ? "Madre / ubicación" : "Estado / ubicación"}</th>
          {conNumeros && <th className="casilla">Sistema</th>}
          <th className="casilla">{esCamada ? `${u} contados` : "Está ✓ / No ✗"}</th><th className="obs">Observaciones</th>
        </tr></thead>
        <tbody>
          {d.items.filter(i => acta || i.tipo !== "EXTRA").map((i, k) => (
            <tr key={i.id}>
              <td>{k + 1}</td><td><b>{i.etiqueta}</b>{i.tipo === "VERRACO" ? " (verraco)" : i.tipo === "EXTRA" ? " (no estaba)" : ""}</td>
              <td>{i.detalle}</td>
              {conNumeros && <td>{i.tipo === "EXTRA" ? "—" : esCamada ? i.esperado : "Está"}</td>}
              <td>{acta ? (i.contado === null ? "sin contar" : esCamada || i.tipo === "EXTRA" ? i.contado : i.contado ? "Está" : "No está") : ""}</td>
              <td>{acta ? i.nota ?? "" : ""}</td>
            </tr>
          ))}
          {!acta && Array.from({ length: 5 }, (_, k) => (
            <tr key={`v${k}`}><td>+</td><td style={{ height: 22 }} /><td style={{ color: "#888" }}>{k === 0 ? "Animales que están y no figuran en la lista" : ""}</td>{conNumeros && <td />}<td /><td /></tr>
          ))}
        </tbody>
      </table>

      {!acta && <div className="nota">Anotá lo que ves, no lo que debería haber. {esLote ? "Contá los animales de cada corral (si está vacío, anotá 0)." : esCamada ? "Contá los lechones de cada madre en su jaula." : "Marcá cada animal presente; los que no encontrás, con ✗."} Después cargalo en KurPorc (Auditoría {d.codigo}).</div>}

      <div className="firmas">
        <div>{acta ? "Firma de quien contó" : "Contó (nombre y firma)"}<br /><br />Fecha y hora: ____/____/______ ____:____</div>
        <div>{acta ? "Firma del responsable de la granja" : "Supervisó (nombre y firma)"}<br /><br />Fecha y hora: ____/____/______ ____:____</div>
      </div>
    </div>
  );
}
