// KurPorc Campo · entender lo que dice el operador. Recibe el texto que dictó ("celo de la 245", "inseminé la 1203 con el
// verraco 12", "250 kilos de gestación") y devuelve qué carga es y con qué datos. No guarda nada: la app abre el
// formulario ya completado y el operador confirma con Guardar.
export type CerdaVoz = { id: string; caravana: string; estado?: string; donde?: string | null; servida?: boolean };
export type VerracoVoz = { id: string; codigo: string; genetica: string | null };
export type VacunaVoz = { id: string; vacuna: string; a: string };

export type Entendido = {
  tipo: "celo" | "servicio" | "vacuna" | "alimento" | "diagnostico" | "parto" | "muerte" | "destete" | null;
  cerda?: CerdaVoz;
  cerdaDicha?: string; // el número que dijo y no está en el plantel
  sugeridas?: CerdaVoz[]; // cerdas con un número parecido (le erró a un dígito)
  verracosSugeridos?: VerracoVoz[];
  verraco?: VerracoVoz;
  monta?: boolean;
  fecha: "hoy" | "ayer" | "anteayer";
  kg?: number;
  vacuna?: VacunaVoz;
  textoBalanceado?: string;
  resultado?: "Positivo" | "Negativo" | "Dudoso"; // diagnóstico
  vivos?: number; muertos?: number; momificados?: number; // parto
  cantidad?: number; causa?: string; // muerte de lechones
  destetados?: number; // destete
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
// ── Lo que el reconocedor suele oír mal en el galpón ─────────────────────────
const PARECIDAS: [RegExp, string][] = [
  [/\b(selo|cielo|sello|zelo|celos|selos|en selo)\b/g, "celo"],
  [/\b(berraco|varraco|verraca|berraca|barraco|verraquito)\b/g, "verraco"],
  [/\b(in semine|en semine|insemino|inseminamos|inseminaron|insemina|inseminar|inseminada|inseminacion)\b/g, "insemine"],
  [/\b(kilo|quilos?|kgs)\b/g, "kilos"],
  [/\b(vacunamos|vacune|vacunada|vacunacion|vacunaron)\b/g, "vacuna"],
];

/** Limpia lo dictado: números con palabras → cifras, palabras mal oídas, y lo repetido ("la 245 la 245", "celo celo") una sola vez. */
export function limpiar(dicho: string): string {
  let t = cifras(dicho).replace(/(\d)[.,](\d{3})\b/g, "$1$2"); // "1.203" → 1203
  for (const [re, x] of PARECIDAS) t = t.replace(re, x);
  const ws = t.split(" ");
  // Frases repetidas seguidas (de 1 a 4 palabras): "celo de la 245 celo de la 245" → "celo de la 245"
  for (let n = 4; n >= 1; n--) {
    for (let i = 0; i + 2 * n <= ws.length; ) {
      if (ws.slice(i, i + n).join(" ") === ws.slice(i + n, i + 2 * n).join(" ")) ws.splice(i + n, n);
      else i++;
    }
  }
  return ws.join(" ");
}

/** Distancia entre dos números de caravana (cuántos dígitos cambian, sobran o faltan). */
function distancia(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const numeroDe = (s: string) => soloAlfanum(s).replace(/^[a-z]+/, "").replace(/^0+/, "");

/** Suma lo dicho en un segundo intento a lo entendido antes: lo nuevo completa lo que faltaba y corrige lo que vuelve a decir. */
export function sumar(antes: Entendido, ahora: Entendido): Entendido {
  const r: Entendido = { ...antes };
  if (ahora.tipo && (!antes.tipo || ahora.tipo !== antes.tipo)) r.tipo = ahora.tipo;
  if (ahora.cerda) { r.cerda = ahora.cerda; delete r.cerdaDicha; delete r.sugeridas; }
  else if (!r.cerda && ahora.cerdaDicha) { r.cerdaDicha = ahora.cerdaDicha; r.sugeridas = ahora.sugeridas; }
  if (ahora.verraco) { r.verraco = ahora.verraco; delete r.verracosSugeridos; }
  if (ahora.monta) r.monta = true;
  if (ahora.fecha !== "hoy") r.fecha = ahora.fecha;
  if (ahora.kg) r.kg = ahora.kg;
  if (ahora.vacuna) r.vacuna = ahora.vacuna;
  for (const k of ["resultado", "vivos", "muertos", "momificados", "cantidad", "causa", "destetados"] as const) if (ahora[k] !== undefined) (r as Record<string, unknown>)[k] = ahora[k];
  if (ahora.textoBalanceado) r.textoBalanceado = `${antes.textoBalanceado ?? ""} ${ahora.textoBalanceado}`.trim();
  return r;
}

export function entender(dicho: string, ctx: { cerdas: CerdaVoz[]; verracos: VerracoVoz[]; vacunas: VacunaVoz[] }): Entendido {
  let t = limpiar(dicho);
  // Números partidos: "13 014" o "130 14" → 13014, si así existe una cerda
  const existe = new Set(ctx.cerdas.map(c => numeroDe(c.caravana)));
  t = t.replace(/\b(\d+) (\d+)\b/g, (m, a: string, b: string) => (existe.has(`${a}${b}`.replace(/^0+/, "")) && !existe.has(a) ? `${a}${b}` : m));
  const fecha: Entendido["fecha"] = /\banteayer\b|\bantes de ayer\b/.test(t) ? "anteayer" : /\bayer\b/.test(t) ? "ayer" : "hoy";

  const kgM = t.match(/(\d+(?:[.,]\d+)?)\s*(?:kilos?|kilogramos?|kg)\b/);
  const kg = kgM ? Number(kgM[1].replace(",", ".")) : undefined;
  const hay = (re: RegExp) => re.test(t);

  let tipo: Entendido["tipo"] = null;
  if (hay(/\bvacun/)) tipo = "vacuna";
  else if (hay(/\bdestet/)) tipo = "destete";
  else if (hay(/\bpari[oe]?\b|\bparto\b|\bparieron\b|\bnacieron\b|\bnacidos\b|\bvivos\b|\bmomia|\bmomific/)) tipo = "parto";
  else if (hay(/\bmuri|\bmuert|\baplast/)) tipo = "muerte";
  else if (hay(/\bdiagnost|\becograf|\bprenad|\bvacia\b|\bpositiv|\bnegativ|\bdudos/)) tipo = "diagnostico";
  else if (kg !== undefined || hay(/\baliment|\bbalancead|\bracion|\bcomida\b/)) tipo = "alimento";
  else if (hay(/\binsemin|\bservi|\bmonta|\bmonto\b|\bmonte\b|\bcubri|\bcubierta\b|\bdosis\b|\bsemen\b|\bpajuela/)) tipo = "servicio";
  else if (hay(/\bcelo\b|\bcalor\b|\balida\b|\brepit|\brepeti/)) tipo = "celo";

  const r: Entendido = { tipo, fecha };
  // Cantidades que no son caravanas: se sacan del texto antes de buscar la cerda
  let tc = t;
  const cuenta = (re: RegExp) => { const m = t.match(re); if (!m) return undefined; tc = tc.replace(m[0], " "); return Number(m[1] ?? m[2]); };
  if (kgM) tc = tc.replace(kgM[0], " ");
  if (tipo === "diagnostico") r.resultado = hay(/\bnegativ|\bvacia\b|\bno (esta |quedo )?prenad/) ? "Negativo" : hay(/\bdudos|\bno se sabe|\bno estoy segur/) ? "Dudoso" : "Positivo";
  if (tipo === "parto") {
    r.vivos = cuenta(/(\d+)\s*(?:lechones\s*)?vivos|vivos\s*(\d+)/);
    r.muertos = cuenta(/(\d+)\s*(?:nacidos\s*)?muertos?|muertos?\s*(\d+)/);
    r.momificados = cuenta(/(\d+)\s*momi\w*|momi\w*\s*(\d+)/);
    if (r.vivos === undefined) r.vivos = cuenta(/(\d+)\s*lechones|nacieron\s*(\d+)/);
    if (kg !== undefined) r.kg = kg;
  }
  if (tipo === "muerte") {
    r.cantidad = cuenta(/(\d+)\s*lechon\w*|murieron\s*(\d+)/) ?? (hay(/\bun lechon\b|\bmurio\b/) ? 1 : undefined);
    r.causa = hay(/\baplast/) ? "CRUSHING" : hay(/\bdiarrea/) ? "DIARRHEA" : hay(/\bdebil|\bflac/) ? "WEAKNESS" : hay(/\bfrio\b|\bhipoterm|\benfri/) ? "HYPOTHERMIA"
      : hay(/\bdesnutri|\bdeficien/) ? "DEFICIENT" : hay(/\benferm/) ? "DISEASE" : hay(/\bmalforma|\bcongenit|\bdefecto/) ? "CONGENITAL" : hay(/\baccident/) ? "ACCIDENT" : hay(/\belimin|\bsacrific/) ? "ELIMINATED" : undefined;
  }
  if (tipo === "destete") {
    r.destetados = cuenta(/(\d+)\s*(?:lechones|destetados)/);
    if (kg !== undefined) r.kg = kg;
  }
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
  const numeros = [...tc.matchAll(/\b(\d+)\b/g)].map(m => ({ n: m[1], i: m.index ?? 0 }));
  const delVerraco = vm ? (vm.index ?? 0) + vm[0].length : -1;
  const candidatos = numeros.filter(x => !(vm && x.i >= (vm.index ?? 0) && x.i < delVerraco) && !(kgM && x.n === kgM[1]));
  const cm = tc.match(/\b(?:cerda|chancha|madre|marrana|hembra|caravana|numero|nro|la|de)\s+(?:numero\s+|nro\s+)?([a-z]{0,3}\s?-?\d+)/);
  const ordenados = cm ? [{ n: soloAlfanum(cm[1]), i: -1 }, ...candidatos] : candidatos;
  for (const { n } of ordenados) {
    const exactas = ctx.cerdas.filter(c => soloAlfanum(c.caravana) === n);
    const porNumero = exactas.length ? exactas : ctx.cerdas.filter(c => soloAlfanum(c.caravana).replace(/^[a-z]+0*/, "") === n.replace(/^[a-z]+0*/, "").replace(/^0+/, ""));
    if (porNumero.length === 1) { r.cerda = porNumero[0]; break; }
    if (!r.cerdaDicha) r.cerdaDicha = n;
  }
  if (r.cerda) delete r.cerdaDicha;
  // No está tal cual: las cerdas con el número más parecido (un dígito cambiado, de más o de menos)
  if (!r.cerda && r.cerdaDicha && numeroDe(r.cerdaDicha).length >= 2) {
    const dicho = numeroDe(r.cerdaDicha);
    r.sugeridas = ctx.cerdas
      .map(c => ({ c, d: distancia(numeroDe(c.caravana), dicho) }))
      .filter(x => x.d === 1 || (x.d === 2 && dicho.length >= 5))
      .sort((a, b) => a.d - b.d).slice(0, 4).map(x => x.c);
  }
  if (tipo === "servicio" && !r.verraco && numVerraco) {
    const dicho = numeroDe(numVerraco);
    r.verracosSugeridos = ctx.verracos.filter(v => dicho && distancia(numeroDe(v.codigo), dicho) === 1).slice(0, 4);
  }
  return r;
}

export const EJEMPLOS = [
  "Celo de la cerda 245",
  "Inseminé la 1203 con el verraco 12",
  "Monta de la 318 con el 7, ayer",
  "250 kilos de balanceado de gestación",
  "Vacuna de parvovirus aplicada",
  "Ecografía de la 1203, preñada",
  "Parió la 245, 12 vivos y 1 muerto",
  "Murió un lechón aplastado de la 318",
  "Destete de la 245, 11 lechones, 68 kilos",
];
