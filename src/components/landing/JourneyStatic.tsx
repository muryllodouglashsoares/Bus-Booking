import { NARRATIVE_TEXTS } from './journeyNarrative';

/**
 * Versão sem movimento da narrativa da jornada (`prefers-reduced-motion` ou sem WebGL): as mesmas frases, em texto
 * corrido, para quem não percorre o ônibus pelo scroll. Nada aqui depende de animação.
 */
export function JourneyStatic() {
  return (
    <section aria-label="Como é viajar" className="bg-brand-800 text-white">
      <ol className="mx-auto grid max-w-6xl gap-x-12 px-4 py-14 sm:py-16 md:grid-cols-2">
        {NARRATIVE_TEXTS.map((m) => (
          <li key={m.id} className="border-t border-white/15 py-6 text-balance text-2xl font-bold leading-snug tracking-tight">
            {m.text}
          </li>
        ))}
      </ol>
    </section>
  );
}
