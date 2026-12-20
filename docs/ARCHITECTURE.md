# Arquitetura

## Por que sem Cloud Functions

Cloud Functions exigem o plano Blaze (com cartão). Como só há recursos gratuitos, as operações críticas
rodam no navegador **mas são impostas pelo servidor**: o Firestore só aceita a escrita se `firestore.rules` a considerar válida.
Consequência: tudo que dependa de *confiar no cliente* (identificar quem é o passageiro, limitar a taxa de requisições, expirar
dados por tempo) fica fora do alcance desta arquitetura — as seções abaixo dizem exatamente onde.

## Coleções

```
buses/{busId}                  plate, label, category, status, seatNumbers[], layout{rows,columns,aisleAfterColumn,seats[],structure[]}
drivers/{driverId}             name, active                                     (somente admin)
trips/{tripId}                 busId, driverId, origin, destination, departureAt, arrivalAt?, status, acceptingReservations
trips/{tripId}/occupiedSeats/{seatNumber}   reservationId, createdAt             (leitura pública, sem dados pessoais)
reservations/{reservationId}   tripId, seats[], passengerName, phone(E.164), status, createdAt, cancelledAt?, cancelledBy?   (somente admin)
adminUsers/{uid}               name, active                                     (criado só pelo Console)
auditLogs/{logId}              action, actorUid, targetType, targetId, createdAt, meta   (somente admin)
```

`buses.seatNumbers` é uma projeção de `layout.seats` necessária porque as regras do Firestore não conseguem iterar listas de mapas.
`occupiedSeats` é a projeção pública e sem PII das reservas **ativas**. O estado Vago/Ocupado é derivado da existência
do documento `occupiedSeats/{n}` da viagem. Não há contador de vagas gravado: ele é calculado (`getCountFromServer`).

## Invariantes de consistência

Valem em qualquer estado do banco, para qualquer ordem de operações. São verificadas diretamente no banco pelos testes
(`invariantViolations` em `tests/rules/helpers.ts`).

| # | Invariante | Onde é imposta |
|---|---|---|
| I1 | Todo `occupiedSeats/{n}` aponta para uma reserva `confirmed` da mesma viagem que lista o assento `n`. | Regra `create` de `occupiedSeats` (`getAfter` na reserva) |
| I2 | Todo assento de uma reserva `confirmed` tem **exatamente um** documento de ocupação, apontando para **essa** reserva. | Regra `create` de `reservations` (`getAfter(assento).reservationId == id`) e ausência de regra de update em `occupiedSeats` |
| I3 | Nenhum assento pertence a duas reservas `confirmed` (dupla ocupação). | I2 + documento de ocupação imutável (o ID do documento é o número do assento) |
| I4 | Reserva `cancelled` não ocupa nenhum assento e tem log `auditLogs/cancel_{id}` coerente (ação, tipo e alvo). | Regra `update` de `reservations` (`existsAfter` do log e de **cada** assento ausente) + regra `create` de `auditLogs` |
| I5 | Reservas e logs de auditoria nunca são apagados nem editados (exceto `confirmed → cancelled`, uma única vez). | `delete: false`, `update` restrito a `status/cancelledAt/cancelledBy` |
| I6 | O documento público de ocupação nunca contém dados pessoais. | Regra `create` (`keys().hasOnly(['reservationId','createdAt'])`) |

> Correção desta evolução: antes, a regra de criação da reserva só exigia `existsAfter(assento)`. Uma reserva "carona" podia ser criada
> para um assento que **já existia** (ocupado por outra reserva) sem criar a própria ocupação, violando I2/I3. A regra agora exige que o
> documento de ocupação aponte para a própria reserva. Do mesmo modo, o cancelamento não exigia a remoção dos assentos (I4): um batch
> manual poderia cancelar a reserva deixando assentos presos. Teste de regressão: `tests/rules/security.regression.rules.test.ts` e `tests/rules/cancellation.rules.test.ts`.

## Fluxo de reserva (`createReservation`, `src/services/bookings.ts`)

