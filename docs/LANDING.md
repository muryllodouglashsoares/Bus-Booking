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
As frases alternam de lado (`side`: direita, esquerda, ...; a última, com a chamada, fica à esquerda). No desktop ficam
nas laterais, acima das cabeças dos passageiros; no mobile, no topo, para o corredor ficar livre.
`JourneyNarrative.tsx` só aplica `opacity` e `transform` imperativamente (sem re-render); `DRIFT_X`/`DRIFT_Y` são os
deslocamentos (lateral: entra pela borda e sai rumo ao centro) ligados à mesma opacidade (use 0 para só opacidade).
Não há contador de fileiras nem linha de progresso: a cena e as frases ficam sozinhas.

Com `prefers-reduced-motion` ou sem WebGL, `JourneyStatic` mostra as mesmas frases em texto corrido.

## Identidade
- Tokens em `src/index.css` (espelhados em `palette.ts` para a cena 3D e no Figma, arquivo "Rota Certa — direção visual e design system").
- Marca: `components/ui/Logo.tsx` e `public/favicon.svg` (mesmo desenho).
- Cena: céu/névoa em `Sky.ts`, reflexos em `busEnv.ts`, bancos em `busGeometry.ts`, abrigo e placa de ponto em `City.tsx`,
  prédios e mobiliário em `cityGen.ts`, fachadas e vitrines em `cityTextures.ts`, carros, árvores e praça em `cityProps.ts`.

## Canvas e luz
- A jornada a mais de uma tela de distância desmonta o canvas. O ouvinte de perda de contexto (`watchContextLoss`) vive
  dentro da árvore do `Canvas`, para o descarte proposital não ser tratado como falha.
- Só os perfis com GPU fora do celular têm luz pontual na cabine. Ao mudar materiais do interior, confira também celular
  e perfil `low`. Detalhes em `docs/EVOLUCAO_3D.md`.

## Passageiros
Quinze personagens procedurais (14 passageiros + motorista) sentam nos bancos do `BusModel`.
- `passengerPlan.ts`: assentos (escolhidos à mão), aparência e comportamento de cada um. Para mudar quem senta onde, edite aqui.
- `characterModel.ts`: constrói o corpo (cápsulas/elipsoides com cor por vértice; braços por IK de dois ossos na construção).
- `passengerMotion.ts`: movimento ocioso (respiração, postura, cabeça, braços), função pura do tempo com fase/frequência por `seed`.
- `passengerRig.ts` / `Passengers.tsx`: monta o grafo three (1 material, 1 malha estática + 4 malhas animadas por pessoa)
  e anima por `useFrame` sem re-render. Como o canvas é `frameloop="demand"`, `BusScene` mantém um pulso de ~30 fps (24 no
  mobile) só enquanto a cabine está à vista; com `prefers-reduced-motion` ninguém se mexe e não há pulso.
- `seatPlacement.ts`: posições dos bancos e do posto do motorista, compartilhadas com o `BusModel`.
Só existem no ônibus procedural (com `VITE_BUS_GLB_URL` o modelo externo não tem a disposição dos bancos).

## Carregamento da jornada 3D

Desenho no Figma: "Rota Certa — tela de carregamento da jornada 3D". Implementação: `SceneLoading.tsx` (visual) e `loadProgress.ts` (estado real, sem three).

- Cinco etapas reais, uma por trecho da rota: **Cena** (chunk do three/R3F), **Ônibus** (contexto WebGL e montagem), **Materiais** (`prepareScene`: compilar, esperar o driver, finalizar), **Texturas** (`gl.initTexture`) e **Partida** (primeiro quadro desenhado). A parada só acende quando a etapa termina.
- Não há porcentagem nem tempo simulado. As contagens "12 de 41" vêm de `prepareScene` e só são relatadas nas pausas entre fatias (no máximo uma vez por quadro).
- O canvas fica em `frameloop="never"` até `prepareScene` terminar (é isso que evita o travamento do primeiro render). Se a preparação falhar, a cena é liberada e o three compila no primeiro quadro.
- `BusJourney` mantém o canvas invisível até a etapa `ready` e então o faz entrar (opacidade + escala 1,035→1, 900 ms) no lugar do risco do ônibus, que some junto com a linha. Com movimento reduzido tudo é corte seco.
- Só `transform` e `opacity` se movem. As faixas do trecho em andamento usam `motion-safe:animate-lane` e param com movimento reduzido.
- `HeroStatic` só mostra a linha quando recebe `tracker` (fallback do Suspense). O hero de reserva (sem WebGL, contexto perdido, erro) continua sem ela.
