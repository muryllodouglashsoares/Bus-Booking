import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { reservationSignature } from '../../domain/attempt';
import { BookingError } from '../../domain/errors';
import { MAX_SEATS_PER_RESERVATION, pruneSelection, toggleSeat, type RejectReason } from '../../domain/selection';
import type { Bus, Trip } from '../../domain/types';
import { useOccupiedSeats } from '../../hooks/useOccupiedSeats';
import { createReservation, newReservationId } from '../../services/bookings';
import { db } from '../../services/firebase';
import { getBus, getOpenTrip } from '../../services/trips';
import { BookingForm } from '../../components/booking/BookingForm';
import { BookingSummary } from '../../components/booking/BookingSummary';
import { SeatMap } from '../../components/seat-map/SeatMap';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';

type Step = 'select' | 'details';

const rejectMessage: Record<RejectReason, string> = {
  occupied: 'Este assento já está ocupado.',
  limit: `Você pode reservar até ${MAX_SEATS_PER_RESERVATION} assentos por vez.`,
  unknown: 'Assento inválido para este ônibus.',
};

export function TripSeats() {
  const { tripId } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<{ trip: Trip; bus: Bus } | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'unavailable' | 'error'>('loading');
  const { occupied, ready, error: realtimeError } = useOccupiedSeats(tripId);

  const [selected, setSelected] = useState<number[]>([]);
  const [step, setStep] = useState<Step>('select');
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [passenger, setPassenger] = useState({ name: '', phone: '' });
  // Chave de idempotência da operação em curso: reutilizada em novas tentativas idênticas (timeout, falha de rede, duplo clique).
  const attempt = useRef<{ signature: string; id: string } | null>(null);
  // Bloqueio síncrono contra duplo clique (o estado `submitting` só vale depois da próxima renderização).
  const inFlight = useRef(false);
  // A última tentativa terminou sem resultado conhecido: a reserva pode ter sido registrada no servidor.
  const unknownOutcome = useRef(false);

  useEffect(() => {
    if (!tripId) return;
    let alive = true;
    setLoadState('loading');
    (async () => {
      try {
        const trip = await getOpenTrip(db, tripId);
        const bus = trip ? await getBus(db, trip.busId) : null;
        if (!alive) return;
        if (!trip || !bus) return setLoadState('unavailable');
        setData({ trip, bus });
        setLoadState('ready');
      } catch {
        // Viagens fechadas/canceladas não são legíveis publicamente: tratamos como indisponíveis.
        if (alive) setLoadState('unavailable');
      }
    })();
    return () => { alive = false; };
  }, [tripId]);

  // Atualização em tempo real: se um assento selecionado for ocupado por outra pessoa, ele sai da seleção.
  useEffect(() => {
    if (!ready) return;
    const { selected: kept, removed } = pruneSelection(selected, occupied);
    if (removed.length === 0) return;
    if (unknownOutcome.current && removed.length === selected.length) {
      // Depois de uma tentativa sem resposta, assentos que viram "ocupados" podem ser da própria reserva. Não os remova:
      // confirmar de novo (mesma chave) verifica no servidor e devolve o comprovante, sem duplicar.
      setNotice('Os assentos já constam como ocupados, possivelmente pela sua tentativa anterior. Toque em Confirmar reserva para verificar e receber o comprovante.');
      return;
    }
    setSelected(kept);
    setStep('select');
    setNotice(
      removed.length === 1
        ? `O assento ${removed[0]} acabou de ser reservado por outra pessoa e saiu da sua seleção.`
        : `Os assentos ${removed.join(', ')} acabaram de ser reservados por outra pessoa e saíram da sua seleção.`,
    );
  }, [occupied, ready, selected]);

  const validSeats = useMemo(() => new Set(data?.bus.seatNumbers ?? []), [data]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  function onToggle(seat: number) {
    const result = toggleSeat(selected, seat, occupied, validSeats);
    setNotice(result.rejected ? rejectMessage[result.rejected] : null);
    setSelected(result.selected);
  }

  async function confirm(value: { name: string; phone: string }) {
    if (!data || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setServerError(null);
    try {
      const request = { tripId: data.trip.id, seats: selected, passengerName: value.name, phone: value.phone };
      const signature = reservationSignature(request);
      if (attempt.current?.signature !== signature) {
        attempt.current = { signature, id: newReservationId(db) };
        unknownOutcome.current = false;
      }
      const receipt = await createReservation(db, { ...request, reservationId: attempt.current.id });
      attempt.current = null;
      navigate('/reserva/confirmada', { replace: true, state: { receipt, trip: serializeTrip(data.trip), bus: { label: data.bus.label, category: data.bus.category } } });
    } catch (e) {
      const err = e instanceof BookingError ? e : new BookingError('UNKNOWN', 'Não foi possível confirmar a reserva.');
      unknownOutcome.current = err.code === 'OUTCOME_UNKNOWN';
      setServerError(err.message);
      if (err.code === 'SEATS_UNAVAILABLE') {
        // O mapa em tempo real já refletirá o estado confirmado; voltamos à seleção.
        setSelected((s) => s.filter((n) => !err.seats.includes(n)));
        setStep('select');
        setNotice(err.message);
        setServerError(null);
      }
      if (err.code === 'TRIP_UNAVAILABLE') setLoadState('unavailable');
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  if (loadState === 'loading') return <p className="mx-auto max-w-6xl px-4 py-10 text-muted">Carregando viagem…</p>;
  if (loadState === 'error' || loadState === 'unavailable' || !data) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-brand-800">Viagem indisponível</h1>
        <p className="mt-2 text-muted">Esta viagem não existe ou não está mais aceitando reservas.</p>
        <Link to="/viagens" className="mt-6 inline-block font-semibold text-brand-700 underline">Ver outras viagens</Link>
      </div>
    );
  }

  const { trip, bus } = data;

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 lg:grid-cols-[1fr_22rem]">
      <section aria-labelledby="mapa-titulo">
        <Link to="/viagens" className="text-sm font-semibold text-brand-700 underline">← Voltar às viagens</Link>
        <h1 id="mapa-titulo" className="mt-2 text-3xl font-bold text-brand-800">{trip.origin} → {trip.destination}</h1>
        <p className="mt-1 text-muted">Toque nos assentos vagos para selecionar. Você pode escolher até {MAX_SEATS_PER_RESERVATION}.</p>

        <div className="mt-4 space-y-3" aria-live="polite">
          {notice && <Alert tone="info">{notice}</Alert>}
          {realtimeError && <Alert tone="error">{realtimeError}</Alert>}
        </div>

        <div className="mt-6">
          {ready ? (
            <SeatMap layout={bus.layout} occupied={occupied} selected={selectedSet} onToggle={step === 'select' ? onToggle : undefined} />
          ) : (
            <p className="text-muted">Carregando mapa de assentos…</p>
          )}
        </div>
      </section>

      <aside className="h-fit rounded-lg border border-line bg-surface p-5 lg:sticky lg:top-6" aria-labelledby="resumo-titulo">
        <h2 id="resumo-titulo" className="text-lg font-bold text-brand-800">
          {step === 'select' ? 'Sua seleção' : 'Confirmar reserva'}
        </h2>
        <p className="mt-1 text-sm text-muted" aria-live="polite">
          {selected.length === 0 ? 'Nenhum assento selecionado.' : `${selected.length} ${selected.length === 1 ? 'assento selecionado' : 'assentos selecionados'}.`}
        </p>

        <div className="mt-4 border-t border-line pt-4">
          <BookingSummary trip={trip} bus={bus} seats={selected} passengerName={step === 'details' ? passenger.name : undefined} phone={step === 'details' ? passenger.phone : undefined} />
        </div>

        <div className="mt-5">
          {step === 'select' ? (
            <Button className="w-full" disabled={selected.length === 0} onClick={() => { setNotice(null); setStep('details'); }}>
              {selected.length === 0 ? 'Selecione um assento' : `Continuar com ${selected.length} ${selected.length === 1 ? 'assento' : 'assentos'}`}
            </Button>
          ) : (
            <BookingForm
              submitting={submitting}
              serverError={serverError}
              disabled={selected.length === 0}
              onChange={(v) => setPassenger(v)}
              onSubmit={confirm}
              onBack={() => setStep('select')}
            />
          )}
        </div>
      </aside>
    </div>
  );
}

// O estado de navegação precisa ser serializável: datas viram strings ISO.
function serializeTrip(t: Trip) {
  return { ...t, departureAt: t.departureAt.toISOString(), arrivalAt: t.arrivalAt ? t.arrivalAt.toISOString() : null };
}