1. Validação local (nome, telefone, 1–6 assentos, formato da chave) — só conveniência; as regras repetem tudo.
2. `runTransaction`: lê `occupiedSeats/{n}` de todos os assentos pedidos.
   - algum ocupado por **outra** reserva → aborta tudo (`SEATS_UNAVAILABLE`);
   - todos já pertencem a **esta mesma chave** → a operação já foi executada (resposta perdida): devolve o comprovante sem gravar;
   - nenhum ocupado → grava `reservations/{id}` + um `occupiedSeats/{n}` por assento, tudo no mesmo commit.
3. O servidor avalia as regras sobre o commit inteiro: viagem `scheduled`, aberta e futura; assentos existentes no ônibus; sem repetição;
   nome e telefone válidos; cada assento com a própria ocupação criada junto (I2).

## Estratégia de concorrência

- **Mesmo assento, dois clientes:** os dois leem "livre" e tentam gravar. O Firestore só aceita um commit; o outro falha por conflito/precondição
  (a transação do SDK repete, relê e vê o assento ocupado) ou é recusado pelas regras (um documento existente não pode ser recriado: seria um `update`, que não existe).
  O perdedor recebe `SEATS_UNAVAILABLE` com os assentos em disputa. Não depende da ordem de chegada nem de relógio do cliente.
- **Assentos parcialmente sobrepostos (A:[1,2], B:[2,3]):** a transação é tudo ou nada; o perdedor não grava nem o assento exclusivo dele.
- **Reserva × cancelamento:** o cancelamento apaga as ocupações e a reserva nova só se cria depois que elas não existem mais; nunca há estado em que a reserva
  nova convive com a ocupação antiga. Qualquer interleaving termina em um dos dois estados válidos (reserva nova aceita ou recusada) e o histórico da reserva cancelada permanece.
- **Cancelamentos duplicados:** a regra só aceita `confirmed → cancelled`; o segundo cancelamento falha e a mensagem informa que a reserva já foi cancelada.

Comprovação: `tests/rules/concurrency.rules.test.ts` (clientes Firestore independentes no emulador; estado final lido do banco).

## Idempotência

**Necessária?** Sim, para a *experiência* e para a clareza do resultado; **não** para evitar duplicidade de assentos (a exclusividade da ocupação já impede duas reservas dos
mesmos assentos). Sem chave, uma repetição após resposta perdida receberia "assento ocupado por outra pessoa" — quando na verdade ele é do próprio usuário.

**Mecanismo (sem backend):** a chave de idempotência é o próprio **ID do documento da reserva**, gerado uma vez por tentativa lógica no cliente
(`newReservationId`) e reutilizado enquanto a assinatura da operação (viagem, assentos, nome, telefone — `reservationSignature`) não mudar.
Como os documentos de ocupação são públicos e guardam o `reservationId`, uma repetição consegue **provar no servidor** que a operação já foi aplicada
sem ler dados pessoais.

| Cenário | Resultado |
|---|---|
| Duplo clique | O segundo envio é ignorado (`useRef` síncrono em `TripSeats`); mesmo que passasse, a mesma chave resolve como replay |
| Dois envios concorrentes com a mesma chave | Um grava; o outro recebe o mesmo comprovante (replay ou releitura após recusa) — nunca "assento de outra pessoa" |
| Falha **antes** do commit (sem conexão) | `NETWORK`: nada foi gravado; repetir é seguro |
| Falha **durante** o commit (`unavailable`/`deadline-exceeded`/…) | O serviço relê as ocupações **no servidor**: todas com a nossa chave → confirma; alguma de outra reserva → `SEATS_UNAVAILABLE`; nenhuma ou releitura impossível/vinda do cache → `OUTCOME_UNKNOWN` (não afirma que falhou: a gravação ainda pode chegar). Repetir com a mesma chave é seguro |
| Chave reutilizada com outros assentos | Não é a mesma operação: recusada, nada muda (a UI gera nova chave quando a assinatura muda) |
| Chave de reserva alheia | Não permite alterar nem acrescentar nada (as regras negam `update` a não administradores). Ver limitação abaixo |
| Reserva cancelada pelo admin e chave reutilizada | Não "ressuscita" a reserva (recusado). Uma nova operação usa nova chave |

**Limitações que o plano gratuito não permite resolver (sem backend confiável):**

