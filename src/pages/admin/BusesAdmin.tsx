import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAdminUid } from '../../auth/AuthContext';
import { normalizeText } from '../../domain/format';
import { buildLayout, validateLayoutOptions } from '../../domain/layout';
import type { Bus } from '../../domain/types';
import { createBus, listAllBuses, setBusStatus } from '../../services/admin';
import { db } from '../../services/firebase';
import { SeatMap } from '../../components/seat-map/SeatMap';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { BusIcon, CheckIcon, PlusIcon, UsersIcon, XIcon } from '../../components/ui/Icons';
import { EmptyState } from '../../components/admin/EmptyState';
import { FilterTabs, type FilterOption } from '../../components/admin/FilterTabs';
import { MiniSeatMap } from '../../components/admin/MiniSeatMap';
import { PageHeader } from '../../components/admin/PageHeader';
import { Panel } from '../../components/admin/Panel';
import { PlateChip } from '../../components/admin/PlateChip';
import { SearchInput } from '../../components/admin/SearchInput';
import { LoadingRegion, Skeleton, StatCardsSkeleton } from '../../components/admin/Skeleton';
import { StatCard } from '../../components/admin/StatCard';
import { useTripUsage } from './useTripUsage';

const EMPTY = new Set<number>();

type Filter = 'all' | 'active' | 'inactive';
const filterOptions: FilterOption<Filter>[] = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Ativos' },
  { value: 'inactive', label: 'Inativos' },
];

