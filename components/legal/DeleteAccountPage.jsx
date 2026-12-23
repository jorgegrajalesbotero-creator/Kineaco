"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/ui/BrandMark";
import { detectLang, rememberLang, setLang, tr } from "@/lib/i18n";
import { supabase } from "@/lib/supabaseClient";
import { deleteMyAccount } from "@/lib/deleteAccount";

export const DELETE_CONTACT = "jorgegrajalesbotero@gmail.com";

// Eliminar la cuenta desde la app o desde esta página (Google Play exige una página web).
export function DeleteAccountPage() {
  const [lang, setLangState] = useState("es");
  setLang(lang);
  const [session, setSession] = useState(undefined);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setLangState(detectLang());
    supabase.auth.getSession().then(({ data }) => setSession(data.session || null));
  }, []);

  const word = tr("ELIMINAR");
  const changeLang = (l) => { setLangState(l); rememberLang(l); };

  const remove = async () => {
    if (confirmText.trim().toUpperCase() !== word) return setError(tr("Escriba {p0} para confirmar.", { p0: word }));
    setBusy(true);
    setError("");
    const { error: e } = await deleteMyAccount(session.user.id);
    if (e) {
      setBusy(false);
      return setError(tr("No se pudo eliminar la cuenta. Escríbanos a {p0}.", { p0: DELETE_CONTACT }));
    }
    await supabase.auth.signOut();
    window.location.href = "/login?eliminada=1";
  };

  const p = "text-soft text-sm leading-relaxed";
  return (
    <div className="min-h-screen bg-night">
      <div className="max-w-2xl mx-auto px-5 py-8">
        <div className="flex items-center justify-between mb-8">
          <Link href="/" className="flex items-center gap-3">
            <BrandMark size={36} />
            <span className="text-ink text-lg font-semibold tracking-tight">kineaco</span>
          </Link>
          <div className="flex gap-1 bg-card border border-white/[0.06] rounded-full p-1">
            {["es", "en"].map((code) => (
              <button key={code} type="button" onClick={() => changeLang(code)} className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${lang === code ? "bg-accent text-app" : "text-soft"}`}>
                {code.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <h1 className="text-ink text-2xl font-semibold tracking-tight mb-6">{tr("Eliminar su cuenta de Kineaco")}</h1>

        <section className="mb-6">
          <h2 className="text-ink text-base font-semibold mb-2">{tr("Opción 1: desde la app")}</h2>
          <p className={p}>{tr("Entre a Kineaco → Perfil → Privacidad → «Eliminar mi cuenta» y escriba ELIMINAR para confirmar.")}</p>
        </section>

        <section className="mb-6">
          <h2 className="text-ink text-base font-semibold mb-2">{tr("Opción 2: desde esta página")}</h2>
          {session === undefined ? null : session ? (
            <div className="bg-card rounded-2xl p-4">
              <p className="text-soft text-sm mb-3">{tr("Sesión iniciada como {p0}. Se borrarán para siempre su perfil y todos sus datos. No se puede deshacer. Escriba {p1} para confirmar.", { p0: session.user.email || "", p1: word })}</p>
              <input value={confirmText} onChange={(e) => { setConfirmText(e.target.value); setError(""); }} className="w-full bg-field text-ink text-sm rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-accent mb-3" />
              {error && <p className="text-danger text-xs mb-3">{error}</p>}
              <button onClick={remove} disabled={busy} className="w-full bg-danger text-app text-sm font-semibold rounded-xl py-2.5 disabled:opacity-50">
                {busy ? tr("Eliminando...") : tr("Eliminar mi cuenta")}
              </button>
            </div>
          ) : (
            <>
              <p className={`${p} mb-3`}>{tr("Inicie sesión y vuelva a esta página para eliminar su cuenta.")}</p>
              <Link href="/login?next=/eliminar-cuenta" className="block text-center bg-card border border-field text-ink text-sm rounded-xl py-2.5">
                {tr("Iniciar sesión para eliminar")}
              </Link>
            </>
          )}
        </section>

        <section className="mb-6">
          <h2 className="text-ink text-base font-semibold mb-2">{tr("¿No puede entrar?")}</h2>
          <p className={p}>
            {tr("Escriba a")} <a href={`mailto:${DELETE_CONTACT}?subject=Eliminar%20cuenta%20Kineaco`} className="text-accent underline">{DELETE_CONTACT}</a>{" "}
            {tr("desde el correo de su cuenta y la borramos en máximo 15 días.")}
          </p>
        </section>

        <section>
          <h2 className="text-ink text-base font-semibold mb-2">{tr("Qué se borra")}</h2>
          <p className={p}>{tr("Su perfil, entrenamientos, mensajes, medidas, fotos de progreso y de comidas, nutrición, ficha de ingreso y demás datos de su cuenta.")}</p>
          <p className={`${p} mt-3`}>
            <Link href="/privacidad" className="text-accent underline">{tr("Política de datos")}</Link>
          </p>
        </section>
      </div>
    </div>
  );
}