- A chave **é pública** (aparece em `occupiedSeats`). Quem repetir a chave **e** os mesmos assentos recebe um comprovante montado localmente com os dados que ele próprio digitou;
  nada é escrito e a reserva original não é alterada, mas o servidor não consegue autenticar o chamador (o público não lê reservas). O comprovante não é prova de autoria.
- Se o usuário **perder a chave** (fechar ou recarregar a aba) depois de uma resposta perdida, não há como recuperar o comprovante: os dados pessoais só são legíveis por administradores.
  Os assentos continuam protegidos (ele não consegue duplicar), mas a mensagem será "ocupado por outra pessoa".
- Sem identidade do passageiro, a mesma pessoa pode criar duas reservas **de assentos diferentes** — o sistema não consegue chamá-las de "a mesma operação".

## Tratamento de erros (`BookingError`)

| Código | Significado | Garantia |
|---|---|---|
| `SEATS_UNAVAILABLE` | Algum assento pertence a outra reserva | Nada foi gravado |
| `TRIP_UNAVAILABLE` | Viagem fechada, cancelada, iniciada ou inexistente (descoberto relendo, pois a negação de permissão não diz o motivo) | Nada foi gravado |
| `INVALID_DATA` | Dados inválidos / recusa sem causa identificável | Nada foi gravado |
| `NETWORK` | Falha **antes** de enviar a gravação | Nada foi gravado |
| `OUTCOME_UNKNOWN` | Falha **depois** de enviar a gravação e a releitura não provou o resultado | **Pode ou não** ter sido gravada; repetir com a mesma chave é seguro |
| `UNKNOWN` | Erro inesperado | — |

Mensagens nunca incluem nome, telefone nem identificadores internos de documentos; o app não registra dados pessoais em logs.
Interface: nenhuma confirmação é exibida sem sucesso comprovado; a seleção e os dados digitados são preservados; depois de um resultado incerto, assentos que passem a constar ocupados
**não** são descartados da seleção (podem ser da própria tentativa) e confirmar de novo verifica e recupera o comprovante.

## Fluxo de cancelamento (`cancelReservation`, `src/services/admin.ts`)

Somente administradores. Um único `writeBatch` (atômico): reserva → `cancelled` com `cancelledAt/cancelledBy` (permanece como histórico), remoção de **todos** os
`occupiedSeats` dela e criação de `auditLogs/cancel_{reservationId}`. As regras exigem os três juntos e coerentes (I4); se qualquer parte falha, nada é aplicado.
O mapa não tem estado "cancelado": o assento volta a ser Vago e pode ser reservado de novo. Falhas de conexão no commit informam que o resultado é incerto (cancelar de novo é seguro).

## Modelo de autorização

Administrador = usuário autenticado com `adminUsers/{uid}.active == true` (documento criado só pelo Console; desativar revoga **imediatamente**, pois cada regra relê o documento).

Legenda: ✅ permitido · ⛔ negado. Perfis: **Visit.** (sem login), **Usuário** (autenticado sem registro em `adminUsers`), **Admin** (ativo), **Admin ✕** (desativado).
A matriz é executada célula a célula em `tests/rules/authorization.matrix.test.ts` (168 verificações).

