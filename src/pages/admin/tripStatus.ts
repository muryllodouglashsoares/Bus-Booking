import type { Trip } from '../../domain/types';

export type TripSituation = 'open' | 'closed-reservations' | 'ended' | 'cancelled';

/** Situação exibida no painel. "Encerrada" é derivada da data de partida (não há tarefa agendada no plano gratuito). */
export function tripSituation(trip: Trip, now: Date = new Date()): TripSituation {
  if (trip.status === 'cancelled') return 'cancelled';
  if (trip.status === 'completed' || trip.departureAt.getTime() <= now.getTime()) return 'ended';
  return trip.acceptingReservations ? 'open' : 'closed-reservations';
}

export const situationLabel: Record<TripSituation, string> = {
  open: 'Aberta para reservas',
  'closed-reservations': 'Reservas fechadas',
  ended: 'Encerrada',
  cancelled: 'Cancelada',
};

export const situationTone = { open: 'success', 'closed-reservations': 'warning', ended: 'neutral', cancelled: 'danger' } as const;
