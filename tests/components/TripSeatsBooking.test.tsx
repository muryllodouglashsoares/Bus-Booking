/**
 * Comportamento da tela de reserva diante de falhas: nenhuma confirmação falsa, seleção preservada,
 * nova tentativa com a mesma chave de idempotência e proteção contra duplo clique.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingError } from '../../src/domain/errors';
import { buildLayout, seatNumbersOf } from '../../src/domain/layout';

const layout = buildLayout({ rows: 2, left: 2, right: 2 });
const h = vi.hoisted(() => ({
  occupied: new Set<number>(),
  createReservation: vi.fn(),
  ids: 0,
}));

vi.mock('../../src/services/firebase', () => ({ auth: {}, db: {} }));
vi.mock('../../src/hooks/useOccupiedSeats', () => ({
  useOccupiedSeats: () => ({ occupied: h.occupied, ready: true, error: null }),
}));
vi.mock('../../src/services/trips', () => ({
  getOpenTrip: async () => ({
    id: 'trip-1', busId: 'bus-1', driverId: 'd1', origin: 'Itaporanga', destination: 'João Pessoa',
    departureAt: new Date(Date.now() + 86_400_000), arrivalAt: null, status: 'scheduled', acceptingReservations: true,
  }),
  getBus: async () => ({
    id: 'bus-1', plate: 'ABC1D23', label: 'Ônibus 1', category: 'Convencional', status: 'active',
    seatNumbers: seatNumbersOf(layout), layout,
  }),
}));
vi.mock('../../src/services/bookings', () => ({
  createReservation: (...args: unknown[]) => h.createReservation(...args),
  newReservationId: () => `chave${++h.ids}`,
}));

const { TripSeats } = await import('../../src/pages/public/TripSeats');

function renderPage() {
  // Elemento novo a cada chamada: re-renderizar a mesma referência não reexecuta o componente.
  const ui = () => (
    <MemoryRouter initialEntries={['/viagens/trip-1']}>
      <Routes>
        <Route path="viagens/:tripId" element={<TripSeats />} />
        <Route path="reserva/confirmada" element={<p>TELA DE CONFIRMAÇÃO</p>} />
      </Routes>
    </MemoryRouter>
  );
  const view = render(ui());
  return { ...view, again: () => view.rerender(ui()) };
}

const receipt = { id: 'chave1', code: 'RSV-CHAVE1', tripId: 'trip-1', seats: [1], passengerName: 'Maria Silva', phone: '+5583999998888' };

async function fillAndSubmit(seats: number[] = [1]) {
  const page = renderPage();
  const user = userEvent.setup();
  await screen.findByRole('button', { name: /assento 1, vago/i });
  for (const s of seats) await user.click(screen.getByRole('button', { name: new RegExp(`assento ${s}, vago`, 'i') }));
  await user.click(screen.getByRole('button', { name: /continuar com/i }));
  await user.type(screen.getByLabelText(/nome completo/i), 'Maria Silva');
  await user.type(screen.getByLabelText(/telefone/i), '(83) 99999-8888');
  return Object.assign(user, { rerenderPage: page.again });
}
const confirmButton = () => screen.getByRole('button', { name: /confirmar reserva|confirmando/i });

beforeEach(() => {
  h.occupied = new Set();
  h.ids = 0;
  h.createReservation.mockReset();
});

describe('reserva: falhas e recuperação na interface', () => {
  it('falha de conexão: mostra mensagem clara, não mostra confirmação e mantém seleção e dados', async () => {
    h.createReservation.mockRejectedValueOnce(new BookingError('NETWORK', 'Sem conexão com o servidor. Nada foi reservado.'));
    const user = await fillAndSubmit();
    await user.click(confirmButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(/sem conexão/i);
    expect(screen.queryByText('TELA DE CONFIRMAÇÃO')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/nome completo/i)).toHaveValue('Maria Silva');
    expect(screen.getByText(/1 assento selecionado/i)).toBeInTheDocument();
    expect(confirmButton()).toBeEnabled();
  });

  it('nova tentativa idêntica reutiliza a MESMA chave de idempotência e, ao dar certo, vai à confirmação', async () => {
    h.createReservation
      .mockRejectedValueOnce(new BookingError('OUTCOME_UNKNOWN', 'Não conseguimos confirmar se sua reserva foi registrada.'))
      .mockResolvedValueOnce(receipt);
    const user = await fillAndSubmit();

    await user.click(confirmButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(/não conseguimos confirmar/i);
    expect(screen.queryByText('TELA DE CONFIRMAÇÃO')).not.toBeInTheDocument();

    await user.click(confirmButton());
    expect(await screen.findByText('TELA DE CONFIRMAÇÃO')).toBeInTheDocument();

    expect(h.createReservation).toHaveBeenCalledTimes(2);
    const keys = h.createReservation.mock.calls.map((c) => (c[1] as { reservationId: string }).reservationId);
    expect(keys).toEqual(['chave1', 'chave1']);
  });

  it('se os dados mudam depois da falha, a nova tentativa usa OUTRA chave', async () => {
    h.createReservation.mockRejectedValueOnce(new BookingError('OUTCOME_UNKNOWN', 'Incerto.')).mockResolvedValueOnce(receipt);
    const user = await fillAndSubmit();
    await user.click(confirmButton());
    await screen.findByRole('alert');

    await user.type(screen.getByLabelText(/nome completo/i), ' Junior');
    await user.click(confirmButton());
    await screen.findByText('TELA DE CONFIRMAÇÃO');

    const keys = h.createReservation.mock.calls.map((c) => (c[1] as { reservationId: string }).reservationId);
    expect(keys).toEqual(['chave1', 'chave2']);
  });

  it('duplo clique em Confirmar envia uma única requisição', async () => {
    let resolve!: (r: typeof receipt) => void;
    h.createReservation.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    await fillAndSubmit();

    // Dois envios no mesmo instante, antes de qualquer nova renderização (o botão ainda não foi desabilitado).
    const form = confirmButton().closest('form') as HTMLFormElement;
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(h.createReservation).toHaveBeenCalledTimes(1);

    resolve(receipt);
    expect(await screen.findByText('TELA DE CONFIRMAÇÃO')).toBeInTheDocument();
    expect(h.createReservation).toHaveBeenCalledTimes(1);
  });

  it('assento tomado por outra pessoa: volta ao mapa, informa e retira o assento da seleção', async () => {
    h.createReservation.mockRejectedValueOnce(new BookingError('SEATS_UNAVAILABLE', 'O assento 1 acabou de ser reservado por outra pessoa. Escolha outro assento.', [1]));
    const user = await fillAndSubmit();
    await user.click(confirmButton());

    expect(await screen.findByText(/assento 1 acabou de ser reservado/i)).toBeInTheDocument();
    expect(screen.getByText(/nenhum assento selecionado/i)).toBeInTheDocument();
    expect(screen.queryByText('TELA DE CONFIRMAÇÃO')).not.toBeInTheDocument();
  });

  it('após resultado incerto, assentos que passam a constar ocupados NÃO são descartados: confirmar de novo verifica e recupera o comprovante', async () => {
    h.createReservation.mockRejectedValueOnce(new BookingError('OUTCOME_UNKNOWN', 'Incerto.')).mockResolvedValueOnce(receipt);
    const user = await fillAndSubmit();
    await user.click(confirmButton());
    await screen.findByRole('alert');

    h.occupied = new Set([1]); // o servidor aplicou a gravação; o mapa em tempo real agora mostra o assento ocupado
    user.rerenderPage();

    expect(await screen.findByText(/possivelmente pela sua tentativa anterior/i)).toBeInTheDocument();
    expect(screen.getByText(/1 assento selecionado/i)).toBeInTheDocument();
    await user.click(confirmButton());
    await waitFor(() => expect(screen.getByText('TELA DE CONFIRMAÇÃO')).toBeInTheDocument());
  });
});
