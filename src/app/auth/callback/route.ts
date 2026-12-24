// Vuelta de Google (OAuth) y de los enlaces de correo (confirmación, recuperación).
// Canjea el código por la sesión y redirige solo a rutas internas (sin redirección abierta).
import { NextResponse, type NextRequest } from "next/server";
import prisma from "@/lib/db/prisma";
import { createClient } from "@/lib/supabase/server";
import { ipDe, registrarAuditoria, userAgentDe } from "@/lib/seguridad/auditoria";
import { pendientesPersona, registrarAceptaciones } from "@/lib/legal/documentos";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const raw = searchParams.get("next") ?? "/dashboard";
  const next = raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\") ? raw : "/dashboard";

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      const u = await prisma.user.findUnique({
        where: { authUserId: data.user.id },
        select: { id: true, tenantId: true, isActive: true, bloqueadaEn: true },
      });
      if (u && !u.isActive) {
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/login?error=inactiva`);
      }
      // Bloqueada por 10 intentos fallidos: tampoco entra con Google o un enlace hasta que el administrador la desbloquee
      if (u?.bloqueadaEn) {
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/login?error=bloqueada`);
      }
      // Con qué entró ahora: la identidad usada más recientemente. app_metadata.provider es la PRIMERA con la que se
      // creó la cuenta: una cuenta creada con correo que entra con Google quedaba anotada como «email».
      const ultima = [...(data.user.identities ?? [])].sort((a, b) => (b.last_sign_in_at ?? "").localeCompare(a.last_sign_in_at ?? ""))[0];
      const proveedor = ultima?.provider ?? data.user.app_metadata?.provider ?? "email";
      // Tildó la casilla en /login antes de "Continuar con Google": se guarda la aceptación
      if (u && searchParams.get("acepto") === "1") {
        const pendientes = await pendientesPersona(u.id);
        if (pendientes.length) {
          const ctx = { ip: ipDe(request.headers), userAgent: userAgentDe(request.headers) };
          await registrarAceptaciones(u.id, pendientes, { ...ctx, metodo: "CASILLA_INGRESO_GOOGLE" });
          await registrarAuditoria("CONTRATO_ACEPTADO", "documento_legal", null,
            { documentos: pendientes.map(d => `${d.codigo} ${d.version}`), metodo: "ingreso_google" }, { ...ctx, actorId: u.id });
        }
      }
      if (u) {
        await registrarAuditoria("LOGIN", "users", u.id, { metodo: proveedor },
          { actorId: u.id, organizacionId: u.tenantId, ip: ipDe(request.headers), userAgent: userAgentDe(request.headers) });
        await prisma.user.update({
          where: { id: u.id },
          data: {
            ultimoAcceso: new Date(),
            ...(proveedor === "google" ? { proveedorLogin: "google" } : {}),
            ...(data.user.user_metadata?.avatar_url ? { avatarUrl: String(data.user.user_metadata.avatar_url).slice(0, 500) } : {}),
          },
        });
      }
      const r = NextResponse.redirect(`${origin}${next}`);
      r.cookies.set("kp_plataforma", "", { path: "/", maxAge: 0 }); // un ingreso nuevo no arrastra el modo «Ver ERP»
      return r;
    }
    const motivo = [error?.name, error?.status, error?.code, error?.message].filter(Boolean).join(" | ").slice(0, 300);
    console.error("[auth/callback]", motivo);
    await registrarAuditoria("LOGIN_FALLIDO", "users", null, { metodo: "oauth", motivo },
      { ip: ipDe(request.headers), userAgent: userAgentDe(request.headers) });
  } else {
    const motivo = [searchParams.get("error"), searchParams.get("error_code"), searchParams.get("error_description")].filter(Boolean).join(" | ").slice(0, 300);
    if (motivo) {
      console.error("[auth/callback]", motivo);
      await registrarAuditoria("LOGIN_FALLIDO", "users", null, { metodo: "oauth", motivo },
        { ip: ipDe(request.headers), userAgent: userAgentDe(request.headers) });
    }
  }
  return NextResponse.redirect(`${origin}/login?error=auth`);
}
