import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { AdminLayout } from './AdminLayout';
import { Login } from './Login';
import { Dashboard } from './Dashboard';
import { TripsAdmin } from './TripsAdmin';
import { TripEditor } from './TripEditor';
import { TripReservations } from './TripReservations';
import { BusesAdmin } from './BusesAdmin';
import { DriversAdmin } from './DriversAdmin';
import { LoaderIcon } from '../../components/ui/Icons';

/** Guarda de rota (conveniência de UX). A segurança real está nas regras do Firestore. */
function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { state } = useAuth();
  const location = useLocation();
  // Enquanto o Firebase recupera a sessão não se redireciona (evita expulsar o admin ao atualizar a página).
  if (state.status === 'loading') {
    return (
      <div className="admin-shell flex min-h-dvh items-center justify-center">
        <p role="status" className="flex items-center gap-3 rounded-lg border border-line bg-surface px-5 py-4 text-muted shadow-card">
          <LoaderIcon aria-hidden className="animate-spin text-ops-cyan" width={20} height={20} />Verificando acesso…
        </p>
      </div>
    );
  }
  if (state.status !== 'admin') {
    // O login explica o motivo (sem sessão, sem permissão ou falha ao verificar) e devolve à página pedida.
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  }
  return <>{children}</>;
}

export default function AdminRoutes() {
  return (
    <Routes>
      <Route path="login" element={<Login />} />
      <Route element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
        <Route index element={<Dashboard />} />
        <Route path="viagens" element={<TripsAdmin />} />
        <Route path="viagens/nova" element={<TripEditor />} />
        <Route path="viagens/:tripId/editar" element={<TripEditor />} />
        <Route path="viagens/:tripId/reservas" element={<TripReservations />} />
        <Route path="onibus" element={<BusesAdmin />} />
        <Route path="motoristas" element={<DriversAdmin />} />
      </Route>
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
