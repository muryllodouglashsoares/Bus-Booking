import { Link, useLocation } from 'react-router-dom';
import type { Trip } from '../../domain/types';
import type { ReservationReceipt } from '../../services/bookings';
import { BookingSummary } from '../../components/booking/BookingSummary';
import { LinkButton } from '../../components/ui/Button';
import { CheckIcon } from '../../components/ui/Icons';

interface LocationState {
  receipt: ReservationReceipt;
  trip: Omit<Trip, 'departureAt' | 'arrivalAt'> & { departureAt: string; arrivalAt: string | null };
  bus: { label: string; category: string };
}

export function BookingConfirmation() {
  const state = useLocation().state as LocationState | null;

  if (!state?.receipt) {
    // Os dados pessoais da reserva não são legíveis publicamente, então não é possível recarregá-los do banco.
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-brand-800">Não encontramos os dados desta confirmação</h1>
        <p className="mt-2 text-muted">Por segurança, o comprovante só é exibido logo após a reserva. Se você acabou de reservar, use o código que recebeu na tela anterior.</p>
        <Link to="/viagens" className="mt-6 inline-block font-semibold text-brand-700 underline">Consultar viagens</Link>
      </div>
    );
  }

  const { receipt, bus } = state;
  const trip: Trip = {
    ...state.trip,
    departureAt: new Date(state.trip.departureAt),
    arrivalAt: state.trip.arrivalAt ? new Date(state.trip.arrivalAt) : null,
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <div className="flex items-center gap-3 text-success">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-success-bg"><CheckIcon /></span>
        <h1 className="text-2xl font-bold">Reserva confirmada</h1>
      </div>

      <div className="mt-6 rounded-lg border border-line bg-surface p-6">
        <p className="text-sm text-muted">Código da reserva</p>
        <p className="font-mono text-3xl font-bold tracking-wider text-brand-800" aria-label={`Código da reserva ${receipt.code}`}>{receipt.code}</p>
        <p className="mt-1 break-all text-xs text-muted">Identificador completo: {receipt.id}</p>

        <div className="mt-6 border-t border-line pt-5">
          <BookingSummary trip={trip} bus={bus} seats={receipt.seats} passengerName={receipt.passengerName} phone={receipt.phone} />
        </div>
      </div>

      <p className="mt-4 text-sm text-muted">Guarde este código. A reserva permanece ativa até ser cancelada pela empresa. Nesta versão não há pagamento online.</p>
      <LinkButton to="/viagens" variant="secondary" className="mt-6">Voltar às viagens</LinkButton>
    </div>
  );
}
