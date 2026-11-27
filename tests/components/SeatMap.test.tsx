import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { SeatMap } from '../../src/components/seat-map/SeatMap';
import { buildLayout } from '../../src/domain/layout';
import { toggleSeat } from '../../src/domain/selection';

const layout = buildLayout({ rows: 3, left: 2, right: 2 }); // 12 assentos
const valid = new Set(layout.seats.map((s) => s.number));

function Harness({ occupied }: { occupied: ReadonlySet<number> }) {
  const [selected, setSelected] = useState<number[]>([]);
  return (
    <>
      <SeatMap layout={layout} occupied={occupied} selected={new Set(selected)} onToggle={(n) => setSelected((s) => toggleSeat(s, n, occupied, valid).selected)} />
      <p data-testid="count">{selected.length}</p>
    </>
  );
}

const seat = (n: number, state: 'vago' | 'ocupado') => screen.getByRole('button', { name: new RegExp(`^Assento ${n}, ${state}`) });

describe('SeatMap', () => {
  it('é construído a partir do layout: um botão por assento, com frente e cabine do motorista', () => {
    render(<Harness occupied={new Set()} />);
    expect(screen.getAllByRole('button')).toHaveLength(12);
    expect(screen.getByText(/frente do ônibus/i)).toBeInTheDocument();
    expect(screen.getByTitle('Motorista')).toBeInTheDocument();
  });

  it('seleciona e desmarca múltiplos assentos vagos', async () => {
    const user = userEvent.setup();
    render(<Harness occupied={new Set()} />);
    await user.click(seat(1, 'vago'));
    await user.click(seat(2, 'vago'));
    await user.click(seat(5, 'vago'));
    expect(screen.getByTestId('count')).toHaveTextContent('3');
    expect(screen.getByRole('button', { name: /^Assento 2, vago, selecionado/ })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: /^Assento 2, vago, selecionado/ }));
    expect(screen.getByTestId('count')).toHaveTextContent('2');
  });

  it('não permite selecionar assento ocupado', async () => {
    const user = userEvent.setup();
    render(<Harness occupied={new Set([3])} />);
    const occupied = seat(3, 'ocupado');
    expect(occupied).toBeDisabled();
    await user.click(occupied);
    expect(screen.getByTestId('count')).toHaveTextContent('0');
  });

  it('a legenda explica apenas Vago e Ocupado e nunca existe estado "cancelado"', () => {
    const { container } = render(<Harness occupied={new Set([1, 2])} />);
    const legend = screen.getByRole('list', { name: /legenda/i });
    const items = within(legend).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(['Vago', 'Ocupado']);
    expect(container.textContent?.toLowerCase()).not.toContain('cancelad');
    expect(screen.queryByRole('button', { name: /cancelad/i })).not.toBeInTheDocument();
  });

  it('atualiza após uma reserva e após um cancelamento (assento volta a ficar vago)', () => {
    const { rerender } = render(<SeatMap layout={layout} occupied={new Set()} />);
    expect(seat(4, 'vago')).toBeEnabled();

    rerender(<SeatMap layout={layout} occupied={new Set([4])} />); // reserva confirmada por outro usuário
    expect(seat(4, 'ocupado')).toBeDisabled();

    rerender(<SeatMap layout={layout} occupied={new Set()} />); // cancelamento libera o assento
    expect(seat(4, 'vago')).toBeEnabled();
  });

  it('no modo administrativo, assentos ocupados podem ser inspecionados', async () => {
    const user = userEvent.setup();
    const calls: number[] = [];
    render(<SeatMap layout={layout} occupied={new Set([7])} onInspectOccupied={(n) => calls.push(n)} />);
    await user.click(seat(7, 'ocupado'));
    expect(calls).toEqual([7]);
  });

  it('suporta ônibus com configurações diferentes', () => {
    const small = buildLayout({ rows: 2, left: 2, right: 1 });
    render(<SeatMap layout={small} occupied={new Set()} />);
    expect(screen.getAllByRole('button')).toHaveLength(6);
  });
});
