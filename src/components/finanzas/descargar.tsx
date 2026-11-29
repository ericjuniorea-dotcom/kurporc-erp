"use client";
// Descargar lo que se ve en una pantalla de Finanzas: Excel (una hoja por tabla, con los números como números para
// poder sumar y filtrar) o PDF (la impresión del navegador → «Guardar como PDF», hoja apaisada, sin menús ni botones).
import { useEffect, useState } from "react";
import { IconFileSpreadsheet, IconFileTypePdf } from "@tabler/icons-react";

type Celda = { value: string | number; type?: typeof String | typeof Number; format?: string; fontWeight?: "bold" } | null;

/** "₲ 2.290.000" → 2290000 · "−₲ 704.129.405" → -704129405 · "12,5 %" → 0,125 · lo demás queda como texto. */
function aCelda(texto: string, encabezado: boolean): Celda {
  const t = texto.replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (encabezado) return { value: t, fontWeight: "bold" };
  const s = t.replace(/\s/g, "");
  const m = /^([−-])?₲?([−-])?(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d+))?(%)?$/.exec(s);
  // Números de cuenta, RUC o teléfonos (dígitos sueltos largos o con cero adelante) quedan como texto
  const codigo = /^\d+$/.test(s) && (s.length > 6 || /^0\d/.test(s));
  if (m && !codigo) {
    const n = Number(`${m[3].replace(/\./g, "")}${m[4] ? `.${m[4]}` : ""}`) * (m[1] || m[2] ? -1 : 1);
    if (Number.isFinite(n)) {
      if (m[5]) return { value: n / 100, type: Number, format: "0.0%" };
      return { value: n, type: Number, format: m[4] ? "#,##0.0" : "#,##0" };
    }
  }
  return { value: t, type: String };
}

const textoDe = (el: Element) => (el as HTMLElement).innerText.replace(/\n+/g, " · ");

function tituloDe(tabla: HTMLTableElement, i: number): string {
  // El título más cercano: un encabezado dentro de la misma sección o tarjeta, o el anterior en la página
  let nodo: Element | null = tabla;
  while (nodo && !nodo.classList.contains("kp-finanzas")) {
    const h = nodo.querySelector?.("h2, h3, h4");
    if (h && nodo !== tabla) return (h as HTMLElement).innerText.trim();
    let prev = nodo.previousElementSibling;
    while (prev) {
      const hh = prev.matches("h2, h3, h4") ? prev : prev.querySelector("h2, h3, h4");
      if (hh) return (hh as HTMLElement).innerText.trim();
      prev = prev.previousElementSibling;
    }
    nodo = nodo.parentElement;
  }
  return `Tabla ${i + 1}`;
}

export function DescargarFinanzas() {
  const [hay, setHay] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [titulo, setTitulo] = useState("");
  useEffect(() => {
    const raiz = document.querySelector(".kp-finanzas");
    const mirar = () => { setHay(!!raiz?.querySelector("table")); setTitulo(document.title.split("·")[0].trim()); };
    mirar();
    const obs = raiz ? new MutationObserver(mirar) : null;
    if (raiz && obs) obs.observe(raiz, { childList: true, subtree: true });
    return () => obs?.disconnect();
  }, []);

  async function excel() {
    const raiz = document.querySelector(".kp-finanzas");
    if (!raiz) return;
    setTrabajando(true);
    try {
      const { default: writeXlsxFile } = await import("write-excel-file/browser");
      const tablas = Array.from(raiz.querySelectorAll("table")).filter(t => (t as HTMLElement).offsetParent !== null || !!t.closest("details"));
      const usados = new Set<string>();
      const hojas = tablas.map((tabla, i) => {
        let nombre = tituloDe(tabla, i).replace(/[\[\]:*?/\\]/g, " ").slice(0, 28).trim() || `Tabla ${i + 1}`;
        while (usados.has(nombre)) nombre = `${nombre.slice(0, 25)} ${i + 1}`;
        usados.add(nombre);
        const filas = Array.from(tabla.querySelectorAll("tr")).map(tr => {
          const enc = !!tr.closest("thead");
          return Array.from(tr.children).filter(c => !c.classList.contains("kp-no-imprimir")).flatMap(c => {
            const celda = aCelda(textoDe(c), enc || c.tagName === "TH");
            const extra = Math.max(0, ((c as HTMLTableCellElement).colSpan || 1) - 1);
            return [celda, ...Array(extra).fill(null)];
          });
        }).filter(f => f.some(c => c !== null));
        const ancho = Math.max(1, ...filas.map(f => f.length));
        const columns = Array.from({ length: ancho }, (_, c) => ({ width: Math.min(60, Math.max(10, ...filas.map(f => String(f[c]?.value ?? "").length + 2))) }));
        return { data: filas, sheet: nombre, columns };
      }).filter(h => h.data.length);
      if (!hojas.length) return;
      const hoy = new Date().toISOString().slice(0, 10);
      await writeXlsxFile(hojas as never).toFile(`KurPorc - ${titulo || "Finanzas"} - ${hoy}.xlsx`);
    } finally { setTrabajando(false); }
  }

  function imprimir() {
    // Los desplegables cerrados también salen en el PDF
    const cerrados = Array.from(document.querySelectorAll(".kp-finanzas details:not([open])")) as HTMLDetailsElement[];
    cerrados.forEach(d => { d.open = true; });
    window.print();
    cerrados.forEach(d => { d.open = false; });
  }

  if (!hay) return null;
  const hoy = new Date().toLocaleDateString("es-PY");
  return (
    <>
      <div className="kp-no-imprimir" style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap", marginBottom: -6 }}>
        <button type="button" className="btn" style={{ height: 30, fontSize: 12 }} onClick={excel} disabled={trabajando} title="Una hoja por cada tabla de esta pantalla">
          <IconFileSpreadsheet size={15} aria-hidden /> {trabajando ? "Preparando…" : "Excel"}
        </button>
        <button type="button" className="btn" style={{ height: 30, fontSize: 12 }} onClick={imprimir} title="Elegí «Guardar como PDF» en la ventana de impresión">
          <IconFileTypePdf size={15} aria-hidden /> PDF
        </button>
      </div>
      <div className="kp-solo-imprimir" style={{ display: "none", fontSize: 12, marginBottom: 6 }}>
        <strong>KurPorc · {titulo}</strong> · {hoy}
      </div>
    </>
  );
}
