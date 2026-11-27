import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';

const links = [
  { to: '/admin', label: 'Painel', end: true },
  { to: '/admin/viagens', label: 'Viagens' },
  { to: '/admin/onibus', label: 'Ônibus' },
  { to: '/admin/motoristas', label: 'Motoristas' },
];

export function AdminLayout() {
  const { state, signOutUser } = useAuth();
  const email = state.status === 'admin' ? state.user.email : null;

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="bg-brand-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-6">
            <span className="font-bold">Administração</span>
            <nav aria-label="Administração" className="flex gap-1">
              {links.map((l) => (
                <NavLink key={l.to} to={l.to} end={l.end}
                  className={({ isActive }) => `rounded-md px-3 py-2 text-sm font-semibold ${isActive ? 'bg-white/15' : 'hover:bg-white/10'}`}>
                  {l.label}
                </NavLink>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-3 text-sm">
            {email && <span className="hidden text-brand-100 sm:inline">{email}</span>}
            <Button variant="secondary" onClick={() => void signOutUser()}>Sair</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8"><Outlet /></main>
    </div>
  );
}