| Coleção | Operação | Visit. | Usuário | Admin | Admin ✕ |
|---|---|:-:|:-:|:-:|:-:|
| `adminUsers` | get do próprio documento | ⛔ | ✅ | ✅ | ✅ |
| | get de outro documento · list · create · update · delete | ⛔ | ⛔ | ⛔ (exceto o próprio) | ⛔ |
| `buses` | get · list | ✅ | ✅ | ✅ | ✅ |
| | create · update (dados válidos) | ⛔ | ⛔ | ✅ | ⛔ |
| | delete | ⛔ | ⛔ | ⛔ | ⛔ |
| `drivers` | get · list · create · update | ⛔ | ⛔ | ✅ | ⛔ |
| | delete | ⛔ | ⛔ | ⛔ | ⛔ |
| `trips` | get/list de viagens `scheduled` e abertas (consulta filtrada) | ✅ | ✅ | ✅ | ✅ |
| | get/list de viagens fechadas/canceladas ou sem filtro | ⛔ | ⛔ | ✅ | ⛔ |
| | create · update (dados válidos) | ⛔ | ⛔ | ✅ | ⛔ |
| | delete | ⛔ | ⛔ | ⛔ | ⛔ |
| `trips/{id}/occupiedSeats` | get · list | ✅ | ✅ | ✅ | ✅ |
| | create isolado (sem reserva na mesma operação) · update | ⛔ | ⛔ | ⛔ | ⛔ |
| | create junto de uma reserva válida | ✅ | ✅ | ✅ | ✅ |
| | delete isolado (sem cancelar a reserva) | ⛔ | ⛔ | ⛔ | ⛔ |
| | delete junto do cancelamento completo | ⛔ | ⛔ | ✅ | ⛔ |
| `reservations` | get · list | ⛔ | ⛔ | ✅ | ⛔ |
| | create (reserva pública válida, atômica com a ocupação) | ✅ | ✅ | ✅ | ✅ |
| | update: cancelamento completo (`confirmed → cancelled` + assentos + auditoria) | ⛔ | ⛔ | ✅ | ⛔ |
| | update: qualquer outra alteração (dados pessoais, reabrir, trocar assentos) · delete | ⛔ | ⛔ | ⛔ | ⛔ |
| `auditLogs` | get · list · create (com `actorUid` = próprio uid) | ⛔ | ⛔ | ✅ | ⛔ |
| | update · delete | ⛔ | ⛔ | ⛔ | ⛔ |

Nota: criar uma reserva é público por desenho (não há conta de passageiro); o que protege os dados são as validações do servidor, a imutabilidade e a ausência de leitura pública.

### Limites das chamadas de acesso nas regras (`get`, `exists`, `getAfter`, `existsAfter`)

