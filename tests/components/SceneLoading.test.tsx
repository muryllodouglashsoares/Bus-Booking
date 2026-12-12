import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SceneLoading } from '../../src/components/landing/SceneLoading';
import { createLoadTracker } from '../../src/components/landing/loadProgress';

describe('SceneLoading', () => {
  it('acompanha as etapas reais e some depois da saída', () => {
    const tracker = createLoadTracker();
    const { container } = render(<SceneLoading tracker={tracker} />);
    expect(screen.getByText('Baixando a cena 3D')).toBeInTheDocument();
    expect(screen.getByText('Preparando o embarque')).toBeInTheDocument();

    act(() => tracker.set('compile', 12, 41));
    expect(screen.getByText('Compilando materiais (12 de 41)')).toBeInTheDocument();
    // a parada atual é "Materiais"
    expect(screen.getByText('Materiais')).toHaveClass('font-semibold');

    act(() => tracker.set('ready'));
    expect(screen.getByText('Tudo pronto')).toBeInTheDocument();

    const block = screen.getByText('Tudo pronto').parentElement!;
    fireEvent.transitionEnd(block);
    expect(container).toBeEmptyDOMElement();

    // uma nova preparação (canvas recriado) traz a linha de volta
    act(() => tracker.set('build'));
    expect(screen.getByText('Montando o ônibus, os passageiros e a rua')).toBeInTheDocument();
  });

  it('sai mesmo se o fim da transição não chegar (aba em segundo plano)', () => {
    vi.useFakeTimers();
    try {
      const tracker = createLoadTracker();
      const { container } = render(<SceneLoading tracker={tracker} />);
      act(() => tracker.set('ready'));
      act(() => vi.advanceTimersByTime(1200));
      expect(container).toBeEmptyDOMElement();
    } finally {
      vi.useRealTimers();
    }
  });

  it('é decorativa para leitores de tela, como a cena 3D', () => {
    const tracker = createLoadTracker();
    const { container } = render(<SceneLoading tracker={tracker} />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });
});
