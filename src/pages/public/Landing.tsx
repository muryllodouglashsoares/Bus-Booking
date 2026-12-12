import { Suspense, lazy, useState } from 'react';
import { COMPANY } from '../../config';
import { SearchForm } from '../../components/trips/SearchForm';
import { LinkButton } from '../../components/ui/Button';
import { HeroStatic } from '../../components/landing/HeroStatic';
import { JourneyBoundary } from '../../components/landing/JourneyBoundary';
import { JourneyStatic } from '../../components/landing/JourneyStatic';
import { createLoadTracker } from '../../components/landing/loadProgress';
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
  // Etapas reais da preparação da jornada 3D, da chegada do chunk ao primeiro quadro (ver `SceneLoading`).
  const [tracker] = useState(createLoadTracker);

  return (
    <>
      {webgl ? (
        <JourneyBoundary fallback={<HeroStatic />}>
          <Suspense fallback={<HeroStatic tracker={tracker} />}>
            <BusJourney reducedMotion={reducedMotion} tracker={tracker} />
          </Suspense>
        </JourneyBoundary>
      ) : (
        <HeroStatic />
      )}

      {(reducedMotion || !webgl) && <JourneyStatic />}

      <section id="buscar" tabIndex={-1} className="scroll-mt-4 bg-brand-900 text-white focus:outline-none">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <h2 className="text-balance text-3xl font-extrabold tracking-tight sm:text-4xl">Para onde você vai?</h2>
          <p className="mt-3 max-w-[48ch] text-brand-100">Informe a origem, o destino e a data. Você escolhe o assento no mapa na etapa seguinte.</p>
          <div className="mt-8 rounded-md bg-surface p-5 text-ink sm:p-6">
            <SearchForm />
          </div>
        </div>
      </section>

      <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-4 px-4 py-16 sm:py-20">
        <h2 className="text-3xl font-extrabold tracking-tight text-brand-800">Como funciona a reserva</h2>
        <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
          {steps.map((s) => (
            <li key={s.n} className="relative border-t-2 border-brand-100 pt-6">
              {/* a rota: um ponto por etapa sobre a linha; é uma sequência de verdade, então a ordem é informação */}
              <span aria-hidden="true" className="absolute -top-[7px] left-0 h-3 w-3 rounded-full bg-accent-500" />
              <p className="text-sm font-semibold text-muted">Etapa {s.n}</p>
              <h3 className="mt-1 text-xl font-bold text-ink">{s.title}</h3>
              <p className="mt-2 max-w-[38ch] text-muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="sobre" className="scroll-mt-4 border-t border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:py-20 lg:grid-cols-[1fr_1.5fr]">
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight text-brand-800">Sobre a empresa</h2>
            <p className="mt-4 max-w-[44ch] text-muted">{COMPANY.about}</p>
            <LinkButton to="/viagens" variant="secondary" className="mt-8">Ver todas as viagens</LinkButton>
          </div>
          <dl>
            {perks.map((p) => (
              <div key={p.title} className="grid gap-1 border-t border-line py-5 sm:grid-cols-[13rem_1fr] sm:gap-6">
                <dt className="font-semibold text-ink">{p.title}</dt>
                <dd className="text-muted">{p.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </>
  );
}
