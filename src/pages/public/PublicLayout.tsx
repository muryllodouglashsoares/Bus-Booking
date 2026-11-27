import { Link, Outlet } from 'react-router-dom';
import { COMPANY } from '../../config';
import { BusIcon } from '../../components/ui/Icons';

export function PublicLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-accent-500 focus:px-4 focus:py-2">
        Ir para o conteúdo
      </a>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-brand-800">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-800 text-accent-400"><BusIcon /></span>
            {COMPANY.name}
          </Link>
          <nav aria-label="Principal" className="flex items-center gap-5 text-sm font-semibold text-brand-700">
            <Link to="/viagens" className="hover:underline">Viagens</Link>
            <a href="/#como-funciona" className="hidden hover:underline sm:inline">Como funciona</a>
          </nav>
        </div>
      </header>

      <main id="conteudo" className="flex-1"><Outlet /></main>

      <footer className="border-t border-line bg-brand-900 text-brand-100">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:grid-cols-3">
          <div>
            <p className="text-lg font-bold text-white">{COMPANY.name}</p>
            <p className="mt-2 text-sm">Reserva de assentos em viagens rodoviárias.</p>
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
        <p className="border-t border-white/10 py-4 text-center text-xs">© {new Date().getFullYear()} {COMPANY.name}</p>
      </footer>
    </div>
  );
}
