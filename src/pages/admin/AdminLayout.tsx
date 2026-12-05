import { useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { AdminSidebar } from '../../components/admin/AdminSidebar';
import { PageHeaderSlotContext } from '../../components/admin/PageHeader';
import { initialsOf } from '../../components/admin/InitialsAvatar';
import { MenuIcon } from '../../components/ui/Icons';
import { useMediaQuery } from '../../components/landing/useMediaQuery';

const COLLAPSE_KEY = 'admin.sidebar.collapsed';

function readCollapsed(): boolean {
  try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; }
}

export function AdminLayout() {
  const { state, signOutUser } = useAuth();
  const email = state.status === 'admin' ? state.user.email : null;
  const location = useLocation();
  const isDesktop = useMediaQuery('(min-width: 1024px)');

  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Elemento do cabeçalho onde a página atual escreve título e ações (ver PageHeader).
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => {
      try { localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1'); } catch { /* preferência opcional */ }
      return !c;
    });
  }, []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  // A gaveta fecha ao navegar e ao passar para a tela grande; enquanto aberta, a página de fundo não rola.
  useEffect(() => { setDrawerOpen(false); }, [location.pathname]);
  useEffect(() => { if (isDesktop) setDrawerOpen(false); }, [isDesktop]);
  useEffect(() => {
    if (!drawerOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [drawerOpen]);

  return (
    <div className="admin-shell flex min-h-dvh">
      <a href="#conteudo" className="sr-only z-[60] rounded-md bg-ops-900 px-4 py-2 font-semibold text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Ir para o conteúdo</a>

      <AdminSidebar
        email={email}
        compact={collapsed && isDesktop}
        onToggleCompact={toggleCollapsed}
        drawerOpen={drawerOpen}
        isDesktop={isDesktop}
        onCloseDrawer={closeDrawer}
        onSignOut={() => void signOutUser()}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/85 backdrop-blur-md">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <button type="button" onClick={() => setDrawerOpen(true)} aria-label="Abrir menu" aria-controls="admin-sidebar" aria-expanded={drawerOpen}
              className="-ml-1 inline-flex size-11 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-ops-800 shadow-sm transition-colors hover:bg-brand-50 lg:hidden">
              <MenuIcon />
            </button>
            <div ref={setHeaderSlot} className="flex min-w-0 flex-1" />
            <div className="hidden shrink-0 items-center gap-3 border-l border-line pl-4 sm:flex">
              <span aria-hidden className="flex size-9 items-center justify-center rounded-full bg-gradient-to-br from-ops-800 to-ops-cyan text-xs font-bold text-white">{initialsOf(email ?? 'A')}</span>
              <span className="hidden min-w-0 leading-tight md:block">
                <span className="block max-w-[14rem] truncate text-sm font-semibold text-ops-ink">{email ?? 'Administrador'}</span>
                <span className="block text-xs text-muted">Administrador</span>
              </span>
            </div>
          </div>
        </header>

        <main id="conteudo" tabIndex={-1} className="flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8">
          <PageHeaderSlotContext.Provider value={headerSlot}>
            {/* A página só monta depois que o cabeçalho existe, para o título nunca aparecer duas vezes nem piscar. */}
            {headerSlot && <div key={location.pathname} className="mx-auto w-full max-w-7xl animate-page-in"><Outlet /></div>}
          </PageHeaderSlotContext.Provider>
        </main>
      </div>
    </div>
  );
}
