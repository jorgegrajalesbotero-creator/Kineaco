"use client";

import { useCallback, useState } from "react";
import { ArrowLeft, Barcode, Search, X } from "lucide-react";
import { appLocale, tr } from "@/lib/i18n";
import { cleanInt } from "@/lib/numbers";
import { portionMacros, portionOptions, searchIcbf } from "@/lib/foods";
import { productByBarcode, searchProducts } from "@/lib/openFoodFacts";
import { BarcodeScanner } from "@/components/student/nutrition/BarcodeScanner";

const fmt = (v) => (v == null ? "—" : Number(v).toLocaleString(appLocale(), { maximumFractionDigits: 1 }));
const SOURCE = { icbf: "ICBF", off: "Open Food Facts" };

function FoodRow({ food, onClick }) {
  const p = food.per100;
  return (
    <button onClick={onClick} className="w-full text-left px-2 py-2 rounded-lg hover:bg-card">
      <p className="text-ink text-sm">{food.name}</p>
      <p className="text-muted text-[11px]">
        {SOURCE[food.source]} · 100 g: {fmt(p.kcal)} kcal · P {fmt(p.protein)} · C {fmt(p.carbs)} · G {fmt(p.fat)}
      </p>
    </button>
  );
}

// Buscador de alimentos: tabla del ICBF (al instante), productos de paquete (Open Food Facts)
// y código de barras. Al elegir la porción llama onPick(food, gramos, macros).
export function FoodPicker({ onPick, onClose, actionLabel }) {
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState([]);
  const [offState, setOffState] = useState("idle");
  const [selected, setSelected] = useState(null);
  const [grams, setGrams] = useState("100");
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState("");

  const local = searchIcbf(query);

  const changeQuery = (v) => {
    setQuery(v);
    setProducts([]);
    setOffState("idle");
    setNotice("");
  };

  const searchOff = async () => {
    setOffState("loading");
    const res = await searchProducts(query);
    setProducts(res.foods);
    setOffState(res.error ? "error" : "done");
  };

  const choose = (food) => {
    setSelected(food);
    setGrams(String(portionOptions(food)[0].grams));
  };

  const onCode = useCallback(async (code) => {
    setScanning(false);
    setNotice(tr("Buscando el producto..."));
    const res = await productByBarcode(code);
    if (res.food) {
      setNotice("");
      setSelected(res.food);
      setGrams(String(portionOptions(res.food)[0].grams));
    } else {
      setNotice(res.error ? tr("No hay conexión. Intente de nuevo.") : tr("Ese producto no está en Open Food Facts o no trae calorías. Búsquelo por nombre o escríbalo a mano."));
    }
  }, []);

  const macros = selected ? portionMacros(selected, grams) : null;

  if (selected) {
    return (
      <div className="bg-field rounded-xl p-3 space-y-3">
        <div className="flex items-start gap-2">
          <button onClick={() => setSelected(null)} aria-label={tr("Volver")} className="text-soft p-0.5"><ArrowLeft size={16} /></button>
          <div className="flex-1">
            <p className="text-ink text-sm">{selected.name}</p>
            <p className="text-muted text-[11px]">{SOURCE[selected.source]}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {portionOptions(selected).map((o) => (
            <button
              key={o.label}
              onClick={() => setGrams(String(o.grams))}
              className={`text-xs rounded-full px-3 py-1.5 ${Number(grams) === o.grams ? "bg-accent text-app font-medium" : "bg-card text-soft"}`}
            >
              {o.label}
            </button>
          ))}
          <label className="flex items-center gap-1 bg-card rounded-full px-3 py-1 text-xs text-soft">
            <input
              value={grams}
              onChange={(e) => setGrams(cleanInt(e.target.value).slice(0, 4))}
              inputMode="numeric"
              aria-label={tr("Gramos")}
              className="w-12 bg-transparent text-ink outline-none text-right"
            />
            g
          </label>
        </div>
        <p className="text-soft text-xs">
          {macros
            ? `${fmt(macros.calories)} kcal · P ${fmt(macros.protein_g)} · C ${fmt(macros.carbs_g)} · G ${fmt(macros.fat_g)}`
            : tr("Escriba los gramos.")}
        </p>
        <button
          onClick={() => macros && onPick(selected, Number(grams), macros)}
          disabled={!macros}
          className="block w-full bg-accent text-app font-semibold text-sm rounded-lg py-2 disabled:opacity-60"
        >
          {actionLabel || tr("Agregar")}
        </button>
      </div>
    );
  }

  return (
    <div className="bg-field rounded-xl p-3 space-y-2">
      <div className="flex gap-2">
        <div className="flex-1 flex items-center gap-2 bg-card rounded-lg px-3">
          <Search size={14} className="text-muted shrink-0" />
          <input
            value={query}
            onChange={(e) => changeQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && query.trim().length >= 2 && searchOff()}
            placeholder={tr("Buscar alimento, ej: arroz")}
            maxLength={80}
            autoFocus
            className="flex-1 bg-transparent text-ink text-sm py-2 outline-none"
          />
        </div>
        <button onClick={() => setScanning(true)} aria-label={tr("Escanear código de barras")} className="bg-card text-ink rounded-lg px-3">
          <Barcode size={18} />
        </button>
        {onClose && (
          <button onClick={onClose} aria-label={tr("Cerrar")} className="text-soft px-1"><X size={16} /></button>
        )}
      </div>
      {notice && <p className="text-soft text-xs px-1">{notice}</p>}
      {local.length > 0 && (
        <div className="max-h-64 overflow-y-auto">
          {local.map((f) => <FoodRow key={f.id} food={f} onClick={() => choose(f)} />)}
        </div>
      )}
      {query.trim().length >= 2 && (
        <div>
          {offState === "idle" && (
            <button onClick={searchOff} className="text-accent text-xs px-1 py-1">{tr("Buscar «{p0}» en productos de paquete", { p0: query.trim() })}</button>
          )}
          {offState === "loading" && <p className="text-muted text-xs px-1">{tr("Buscando...")}</p>}
          {offState === "error" && <p className="text-danger text-xs px-1">{tr("No hay conexión. Intente de nuevo.")}</p>}
          {offState === "done" && products.length === 0 && <p className="text-muted text-xs px-1">{tr("No se encontraron productos.")}</p>}
          {products.length > 0 && (
            <div className="max-h-64 overflow-y-auto border-t border-card pt-1">
              {products.map((f, i) => <FoodRow key={f.id + i} food={f} onClick={() => choose(f)} />)}
            </div>
          )}
        </div>
      )}
      {query.trim().length < 2 && <p className="text-muted text-[11px] px-1">{tr("Valores por 100 g de la tabla del ICBF o de Open Food Facts.")}</p>}
      {scanning && <BarcodeScanner onCode={onCode} onClose={() => setScanning(false)} />}
    </div>
  );
}
