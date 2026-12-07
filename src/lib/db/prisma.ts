import { Prisma, PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  crearCliente();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export default prisma;

// ── Quién cargó cada operación ─────────────────────────────────────────────────────────────────────────────
// Cada carga de una tabla numerada (servicios, vacunas, partos, ventas…) recibe su número de operación en la base.
// Si la carga no dice quién la hizo, se anota el usuario de la sesión: así ninguna operación queda sin autor, aunque
// la pantalla que la guardó no lo pase. Se hace después de responder (no demora) y nunca frena la carga.
const NUMERADAS = new Set([
  "sows", "boars", "sow_discards", "service_events", "pregnancy_checks", "heat_repeats", "abortion_events", "farrowing_events",
  "piglet_deaths", "piglet_movements", "weaning_events", "procedimientos_maternidad", "weight_records", "phase_changes", "animal_events",
  "growing_batches", "growing_deaths", "growing_transfers", "growing_other_exits", "feed_records", "aplicaciones_vacunas",
  "curative_treatments", "necropsias", "movimientos_inventario", "recepcion_inventario", "conteo_inventario", "transferencias_animales",
  "movimiento", "venta", "pago_movimiento", "prestamo",
]);

function crearCliente() {
  const cliente = new PrismaClient({
    // "query" queda apagado por defecto: loguear cada consulta suma overhead
    // de I/O en cada click. Reactivalo puntualmente si necesitás debuggear.
    log: ["error", "warn"],
  });
  const tablas = new Map(Prisma.dmmf.datamodel.models.map(m => [m.name, m.dbName ?? m.name]));
  cliente.$use(async (params, next) => {
    const desde = new Date();
    const r = await next(params);
    if ((params.action === "create" || params.action === "createMany") && params.model) {
      const tabla = tablas.get(params.model);
      if (tabla && NUMERADAS.has(tabla)) {
        const id = params.action === "create" ? (r as { id?: unknown } | null)?.id : undefined;
        void anotarAutor(cliente, tabla, id === undefined || id === null ? null : String(id), desde);
      }
    }
    return r;
  });
  return cliente;
}

async function anotarAutor(cliente: PrismaClient, tabla: string, registroId: string | null, desde: Date) {
  let actor: string | undefined, org: string | undefined;
  try {
    const { getSession } = await import("@/lib/auth/config");
    const s = await getSession();
    if (!s || s.modoPlataforma) return;
    actor = s.user.id; org = s.user.tenantId;
  } catch { return; } // fuera de un pedido (scripts, cron): no hay sesión
  const fijar = () => cliente.operacion.updateMany({
    where: registroId
      ? { tabla, registroId, creadoPor: null }
      : { tabla, organizacionId: org, creadoPor: null, createdAt: { gte: new Date(desde.getTime() - 2000) } },
    data: { creadoPor: actor },
  }).catch(() => {});
  // Después de responder: si la carga fue dentro de una transacción, para entonces ya está confirmada
  try { const { after } = await import("next/server"); after(fijar); }
  catch { await fijar(); }
}
