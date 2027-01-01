# Evolução visual da jornada 3D

Registro desta etapa: auditoria, plano, decisões, validação e limitações.
Branch `feature/evolucao-visual-3d`; o estado recebido está na tag `estado-inicial`.

## 1. Auditoria

### Arquitetura
React 19 + TypeScript + Vite 6 + Tailwind 4. Camadas: `pages/` (público e admin) → `components/` → `services/` (Firestore) →
`domain/` (regras puras). Sem backend próprio: `firestore.rules` impõe as regras de negócio. A jornada 3D é um chunk separado
(`three` + React Three Fiber), carregado sob demanda pela landing.

### Componentes críticos
| Arquivo | Papel | Quem depende |
|---|---|---|
| `busDims.ts` | dimensões derivadas do `BusLayout` | câmera, carroceria, bancos, passageiros, testes |
| `cameraPath.ts` | trajetória e estado da cena (função pura) | cena, narrativa, testes |
| `busSurface.ts` | casca procedural e vãos (porta, janelas, para-brisa) | `BusModel`, a câmera atravessa porta e vidro traseiro |
| `seatPlacement.ts`, `passengerPlan.ts` | posição dos bancos e das 15 pessoas | `BusModel`, `passengerRig` |
| `prepareScene.ts`, `loadProgress.ts` | compilação fatiada e tela de carregamento | `BusScene`, `SceneLoading` |

### Funcionalidades existentes
Busca de viagens, mapa de assentos, reserva atômica, comprovante, painel administrativo, jornada 3D guiada pelo scroll,
narrativa sobre a cena, tela de carregamento real, fallback sem WebGL / com erro, `prefers-reduced-motion`, perfis de
qualidade por hardware.

### Recursos 3D
O modelo em execução é o **procedural**. O suporte a GLB (`GlbBus.tsx`) só é usado com `VITE_BUS_GLB_URL`, que não está
definida, e o repositório não tem nenhum arquivo `.glb`.

