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

## Carregamento
O primeiro frame não pode travar a página. `BusScene` monta a cena em etapas e `prepareScene.ts` compila shaders e envia
texturas em fatias, com o canvas em `frameloop="never"`. Enquanto isso, `SceneLoading` ocupa o lugar do ônibus; o texto,
o scroll e os links continuam funcionando, e o canvas entra com um fade quando fica pronto.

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
- Cena: céu/névoa em `Sky.ts`, reflexos em `busEnv.ts`, bancos em `busGeometry.ts`, abrigo e placa de ponto em `City.tsx`.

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
