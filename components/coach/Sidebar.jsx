"use client";

import { ReloadLink } from "@/components/ui/ReloadLink";
import { BrandMark } from "@/components/ui/BrandMark";
import { Calendar, ClipboardList, Dumbbell, HeartHandshake, LayoutDashboard, Megaphone, MessageCircle, Search, User, UserCog, Users, Wallet } from "lucide-react";

export function Sidebar({ active, onSelect, email, fullName, onLogout, bell, isAdmin, unreadMessages = 0, onSearch }) {
  // Menú agrupado por niveles: primero el día a día con los alumnos, luego la biblioteca
  const groups = [
    {
      title: "Alumnos",
      items: [
        { key: "alumnos", label: "Alumnos", icon: Users },
        { key: "mensajes", label: "Mensajes", icon: MessageCircle, badge: unreadMessages },
        { key: "reporte", label: "Reporte semanal", icon: ClipboardList },
        { key: "cuentas", label: "Cuentas", icon: Wallet },
      ],
    },
    {
      title: "Biblioteca",
      items: [
        { key: "rutinas", label: "Rutinas", icon: LayoutDashboard },
        { key: "ejercicios", label: "Ejercicios", icon: Dumbbell },
        { key: "programas", label: "Programas", icon: Calendar },
      ],
    },
    {
      title: "Comunicación",
      items: [{ key: "anuncios", label: "Anuncios", icon: Megaphone }, { key: "comunidad", label: "Comunidad", icon: HeartHandshake }],
    },
    {
      title: "Cuenta",
      items: [
        // Solo el administrador gestiona usuarios y roles.
        ...(isAdmin ? [{ key: "usuarios", label: "Usuarios", icon: UserCog }] : []),
        { key: "perfil", label: "Mi perfil", icon: User },
      ],
    },
  ];
  return (
    <div className="w-64 md:w-56 h-full bg-panel border-r border-field flex flex-col shrink-0">
      <div className="px-4 py-5 border-b border-field flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <BrandMark size={32} className="shrink-0" />
          <div className="min-w-0">
            <p className="text-ink font-semibold text-[15px] tracking-tight leading-tight whitespace-nowrap">{isAdmin ? "Panel Admin" : "Panel Coach"}</p>
            <p className="text-muted text-xs truncate">{fullName || email}</p>
          </div>
        </div>
        {bell}
      </div>
      <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3">
        {onSearch && (
          <button onClick={onSearch} className="w-full flex items-center gap-2.5 px-3 py-2 mb-2 rounded-xl text-sm text-muted bg-card/60 hover:text-ink border border-field">
            <Search size={15} />
            <span className="flex-1 text-left">Buscar</span>
            <kbd className="text-[10px] border border-field rounded px-1.5 py-0.5">Ctrl K</kbd>
          </button>
        )}
        {groups.map((g) => (
          <div key={g.title} className="mb-3 last:mb-0">
            <p className="px-3 pt-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">{g.title}</p>
            <div className="space-y-0.5">
        {g.items.map(({ key, label, icon: Icon, badge }) => (
          <button key={key} onClick={() => onSelect(key)} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors ${active === key ? "bg-accent/[0.10] text-accent" : "text-soft hover:bg-card/60 hover:text-ink"}`}>
            <Icon size={17} />
            <span className="flex-1 text-left">{label}</span>
            {badge > 0 && (
              <span className="bg-accent text-app text-[10px] font-bold rounded-full min-w-5 h-5 px-1.5 flex items-center justify-center">{badge > 99 ? "99+" : badge}</span>
            )}
          </button>
        ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="px-3 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-1">
        <ReloadLink href="/" className="block w-full text-left px-3 py-2.5 rounded-lg text-sm text-accent bg-card hover:bg-field">
          Mi entrenamiento (vista de alumno)
        </ReloadLink>
        <button onClick={onLogout} className="w-full text-left px-3 py-2.5 rounded-lg text-sm text-danger hover:bg-card/60">
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}
