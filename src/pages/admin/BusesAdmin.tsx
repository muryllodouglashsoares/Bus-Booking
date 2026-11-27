import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAdminUid } from '../../auth/AuthContext';
import { buildLayout, validateLayoutOptions } from '../../domain/layout';
import type { Bus } from '../../domain/types';
import { createBus, listAllBuses, setBusStatus } from '../../services/admin';
import { db } from '../../services/firebase';
import { SeatMap } from '../../components/seat-map/SeatMap';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';

const EMPTY = new Set<number>();

export function BusesAdmin() {
  const uid = useAdminUid();
  const [buses, setBuses] = useState<Bus[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ label: '', plate: '', category: 'Convencional', rows: '11', left: '2', right: '2', doorRow: '' });
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const load = useCallback(async () => {
    try { setBuses(await listAllBuses(db)); } catch { setError('Não foi possível carregar os ônibus.'); }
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
    try {
      await createBus(db, uid, { label: form.label, plate: form.plate, category: form.category || 'Convencional', layout: preview });
      setForm((f) => ({ ...f, label: '', plate: '' }));
      await load();
    } catch {
      setError('Não foi possível salvar o ônibus.');
    } finally {
      setBusy(false);
    }
  }

  async function toggle(bus: Bus) {
    try { await setBusStatus(db, uid, bus, bus.status === 'active' ? 'inactive' : 'active'); await load(); }
    catch { setError('Não foi possível alterar a situação do ônibus.'); }
  }

  return (
    <div>
      <h1 className="text-3xl font-bold text-brand-800">Ônibus</h1>
      <p className="mt-1 text-muted">Cada ônibus tem sua própria disposição de assentos, usada para montar o mapa da viagem.</p>
      {error && <div className="mt-4"><Alert tone="error">{error}</Alert></div>}

      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <form onSubmit={submit} className="grid h-fit gap-4 rounded-lg border border-line bg-surface p-5 sm:grid-cols-2" noValidate>
          <h2 className="text-lg font-bold text-brand-800 sm:col-span-2">Novo ônibus</h2>
          <Field label="Identificação" value={form.label} onChange={(e) => set('label', e.target.value)} placeholder="Ônibus 12" />
          <Field label="Placa" value={form.plate} onChange={(e) => set('plate', e.target.value)} placeholder="ABC1D23" />
          <Field label="Categoria" value={form.category} onChange={(e) => set('category', e.target.value)} className="sm:col-span-2" />
          <Field label="Fileiras" type="number" min={1} max={20} value={form.rows} onChange={(e) => set('rows', e.target.value)} />
          <Field label="Fileira da porta central (opcional)" type="number" min={2} value={form.doorRow} onChange={(e) => set('doorRow', e.target.value)} />
          <Field label="Assentos à esquerda" type="number" min={1} max={3} value={form.left} onChange={(e) => set('left', e.target.value)} />
          <Field label="Assentos à direita" type="number" min={0} max={3} value={form.right} onChange={(e) => set('right', e.target.value)} />
          {layoutErrors.length > 0 && <div className="sm:col-span-2"><Alert tone="error">{layoutErrors.join(' ')}</Alert></div>}
          <Button type="submit" disabled={busy || !preview} className="sm:col-span-2">{busy ? 'Salvando…' : `Salvar ônibus${preview ? ` (${preview.seats.length} assentos)` : ''}`}</Button>
        </form>

        <div>
          <h2 className="mb-3 text-lg font-bold text-brand-800">Pré-visualização</h2>
          {preview ? <SeatMap layout={preview} occupied={EMPTY} /> : <p className="text-muted">Ajuste os valores para ver o mapa.</p>}
        </div>
      </div>

      <h2 className="mt-10 text-xl font-bold text-brand-800">Ônibus cadastrados</h2>
      {!buses && !error && <p className="mt-2 text-muted">Carregando…</p>}
      {buses && buses.length === 0 && <p className="mt-2 text-muted">Nenhum ônibus cadastrado.</p>}
      {buses && buses.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
          {buses.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-semibold">{b.label} <span className="text-sm text-muted">· {b.plate} · {b.category}</span></p>
                <p className="text-sm text-muted">{b.seatNumbers.length} assentos</p>
              </div>
              <div className="flex items-center gap-3">
                <Badge tone={b.status === 'active' ? 'success' : 'neutral'}>{b.status === 'active' ? 'Ativo' : 'Inativo'}</Badge>
                <Button variant="secondary" onClick={() => void toggle(b)}>{b.status === 'active' ? 'Desativar' : 'Ativar'}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
