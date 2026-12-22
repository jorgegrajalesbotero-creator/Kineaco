"use client";

import { useEffect, useState } from "react";
import { Camera, Check, ClipboardList, Repeat, Search, Star, X } from "lucide-react";
import { localDateString } from "@/lib/dates";
import { appLocale, tr } from "@/lib/i18n";
import { shrinkImage } from "@/lib/images";
import { supabase } from "@/lib/supabaseClient";
import { Skeleton } from "@/components/ui/Skeleton";
import { cleanDecimal } from "@/lib/numbers";
import { habitList, habitStreak, macroTargets, mealCopy, sameMeal, shiftDate, sumMacros, waterTarget, weekSeries } from "@/lib/nutrition";
import { HabitsCard, MacroSummary, MealThumb, WaterCard, WeekChart } from "@/components/student/nutrition/NutritionWidgets";
import { FoodPicker } from "@/components/student/nutrition/FoodPicker";
import { optionAsMeal, optionText, optionTotals } from "@/lib/foods";

export const MEAL_TYPES = [
  { key: "desayuno", get label() { return tr("Desayuno"); } },
  { key: "almuerzo", get label() { return tr("Almuerzo"); } },
  { key: "cena", get label() { return tr("Cena"); } },
  { key: "snack", get label() { return tr("Snacks"); } },
];

export const MEAL_DAYS_BACK = 7;

const MEAL_COLS = "id, meal_type, description, calories, protein_g, created_at";
const MEAL_COLS_FULL = MEAL_COLS + ", carbs_g, fat_g, photo_path";
const PHOTO_BUCKET = "meal-photos";

// Lee comidas con las columnas nuevas; si aún no existen en la base, usa las de antes.
async function selectMeals(build, full) {
  if (full) {
    const res = await build(MEAL_COLS_FULL);
    if (!res.error) return { data: res.data || [], full: true };
  }
  const res = await build(MEAL_COLS);
  return { data: res.data || [], full: false };
}

const emptyDraft = { desc: "", kcal: "", prot: "", carbs: "", fat: "" };

