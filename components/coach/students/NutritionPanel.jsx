"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { localDateString } from "@/lib/dates";
import { PanelLayout } from "./PanelLayout";
import { useWeightUnit, weightLabel } from "@/lib/weightUnits";
import { Skeleton } from "@/components/ui/Skeleton";
import { habitList, macroTargets, sumMacros, waterTarget } from "@/lib/nutrition";
import { MealThumb } from "@/components/student/nutrition/NutritionWidgets";
import { NutritionCoachSettings } from "./NutritionCoachSettings";
import { MealPlanEditor } from "./MealPlanEditor";

const MEAL_COLS = "id, log_date, meal_type, description, calories, protein_g, created_at";

// Datos de nutrición del alumno, sus metas y lo que registró los últimos 14 días
export function NutritionPanel({ student, onClose }) {
  const [unit] = useWeightUnit();
  const [nutritionData, setNutritionData] = useState(null);
  const [settings, setSettings] = useState(undefined);
  const [mealPlan, setMealPlan] = useState(undefined);
  const [needsNutritionist, setNeedsNutritionist] = useState(false);
  const [mealLogs, setMealLogs] = useState([]);
  const [water, setWater] = useState({});
  const [habitLogs, setHabitLogs] = useState([]);
  const [photoUrls, setPhotoUrls] = useState({});
  const [loadingNutrition, setLoadingNutrition] = useState(true);

  useEffect(() => {
    async function load() {
      setLoadingNutrition(true);
      const since = new Date();
      since.setDate(since.getDate() - 13);
      const from = localDateString(since);
      const meals = (cols) =>
        supabase.from("meal_logs").select(cols).eq("user_id", student.id).gte("log_date", from)
          .order("log_date", { ascending: false }).order("created_at", { ascending: true });
      const [{ data }, cfg, full, w, h, mp, fi] = await Promise.all([
        supabase
          .from("nutrition_profiles")
          .select("weight_kg, height_cm, age, gender, activity_level, goal, target_calories, protein_g, updated_at")
          .eq("user_id", student.id)
          .maybeSingle(),
        supabase.from("nutrition_coach_settings").select("calories, protein_g, carbs_g, fat_g, water_ml, habits").eq("user_id", student.id).maybeSingle(),
        meals(MEAL_COLS + ", carbs_g, fat_g, photo_path"),
        supabase.from("water_logs").select("log_date, ml").eq("user_id", student.id).gte("log_date", from),
        supabase.from("habit_logs").select("log_date, habit").eq("user_id", student.id).gte("log_date", from),
        supabase.from("meal_plans").select("plan, note, ai_assisted, requires_review, nutritionist_reviewed").eq("user_id", student.id).maybeSingle(),
        supabase.from("intake_forms").select("needs_nutritionist").eq("user_id", student.id).maybeSingle(),
      ]);
      const mealRes = full.error ? await meals(MEAL_COLS) : full;
      setNutritionData(data || null);
      setSettings(cfg.error ? false : cfg.data || null); // false = aún no se corrió el SQL
      setMealLogs(mealRes.data || []);
      setWater(Object.fromEntries((w.data || []).map((r) => [r.log_date, r.ml])));
      setHabitLogs(h.data || []);
      setNeedsNutritionist(!fi.error && !!fi.data?.needs_nutritionist);
      const mpRes = mp.error ? await supabase.from("meal_plans").select("plan, note").eq("user_id", student.id).maybeSingle() : mp;
      setMealPlan(mpRes.error ? false : mpRes.data || null); // false = aún no se corrió el SQL
      setLoadingNutrition(false);
      const paths = (mealRes.data || []).map((m) => m.photo_path).filter(Boolean);
      if (paths.length) {
        const { data: signed } = await supabase.storage.from("meal-photos").createSignedUrls(paths, 3600);
        const map = {};
        (signed || []).forEach((s) => { if (s.signedUrl) map[s.path] = s.signedUrl; });
        setPhotoUrls(map);
      }
    }
    load();
  }, [student.id]);

  const targets = macroTargets({ calories: nutritionData?.target_calories, weightKg: nutritionData?.weight_kg, protein: nutritionData?.protein_g, coach: settings || null });
  const waterGoal = waterTarget(nutritionData?.weight_kg, settings ? settings.water_ml : null);
  const habits = habitList(settings ? settings.habits : null);
  const fmt = (n) => Number(n).toLocaleString("es-CO", { maximumFractionDigits: 0 });

  return (
    <PanelLayout title="Nutrición" subtitle={student.name} onClose={onClose}>
      {needsNutritionist && (
        <div className="bg-warning/10 border border-warning/40 rounded-xl px-4 py-3 mb-4">
          <p className="text-warning text-sm font-medium">⚠ Marcó una condición que requiere nutricionista</p>
          <p className="text-warning/80 text-xs">Revisá su plan de comidas con más cuidado y remitilo a tu nutricionista.</p>
        </div>
      )}
      {loadingNutrition ? (
        <Skeleton />
      ) : !nutritionData ? (
        <p className="text-muted text-sm">Este alumno todavía no completó su información de nutrición.</p>
      ) : (
        <div className="bg-card rounded-xl p-5 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><p className="text-muted text-xs mb-0.5">Peso</p><p className="text-ink text-sm">{weightLabel(nutritionData.weight_kg, unit) || "—"}</p></div>
            <div><p className="text-muted text-xs mb-0.5">Altura</p><p className="text-ink text-sm">{nutritionData.height_cm} cm</p></div>
            <div><p className="text-muted text-xs mb-0.5">Edad</p><p className="text-ink text-sm">{nutritionData.age} años</p></div>
            <div><p className="text-muted text-xs mb-0.5">Sexo</p><p className="text-ink text-sm capitalize">{nutritionData.gender}</p></div>
            <div><p className="text-muted text-xs mb-0.5">Actividad</p><p className="text-ink text-sm capitalize">{nutritionData.activity_level}</p></div>
            <div><p className="text-muted text-xs mb-0.5">Objetivo</p><p className="text-ink text-sm capitalize">{nutritionData.goal}</p></div>
          </div>
          <div className="border-t border-field pt-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-muted text-xs mb-0.5">Meta de calorías</p>
              <p className="text-accent text-2xl font-semibold">{targets.calories ? fmt(targets.calories) : "—"} <span className="text-sm text-soft font-normal">kcal/día</span></p>
            </div>
            <div className="text-right text-xs text-soft space-y-0.5">
              <p>Proteína {targets.protein ?? "—"} g · Carbos {targets.carbs ?? "—"} g · Grasas {targets.fat ?? "—"} g</p>
              <p>Agua {(waterGoal / 1000).toLocaleString("es-CO", { maximumFractionDigits: 1 })} L</p>
              {settings && <p className="text-accent">Con tus ajustes</p>}
            </div>
          </div>
          <p className="text-muted text-[10px] pt-2">
            Última actualización: {new Date(nutritionData.updated_at).toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" })}
          </p>
        </div>
      )}

      {!loadingNutrition && settings !== false && (
        <NutritionCoachSettings
          key={student.id}
          student={student}
          profile={nutritionData}
          settings={settings || null}
          onSaved={(row) => setSettings(row)}
        />
      )}

      {!loadingNutrition && mealPlan !== false && (
        <MealPlanEditor key={student.id} student={student} initial={mealPlan} targetKcal={targets.calories} />
      )}

      {!loadingNutrition && (() => {
        const mealOrder = ["desayuno", "almuerzo", "cena", "snack"];
        const mealLabels = { desayuno: "Desayuno", almuerzo: "Almuerzo", cena: "Cena", snack: "Snack" };
        const dates = new Set([...mealLogs.map((m) => m.log_date), ...Object.keys(water).filter((d) => water[d] > 0), ...habitLogs.map((l) => l.log_date)]);
        const days = [...dates].sort().reverse().map((date) => ({ date, items: mealLogs.filter((m) => m.log_date === date) }));
        const habitIds = new Set(habits.map((h) => h.id));
        const line = (m) => [
          m.calories != null && `${fmt(m.calories)} kcal`,
          m.protein_g != null && `P ${fmt(m.protein_g)}`,
          m.carbs_g != null && `C ${fmt(m.carbs_g)}`,
          m.fat_g != null && `G ${fmt(m.fat_g)}`,
        ].filter(Boolean).join(" · ");
        return (
          <div className="mt-6">
            <p className="text-ink text-sm font-medium">Lo que registró</p>
            <p className="text-muted text-xs mb-3">Últimos 14 días</p>
            {days.length === 0 ? (
              <div className="bg-card rounded-xl p-5">
                <p className="text-muted text-sm">El alumno no registró comidas en los últimos 14 días.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {days.map((d) => {
                  const t = sumMacros(d.items);
                  const done = habitLogs.filter((l) => l.log_date === d.date && habitIds.has(l.habit)).length;
                  const ml = water[d.date] || 0;
                  return (
                    <div key={d.date} className="bg-card rounded-xl p-4">
                      <div className="flex items-start justify-between mb-3 gap-3">
                        <p className="text-ink text-sm font-medium capitalize">
                          {new Date(d.date + "T12:00:00").toLocaleDateString("es-CO", { weekday: "long", day: "2-digit", month: "short" })}
                        </p>
                        <div className="text-right text-xs space-y-0.5">
                          {t.has.calories && <p className="text-accent">{fmt(t.calories)}{targets.calories ? ` / ${fmt(targets.calories)}` : ""} kcal</p>}
                          {(t.has.protein || t.has.carbs || t.has.fat) && (
                            <p className="text-soft">
                              {[t.has.protein && `P ${fmt(t.protein)}`, t.has.carbs && `C ${fmt(t.carbs)}`, t.has.fat && `G ${fmt(t.fat)}`].filter(Boolean).join(" · ")} g
                            </p>
                          )}
                          {ml > 0 && <p className="text-calm">Agua {(ml / 1000).toLocaleString("es-CO", { maximumFractionDigits: 2 })} / {(waterGoal / 1000).toLocaleString("es-CO", { maximumFractionDigits: 1 })} L</p>}
                          {done > 0 && <p className="text-soft">Hábitos {done} de {habits.length}</p>}
                        </div>
                      </div>
                      <div className="space-y-2">
                        {mealOrder.map((type) => {
                          const items = d.items.filter((m) => m.meal_type === type);
                          if (items.length === 0) return null;
                          return (
                            <div key={type}>
                              <p className="text-muted text-[11px] uppercase tracking-wider mb-1">{mealLabels[type]}</p>
                              {items.map((m) => (
                                <div key={m.id} className="flex items-center gap-3 text-sm py-0.5">
                                  <MealThumb url={m.photo_path ? photoUrls[m.photo_path] : null} />
                                  <p className="text-ink flex-1">{m.description}</p>
                                  {line(m) && <p className="text-soft text-xs whitespace-nowrap">{line(m)}</p>}
                                </div>
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}
    </PanelLayout>
  );
}
