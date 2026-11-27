# Arquitetura

## Por que sem Cloud Functions

Cloud Functions exigem o plano Blaze (com cartão). Como só há recursos gratuitos, as operações críticas
rodam no navegador **mas são impostas pelo servidor**: o Firestore só aceita a escrita se `firestore.rules` a considerar válida.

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

## Como a reserva é atômica

1. Dentro de `runTransaction`, o app lê `occupiedSeats/{n}` de todos os assentos pedidos. Se algum existir, aborta tudo (`SEATS_UNAVAILABLE`).
2. Senão grava `reservations/{id}` + um `occupiedSeats/{n}` por assento (tudo ou nada).
3. As regras só permitem **criar** `occupiedSeats/{n}` junto de uma reserva `confirmed` da mesma viagem que liste aquele assento
   (`existsAfter`/`getAfter`), e **não existe regra de update**: um assento ocupado nunca é sobrescrito. Reciprocamente, a reserva só é aceita se
   cada assento listado tiver seu documento de ocupação na mesma operação (sem assentos "fantasma").
4. A transação do Firestore detecta disputas concorrentes e repete; a perdedora relê, vê o assento ocupado e falha com mensagem clara.
5. As regras também validam: viagem `scheduled`, aberta e futura; assentos existentes no ônibus; 1–6 assentos sem repetição; nome e telefone (E.164).

## Cancelamento

Somente administradores. Um único `writeBatch`: reserva → `cancelled` (permanece para auditoria), remove todos os `occupiedSeats` dela e grava
`auditLogs/cancel_{reservationId}`. As regras exigem os três juntos. O mapa não tem estado "cancelado": o assento simplesmente volta a ser Vago.

## Limites e riscos residuais (honestidade)

- **Spam/abuso:** qualquer pessoa pode criar reservas (não há conta de passageiro). Mitigações: limite de 6 assentos por reserva, validação de dados,
  cancelamento pelo admin. Recomendado: ativar **App Check**. Rate limiting real exigiria backend (ex.: Cloudflare Pages Functions + Turnstile), fora do escopo gratuito inicial.
- **Limite de 6 assentos** vem das regras (verificação desenrolada, pois não há laços). Para aumentar, estenda `claimed/seatIsInt` e respeite o limite de 10 chamadas de acesso por operação.
- **Viagens "encerradas"** são derivadas da data de partida (regras e UI bloqueiam reservas após a partida); não há tarefa agendada no plano gratuito.
- **Cotas do plano Spark** (confira os valores atuais na página de preços do Firebase): leituras/escritas diárias limitadas. Cada abertura do mapa lê os assentos ocupados da viagem uma vez e depois só as mudanças.
- O comprovante só é exibido logo após a reserva (o público não pode reler dados pessoais).
- Layout de ônibus existente não é editável pelo painel (cria/ativa/desativa); crie outro ônibus para outra disposição.
