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
import { BusIcon, UsersIcon } from '../../components/ui/Icons';
import { PageHeader } from '../../components/admin/PageHeader';
import { Panel } from '../../components/admin/Panel';
import { PlateChip } from '../../components/admin/PlateChip';
import { LoadingRegion, Skeleton } from '../../components/admin/Skeleton';
import { Toggle } from '../../components/admin/Toggle';

type FieldErrors = Partial<Record<'busId' | 'driverId' | 'origin' | 'destination' | 'departureAt' | 'arrivalAt', string>>;

export function TripEditor() {
  const { tripId } = useParams();
  const editing = Boolean(tripId);
  const uid = useAdminUid();
  const navigate = useNavigate();

  const [buses, setBuses] = useState<Bus[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    busId: '', driverId: '', origin: '', destination: '', departureAt: '', arrivalAt: '',
    acceptingReservations: true, status: 'scheduled' as TripStatus,
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    // O aviso do campo some assim que a pessoa volta a editá-lo.
    const errorKey = key as keyof FieldErrors;
    if (fieldErrors[errorKey]) setFieldErrors((e) => { const next = { ...e }; delete next[errorKey]; return next; });
  };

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

    // Mesmas regras de antes, agora apontando cada problema para o seu campo.
    const problems: FieldErrors = {};
    if (!form.busId) problems.busId = 'Selecione o ônibus.';
    if (!form.driverId) problems.driverId = 'Selecione o motorista.';
    if (form.origin.trim().length < 2) problems.origin = 'Informe a origem.';
    if (form.destination.trim().length < 2) problems.destination = 'Informe o destino.';
    if (!departureAt) problems.departureAt = 'Informe a data e o horário de partida.';
    else if (arrivalAt && arrivalAt <= departureAt) problems.arrivalAt = 'A chegada prevista deve ser depois da partida.';
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) {
      setError('Corrija os campos destacados para salvar a viagem.');
      return;
    }
    if (!departureAt) return;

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

  const header = (
    <PageHeader
      title={editing ? 'Editar viagem' : 'Nova viagem'}
      description={editing ? 'Altere rota, horários, ônibus, motorista e a situação da viagem.' : 'Defina a rota, os horários e quem faz a viagem.'}
      back={{ to: '/admin/viagens', label: 'Viagens' }}
    />
  );

  if (loading) {
    return <>{header}<LoadingRegion label="Carregando os dados…"><div className="grid gap-6 lg:grid-cols-[1fr_20rem]"><Skeleton className="h-96" /><Skeleton className="h-48" /></div></LoadingRegion></>;
  }

  const activeBuses = buses.filter((b) => b.status === 'active' || b.id === form.busId);
  const activeDrivers = drivers.filter((d) => d.active || d.id === form.driverId);
  const selectedBus = buses.find((b) => b.id === form.busId);
  const selectedDriver = drivers.find((d) => d.id === form.driverId);

  return (
    <>
      {header}
      <div className="space-y-6">
        {(buses.length === 0 || drivers.length === 0) && !editing && (
          <Alert tone="info">Cadastre ao menos um ônibus e um motorista antes de criar a viagem.</Alert>
        )}
        <form onSubmit={submit} noValidate className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-6">
            <Panel title="Rota" description="De onde a viagem sai e para onde vai.">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Origem" value={form.origin} onChange={(e) => set('origin', e.target.value)} maxLength={80} error={fieldErrors.origin} />
                <Field label="Destino" value={form.destination} onChange={(e) => set('destination', e.target.value)} maxLength={80} error={fieldErrors.destination} />
              </div>
            </Panel>

            <Panel title="Horários">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Partida" type="datetime-local" value={form.departureAt} onChange={(e) => set('departureAt', e.target.value)} error={fieldErrors.departureAt} />
                <Field label="Chegada prevista (opcional)" type="datetime-local" value={form.arrivalAt} onChange={(e) => set('arrivalAt', e.target.value)} error={fieldErrors.arrivalAt}
                  hint="Com a chegada prevista, a viagem aparece como em andamento depois da partida." />
              </div>
            </Panel>

            <Panel title="Operação" description="Veículo, motorista e regras de reserva.">
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField label="Ônibus" value={form.busId} onChange={(e) => set('busId', e.target.value)} error={fieldErrors.busId}>
                  <option value="">Selecione…</option>
                  {activeBuses.map((b) => <option key={b.id} value={b.id}>{b.label} ({b.plate}) · {b.seatNumbers.length} assentos</option>)}
                </SelectField>
                <SelectField label="Motorista" value={form.driverId} onChange={(e) => set('driverId', e.target.value)} error={fieldErrors.driverId}>
                  <option value="">Selecione…</option>
                  {activeDrivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </SelectField>
                <SelectField label="Situação" value={form.status} onChange={(e) => set('status', e.target.value as TripStatus)}>
                  <option value="scheduled">Agendada</option>
                  <option value="completed">Concluída</option>
                  <option value="cancelled">Cancelada</option>
                </SelectField>
                <div className="sm:col-span-2">
                  <Toggle label="Aceitar novas reservas" description="Desligue para fechar as reservas sem cancelar a viagem."
                    checked={form.acceptingReservations} onChange={(e) => set('acceptingReservations', e.target.checked)} />
                </div>
              </div>
            </Panel>
          </div>

          <div className="space-y-6 lg:sticky lg:top-28">
            <Panel title="Resumo">
              <dl className="space-y-4 text-sm">
                <div className="flex items-start gap-3">
                  <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-md bg-brand-50 text-ops-800"><BusIcon width={18} height={18} /></span>
                  <div className="min-w-0"><dt className="text-muted">Ônibus</dt>
                    <dd>{selectedBus ? <><span className="font-semibold text-ops-ink">{selectedBus.label}</span><span className="mt-1 flex flex-wrap items-center gap-2"><PlateChip plate={selectedBus.plate} /><span className="tabular-nums text-muted">{selectedBus.seatNumbers.length} assentos</span></span></> : <span className="text-muted">Não selecionado</span>}</dd></div>
                </div>
                <div className="flex items-start gap-3">
                  <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-md bg-brand-50 text-ops-800"><UsersIcon width={18} height={18} /></span>
                  <div className="min-w-0"><dt className="text-muted">Motorista</dt><dd className={selectedDriver ? 'font-semibold text-ops-ink' : 'text-muted'}>{selectedDriver?.name ?? 'Não selecionado'}</dd></div>
                </div>
              </dl>
            </Panel>

            <div aria-live="polite" className="space-y-3 empty:hidden">{error && <Alert tone="error">{error}</Alert>}</div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <Button type="submit" disabled={busy} className="sm:flex-1 lg:flex-none">{busy ? 'Salvando…' : 'Salvar viagem'}</Button>
              <Button variant="secondary" onClick={() => navigate('/admin/viagens')} disabled={busy} className="sm:flex-1 lg:flex-none">Voltar</Button>
            </div>
          </div>
        </form>
      </div>
    </>
  );
}
