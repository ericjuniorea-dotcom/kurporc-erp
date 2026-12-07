// KurPorc Campo · entender lo que dice el operador. Recibe el texto que dictó ("celo de la 245", "inseminé la 1203 con el
// verraco 12", "250 kilos de gestación") y devuelve qué carga es y con qué datos. No guarda nada: la app abre el
// formulario ya completado y el operador confirma con Guardar.
export type CerdaVoz = { id: string; caravana: string; estado?: string; donde?: string | null; servida?: boolean };
export type VerracoVoz = { id: string; codigo: string; genetica: string | null };
export type VacunaVoz = { id: string; vacuna: string; a: string };

export type Entendido = {
  tipo: "celo" | "servicio" | "vacuna" | "alimento" | null;
  cerda?: CerdaVoz;
  cerdaDicha?: string; // el número que dijo y no está en el plantel
  verraco?: VerracoVoz;
  monta?: boolean;
  fecha: "hoy" | "ayer" | "anteayer";
  kg?: number;
  vacuna?: VacunaVoz;
  textoBalanceado?: string;
};

export const normalizar = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9,.\s-]/g, " ").replace(/\s+/g, " ").trim();
const soloAlfanum = (s: string) => normalizar(s).replace(/[^a-z0-9]/g, "");

// ── Números dichos con palabras ──────────────────────────────────────────────
const UNIDADES: Record<string, number> = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9 };
const ESPECIALES: Record<string, number> = {
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiuno: 21, veintiun: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500,
  seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900,
};
const esPalabraNumero = (w: string) => w in UNIDADES || w in ESPECIALES || w === "mil" || w === "y";

/** Cambia los números dichos con palabras por cifras: "doscientos cincuenta" → 250; "dos cuatro cinco" → 245 (caravana dictada de a un dígito). */
export function cifras(texto: string): string {
  const ws = normalizar(texto).split(" ");
  const out: string[] = [];
  for (let i = 0; i < ws.length; ) {
    if (!(ws[i] in UNIDADES || ws[i] in ESPECIALES || ws[i] === "mil")) { out.push(ws[i]); i++; continue; }
    let j = i; const grupo: string[] = [];
    while (j < ws.length && esPalabraNumero(ws[j]) && !(ws[j] === "y" && !(ws[j + 1] in UNIDADES))) { grupo.push(ws[j]); j++; }
    const sinY = grupo.filter(w => w !== "y");
    if (sinY.length > 1 && sinY.every(w => w in UNIDADES)) out.push(sinY.map(w => String(UNIDADES[w])).join(""));
    else {
      let total = 0, parcial = 0;
      for (const w of sinY) {
        if (w === "mil") { total += (parcial || 1) * 1000; parcial = 0; }
        else parcial += UNIDADES[w] ?? ESPECIALES[w] ?? 0;
      }
      out.push(String(total + parcial));
    }
    i = j;
  }
  return out.join(" ");
}

