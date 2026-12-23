// Borra la cuenta propia del alumno: primero sus archivos (fotos de progreso, de comidas
// y de perfil) y luego sus datos y la cuenta (función delete_my_account de la base).
import { supabase } from "@/lib/supabaseClient";
import { removeAllAvatars } from "@/lib/avatars";

async function removeAll(bucket, paths) {
  for (let i = 0; i < paths.length; i += 100) await supabase.storage.from(bucket).remove(paths.slice(i, i + 100));
}

// Devuelve { error } si no se pudo.
export async function deleteMyAccount(userId) {
  const { data: photos } = await supabase.from("progress_photos").select("storage_path").eq("user_id", userId);
  await removeAll("progress-photos", (photos || []).map((p) => p.storage_path).filter(Boolean));
  // Fotos de comidas (si la columna aún no existe, la consulta falla sin hacer nada)
  const { data: meals } = await supabase.from("meal_logs").select("photo_path").eq("user_id", userId).not("photo_path", "is", null);
  await removeAll("meal-photos", (meals || []).map((m) => m.photo_path).filter(Boolean));
  await removeAllAvatars(userId);
  const { error } = await supabase.rpc("delete_my_account");
  return { error };
}
