import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAdminUid } from '../../auth/AuthContext';
import { parseDateTimeInput, toDateTimeInput } from '../../domain/format';
import type { Bus, Driver, TripStatus } from '../../domain/types';
import { createTrip, getTripAdmin, listAllBuses, listDrivers, updateTrip } from '../../services/admin';
import { db } from '../../services/firebase';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Field, SelectField } from '../../components/ui/Field';

export function TripEditor() {
  const { tripId } = useParams();
  const editing = Boolean(tripId);
  const uid = useAdminUid();
  const navigate = useNavigate();

  const [buses, setBuses] = useState<Bus[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    busId: '', driverId: '', origin: '', destination: '', departureAt: '', arrivalAt: '',
    acceptingReservations: true, status: 'scheduled' as TripStatus,
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [b, d, trip] = await Promise.all([listAllBuses(db), listDrivers(db), tripId ? getTripAdmin(db, tripId) : Promise.resolve(null)]);
        if (!alive) return;
        setBuses(b);
        setDrivers(d);
        if (trip) {
          setForm({
            busId: trip.busId, driverId: trip.driverId, origin: trip.origin, destination: trip.destination,
            departureAt: toDateTimeInput(trip.departureAt), arrivalAt: trip.arrivalAt ? toDateTimeInput(trip.arrivalAt) : '',
            acceptingReservations: trip.acceptingReservations, status: trip.status,
          });
        } else if (tripId) {
          setError('Viagem não encontrada.');
        }
      } catch {
        if (alive) setError('Não foi possível carregar os dados.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [tripId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const departureAt = parseDateTimeInput(form.departureAt);
    const arrivalAt = form.arrivalAt ? parseDateTimeInput(form.arrivalAt) : null;
    if (!form.busId || !form.driverId) return setError('Selecione o ônibus e o motorista.');
    if (form.origin.trim().length < 2 || form.destination.trim().length < 2) return setError('Informe origem e destino.');
    if (!departureAt) return setError('Informe a data e o horário de partida.');
    if (arrivalAt && arrivalAt <= departureAt) return setError('A chegada prevista deve ser depois da partida.');

    setBusy(true);
    try {
      const input = {
        busId: form.busId, driverId: form.driverId, origin: form.origin, destination: form.destination,
        departureAt, arrivalAt, acceptingReservations: form.acceptingReservations, status: form.status,
      };
      if (tripId) await updateTrip(db, uid, tripId, input);
      else await createTrip(db, uid, input);
      navigate('/admin/viagens');
    } catch {
      setError('Não foi possível salvar a viagem. Verifique os dados e tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="text-muted">Carregando…</p>;
  const activeBuses = buses.filter((b) => b.status === 'active' || b.id === form.busId);
  const activeDrivers = drivers.filter((d) => d.active || d.id === form.driverId);

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-bold text-brand-800">{editing ? 'Editar viagem' : 'Nova viagem'}</h1>
      {(buses.length === 0 || drivers.length === 0) && !editing && (
        <div className="mt-4"><Alert tone="info">Cadastre ao menos um ônibus e um motorista antes de criar a viagem.</Alert></div>
      )}
      <form onSubmit={submit} className="mt-6 grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Origem" value={form.origin} onChange={(e) => set('origin', e.target.value)} maxLength={80} />
        <Field label="Destino" value={form.destination} onChange={(e) => set('destination', e.target.value)} maxLength={80} />
        <Field label="Partida" type="datetime-local" value={form.departureAt} onChange={(e) => set('departureAt', e.target.value)} />
        <Field label="Chegada prevista (opcional)" type="datetime-local" value={form.arrivalAt} onChange={(e) => set('arrivalAt', e.target.value)} />
        <SelectField label="Ônibus" value={form.busId} onChange={(e) => set('busId', e.target.value)}>
          <option value="">Selecione…</option>
          {activeBuses.map((b) => <option key={b.id} value={b.id}>{b.label} ({b.plate}) · {b.seatNumbers.length} assentos</option>)}
        </SelectField>
        <SelectField label="Motorista" value={form.driverId} onChange={(e) => set('driverId', e.target.value)}>
          <option value="">Selecione…</option>
          {activeDrivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </SelectField>
        <SelectField label="Situação" value={form.status} onChange={(e) => set('status', e.target.value as TripStatus)}>
          <option value="scheduled">Agendada</option>
          <option value="completed">Concluída</option>
          <option value="cancelled">Cancelada</option>
        </SelectField>
        <label className="flex min-h-11 items-center gap-3 self-end text-sm font-semibold">
          <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={form.acceptingReservations} onChange={(e) => set('acceptingReservations', e.target.checked)} />
          Aceitar novas reservas
        </label>
        {error && <div className="sm:col-span-2"><Alert tone="error">{error}</Alert></div>}
        <div className="flex gap-3 sm:col-span-2">
          <Button type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Salvar viagem'}</Button>
          <Button variant="secondary" onClick={() => navigate('/admin/viagens')} disabled={busy}>Voltar</Button>
        </div>
      </form>
    </div>
  );
}
