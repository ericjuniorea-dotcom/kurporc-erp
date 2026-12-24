"use client";
import { IconPrinter } from "@tabler/icons-react";

export function BotonImprimir() {
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={() => window.print()}><IconPrinter size={14} /> Imprimir o guardar en PDF</button>
      <button type="button" className="btn" onClick={() => window.close()}>Cerrar</button>
    </>
  );
}
