import type { Trip } from '../../domain/types';

export type TripSituation = 'open' | 'closed-reservations' | 'in-progress' | 'ended' | 'cancelled';

/**
 * Situação exibida no painel. A data de partida define o que já passou (não há tarefa agendada no plano gratuito):
 * depois da partida a viagem está "Em andamento" enquanto a chegada prevista não passou; sem chegada prevista, é "Encerrada".
 */
export function tripSituation(trip: Trip, now: Date = new Date()): TripSituation {
  if (trip.status === 'cancelled') return 'cancelled';
  if (trip.status === 'completed') return 'ended';
  if (trip.departureAt.getTime() <= now.getTime()) {
    return trip.arrivalAt && trip.arrivalAt.getTime() > now.getTime() ? 'in-progress' : 'ended';
  }
  return trip.acceptingReservations ? 'open' : 'closed-reservations';
}

export const situationLabel: Record<TripSituation, string> = {
  open: 'Aberta para reservas',
  'closed-reservations': 'Reservas fechadas',
  'in-progress': 'Em andamento',
  ended: 'Encerrada',
  cancelled: 'Cancelada',
};

export const situationTone = { open: 'success', 'closed-reservations': 'warning', 'in-progress': 'info', ended: 'neutral', cancelled: 'danger' } as const;

/** Cor de cada situação nos gráficos (a legenda sempre repete o nome, a cor nunca é o único sinal). */
export const situationColor: Record<TripSituation, string> = {
  open: '#1f7a5a',
  'closed-reservations': '#d18f00',
  'in-progress': '#1f5fbf',
  ended: '#8d9bb0',
  cancelled: '#b3261e',
};

export const situationOrder: TripSituation[] = ['open', 'closed-reservations', 'in-progress', 'ended', 'cancelled'];

/** Viagens que ainda vão partir (abertas ou com reservas fechadas). */
export const isUpcoming = (s: TripSituation) => s === 'open' || s === 'closed-reservations';
