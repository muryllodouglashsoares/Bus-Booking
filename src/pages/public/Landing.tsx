import { Suspense, lazy, useState } from 'react';
import { COMPANY } from '../../config';
import { SearchForm } from '../../components/trips/SearchForm';
import { LinkButton } from '../../components/ui/Button';
import { HeroStatic } from '../../components/landing/HeroStatic';
import { JourneyBoundary } from '../../components/landing/JourneyBoundary';
import { useMediaQuery } from '../../components/landing/useMediaQuery';
import { hasWebGL } from '../../components/landing/webgl';

// three/R3F ficam em um chunk separado: o texto do hero (HeroStatic) aparece sem esperar o WebGL.
const BusJourney = lazy(() => import('../../components/landing/BusJourney'));

const steps = [
  { n: '1', title: 'Consulte a viagem', text: 'Informe origem, destino e data para ver as viagens programadas.' },
  { n: '2', title: 'Escolha no mapa', text: 'Veja o ônibus de cima e marque os assentos vagos que quiser, mais de um se precisar.' },
  { n: '3', title: 'Confirme a reserva', text: 'Informe nome e telefone. A reserva é confirmada na hora e você recebe um código.' },
];

const perks = [
  { title: 'Mapa fiel ao ônibus', text: 'Cada viagem mostra a disposição real dos assentos do veículo escalado.' },
  { title: 'Disponibilidade em tempo real', text: 'Quando alguém reserva, o mapa de todos é atualizado imediatamente.' },
  { title: 'Sem cadastro', text: 'Você não precisa criar conta para reservar.' },
  { title: 'Vários assentos de uma vez', text: 'Reserve para a família ou o grupo em uma única operação.' },
];

export function Landing() {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [webgl] = useState(hasWebGL);

  return (
    <>
      {webgl ? (
        <JourneyBoundary fallback={<HeroStatic />}>
          <Suspense fallback={<HeroStatic />}>
            <BusJourney reducedMotion={reducedMotion} />
          </Suspense>
        </JourneyBoundary>
      ) : (
        <HeroStatic />
      )}

      <section id="buscar" tabIndex={-1} className="scroll-mt-4 bg-brand-800 text-white focus:outline-none">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
          <div className="rounded-lg bg-surface p-5 text-ink shadow-lg sm:p-6">
            <SearchForm />
          </div>
        </div>
      </section>

      <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-4 px-4 py-14">
        <h2 className="text-3xl font-bold text-brand-800">Como funciona a reserva</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          {steps.map((s) => (
            <li key={s.n} className="flex gap-4">
              <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-500 text-lg font-extrabold text-brand-900">{s.n}</span>
              <div>
                <h3 className="text-lg font-semibold">{s.title}</h3>
                <p className="mt-1 text-muted">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <h2 className="text-3xl font-bold text-brand-800">Sobre a empresa</h2>
            <p className="mt-4 text-muted">{COMPANY.about}</p>
            <LinkButton to="/viagens" variant="secondary" className="mt-6">Ver todas as viagens</LinkButton>
          </div>
          <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
            {perks.map((p) => (
              <li key={p.title} className="border-l-4 border-accent-500 pl-4">
                <h3 className="font-semibold text-ink">{p.title}</h3>
                <p className="mt-1 text-sm text-muted">{p.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
