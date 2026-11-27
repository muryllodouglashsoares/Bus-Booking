import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Driver } from '../../domain/types';
import { createDriver, listDrivers, setDriverActive } from '../../services/admin';
import { db } from '../../services/firebase';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';

export function DriversAdmin() {
  const [drivers, setDrivers] = useState<Driver[] | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setDrivers(await listDrivers(db)); } catch { setError('Não foi possível carregar os motoristas.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Informe o nome do motorista.');
    setBusy(true);
    setError(null);
    try { await createDriver(db, name); setName(''); await load(); }
    catch { setError('Não foi possível salvar o motorista.'); }
    finally { setBusy(false); }
  }

  async function toggle(d: Driver) {
    try { await setDriverActive(db, d.id, !d.active); await load(); }
    catch { setError('Não foi possível alterar o motorista.'); }
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-bold text-brand-800">Motoristas</h1>
      <form onSubmit={submit} className="mt-6 flex flex-wrap items-end gap-3" noValidate>
        <div className="min-w-60 flex-1"><Field label="Nome do motorista" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} /></div>
        <Button type="submit" disabled={busy}>Adicionar</Button>
      </form>
      {error && <div className="mt-4"><Alert tone="error">{error}</Alert></div>}
      {!drivers && !error && <p className="mt-6 text-muted">Carregando…</p>}
      {drivers && drivers.length === 0 && <p className="mt-6 text-muted">Nenhum motorista cadastrado.</p>}
      {drivers && drivers.length > 0 && (
        <ul className="mt-6 divide-y divide-line rounded-lg border border-line bg-surface">
          {drivers.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="font-semibold">{d.name}</span>
              <div className="flex items-center gap-3">
                <Badge tone={d.active ? 'success' : 'neutral'}>{d.active ? 'Ativo' : 'Inativo'}</Badge>
                <Button variant="secondary" onClick={() => void toggle(d)}>{d.active ? 'Desativar' : 'Ativar'}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
