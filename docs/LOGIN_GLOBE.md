# Painel do login: globo 3D e laço da viagem

A região lateral do login administrativo (`src/pages/admin/Login.tsx`) é uma cena 3D: a Terra, uma rota sobre a superfície, um ônibus que a percorre em laço infinito e um marcador de destino. O formulário não depende dela.

## Arquivos (`src/components/login/`)

| Arquivo | Papel |
|---|---|
| `journeyLoop.ts` | Linha do tempo do ciclo como **função pura do tempo** + `LoopClock`. |
| `globeGeo.ts` | lat/lon → esfera, rota parametrizada por comprimento de arco, faixa (ribbon) que abraça a superfície. |
| `globeWorld.ts` | Objetos three (Terra, atmosfera, estrelas, rota, ônibus, marcadores) e `update`/`dispose`, sem React. |
| `miniBus.ts` | Ônibus em miniatura (cores da marca). |
| `stageLayout.ts` | Enquadramento por tamanho de área; o celular tem composição própria (horizonte), não é a cena do desktop reduzida. |
| `GlobeScene.tsx` | `Canvas` (carregado sob demanda), texturas, bomba de quadros, perda de contexto. |
| `LoginStage.tsx` | Escolhe 3D ou pôster, observa visibilidade, fade do pôster para o canvas, error boundary. |

## O laço

`hold → travel → dwell → turn-away → return → turn-back → (repete)`. O ciclo termina exatamente onde começa (progresso 0, de frente para o destino), então não há salto. O ônibus volta pelo mesmo trajeto, com meia-volta nas pontas, em vez de reaparecer na origem.

- O estado é `getJourneyState(elapsedMs)`: depende só do tempo decorrido, não da contagem de quadros. Todo ciclo é idêntico e nada acumula erro.
- `LoopClock` acumula apenas tempo ativo, com no máximo 100 ms por atualização: uma aba que volta do segundo plano retoma de onde parou, sem saltar.
- O globo oscila devagar com período de 2 ciclos, então o conjunto todo se repete sem deriva.

## Ciclo de vida e desempenho

- `frameloop="demand"`: nada é desenhado sozinho. `FramePump` mantém **um** laço de `requestAnimationFrame` (60 fps no desktop, 30 no celular) apenas enquanto a cena está visível (IntersectionObserver), a aba está visível e o contexto WebGL está vivo; o cleanup do effect o cancela (verificado com StrictMode).
- O mundo three é criado e descartado dentro de um `useEffect`; texturas são carregadas e liberadas no mesmo ciclo. O R3F força a perda do contexto ao desmontar.
- Perda de contexto: o pôster volta; ao restaurar, o canvas reaparece.
- Fallback para pôster (quadro real da cena): sem WebGL, `saveData`, celular com ≤ 2 núcleos ou ≤ 2 GB, erro de textura/shader. `prefers-reduced-motion`: a cena é desenhada uma vez, parada a meio caminho.
- Texturas: `day-2048.jpg` (254 KB, desktop), `day-1024.jpg` (66 KB, celular), `ocean-1024.jpg` (55 KB). Three/R3F só carregam depois do formulário (`lazy`).

## Regenerar os pôsteres

Os pôsteres (`public/textures/earth/poster-*.webp`) são capturas da própria cena com movimento reduzido. Para refazê-los após mexer na cena: abrir `/admin/login` com `prefers-reduced-motion: reduce`, ocultar os filhos do `<aside>` exceto o primeiro e capturar o `<aside>` (1500×1000 @2x para `wide`, 430×844 @2x para `compact`).

## Texturas

Os mapas vêm dos exemplos do three.js (repositório sob licença MIT); a origem original dos mapas da Terra não é documentada lá. Para uso comercial, confirme a licença ou substitua por um mapa de domínio público (por exemplo, NASA Blue Marble) mantendo os mesmos nomes de arquivo.