### Figma
O conector está autorizado, mas o repositório cita os arquivos apenas pelo nome ("Rota Certa — direção visual e design
system" e "Rota Certa — tela de carregamento da jornada 3D"), sem link, e o conector não busca arquivos por nome.
**Nenhum frame foi acessado.** Referências usadas: tokens de `src/index.css` / `palette.ts`, `docs/LANDING.md` e as capturas
do próprio app. Por isso não há comparação design × implementação, e a identidade visual não foi alterada.

### Problemas encontrados (todos anteriores a esta etapa)
1. **A jornada 3D sumia de vez.** Ao rolar mais de uma tela para longe, o canvas é desmontado, o R3F força a perda do
   contexto WebGL e o ouvinte antigo interpretava como falha, trocando tudo pelo hero estático (página de 4340 px → 700 px).
2. Arcos internos das rodas girados 90°: apareciam como placas curvas cortando os pneus.
3. Folha da porta aberta projetada para além da frente do ônibus, sem ligação com a carroceria.
4. Retrovisores sem braço visível (pareciam flutuar).
5. Trama do tecido dos bancos sem efeito: a geometria não tinha UV.
6. Carros de fundo: a área envidraçada ficava dentro da carroceria, invisível.
7. Menu branco do cabeçalho ilegível sobre o teto claro da cabine.
8. Marquises sem face inferior; vitrines como retângulos lisos; faixa escura sem vidro entre a porta e a 1ª janela.
9. `busMaterials.update` alocava um `THREE.Color` por quadro.

### Riscos de regressão
Vãos por onde a câmera passa (porta e vidro traseiro); escalas e coordenadas de `busDims`; contagem de malhas e limites dos
passageiros (testados); geometria da cidade fora da rua e das calçadas (testado); tempo de compilação de shaders; custo de
renderização em aparelhos modestos.

## 2. Plano

| Etapa | Conteúdo |
|---|---|
| 1 | Correção do bug 1, com teste de regressão |
| 2 | Ônibus: bugs 2–4, janelas dianteiras, vidros, faróis, retrovisores, limpadores, rodas, identificação |
| 3 | Interior e passageiros: bancos, forro, traseira, cortinas, rostos |
| 4 | Ambiente: vitrines, fachadas, árvores, mobiliário urbano, carros, céu |
| 5 | Validação (tipos, testes, build, navegador em 3 larguras, antes/depois) e documentação |

### Critérios de aceitação
- `cameraPath.ts` e `busDims.ts` (dimensões) intactos; 14 passageiros + motorista presentes.
- Nada obstrui o vão da porta nem o vidro traseiro.
- Testes existentes passam sem serem afrouxados; typecheck e build limpos.
- Draw calls e triângulos próximos do ponto de partida (~200 chamadas, ~500 mil triângulos no enquadramento inicial).
- Nenhuma dependência nova.
- Autenticação, Firestore, regras e fluxos de reserva sem alteração.

## 3. O que mudou

### Ônibus
- **Exterior:** janelas da cabine nos dois lados (a faixa escura sem vidro sumiu), molduras e friso do teto, faróis
  horizontais em LED, grade, placas de frota, retrovisores curvos com braço, limpadores, para-barros, saias de roda,
  venezianas e logotipo frontal. Vidro com reflexo de céu por ângulo e pintura com base em grafite.
- **Interior:** banco remodelado (painel costurado, apoio de cabeça com abas, capa de cabeça, bolsa), revestimento de
  tecido, corrimãos, cortinas, moldura do vidro traseiro, porta-volumes com luzes de leitura.
- **Passageiros:** queixo e barba ajustados, pescoço menos fino. Quantidade, assentos e animações iguais.

### Ambiente
Quarta fachada (tijolo), vitrines com oito letreiros, marquises, sacadas, caixas-d'água, praça com floreiras, bancos e
balizadores, árvores com folhas, carros redesenhados, estrelas e silhueta distante no céu. O sorteio usado pelos enfeites
é separado, então o traçado dos prédios é o mesmo de antes. Arquivo novo: `cityProps.ts`.

### Interface
Faixa escura sob o cabeçalho transparente, para o menu continuar legível sobre a cabine.

### Mudanças estruturais no modelo e por quê
| Mudança | Problema | Dependentes e compatibilidade |
|---|---|---|
| Arcos de roda redesenhados (`addWheelArch`, `addStrip`) | a moldura era desenhada **abaixo do eixo** e nunca aparecia | só a casca; eixos, raio e altura do vão iguais |
| Arcos internos girados para `[0, 0, π/2]` | meio-tubos atravessavam a carroceria | só visual |
| Folha da porta refeita (0,98 m, abertura de 105°) | passava da frente do ônibus, solta | o **vão** por onde a câmera passa não mudou |
| Novas peças `trim`, `plate`, `fabric` em `busSurface` | acabamento inexistente | `BusModel` desenha e descarta; vãos de porta e vidro traseiro iguais |
| Geometria do banco com UV (4.136 triângulos, antes 4.600) | o tecido não aparecia | posições vêm de `seatPlacement.ts`, sem alteração |
| Ouvinte de perda de contexto movido para dentro do `Canvas` (`ContextGuard`) | bug 1 da auditoria | o fallback para falha real continua |

Não foram alterados: `cameraPath.ts`, `busDims.ts`, `seatPlacement.ts`, `passengerPlan.ts`, `src/domain`,
`src/services`, `src/pages`, `firestore.rules` e índices. Nenhuma dependência foi adicionada.

### Iluminação interna
Os materiais novos estouravam o teto, então a luz de cabine foi reduzida e depois reequilibrada. Celular e perfil `low`
não têm luz pontual e compensam no preenchimento hemisférico e, no `low`, no mapa de ambiente. O interior continua mais
escuro que o original (brilho médio do quadro no meio do corredor: cerca de 25% a menos no desktop, 18% no celular e
19% no `low`, contando parte da faixa sob o menu), em grande parte pelas cortinas e pelo tecido azul-marinho. Para clarear: `liner` em `busMaterials.ts` e
`cabinFill` em `BusScene.tsx`.

## 4. Validação

| Verificação | Antes | Depois |
|---|---|---|
| `npm run typecheck` | passou | passou |
| `npm test` | 22 arquivos, 166 testes | 23 arquivos, 168 testes, todos passando |
| `npm run build` | passou | passou |
| Fumaça da landing (`e2e/landing.spec.ts`) | o teste de rolar e voltar falhava | 5 de 5 |
| `npm run test:rules` | **não rodou** | **não rodou** |
| `npm run test:e2e` | **não rodou** | **não rodou** |
| ESLint | o projeto não tem | o projeto não tem |

- `test:rules` e `test:e2e`: o download do emulador do Firestore foi bloqueado pela rede do ambiente (403). Como nada de
  regras, serviços ou páginas mudou, o risco é baixo, mas **precisam ser executados antes do merge** (`npm run validate`).
- A fumaça rodou com o Chromium já instalado no ambiente; em outra máquina, `npm run e2e:install` e `npm run test:landing`.
- Capturas antes/depois em 1440×810, 834×1112 e 390×844; perfil `low` e movimento reduzido conferidos.
- Os erros de console nas capturas (Firestore sem conexão) já existiam: as capturas usam um projeto Firebase fictício.

## 5. Desempenho

Medido por `renderer.info`, quadro de 1280×720, perfil alto simulado.

| Enquadramento | Chamadas de desenho | Triângulos |
|---|---|---|
| Lateral | 206 → 221 | 499.706 → 562.586 |
| Frente 3/4 | 202 → 217 | 499.158 → 562.038 |
| Cabine | 158 → 173 | 474.104 → 535.586 |
| Bancos | 106 → 120 | 448.960 → 510.226 |
| Roda | 124 → 139 | 446.436 → 509.168 |
| Rua | 221 → 236 | 501.624 → 564.504 |

O custo subiu de 7% a 13% em chamadas e cerca de 13% em triângulos, um pouco acima da meta de ficar próximo do ponto de
partida. O chunk `BusJourney` foi de 93,15 kB (33,31 gzip) para 110,35 kB (39,86 gzip).

## 6. Limitações e pendências
- **Sem GPU:** tudo foi renderizado em SwiftShader. Não há medição de quadros por segundo nem teste em aparelho real.
- **Figma:** não acessado (veja a auditoria). Falta a comparação entre design e implementação.
- **Capturas do README** (`docs/screenshots/`) ainda mostram o visual anterior; convém refazê-las numa máquina com GPU.
- **Anteriores e não tratados:** aviso de chunk acima de 500 kB no build; avisos de `getContext` do jsdom nos testes.
- Nada foi publicado: o trabalho está na branch local `feature/evolucao-visual-3d`.
