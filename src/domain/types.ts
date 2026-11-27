// Tipos de domínio. Usam Date (não Timestamp) para manter a lógica independente do Firebase.

export type BusStatus = 'active' | 'inactive';

export interface LayoutSeat {
  number: number;
  /** Fileira, a partir de 1 (a fileira 0 é a cabine/frente). */
  row: number;
  /** Coluna, a partir de 1 (esquerda para a direita, olhando para a frente do ônibus). */
  col: number;
}

export type StructureKind = 'driver' | 'door' | 'stairs';

export interface LayoutStructure {
  kind: StructureKind;
  row: number;
  col: number;
}

export interface BusLayout {
  rows: number;
  columns: number;
  /** O corredor fica entre esta coluna e a seguinte. */
  aisleAfterColumn: number;
  seats: LayoutSeat[];
  structure: LayoutStructure[];
}

export interface Bus {
  id: string;
  plate: string;
  label: string;
  category: string;
  status: BusStatus;
  /** Projeção de layout.seats usada pelas regras de segurança do Firestore. */
  seatNumbers: number[];
  layout: BusLayout;
}

export interface Driver {
  id: string;
  name: string;
  active: boolean;
}

export type TripStatus = 'scheduled' | 'cancelled' | 'completed';

export interface Trip {
  id: string;
  busId: string;
  driverId: string;
  origin: string;
  destination: string;
  departureAt: Date;
  arrivalAt: Date | null;
  status: TripStatus;
  acceptingReservations: boolean;
}

/** `confirmed` bloqueia assentos; `cancelled` é apenas histórico. Estados de pagamento poderão ser adicionados no futuro. */
export type ReservationStatus = 'confirmed' | 'cancelled';

export interface Reservation {
  id: string;
  code: string;
  tripId: string;
  seats: number[];
  passengerName: string;
  phone: string;
  status: ReservationStatus;
  createdAt: Date | null;
  cancelledAt: Date | null;
  cancelledBy: string | null;
}

export interface TripListing {
  trip: Trip;
  bus: Bus;
  total: number;
  available: number;
}
