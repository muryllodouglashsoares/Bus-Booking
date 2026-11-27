import { collection, getCountFromServer, onSnapshot, type Firestore, type Unsubscribe } from 'firebase/firestore';

const seatsCol = (db: Firestore, tripId: string) => collection(db, 'trips', tripId, 'occupiedSeats');

/**
 * Escuta em tempo real os assentos ocupados de UMA viagem.
 * A disponibilidade é por viagem e assento: cada documento (ID = número do assento) representa
 * uma reserva ativa. Reservas canceladas não deixam rastro aqui, então o mapa nunca mostra "cancelado".
 */
export function subscribeOccupiedSeats(
  db: Firestore,
  tripId: string,
  onData: (seatNumbers: number[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    seatsCol(db, tripId),
    (snap) => onData(snap.docs.map((d) => Number(d.id)).sort((a, b) => a - b)),
    onError,
  );
}

export async function countOccupiedSeats(db: Firestore, tripId: string): Promise<number> {
  const snap = await getCountFromServer(seatsCol(db, tripId));
  return snap.data().count;
}
