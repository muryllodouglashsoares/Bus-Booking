import { useEffect, useRef, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { LogoMark } from '../ui/Logo';
import { COMPANY } from '../../config';
import {
  BusIcon, DashboardIcon, ExternalLinkIcon, LogOutIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, RouteIcon, UsersIcon, XIcon,
} from '../ui/Icons';
import { initialsOf } from './InitialsAvatar';

const links: { to: string; label: string; end?: boolean; icon: ReactNode }[] = [
  { to: '/admin', label: 'Painel', end: true, icon: <DashboardIcon width={20} height={20} /> },
  { to: '/admin/viagens', label: 'Viagens', icon: <RouteIcon width={20} height={20} /> },
  { to: '/admin/onibus', label: 'Ônibus', icon: <BusIcon width={20} height={20} /> },
  { to: '/admin/motoristas', label: 'Motoristas', icon: <UsersIcon width={20} height={20} /> },
];

interface AdminSidebarProps {
  email: string | null;
  /** Só ícones (somente em telas grandes). */
  compact: boolean;
  onToggleCompact: () => void;
  /** Gaveta (telas pequenas): aberta ou fechada. Em telas grandes a barra é sempre visível. */
  drawerOpen: boolean;
  isDesktop: boolean;
  onCloseDrawer: () => void;
  onSignOut: () => void;
}

export function AdminSidebar({ email, compact, onToggleCompact, drawerOpen, isDesktop, onCloseDrawer, onSignOut }: AdminSidebarProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  // Ao abrir a gaveta, leva o foco para dentro dela; Esc fecha.
  useEffect(() => {
    if (!drawerOpen || isDesktop) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseDrawer(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen, isDesktop, onCloseDrawer]);

  const hidden = !isDesktop && !drawerOpen;
  const show = compact ? 'hidden' : '';

  return (
    <>
      {drawerOpen && !isDesktop && (
        <div aria-hidden className="fixed inset-0 z-40 animate-page-in bg-ops-900/55 backdrop-blur-[2px]" onClick={onCloseDrawer} />
      )}
      <aside
        id="admin-sidebar"
        aria-label="Menu da administração"
        // `inert` tira a gaveta fechada da ordem de tabulação e da árvore de acessibilidade.
        inert={hidden}
        className={`fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-ops-900 bg-[radial-gradient(120%_50%_at_0%_0%,rgb(19_166_181/0.2),transparent_60%)] text-white transition-[transform,width] duration-300 ease-out lg:sticky lg:top-0 lg:z-20 lg:h-dvh lg:max-w-none lg:translate-x-0 lg:shadow-none ${
          drawerOpen ? 'translate-x-0 shadow-pop' : '-translate-x-full'
        } ${compact ? 'lg:w-[4.75rem]' : 'lg:w-72'}`}
      >
        <div className={`flex h-16 shrink-0 items-center gap-3 px-4 ${compact ? 'lg:justify-center lg:px-0' : ''}`}>
          <Link to="/admin" aria-label={`${COMPANY.name}: painel`} className="flex min-w-0 items-center gap-2.5 rounded-md">
            <LogoMark width={34} height={34} className="shrink-0 text-white" />
            <span className={`min-w-0 leading-tight ${show}`}>
              <span className="block truncate text-base font-extrabold tracking-tight">{COMPANY.name}</span>
              <span className="block text-xs text-white/60">Administração</span>
            </span>
          </Link>
          <button ref={closeRef} type="button" onClick={onCloseDrawer} aria-label="Fechar menu"
            className="ml-auto inline-flex size-10 items-center justify-center rounded-md text-white/80 hover:bg-white/10 lg:hidden">
            <XIcon />
          </button>
        </div>

        <nav aria-label="Administração" className="flex-1 overflow-y-auto px-3 py-4">
          <p className={`px-3 pb-2 text-xs font-semibold text-white/45 ${show}`}>Gestão</p>
          <ul className="space-y-1">
            {links.map((l) => (
              <li key={l.to}>
                <NavLink to={l.to} end={l.end} title={compact ? l.label : undefined}
                  className={({ isActive }) => `group relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold transition-colors ${compact ? 'lg:justify-center lg:px-0' : ''} ${
                    isActive ? 'bg-white/12 text-white' : 'text-white/70 hover:bg-white/8 hover:text-white'
                  }`}>
                  {({ isActive }) => (
                    <>
                      <span aria-hidden className={`absolute inset-y-2 left-0 w-1 rounded-r-full bg-ops-cyan transition-opacity ${isActive ? 'opacity-100' : 'opacity-0'}`} />
                      <span aria-hidden className={`transition-colors ${isActive ? 'text-ops-cyan' : 'text-white/60 group-hover:text-white'}`}>{l.icon}</span>
                      <span className={show}>{l.label}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="shrink-0 space-y-1 border-t border-white/10 p-3">
          <Link to="/" title={compact ? 'Ver site público' : undefined}
            className={`flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-semibold text-white/70 transition-colors hover:bg-white/8 hover:text-white ${compact ? 'lg:justify-center lg:px-0' : ''}`}>
            <ExternalLinkIcon aria-hidden width={18} height={18} /><span className={show}>Ver site público</span>
          </Link>
          <button type="button" onClick={onToggleCompact} aria-pressed={compact} title={compact ? 'Expandir menu' : undefined}
            className={`hidden min-h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-semibold text-white/70 transition-colors hover:bg-white/8 hover:text-white lg:flex ${compact ? 'lg:justify-center lg:px-0' : ''}`}>
            {compact ? <PanelLeftOpenIcon width={18} height={18} /> : <PanelLeftCloseIcon width={18} height={18} />}
            <span className={show}>Recolher menu</span>
            {compact && <span className="sr-only">Expandir menu</span>}
          </button>

          <div className={`mt-2 flex items-center gap-3 rounded-lg bg-white/6 p-2.5 ${compact ? 'lg:flex-col lg:p-2' : ''}`}>
            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-ops-cyan to-ops-700 text-xs font-bold">{initialsOf(email ?? 'A')}</span>
            <span className={`min-w-0 flex-1 leading-tight ${show}`}>
              <span className="block truncate text-sm font-semibold" title={email ?? undefined}>{email ?? 'Administrador'}</span>
              <span className="block text-xs text-white/55">Administrador</span>
            </span>
            <button type="button" onClick={onSignOut} aria-label="Sair" title="Sair"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-white/75 transition-colors hover:bg-white/10 hover:text-white">
              <LogOutIcon width={18} height={18} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
