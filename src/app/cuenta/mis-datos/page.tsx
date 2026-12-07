import { redirect } from "next/navigation";
import prisma from "@/lib/db/prisma";
import { getUsuario } from "@/lib/auth/config";
import { MarcoAuth } from "@/components/auth/marco-auth";
import { FormMisDatos } from "./formulario";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mis datos · KurPorc", robots: { index: false } };

export default async function MisDatosPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const usuario = await getUsuario();
  if (!usuario) redirect("/login");
  const u = await prisma.user.findUnique({ where: { id: usuario.id }, select: { name: true, nombres: true, apellidos: true, fechaNacimiento: true, documento: true, phone: true } });
  const { next } = await searchParams;
  const destino = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  // Si todavía no cargó nombre y apellido, se proponen a partir del nombre que ya tenía
  const partes = (u?.name ?? "").trim().split(/\s+/);
  return (
    <MarcoAuth titulo={usuario.faltanDatos ? "Completá tus datos" : "Mis datos"}
      subtitulo={usuario.faltanDatos ? "Una sola vez: así el equipo sabe quién carga cada cosa en la granja." : "Los ve el administrador de la granja."}>
      <FormMisDatos destino={destino} inicial={{
        nombres: u?.nombres ?? (partes.length > 1 ? partes.slice(0, -1).join(" ") : partes[0] ?? ""),
        apellidos: u?.apellidos ?? (partes.length > 1 ? partes[partes.length - 1] : ""),
        fechaNacimiento: u?.fechaNacimiento ? u.fechaNacimiento.toISOString().slice(0, 10) : "",
        documento: u?.documento ?? "", celular: u?.phone ?? "",
      }} />
    </MarcoAuth>
  );
}