export function BusesAdmin() {
  const uid = useAdminUid();
  const [buses, setBuses] = useState<Bus[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [form, setForm] = useState({ label: '', plate: '', category: 'Convencional', rows: '11', left: '2', right: '2', doorRow: '' });
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const usage = useTripUsage();

  const load = useCallback(async () => {
    try {
      const list = await listAllBuses(db);
      setBuses(list);
      // Sem nenhum ônibus, o cadastro já abre aberto (é o próximo passo natural).
      if (list.length === 0) setShowForm(true);
    } catch { setError('Não foi possível carregar os ônibus.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const options = useMemo(() => ({
    rows: Number(form.rows), left: Number(form.left), right: Number(form.right),
    doorRow: form.doorRow === '' ? null : Number(form.doorRow),
  }), [form.rows, form.left, form.right, form.doorRow]);
  const layoutErrors = useMemo(() => validateLayoutOptions(options), [options]);
  const preview = useMemo(() => (layoutErrors.length === 0 ? buildLayout(options) : null), [layoutErrors, options]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!preview) return;
    if (!form.label.trim() || !form.plate.trim()) return setError('Informe a identificação e a placa do veículo.');
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await createBus(db, uid, { label: form.label, plate: form.plate, category: form.category || 'Convencional', layout: preview });
      setSuccess(`Ônibus ${form.label.trim()} cadastrado.`);
      setForm((f) => ({ ...f, label: '', plate: '' }));
      await load();
    } catch {
      setError('Não foi possível salvar o ônibus.');
    } finally {
      setBusy(false);
    }
  }

  async function toggle(bus: Bus) {
    setError(null);
    setSuccess(null);
    try { await setBusStatus(db, uid, bus, bus.status === 'active' ? 'inactive' : 'active'); await load(); }
    catch { setError('Não foi possível alterar a situação do ônibus.'); }
  }

  const summary = useMemo(() => {
    const list = buses ?? [];
    const active = list.filter((b) => b.status === 'active');
    return { total: list.length, active: active.length, inactive: list.length - active.length, seats: active.reduce((s, b) => s + b.seatNumbers.length, 0) };
  }, [buses]);

  const visible = useMemo(() => {
    const q = normalizeText(search);
    return (buses ?? []).filter((b) => {
      if (filter !== 'all' && b.status !== filter) return false;
      return !q || normalizeText(`${b.label} ${b.plate} ${b.category}`).includes(q);
    });
  }, [buses, search, filter]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ônibus"
        description="Cada ônibus tem sua própria disposição de assentos, usada para montar o mapa da viagem."
        actions={
          <Button size="sm" variant={showForm ? 'secondary' : 'primary'} aria-expanded={showForm} aria-controls="novo-onibus" onClick={() => setShowForm((v) => !v)}>
            {showForm ? <><XIcon width={16} height={16} />Fechar cadastro</> : <><PlusIcon width={16} height={16} />Novo ônibus</>}
          </Button>
        }
      />

      <div aria-live="polite" className="space-y-3 empty:hidden">
        {error && <Alert tone="error">{error}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}
      </div>

      {showForm && (
        <Panel className="animate-page-in">
          <div id="novo-onibus" className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <form onSubmit={submit} className="grid h-fit gap-6" noValidate>
              <div>
                <h2 className="text-base font-bold text-ops-ink">Novo ônibus</h2>
                <p className="text-sm text-muted">Informe os dados do veículo e a disposição dos assentos; o mapa ao lado mostra como ficará.</p>
              </div>
              <fieldset className="grid gap-4 sm:grid-cols-2">
                <legend className="mb-3 text-sm font-bold text-ops-800">Dados do veículo</legend>
                <Field label="Identificação" value={form.label} onChange={(e) => set('label', e.target.value)} placeholder="Ônibus 12" />
                <Field label="Placa" value={form.plate} onChange={(e) => set('plate', e.target.value)} placeholder="ABC1D23" />
                <Field label="Categoria" value={form.category} onChange={(e) => set('category', e.target.value)} className="sm:col-span-2" />
              </fieldset>
              <fieldset className="grid gap-4 sm:grid-cols-2">
                <legend className="mb-3 text-sm font-bold text-ops-800">Disposição dos assentos</legend>
                <Field label="Fileiras" type="number" min={1} max={20} value={form.rows} onChange={(e) => set('rows', e.target.value)} />
                <Field label="Fileira da porta central (opcional)" type="number" min={2} value={form.doorRow} onChange={(e) => set('doorRow', e.target.value)} />
                <Field label="Assentos à esquerda" type="number" min={1} max={3} value={form.left} onChange={(e) => set('left', e.target.value)} />
                <Field label="Assentos à direita" type="number" min={0} max={3} value={form.right} onChange={(e) => set('right', e.target.value)} />
              </fieldset>
              {layoutErrors.length > 0 && <Alert tone="error">{layoutErrors.join(' ')}</Alert>}
              <Button type="submit" disabled={busy || !preview}>{busy ? 'Salvando…' : `Salvar ônibus${preview ? ` (${preview.seats.length} assentos)` : ''}`}</Button>
            </form>

            <div className="rounded-lg bg-ops-bg p-5">
              <h2 className="mb-3 text-base font-bold text-ops-ink">Pré-visualização</h2>
              {preview ? <SeatMap layout={preview} occupied={EMPTY} /> : <p className="text-muted">Ajuste os valores para ver o mapa.</p>}
            </div>
          </div>
        </Panel>
      )}

      {!buses && !error && (
        <LoadingRegion label="Carregando os ônibus…">
          <div className="space-y-6"><StatCardsSkeleton /><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-56" />)}</div></div>
        </LoadingRegion>
      )}

      {buses && buses.length === 0 && (
        <EmptyState icon={<BusIcon width={22} height={22} />} title="Nenhum ônibus cadastrado." description="Cadastre o primeiro ônibus para poder criar viagens com mapa de assentos."
          action={!showForm ? <Button size="sm" onClick={() => setShowForm(true)}><PlusIcon width={16} height={16} />Novo ônibus</Button> : undefined} />
      )}

      {buses && buses.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <StatCard compact index={0} tone="navy" label="Ônibus cadastrados" value={summary.total} icon={<BusIcon width={18} height={18} />} />
            <StatCard compact index={1} tone="green" label="Ativos" value={summary.active} icon={<CheckIcon width={18} height={18} />} />
            <StatCard compact index={2} tone="amber" label="Inativos" value={summary.inactive} icon={<XIcon width={18} height={18} />} />
            <StatCard compact index={3} tone="cyan" label="Capacidade ativa" value={summary.seats} hint="assentos nos ônibus ativos" icon={<UsersIcon width={18} height={18} />} />
          </div>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <SearchInput className="lg:w-80" label="Buscar ônibus por identificação, placa ou categoria" placeholder="Buscar ônibus" value={search} onChange={setSearch} />
            <FilterTabs label="Filtrar por situação" options={filterOptions} value={filter} onChange={setFilter} />
          </div>

          {visible.length === 0 ? (
            <EmptyState title="Nenhum ônibus encontrado." description="Nenhum ônibus corresponde à busca e ao filtro escolhidos."
              action={<Button variant="secondary" size="sm" onClick={() => { setSearch(''); setFilter('all'); }}>Limpar filtros</Button>} />
          ) : (
            <ul aria-label="Ônibus cadastrados" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {visible.map((b, i) => {
                const active = b.status === 'active';
                const upcoming = usage?.byBus.get(b.id) ?? 0;
                return (
                  <li key={b.id} className="animate-rise flex flex-col rounded-lg border border-line bg-surface p-5 shadow-card transition-shadow hover:shadow-pop" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                    <div className="flex items-start gap-3">
                      <span aria-hidden className={`flex size-11 shrink-0 items-center justify-center rounded-md text-white ${active ? 'bg-gradient-to-br from-ops-800 to-ops-cyan' : 'bg-ops-line-strong'}`}><BusIcon width={22} height={22} /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold text-ops-ink">{b.label}</p>
                        <p className="truncate text-sm text-muted">{b.category}</p>
                      </div>
                      <Badge dot tone={active ? 'success' : 'neutral'}>{active ? 'Ativo' : 'Inativo'}</Badge>
                    </div>

                    <div className="my-4 flex items-end justify-between gap-4">
                      <dl className="space-y-2 text-sm">
                        <div><dt className="text-muted">Placa</dt><dd className="mt-0.5"><PlateChip plate={b.plate} /></dd></div>
                        <div><dt className="text-muted">Capacidade</dt><dd className="font-semibold tabular-nums text-ops-ink">{b.seatNumbers.length} assentos</dd></div>
                      </dl>
                      <div className={active ? '' : 'opacity-50'}><MiniSeatMap layout={b.layout} /></div>
                    </div>

                    <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-4">
                      <p className="text-sm text-muted">
                        {!usage ? '' : upcoming > 0 ? <><span className="font-semibold tabular-nums text-ops-ink">{upcoming}</span> {upcoming === 1 ? 'viagem futura' : 'viagens futuras'}</> : active ? 'Disponível, sem viagens futuras' : 'Fora de operação'}
                      </p>
                      <Button variant="secondary" size="sm" onClick={() => void toggle(b)}>{active ? 'Desativar' : 'Ativar'}</Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
