import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAdminUid } from '../../auth/AuthContext';
import { formatDateTime } from '../../domain/format';
import type { Trip } from '../../domain/types';
import { cancelTrip, listTripsAdmin } from '../../services/admin';
import { db } from '../../services/firebase';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { LinkButton } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { situationLabel, situationTone, tripSituation } from './tripStatus';

export function TripsAdmin() {
  const uid = useAdminUid();
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toCancel, setToCancel] = useState<Trip | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setTrips(await listTripsAdmin(db));
    } catch {
      setError('Não foi possível carregar as viagens.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function confirmCancel() {
    if (!toCancel) return;
    setBusy(true);
    try {
      await cancelTrip(db, uid, toCancel);
      setToCancel(null);
      await load();
    } catch {
      setError('Não foi possível cancelar a viagem.');
      setToCancel(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-brand-800">Viagens</h1>
        <LinkButton to="/admin/viagens/nova">Nova viagem</LinkButton>
      </div>
      {error && <div className="mt-4"><Alert tone="error">{error}</Alert></div>}
      {!trips && !error && <p className="mt-6 text-muted">Carregando…</p>}
      {trips && trips.length === 0 && <p className="mt-6 text-muted">Nenhuma viagem cadastrada.</p>}
      {trips && trips.length > 0 && (
        <ul className="mt-6 divide-y divide-line rounded-lg border border-line bg-surface">
          {trips.map((t) => {
            const s = tripSituation(t);
            return (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
                <div>
                  <p className="font-semibold">{t.origin} → {t.destination}</p>
                  <p className="text-sm text-muted">{formatDateTime(t.departureAt)}</p>
                  <div className="mt-1"><Badge tone={situationTone[s]}>{situationLabel[s]}</Badge></div>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-sm font-semibold">
                  <Link className="text-brand-700 underline" to={`/admin/viagens/${t.id}/reservas`}>Mapa e reservas</Link>
                  <Link className="text-brand-700 underline" to={`/admin/viagens/${t.id}/editar`}>Editar</Link>
                  {t.status === 'scheduled' && (
                    <button type="button" className="text-danger underline" onClick={() => setToCancel(t)}>Cancelar viagem</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog open={toCancel !== null} title="Cancelar viagem?" confirmLabel="Cancelar viagem" busy={busy}
        onConfirm={() => void confirmCancel()} onCancel={() => setToCancel(null)}>
        {toCancel && <p>A viagem {toCancel.origin} → {toCancel.destination} deixará de aceitar reservas e sairá da consulta pública. As reservas existentes continuam registradas.</p>}
      </ConfirmDialog>
    </div>
  );
}
