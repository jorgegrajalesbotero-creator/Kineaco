"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { tr } from "@/lib/i18n";
import { cleanBarcode, isBarcode } from "@/lib/foods";

// Lee el código de barras con la cámara (Android y iPhone). La librería se carga solo al abrirlo.
// Si la cámara no está disponible, se puede escribir el número.
export function BarcodeScanner({ onCode, onClose }) {
  const videoRef = useRef(null);
  const [status, setStatus] = useState("starting");
  const [typed, setTyped] = useState("");

  useEffect(() => {
    let controls = null;
    let cancelled = false;
    (async () => {
      try {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import("@zxing/browser"),
          import("@zxing/library"),
        ]);
        if (cancelled) return;
        const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]]]);
        const reader = new BrowserMultiFormatReader(hints);
        controls = await reader.decodeFromConstraints(
          { video: { facingMode: "environment" } },
          videoRef.current,
          (result, _err, ctrl) => {
            if (!result) return;
            const code = cleanBarcode(result.getText());
            if (isBarcode(code)) {
              ctrl.stop();
              onCode(code);
            }
          }
        );
        if (cancelled) controls.stop();
        else setStatus("scanning");
      } catch {
        if (!cancelled) setStatus("nocamera");
      }
    })();
    return () => {
      cancelled = true;
      controls?.stop();
    };
  }, [onCode]);

  const submitTyped = () => {
    const code = cleanBarcode(typed);
    if (isBarcode(code)) onCode(code);
  };

  return (
    <div className="fixed inset-0 z-50 bg-night/95 flex flex-col items-center justify-center p-5">
      <button onClick={onClose} className="absolute top-4 right-4 text-ink" aria-label={tr("Cerrar")}><X size={24} /></button>
      <div className="w-full max-w-sm">
        {status !== "nocamera" && (
          <div className="relative rounded-2xl overflow-hidden bg-deep aspect-[3/4] mb-4">
            <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-24 border-2 border-accent rounded-xl" />
          </div>
        )}
        <p className="text-soft text-sm text-center mb-4">
          {status === "nocamera"
            ? tr("No se pudo abrir la cámara. Escriba el número que está debajo de las barras.")
            : tr("Apunte al código de barras del empaque.")}
        </p>
        <div className="flex gap-2">
          <input
            value={typed}
            onChange={(e) => setTyped(cleanBarcode(e.target.value).slice(0, 14))}
            onKeyDown={(e) => e.key === "Enter" && submitTyped()}
            inputMode="numeric"
            placeholder={tr("Número del código")}
            className="flex-1 bg-field text-ink text-sm rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-accent"
          />
          <button onClick={submitTyped} disabled={!isBarcode(typed)} className="bg-accent text-app text-sm font-medium rounded-lg px-4 disabled:opacity-50">
            {tr("Buscar")}
          </button>
        </div>
      </div>
    </div>
  );
}
