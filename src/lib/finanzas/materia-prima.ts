// Regla de KurPorc: en Finanzas el balanceado se carga YA FABRICADO, con su precio por kg (gestación, lactación,
// pre-inicial 1 y 2, inicial, Vilo Baby…). La materia prima (maíz, harina de soja, cascarilla, núcleo…) no se carga:
// su costo ya está dentro del precio del balanceado; cargarla contaría la comida dos veces.
export const RE_MATERIA_PRIMA = /\b(ma[ií]z|harina\s+de\s+soja|soja|cascarilla|afrechillo|sorgo|n[uú]cleo|premix|expeller|trigo|aceite\s+de\s+soja)\b/i;

export const AVISO_MATERIA_PRIMA =
  "En KurPorc el balanceado se carga ya fabricado, con su precio por kg (gestación, lactación, pre-inicial, inicial…). " +
  "La materia prima (maíz, harina de soja, cascarilla, núcleo…) no se carga en Finanzas: su costo ya está dentro del precio del balanceado.";

export const esMateriaPrima = (concepto: string) => RE_MATERIA_PRIMA.test(concepto);
