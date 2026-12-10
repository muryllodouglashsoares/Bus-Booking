import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { TripRow } from '../../src/components/trips/TripRow';
import type { TripListing } from '../../src/domain/types';

const listing = (available: number): TripListing =>
  ({
    trip: { id: 't1', origin: 'Cidade A', destination: 'Cidade B', departureAt: new Date(2026, 11, 12, 8, 30), arrivalAt: new Date(2026, 11, 12, 13, 0) },
    bus: { label: 'Leito 04', category: 'Executivo' },
    available,
    total: 44,
  }) as unknown as TripListing;

const renderRow = (available: number) => render(<MemoryRouter><ul><TripRow listing={listing(available)} /></ul></MemoryRouter>);

describe('TripRow', () => {
  it('viagem com vagas não ganha selo: o estado normal não precisa de etiqueta', () => {
    renderRow(30);
    expect(screen.queryByText('Aberta para reservas')).not.toBeInTheDocument();
    expect(screen.queryByText('Últimas vagas')).not.toBeInTheDocument();
    expect(screen.getByText('30 de 44 assentos vagos')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Escolher assentos' })).toHaveAttribute('href', '/viagens/t1');
  });

  it('só as exceções ganham selo: poucas vagas e lotada (esta sem ação de reserva)', () => {
    const { unmount } = renderRow(4);
    expect(screen.getByText('Últimas vagas')).toBeInTheDocument();
    unmount();
    renderRow(0);
    expect(screen.getByText('Lotada')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Escolher assentos' })).not.toBeInTheDocument();
  });

  it('a rota continua legível para leitor de tela (origem, "para", destino)', () => {
    renderRow(30);
    expect(screen.getByText('para')).toHaveClass('sr-only');
    expect(screen.getByText('Cidade A')).toBeInTheDocument();
    expect(screen.getByText('Cidade B')).toBeInTheDocument();
  });
});
