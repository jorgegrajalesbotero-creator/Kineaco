"use client";

import { useState } from "react";
import { tr } from "@/lib/i18n";

// Texto largo recortado a unas líneas con «Ver más» / «Ver menos» (para que no ocupe toda la pantalla)
export function ReadMore({ text, lines = 4, className = "" }) {
  const [open, setOpen] = useState(false);
  const value = String(text || "");
  if (!value.trim()) return null;
  const long = value.length > 220 || value.split("\n").length > lines;
  return (
    <div className={className}>
      <p className={`whitespace-pre-line break-words ${!open && long ? "line-clamp-4" : ""}`} style={!open && long ? { WebkitLineClamp: lines } : undefined}>{value}</p>
      {long && (
        <button type="button" onClick={() => setOpen((o) => !o)} className="text-accent text-xs font-semibold mt-1">
          {open ? tr("Ver menos") : tr("Ver más")}
        </button>
      )}
    </div>
  );
}
