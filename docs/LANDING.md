# Landing: jornada 3D e identidade

## Jornada
`BusJourney` é um container alto (`#jornada`, 620vh no desktop, 500vh no mobile) com um quadro `sticky`. `useScrollProgress`
converte o scroll em progresso 0…1; `cameraPath.getCameraPose` (função pura) devolve a câmera e o estado da cena.

| Progresso | Momento |
|---|---|
| 0 – 0,12 | Apresentação externa (abertura) |
| 0,12 – 0,42 | Aproximação e embarque pela porta |
| 0,42 – 0,92 | Corredor, fileira a fileira, e saída pelo vidro traseiro |
| 0,92 – 1 | Giro até a traseira com as lanternas acesas |

## Mensagens (`journeyNarrative.ts`)
Seis frases, cada uma com janela de entrada e de saída em **progresso do scroll** (nunca em tempo). A opacidade é
`smootherstep(entrada) × (1 − smootherstep(saída))`, então é reversível e igual ao recarregar no meio do percurso.
As fronteiras entre frases são ancoradas em fileiras reais com `progressAtRow(dims, fileira)`.
Ajuste fino: `BOUNDARY_ROWS` (onde a frase troca), `overlap` (largura do cruzamento) e `FIRST_IN`/`OPENING_FADE`.
`JourneyNarrative.tsx` só aplica `opacity` imperativamente (sem re-render); `DRIFT_PX` é o deslocamento vertical
de 10 px ligado à mesma opacidade (use 0 para ficar só com opacidade).

Com `prefers-reduced-motion` ou sem WebGL, `JourneyStatic` mostra as mesmas frases em texto corrido.

## Identidade
- Tokens em `src/index.css` (espelhados em `palette.ts` para a cena 3D e no Figma, arquivo "Rota Certa — direção visual e design system").
- Marca: `components/ui/Logo.tsx` e `public/favicon.svg` (mesmo desenho).
- Cena: céu/névoa em `Sky.ts`, reflexos em `busEnv.ts`, bancos em `busGeometry.ts`, abrigo e placa de ponto em `City.tsx`.
