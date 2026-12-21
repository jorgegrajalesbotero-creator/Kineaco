// Consulta a Open Food Facts (base abierta y gratuita de productos de paquete).
// Solo se envía el texto buscado o el número del código de barras; nada del usuario.
import { cleanBarcode, isBarcode, offFood } from "@/lib/foods";

const BASE = "https://world.openfoodfacts.org";
const FIELDS = "code,product_name,product_name_es,brands,nutriments,serving_quantity";

async function getJson(url, ms = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Devuelve { foods } o { error: true } si no hubo conexión.
export async function searchProducts(query) {
  const q = String(query || "").trim().slice(0, 80);
  if (q.length < 2) return { foods: [] };
  const url = `${BASE}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=20&fields=${FIELDS}`;
  const data = await getJson(url);
  if (!data) return { error: true, foods: [] };
  return { foods: (data.products || []).map(offFood).filter(Boolean) };
}

// Devuelve { food } (null si el producto no existe o no trae calorías) o { error: true }.
export async function productByBarcode(code) {
  const c = cleanBarcode(code);
  if (!isBarcode(c)) return { food: null };
  const data = await getJson(`${BASE}/api/v2/product/${c}.json?fields=${FIELDS}`);
  if (!data) return { error: true, food: null };
  if (data.status !== 1 || !data.product) return { food: null };
  return { food: offFood({ ...data.product, code: c }) };
}