// ── Qué carga es y con qué datos ─────────────────────────────────────────────
export function entender(dicho: string, ctx: { cerdas: CerdaVoz[]; verracos: VerracoVoz[]; vacunas: VacunaVoz[] }): Entendido {
  const t = cifras(dicho).replace(/(\d)[.,](\d{3})\b/g, "$1$2"); // "1.203" → 1203
  const fecha: Entendido["fecha"] = /\banteayer\b|\bantes de ayer\b/.test(t) ? "anteayer" : /\bayer\b/.test(t) ? "ayer" : "hoy";

  const kgM = t.match(/(\d+(?:[.,]\d+)?)\s*(?:kilos?|kilogramos?|kg)\b/);
  const kg = kgM ? Number(kgM[1].replace(",", ".")) : undefined;
  const hay = (re: RegExp) => re.test(t);

  let tipo: Entendido["tipo"] = null;
  if (hay(/\bvacun/)) tipo = "vacuna";
  else if (kg !== undefined || hay(/\baliment|\bbalancead|\bracion|\bcomida\b/)) tipo = "alimento";
  else if (hay(/\binsemin|\bservi|\bmonta|\bmonto\b|\bmonte\b|\bcubri|\bcubierta\b|\bdosis\b|\bsemen\b|\bpajuela/)) tipo = "servicio";
  else if (hay(/\bcelo\b|\bcalor\b|\balida\b|\brepit|\brepeti/)) tipo = "celo";

  const r: Entendido = { tipo, fecha };
  if (tipo === "alimento") {
    if (kg !== undefined) r.kg = kg;
    r.textoBalanceado = t;
    return r;
  }
  if (tipo === "vacuna") {
    const palabras = t.split(" ").filter(w => w.length >= 4 && !/^vacun/.test(w));
    const coincide = ctx.vacunas.filter(v => palabras.some(w => normalizar(`${v.vacuna} ${v.a}`).includes(w)));
    if (coincide.length === 1) r.vacuna = coincide[0];
    return r;
  }

  // Verraco: un código conocido dicho tal cual, o el número que sigue a "verraco", "semen", "macho" o "con el"
  const tAlfa = soloAlfanum(t);
  const porCodigo = ctx.verracos.filter(v => soloAlfanum(v.codigo).length >= 2 && tAlfa.includes(soloAlfanum(v.codigo)));
  let numVerraco: string | undefined;
  const vm = t.match(/\b(?:verraco|semen|macho|padrillo|pajuela|reproductor|con el|con)\s+(?:de\s+|del\s+|el\s+|numero\s+|nro\s+)?([a-z]{0,3}\s?-?\d+)/);
  if (vm) numVerraco = soloAlfanum(vm[1]);
  if (numVerraco) {
    const xs = ctx.verracos.filter(v => soloAlfanum(v.codigo) === numVerraco || soloAlfanum(v.codigo).replace(/^[a-z]+/, "") === numVerraco.replace(/^[a-z]+/, ""));
    if (xs.length === 1) r.verraco = xs[0];
  }
  if (!r.verraco && porCodigo.length === 1) r.verraco = porCodigo[0];
  if (tipo === "servicio") r.monta = hay(/\bmonta\b|\bmonto\b|\bmonte\b|\bnatural\b|\bcubri/);

  // Cerda: el número que sigue a "cerda", "chancha", "madre", "la", "caravana"; si no, cualquier número que sea una caravana
  const numeros = [...t.matchAll(/\b(\d+)\b/g)].map(m => ({ n: m[1], i: m.index ?? 0 }));
  const delVerraco = vm ? (vm.index ?? 0) + vm[0].length : -1;
  const candidatos = numeros.filter(x => !(vm && x.i >= (vm.index ?? 0) && x.i < delVerraco) && !(kgM && x.n === kgM[1]));
  const cm = t.match(/\b(?:cerda|chancha|madre|marrana|hembra|caravana|numero|nro|la)\s+(?:numero\s+|nro\s+)?([a-z]{0,3}\s?-?\d+)/);
  const ordenados = cm ? [{ n: soloAlfanum(cm[1]), i: -1 }, ...candidatos] : candidatos;
  for (const { n } of ordenados) {
    const exactas = ctx.cerdas.filter(c => soloAlfanum(c.caravana) === n);
    const porNumero = exactas.length ? exactas : ctx.cerdas.filter(c => soloAlfanum(c.caravana).replace(/^[a-z]+0*/, "") === n.replace(/^[a-z]+0*/, "").replace(/^0+/, ""));
    if (porNumero.length === 1) { r.cerda = porNumero[0]; break; }
    if (!r.cerdaDicha) r.cerdaDicha = n;
  }
  if (r.cerda) delete r.cerdaDicha;
  return r;
}

export const EJEMPLOS = [
  "Celo de la cerda 245",
  "Inseminé la 1203 con el verraco 12",
  "Monta de la 318 con el 7, ayer",
  "250 kilos de balanceado de gestación",
  "Vacuna de parvovirus aplicada",
];
