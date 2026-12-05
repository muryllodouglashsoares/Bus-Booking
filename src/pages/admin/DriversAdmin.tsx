import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { normalizeText } from '../../domain/format';
import type { Driver } from '../../domain/types';
import { createDriver, listDrivers, setDriverActive } from '../../services/admin';
import { db } from '../../services/firebase';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { CheckIcon, PlusIcon, UsersIcon, XIcon } from '../../components/ui/Icons';
import { DataTable, TBody, Td, Th, THead, Tr } from '../../components/admin/DataTable';
import { EmptyState } from '../../components/admin/EmptyState';
import { FilterTabs, type FilterOption } from '../../components/admin/FilterTabs';
import { InitialsAvatar } from '../../components/admin/InitialsAvatar';
import { PageHeader } from '../../components/admin/PageHeader';
import { Panel } from '../../components/admin/Panel';
import { SearchInput } from '../../components/admin/SearchInput';
import { LoadingRegion, RowsSkeleton, StatCardsSkeleton } from '../../components/admin/Skeleton';
import { StatCard } from '../../components/admin/StatCard';
import { useTripUsage } from './useTripUsage';

type Filter = 'all' | 'active' | 'inactive';
const filterOptions: FilterOption<Filter>[] = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Ativos' },
  { value: 'inactive', label: 'Inativos' },
];

export function DriversAdmin() {
  const [drivers, setDrivers] = useState<Driver[] | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const usage = useTripUsage();

  const load = useCallback(async () => {
    try { setDrivers(await listDrivers(db)); } catch { setError('Não foi possível carregar os motoristas.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSuccess(null);
    if (name.trim().length < 2) return setError('Informe o nome do motorista.');
    setBusy(true);
    setError(null);
    try { await createDriver(db, name); setSuccess(`Motorista ${name.trim()} adicionado.`); setName(''); await load(); }
    catch { setError('Não foi possível salvar o motorista.'); }
    finally { setBusy(false); }
  }

  async function toggle(d: Driver) {
    setError(null);
    setSuccess(null);
    try { await setDriverActive(db, d.id, !d.active); await load(); }
    catch { setError('Não foi possível alterar o motorista.'); }
  }

  const summary = useMemo(() => {
    const list = drivers ?? [];
    const active = list.filter((d) => d.active).length;
    return { total: list.length, active, inactive: list.length - active };
  }, [drivers]);

  const visible = useMemo(() => {
    const q = normalizeText(search);
    return (drivers ?? []).filter((d) => {
      if (filter === 'active' && !d.active) return false;
      if (filter === 'inactive' && d.active) return false;
      return !q || normalizeText(d.name).includes(q);
    });
  }, [drivers, search, filter]);

  return (
    <div className="space-y-6">
      <PageHeader title="Motoristas" description="Cadastre os motoristas e ative ou desative quem pode ser escalado nas viagens." />

      <Panel title="Adicionar motorista" description="Informe o nome completo como deve aparecer na escala.">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3" noValidate>
          <div className="min-w-60 flex-1"><Field label="Nome do motorista" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} /></div>
          <Button type="submit" disabled={busy}><PlusIcon width={18} height={18} />Adicionar</Button>
        </form>
      </Panel>

      <div aria-live="polite" className="space-y-3 empty:hidden">
        {error && <Alert tone="error">{error}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}
      </div>

      {!drivers && !error && (
        <LoadingRegion label="Carregando os motoristas…"><div className="space-y-6"><StatCardsSkeleton count={3} /><RowsSkeleton /></div></LoadingRegion>
      )}

      {drivers && drivers.length === 0 && (
        <EmptyState icon={<UsersIcon width={22} height={22} />} title="Nenhum motorista cadastrado." description="Adicione o primeiro motorista acima para poder escalá-lo em uma viagem." />
      )}

      {drivers && drivers.length > 0 && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard compact index={0} tone="navy" label="Motoristas cadastrados" value={summary.total} icon={<UsersIcon width={18} height={18} />} />
            <StatCard compact index={1} tone="green" label="Ativos" value={summary.active} icon={<CheckIcon width={18} height={18} />} />
            <StatCard compact index={2} tone="amber" label="Inativos" value={summary.inactive} icon={<XIcon width={18} height={18} />} />
          </div>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <SearchInput className="lg:w-80" label="Buscar motorista pelo nome" placeholder="Buscar pelo nome" value={search} onChange={setSearch} />
            <FilterTabs label="Filtrar por situação" options={filterOptions} value={filter} onChange={setFilter} />
          </div>

          {visible.length === 0 ? (
            <EmptyState title="Nenhum motorista encontrado." description="Nenhum motorista corresponde à busca e ao filtro escolhidos."
              action={<Button variant="secondary" size="sm" onClick={() => { setSearch(''); setFilter('all'); }}>Limpar filtros</Button>} />
          ) : (
            <DataTable label="Motoristas cadastrados">
              <THead><Th>Motorista</Th><Th>Situação</Th><Th>Escala</Th><Th align="right" srOnly>Ações</Th></THead>
              <TBody>
                {visible.map((d) => {
                  const upcoming = usage?.byDriver.get(d.id) ?? 0;
                  return (
                    <Tr key={d.id} muted={!d.active}>
                      <Td>
                        <div className="flex items-center gap-3">
                          <InitialsAvatar name={d.name} inactive={!d.active} />
                          <span className="font-semibold text-ops-ink">{d.name}</span>
                        </div>
                      </Td>
                      <Td label="Situação"><Badge dot tone={d.active ? 'success' : 'neutral'}>{d.active ? 'Ativo' : 'Inativo'}</Badge></Td>
                      <Td label="Escala">
                        {!usage ? <span className="text-muted">—</span> : upcoming > 0
                          ? <span><span className="font-semibold tabular-nums text-ops-ink">{upcoming}</span> <span className="text-muted">{upcoming === 1 ? 'viagem futura' : 'viagens futuras'}</span></span>
                          : <span className="text-muted">Sem viagens futuras</span>}
                      </Td>
                      <Td align="right"><Button variant="secondary" size="sm" onClick={() => void toggle(d)}>{d.active ? 'Desativar' : 'Ativar'}</Button></Td>
                    </Tr>
                  );
                })}
              </TBody>
            </DataTable>
          )}
        </>
      )}
    </div>
  );
}