export function MealLogSection({ userId }) {
  const [today] = useState(() => localDateString());
  const [dayOptions] = useState(() =>
    Array.from({ length: MEAL_DAYS_BACK + 1 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const value = localDateString(d);
      const label = i === 0 ? tr("Hoy") : i === 1 ? tr("Ayer") : d.toLocaleDateString(appLocale(), { weekday: "short", day: "numeric" });
      return { value, label };
    })
  );

  const [selectedDate, setSelectedDate] = useState(today);
  const [meals, setMeals] = useState([]);
  const [prevMeals, setPrevMeals] = useState([]);
  const [weekMeals, setWeekMeals] = useState([]);
  const [full, setFull] = useState(true);
  const [profile, setProfile] = useState(null);
  const [coach, setCoach] = useState(null);
  const [favorites, setFavorites] = useState(null);
  const [water, setWater] = useState(null);
  const [habitLogs, setHabitLogs] = useState(null);
  const [photoUrls, setPhotoUrls] = useState({});
  const [loading, setLoading] = useState(true);

  const [formType, setFormType] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState(emptyDraft);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [dropPhoto, setDropPhoto] = useState(false);
  const [savingMeal, setSavingMeal] = useState(false);
  const [favOpen, setFavOpen] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [plan, setPlan] = useState(null);

  // Datos que no cambian con el día: metas, ajustes del coach, favoritos y hábitos.
  useEffect(() => {
    if (!userId) return;
    supabase.from("nutrition_profiles").select("target_calories, protein_g, weight_kg").eq("user_id", userId).maybeSingle()
      .then(({ data }) => setProfile(data || null));
    supabase.from("nutrition_coach_settings").select("calories, protein_g, carbs_g, fat_g, water_ml, habits").eq("user_id", userId).maybeSingle()
      .then(({ data, error }) => setCoach(error ? null : data || null));
    loadFavorites();
    supabase.from("meal_plans").select("plan, note, ai_assisted").eq("user_id", userId).maybeSingle()
      .then(async (res) => {
        const r = res.error ? await supabase.from("meal_plans").select("plan, note").eq("user_id", userId).maybeSingle() : res;
        setPlan(r.error || !r.data ? null : r.data);
      });
    supabase.from("habit_logs").select("log_date, habit").eq("user_id", userId).gte("log_date", shiftDate(localDateString(), -60))
      .then(({ data, error }) => setHabitLogs(error ? null : data || []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const loadFavorites = () =>
    supabase.from("meal_favorites").select("id, description, calories, protein_g, carbs_g, fat_g").eq("user_id", userId).order("created_at", { ascending: false })
      .then(({ data, error }) => setFavorites(error ? null : data || []));

  const loadDay = async (date) => {
    if (!userId) return;
    setLoading(true);
    const byDate = (d) => (cols) => supabase.from("meal_logs").select(cols).eq("user_id", userId).eq("log_date", d).order("created_at", { ascending: true });
    const [day, prev, week, w] = await Promise.all([
      selectMeals(byDate(date), true),
      selectMeals(byDate(shiftDate(date, -1)), true),
      supabase.from("meal_logs").select("log_date, calories").eq("user_id", userId).gte("log_date", shiftDate(today, -6)),
      supabase.from("water_logs").select("ml").eq("user_id", userId).eq("log_date", date).maybeSingle(),
    ]);
    setMeals(day.data);
    setPrevMeals(prev.data);
    setFull(day.full);
    setWeekMeals(week.data || []);
    setWater(w.error ? null : w.data?.ml ?? 0);
    setLoading(false);
    const paths = day.data.map((m) => m.photo_path).filter(Boolean);
    if (paths.length) {
      const { data: signed } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600);
      const map = {};
      (signed || []).forEach((s) => { if (s.signedUrl) map[s.path] = s.signedUrl; });
      setPhotoUrls(map);
    } else setPhotoUrls({});
  };

  useEffect(() => {
    loadDay(selectedDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, selectedDate]);

  const closeForm = () => {
    setFormType(null);
    setEditingId(null);
    setDraft(emptyDraft);
    setPhotoFile(null);
    setPhotoPreview(null);
    setDropPhoto(false);
    setPickerOpen(false);
  };

  const openNew = (type) => {
    closeForm();
    setFavOpen(null);
    setFormType(type);
  };

  const openEdit = (meal) => {
    closeForm();
    setFormType(meal.meal_type);
    setEditingId(meal.id);
    const s = (v) => (v != null ? String(v) : "");
    setDraft({ desc: meal.description, kcal: s(meal.calories), prot: s(meal.protein_g), carbs: s(meal.carbs_g), fat: s(meal.fat_g) });
  };

  const changeDay = (value) => {
    closeForm();
    setFavOpen(null);
    setSelectedDate(value);
  };

  const pickPhoto = (file) => {
    if (!file) return;
    setPhotoFile(file);
    setDropPhoto(false);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const uploadPhoto = async () => {
    let blob;
    try {
      blob = await shrinkImage(photoFile, 1000, 0.8);
    } catch {
      alert(tr("No se pudo leer la foto. Pruebe con una foto en formato JPG o PNG."));
      return undefined;
    }
    const path = `${userId}/${selectedDate}-${Date.now()}.jpg`;
    const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: "image/jpeg" });
    if (error) {
      alert(tr("No se pudo subir la foto."));
      return undefined;
    }
    return path;
  };

  const n = (v) => (v === "" ? null : Number(v));

  // Suma un alimento del buscador a la comida que se está escribiendo.
  const addFood = (food, grams, m) => {
    const plus = (cur, v) => (v == null ? cur : String(Math.round(((Number(cur) || 0) + v) * 10) / 10));
    setDraft((d) => {
      const piece = `${food.name} (${grams} g)`;
      const desc = d.desc.trim() ? `${d.desc.trim()}, ${piece}` : piece;
      return { desc: desc.slice(0, 200), kcal: plus(d.kcal, m.calories), prot: plus(d.prot, m.protein_g), carbs: plus(d.carbs, m.carbs_g), fat: plus(d.fat, m.fat_g) };
    });
    setPickerOpen(false);
  };

  const saveMeal = async () => {
    if (!draft.desc.trim()) return;
    setSavingMeal(true);
    const values = { description: draft.desc.trim().slice(0, 200), calories: n(draft.kcal), protein_g: n(draft.prot) };
    const old = editingId ? meals.find((m) => m.id === editingId) : null;
    if (full) {
      values.carbs_g = n(draft.carbs);
      values.fat_g = n(draft.fat);
      if (photoFile) {
        const path = await uploadPhoto();
        if (path === undefined) { setSavingMeal(false); return; }
        values.photo_path = path;
      } else if (dropPhoto) values.photo_path = null;
    }
    const { error } = editingId
      ? await supabase.from("meal_logs").update({ ...values, updated_at: new Date().toISOString() }).eq("id", editingId)
      : await supabase.from("meal_logs").insert({ ...values, user_id: userId, log_date: selectedDate, meal_type: formType });
    setSavingMeal(false);
    if (error) {
      if (values.photo_path) await supabase.storage.from(PHOTO_BUCKET).remove([values.photo_path]);
      alert(tr("No se pudo guardar la comida: "));
      return;
    }
    if (old?.photo_path && (photoFile || dropPhoto)) await supabase.storage.from(PHOTO_BUCKET).remove([old.photo_path]);
    closeForm();
    loadDay(selectedDate);
  };

  const deleteMeal = async (meal) => {
    if (!window.confirm(tr("¿Borrar \"{p0}\"?", { p0: meal.description }))) return;
    const { error } = await supabase.from("meal_logs").delete().eq("id", meal.id);
    if (error) {
      alert(tr("No se pudo borrar: "));
      return;
    }
    if (meal.photo_path) await supabase.storage.from(PHOTO_BUCKET).remove([meal.photo_path]);
    if (editingId === meal.id) closeForm();
    loadDay(selectedDate);
  };

  // Agrega comidas copiadas (de ayer o de favoritos) al momento del día elegido.
  const addCopies = async (type, list) => {
    if (!list.length) return;
    const rows = list.map((m) => {
      const c = mealCopy(m);
      if (!full) { delete c.carbs_g; delete c.fat_g; }
      return { ...c, user_id: userId, log_date: selectedDate, meal_type: type };
    });
    const { error } = await supabase.from("meal_logs").insert(rows);
    if (error) {
      alert(tr("No se pudo guardar la comida: "));
      return;
    }
    setFavOpen(null);
    loadDay(selectedDate);
  };

  const toggleFavorite = async (meal) => {
    const existing = (favorites || []).find((f) => sameMeal(f, meal));
    if (existing) {
      setFavorites((fs) => fs.filter((f) => f.id !== existing.id));
      await supabase.from("meal_favorites").delete().eq("id", existing.id);
    } else {
      const { error } = await supabase.from("meal_favorites").insert({ ...mealCopy(meal), user_id: userId });
      if (error) alert(tr("No se pudo guardar en favoritos."));
    }
    loadFavorites();
  };

  const removeFavorite = async (fav) => {
    setFavorites((fs) => fs.filter((f) => f.id !== fav.id));
    await supabase.from("meal_favorites").delete().eq("id", fav.id);
  };

  const changeWater = async (ml) => {
    const before = water;
    setWater(ml);
    const { error } = await supabase.from("water_logs").upsert(
      { user_id: userId, log_date: selectedDate, ml, updated_at: new Date().toISOString() },
      { onConflict: "user_id,log_date" }
    );
    if (error) setWater(before);
  };

  const toggleHabit = async (habit, on) => {
    const before = habitLogs;
    setHabitLogs((logs) => (on ? [...logs, { log_date: selectedDate, habit }] : logs.filter((l) => !(l.log_date === selectedDate && l.habit === habit))));
    const { error } = on
      ? await supabase.from("habit_logs").insert({ user_id: userId, log_date: selectedDate, habit })
      : await supabase.from("habit_logs").delete().eq("user_id", userId).eq("log_date", selectedDate).eq("habit", habit);
    if (error) setHabitLogs(before);
  };

  const targets = macroTargets({ calories: profile?.target_calories, weightKg: profile?.weight_kg, protein: profile?.protein_g, coach });
  const totals = sumMacros(meals);
  const habits = habitList(coach?.habits);
  const doneToday = new Set((habitLogs || []).filter((l) => l.log_date === selectedDate).map((l) => l.habit));
  const streak = habitLogs ? habitStreak(habitLogs, habits.map((h) => h.id), today) : 0;
  const fmt = (v) => Number(v).toLocaleString(appLocale(), { maximumFractionDigits: 0 });
  const isFav = (m) => (favorites || []).some((f) => sameMeal(f, m));

  const macroLine = (m) => {
    const parts = [];
    if (m.calories != null) parts.push(tr("{p0} kcal", { p0: fmt(m.calories) }));
    if (m.protein_g != null) parts.push(tr("P {p0}", { p0: fmt(m.protein_g) }));
    if (m.carbs_g != null) parts.push(tr("C {p0}", { p0: fmt(m.carbs_g) }));
    if (m.fat_g != null) parts.push(tr("G {p0}", { p0: fmt(m.fat_g) }));
    return parts.join(" · ");
  };

  const numField = (key, placeholder) => (
    <input
      type="text"
      inputMode="decimal"
      value={draft[key]}
      onChange={(e) => setDraft((d) => ({ ...d, [key]: cleanDecimal(e.target.value) }))}
      placeholder={placeholder}
      className="block w-full bg-card text-ink text-sm rounded-lg px-3 py-2 outline-none"
    />
  );

  const editingMeal = editingId ? meals.find((m) => m.id === editingId) : null;
  const currentPhoto = photoPreview || (!dropPhoto && editingMeal?.photo_path ? photoUrls[editingMeal.photo_path] : null);

  const renderForm = () => (
    <div className="bg-field rounded-xl p-3 mt-2 space-y-2">
      <input
        value={draft.desc}
        onChange={(e) => setDraft((d) => ({ ...d, desc: e.target.value }))}
        placeholder={tr("¿Qué comió? Ej: 2 huevos, arepa y café")}
        maxLength={200}
        className="block w-full bg-card text-ink text-sm rounded-lg px-3 py-2 outline-none"
        autoFocus={!pickerOpen}
      />
      {pickerOpen ? (
        <FoodPicker onPick={addFood} onClose={() => setPickerOpen(false)} />
      ) : (
        <button onClick={() => setPickerOpen(true)} className="flex items-center gap-1.5 text-accent text-xs font-medium px-1">
          <Search size={13} />
          {tr("Buscar alimento o escanear código")}
        </button>
      )}
      <div className="grid grid-cols-2 gap-2">
        {numField("kcal", tr("kcal (opcional)"))}
        {numField("prot", tr("Proteína g (opcional)"))}
        {full && numField("carbs", tr("Carbohidratos g"))}
        {full && numField("fat", tr("Grasas g"))}
      </div>
      {full && (
        <div className="flex items-center gap-2">
          {currentPhoto && (
            <div className="relative">
              <img src={currentPhoto} alt="" className="w-14 h-14 rounded-lg object-cover" />
              <button
                onClick={() => { setPhotoFile(null); setPhotoPreview(null); setDropPhoto(true); }}
                aria-label={tr("Quitar foto")}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-app text-soft flex items-center justify-center"
              >
                <X size={12} />
              </button>
            </div>
          )}
          <label className="flex items-center gap-1.5 bg-card text-soft text-xs rounded-lg px-3 py-2 cursor-pointer">
            <Camera size={14} />
            {currentPhoto ? tr("Cambiar foto") : tr("Foto (opcional)")}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => pickPhoto(e.target.files?.[0])} />
          </label>
        </div>
      )}
      <div className="flex gap-2">
        <button onClick={closeForm} disabled={savingMeal} className="flex-1 bg-card text-soft text-sm rounded-lg py-2 disabled:opacity-60">
          {tr("Cancelar")}
        </button>
        <button
          onClick={saveMeal}
          disabled={savingMeal || !draft.desc.trim()}
          className="flex-1 bg-accent text-app font-semibold text-sm rounded-lg py-2 disabled:opacity-60"
        >
          {savingMeal ? tr("Guardando...") : tr("Guardar")}
        </button>
      </div>
    </div>
  );

  return (
    <div className="mb-6">
      <p className="text-muted text-xs uppercase tracking-wider mb-3">{tr("Mis comidas")}</p>

      <div className="flex gap-2 overflow-x-auto pb-2 mb-3">
        {dayOptions.map((d) => (
          <button
            key={d.value}
            onClick={() => changeDay(d.value)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs capitalize ${selectedDate === d.value ? "bg-accent text-app font-medium" : "bg-field text-soft"}`}
          >
            {d.label}
          </button>
        ))}
      </div>

      <MacroSummary totals={totals} targets={targets} showCarbsFat={full} />
      <WeekChart series={weekSeries(weekMeals, today)} target={targets.calories} selectedDate={selectedDate} onPick={(d) => dayOptions.some((o) => o.value === d) && changeDay(d)} />

      {(plan?.note || plan?.ai_assisted) && (
        <div className="bg-card rounded-2xl px-4 py-3 mb-3">
          {plan.note && <p className="text-muted text-[10px] uppercase tracking-wider mb-1">{tr("Nota de su coach")}</p>}
          {plan.note && <p className="text-ink text-sm whitespace-pre-line">{plan.note}</p>}
          {plan.ai_assisted && (
            <p className={`text-muted text-[11px] ${plan.note ? "mt-2" : ""}`}>
              {tr("Su plan de comidas es una guía general de alimentación hecha con ayuda de IA y revisada por su coach. No es un nutricionista ni reemplaza una consulta.")}
            </p>
          )}
        </div>
      )}

      <div className="bg-card rounded-2xl p-4 space-y-4 mb-3">
        {loading ? (
          <Skeleton />
        ) : (
          MEAL_TYPES.map((t) => {
            const items = meals.filter((m) => m.meal_type === t.key);
            const prevItems = prevMeals.filter((m) => m.meal_type === t.key);
            const formHere = formType === t.key && !editingId;
            const planOpts = plan?.plan?.[t.key] || [];
            return (
              <div key={t.key}>
                <div className="flex items-center justify-between mb-1.5">
                  <p className="text-ink text-sm font-medium">{t.label}</p>
                  {!formHere && (
                    <button onClick={() => openNew(t.key)} className="text-accent text-xs font-medium">{tr("+ Agregar")}</button>
                  )}
                </div>
                {items.length === 0 && !formHere && <p className="text-muted text-xs">{tr("Sin registrar")}</p>}
                {items.map((m) =>
                  editingId === m.id ? (
                    <div key={m.id}>{renderForm()}</div>
                  ) : (
                    <div key={m.id} className="flex items-center gap-3 py-1.5 border-b border-field last:border-0">
                      <MealThumb url={m.photo_path ? photoUrls[m.photo_path] : null} />
                      <div className="flex-1 min-w-0">
                        <p className="text-ink text-sm">{m.description}</p>
                        {macroLine(m) && <p className="text-muted text-xs">{macroLine(m)}</p>}
                        <div className="flex gap-3 mt-0.5">
                          <button onClick={() => openEdit(m)} className="text-soft text-xs">{tr("Editar")}</button>
                          <button onClick={() => deleteMeal(m)} className="text-danger text-xs">{tr("Borrar")}</button>
                        </div>
                      </div>
                      {favorites && (
                        <button onClick={() => toggleFavorite(m)} aria-pressed={isFav(m)} aria-label={tr("Favorito")} className="p-1 shrink-0">
                          <Star size={17} className={isFav(m) ? "text-warning fill-warning" : "text-muted"} />
                        </button>
                      )}
                    </div>
                  )
                )}
                {formHere && renderForm()}
                {!formHere && (prevItems.length > 0 || favorites?.length > 0 || planOpts.length > 0) && (
                  <div className="flex gap-2 mt-2 flex-wrap">
                    {planOpts.length > 0 && (
                      <button
                        onClick={() => setFavOpen(favOpen === "plan-" + t.key ? null : "plan-" + t.key)}
                        aria-expanded={favOpen === "plan-" + t.key}
                        className={`flex items-center gap-1 text-[11px] border rounded-full px-2.5 py-1 ${favOpen === "plan-" + t.key ? "border-accent text-accent" : "border-field text-soft"}`}
                      >
                        <ClipboardList size={12} />
                        {tr("Plan de su coach")}
                      </button>
                    )}
                    {prevItems.length > 0 && (
                      <button onClick={() => addCopies(t.key, prevItems)} className="flex items-center gap-1 text-[11px] text-soft border border-field rounded-full px-2.5 py-1">
                        <Repeat size={12} />
                        {selectedDate === today ? tr("Repetir ayer") : tr("Repetir día anterior")}
                      </button>
                    )}
                    {favorites?.length > 0 && (
                      <button
                        onClick={() => setFavOpen(favOpen === t.key ? null : t.key)}
                        aria-expanded={favOpen === t.key}
                        className={`flex items-center gap-1 text-[11px] border rounded-full px-2.5 py-1 ${favOpen === t.key ? "border-accent text-accent" : "border-field text-soft"}`}
                      >
                        <Star size={12} />
                        {tr("Mis favoritos")}
                      </button>
                    )}
                  </div>
                )}
                {favOpen === "plan-" + t.key && planOpts.length > 0 && (
                  <div className="bg-field rounded-xl p-2 mt-2 space-y-1.5">
                    {planOpts.map((o, i) => {
                      const eaten = items.some((m) => m.description === optionText(o));
                      const tt = optionTotals(o);
                      return (
                        <div key={i} className="bg-card rounded-lg px-3 py-2">
                          <p className="text-muted text-[10px] uppercase tracking-wider">{tr("Opción {p0}", { p0: i + 1 })}{o.title ? ` · ${o.title}` : ""}</p>
                          {o.items.map((it, j) => (
                            <p key={j} className="text-ink text-sm">{it.name}{it.grams ? <span className="text-muted text-xs"> · {it.grams} g</span> : null}</p>
                          ))}
                          <div className="flex items-center justify-between mt-1">
                            <p className="text-muted text-[11px]">{tt.kcal ? `${fmt(tt.kcal)} kcal · P ${fmt(tt.p)}` : ""}</p>
                            {eaten ? (
                              <span className="flex items-center gap-1 text-accent text-xs"><Check size={13} />{tr("Registrada")}</span>
                            ) : (
                              <button onClick={() => addCopies(t.key, [optionAsMeal(o)])} className="text-accent text-xs font-medium">{tr("Lo comí")}</button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {favOpen === t.key && favorites?.length > 0 && (
                  <div className="bg-field rounded-xl p-2 mt-2 space-y-1">
                    {favorites.map((f) => (
                      <div key={f.id} className="flex items-center gap-2">
                        <button onClick={() => addCopies(t.key, [f])} className="flex-1 text-left px-2 py-1.5 rounded-lg hover:bg-card">
                          <p className="text-ink text-sm">{f.description}</p>
                          {macroLine(f) && <p className="text-muted text-[11px]">{macroLine(f)}</p>}
                        </button>
                        <button onClick={() => removeFavorite(f)} aria-label={tr("Quitar de favoritos")} className="p-1 text-muted">
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                    <p className="text-muted text-[10px] px-2">{tr("Toque uno para agregarlo.")}</p>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {water != null && <WaterCard ml={water} target={waterTarget(profile?.weight_kg, coach?.water_ml)} onChange={changeWater} />}
      {habitLogs && <HabitsCard habits={habits} done={doneToday} streak={streak} onToggle={toggleHabit} />}
    </div>
  );
}
