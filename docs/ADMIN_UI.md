# Interface administrativa

Visual "Light Premium + Modern SaaS" aplicado só à área `/admin`. O site público não muda.

## Como o tema funciona
- Tokens novos em `src/index.css` (`--color-ops-*`, `--shadow-card`, `--shadow-pop`, animações).
- Tudo que é específico do painel fica sob `.admin-shell` (raiz do `AdminLayout`, do login e da tela "Verificando acesso").
  Dentro dele as variáveis `brand-*`, `line`, `ink`, `muted` e os raios são remapeados, então `Button`, `Field`, `Badge`, `Alert`,
  `ConfirmDialog` e `SeatMap` ganham o visual do painel sem versões duplicadas.
- `Button`/`LinkButton` expõem `data-variant` e `size` (`md` padrão, `sm`), usados pelo CSS do painel.

## Componentes (`src/components/admin/`)
`AdminSidebar`, `PageHeader` (+ slot no cabeçalho do layout), `Panel`, `StatCard`, `DataTable` (vira cartões no celular),
`RowAction`, `SearchInput`, `FilterTabs`, `EmptyState`, `Skeleton`, `Toggle`, `InitialsAvatar`, `PlateChip`, `MiniSeatMap`,
`OccupancyBar`, `charts` (barras por dia, anel de ocupação, barra segmentada).

## Dados do painel
- `pages/admin/dashboardMetrics.ts`: cálculos puros (ocupação, comparação 7 dias, situação, frota) com testes em `tests/unit/dashboardMetrics.test.ts`.
- `services/admin.ts#listRecentReservations`: leitura das reservas mais recentes (até 500) para o gráfico; só administradores leem `reservations`.
- Situação "Em andamento": viagem que já partiu e cuja chegada prevista ainda não passou (`pages/admin/tripStatus.ts`).

## Ícones
A geometria dos ícones segue o conjunto Lucide e está embutida em `components/ui/Icons.tsx` (sem dependência nova).
Para usar o pacote oficial, instale `lucide-react` e troque os exports por re-exports com os mesmos nomes.