Segundo a documentação do Firebase consultada em 19/12/2026 (confira os valores vigentes: <https://firebase.google.com/docs/firestore/quotas>): **10 chamadas por requisição de documento único/consulta e 20 por leitura
multi-documento, transação ou batch, com o limite de 10 também por operação**; chamadas repetidas ao mesmo documento podem ser servidas do cache e não contar.
O desenho respeita isso sem consultas extras:

| Regra | Chamadas (máx.) | Documentos distintos |
|---|---:|---|
| `reservations` create | 2 (`get` viagem e ônibus) + 6 (`getAfter` dos assentos) = 8 | viagem, ônibus, ≤ 6 assentos |
| `occupiedSeats` create | `existsAfter` + até 3 `getAfter` na **mesma** reserva | a reserva |
| `reservations` update (cancelar) | `isAdmin` (`exists` + `get` no mesmo doc) + 1 (log) + 6 (`existsAfter` dos assentos) = 9 | adminUsers, log, ≤ 6 assentos |
| `occupiedSeats` delete | `isAdmin` + `getAfter` na reserva | adminUsers, a reserva |

Reserva e cancelamento de 6 assentos (o pior caso) tocam ≈ 9 documentos distintos no batch. Esse é o caso que mais depende da deduplicação descrita acima; ele é exercitado por
`concurrency.rules.test.ts` ("limite de 6 assentos"), `security.regression.rules.test.ts` e `cancellation.rules.test.ts` ("limite de 6"). Aumentar o máximo de 6 assentos exige repensar este orçamento.

## Estados intermediários e expiração

Não existe reserva temporária. Investigação (código e regras):

- O único campo de estado é `reservations.status ∈ {confirmed, cancelled}`; a regra de criação só aceita `confirmed` (testado: `pending` e `cancelled` são recusados).
- **Nenhuma operação deixa assento ocupado sem reserva válida:** a ocupação só nasce no mesmo commit da reserva (I1/I2) e só some no mesmo commit do cancelamento (I4). Uma queda de conexão não produz estado parcial: o commit é atômico no servidor; no cliente, o pior caso é resultado **desconhecido** (tratado acima), nunca metade gravada.
- **Seleção de assentos é só estado do navegador:** não há "segurar" assentos; portanto nenhum assento fica bloqueado por quem desistiu.
- Assentos só ficam indevidamente ocupados por intervenção manual no Console/Admin SDK (fora das regras); o teste de invariantes detecta esse tipo de divergência.

Se um dia houver retenção temporária, a expiração **não** pode depender de timers do navegador. Com o plano gratuito, a alternativa consistente seria *expiração preguiçosa nas regras*
(campo `expiresAt` comparado a `request.time` ao tentar ocupar) combinada com liberação por administrador; limpeza proativa exigiria um ambiente confiável (Cloud Functions/Blaze ou serviço externo agendado).
Isso **não** faz parte da arquitetura atual.

## Custo operacional e limites do plano Spark

Contagens por operação (documentos do cliente; confira a cobrança vigente em <https://firebase.google.com/docs/firestore/pricing> e as cotas do plano Spark em <https://firebase.google.com/docs/firestore/quotas> — **os valores de cota não estão copiados aqui para não ficarem desatualizados**):

| Operação | Leituras | Escritas |
|---|---|---|
| Reserva de *n* assentos (sucesso) | *n* (`tx.get` dos assentos, existentes ou não) + leituras cobradas por `get()` das regras (viagem e ônibus; conferir na doc de preços como `getAfter/existsAfter` são cobradas) | 1 + *n* (reserva + ocupações) |
| Reserva recusada (assento ocupado) | *n* | 0 |
| Reserva recusada pelas regras / falha | *n* + até 1 + *n* de releitura para diagnosticar a causa | 0 |
| Cancelamento de *n* assentos | 1 (`getDoc` da reserva) + leituras das regras | 1 atualização + *n* exclusões + 1 criação (log) |
| Abrir o mapa de uma viagem | nº de assentos ocupados (1ª entrega do listener) | 0 |
| Mudança em um assento com o mapa aberto | 1 por assento alterado **por listener ativo** | 0 |
| Listagem pública de viagens | 1 consulta + ônibus + 1 contagem agregada por viagem (agregações são cobradas em fração de leitura por entradas de índice; conferir) | 0 |

Impacto dos listeners: o custo cresce com *(nº de pessoas com o mapa aberto) × (assentos alterados)*. O listener existe só enquanto a tela de assentos está aberta e é cancelado ao sair.
Para um ônibus de ~40 lugares, abrir o mapa lê no máximo ~40 documentos.

O que a arquitetura atual **resolve**: atomicidade, exclusividade de assento, autorização, auditoria, idempotência por chave, consistência sob concorrência, testes reproduzíveis no emulador.

O que **exigiria infraestrutura adicional** (não incluída):

- **Cloud Functions/Blaze:** expiração/limpeza agendada, contadores agregados mantidos no servidor, notificações, qualquer lógica que o cliente não deva executar.
- **App Check:** recomendado para reduzir o abuso de clientes que não são o seu app (bots chamando a API do Firestore diretamente). Reduz, mas **não elimina** o abuso (é um atestado do app, não do usuário) e precisa de provedor (reCAPTCHA Enterprise/Turnstile via configuração no Console). Não é ativado por este repositório: veja `docs/DEPLOY.md`.
- **Rate limiting por IP/usuário e reserva vinculada à identidade do passageiro:** exige backend confiável (ex.: Cloudflare Pages Functions + Turnstile).
- **Riscos de abuso de reservas públicas:** um atacante pode ocupar assentos criando reservas válidas (máx. 6 por reserva, sem limite de reservas). Mitigações atuais: validações, cancelamento pelo admin e auditoria. Isso também consome a cota de escritas.

## Outros limites e riscos residuais

- **Limite de 6 assentos** vem das regras (verificação desenrolada, pois não há laços). Para aumentar, estenda `claimed/seatIsInt/released` e reavalie o orçamento de chamadas de acesso acima.
- **Viagens "encerradas"** são derivadas da data de partida (regras e UI bloqueiam reservas após a partida); não há tarefa agendada no plano gratuito.
- O comprovante só é exibido logo após a reserva (o público não pode reler dados pessoais).
- Layout de ônibus existente não é editável pelo painel (cria/ativa/desativa); crie outro ônibus para outra disposição.
- Um administrador pode, no Console/Admin SDK, alterar dados ignorando as regras; os testes de invariantes servem para detectar esse tipo de divergência.
