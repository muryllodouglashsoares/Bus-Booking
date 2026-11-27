import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { PublicLayout } from './pages/public/PublicLayout';
import { Landing } from './pages/public/Landing';
import { Trips } from './pages/public/Trips';
import { TripSeats } from './pages/public/TripSeats';
import { BookingConfirmation } from './pages/public/BookingConfirmation';
import { NotFound } from './pages/public/NotFound';

// O painel administrativo é carregado sob demanda e separado do bundle público.
const AdminRoutes = lazy(() => import('./pages/admin/AdminRoutes'));

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Landing />} />
          <Route path="viagens" element={<Trips />} />
          <Route path="viagens/:tripId" element={<TripSeats />} />
          <Route path="reserva/confirmada" element={<BookingConfirmation />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route
          path="admin/*"
          element={
            <AuthProvider>
              <Suspense fallback={<p className="p-8 text-muted">Carregando…</p>}>
                <AdminRoutes />
              </Suspense>
            </AuthProvider>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
