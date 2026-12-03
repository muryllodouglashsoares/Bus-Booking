import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { COMPANY } from '../../config';
import { Logo } from '../../components/ui/Logo';
import { LockIcon } from '../../components/ui/Icons';
import { goToSearch } from '../../components/landing/HeroCopy';

/**
 * Cabeçalho. Na landing ele flutua transparente sobre a jornada 3D e só ganha fundo sólido depois que a jornada
 * termina; nas demais páginas é uma barra azul-marinho comum. Mesma marca e mesmos links nos dois casos.
 */
function SiteHeader({ overlay }: { overlay: boolean }) {
  const [solid, setSolid] = useState(!overlay);

  useEffect(() => {
    if (!overlay) {
      setSolid(true);
      return;
    }
    const update = () => {
      const journey = document.getElementById('jornada');
      setSolid(journey ? journey.getBoundingClientRect().bottom <= 72 : window.scrollY > 24);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [overlay]);

  const position = overlay ? 'fixed inset-x-0 top-0 z-40' : 'relative';
  const surface = solid ? 'bg-brand-900 border-b border-white/10' : 'border-b border-transparent';

  return (
    <header className={`${position} ${surface} text-white transition-colors duration-200`}>
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link to="/" aria-label={`${COMPANY.name}, página inicial`} className="rounded-sm">
          <Logo />
        </Link>
        <nav aria-label="Principal" className="flex items-center gap-1 text-sm font-semibold sm:gap-2">
          <Link to="/viagens" className="rounded-md px-3 py-2 hover:bg-white/10">Viagens</Link>
          <a href="/#como-funciona" className="hidden rounded-md px-3 py-2 hover:bg-white/10 sm:inline">Como funciona</a>
          <a href="/#sobre" className="hidden rounded-md px-3 py-2 hover:bg-white/10 md:inline">Sobre</a>
          {overlay && (
            <a
              href="#buscar"
              onClick={goToSearch}
              className="ml-2 hidden min-h-10 items-center rounded-md border border-white/40 px-4 hover:bg-white/10 sm:inline-flex"
            >
              Consultar viagens
            </a>
          )}
        </nav>
      </div>
    </header>
  );
}

export function PublicLayout() {
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-accent-500 focus:px-4 focus:py-2 focus:text-brand-900">
        Ir para o conteúdo
      </a>
      <SiteHeader overlay={pathname === '/'} />

      <main id="conteudo" className="flex-1"><Outlet /></main>

      <footer className="bg-brand-900 text-brand-100">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-3">
          <div>
            <Logo className="text-white" />
            <p className="mt-3 max-w-[30ch] text-sm">Reserva de assentos em viagens rodoviárias.</p>
          </div>
          <div className="text-sm">
            <p className="font-semibold text-white">Contato</p>
            {COMPANY.phone && <p className="mt-2">Telefone: {COMPANY.phone}</p>}
            {COMPANY.email && <p>E-mail: <a className="underline" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></p>}
            {!COMPANY.phone && !COMPANY.email && <p className="mt-2">Informações de contato em breve.</p>}
          </div>
          <div className="text-sm">
            <p className="font-semibold text-white">Importante</p>
            <p className="mt-2">Nesta versão, a reserva é confirmada sem pagamento online. Guarde o código da sua reserva.</p>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 text-xs">
            <p>© {new Date().getFullYear()} {COMPANY.name}</p>
            <Link to="/admin/login" className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-brand-300 hover:text-white">
              <LockIcon width={14} height={14} />Acesso administrativo
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
