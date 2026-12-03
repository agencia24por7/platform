---
paths:
  - "app/**"
  - "proxy.ts"
  - "next.config.mjs"
---
# Frontend e server actions (Next.js 16)

- Leia `node_modules/next/dist/docs/` antes de escrever: APIs e convenções diferem do que você conhece.
- Server action e rota sob `app/clientes/[id]/` valida o escopo do cliente na organização com `escopoDoClienteNaOrganizacao` (`app/clientes/[id]/_escopo.ts`) antes de ler ou gravar. Teste em `tests/escopo-por-cliente.test.mjs`.
- Texto que muda entre agência e anunciante vem de `vocabularioDe(tipo)` (`src/modules/organizations/domain/vocabulario.ts`), nunca de string fixa.
- Página do cliente: quatro abas, nenhuma com subabas (ADR 0071): Conexões (Fontes, "Pedir ao cliente" ao lado de "Vincular", Outros jeitos), Contexto (mapa ao vivo e taxa global no topo; Brain recolhido; Sinais de cultura recolhido, ADR 0075; Mapa de contexto recolhido, com o Destino como último item da lista), Regras (vigentes em cards e, ao lado, Propostas e Revisar) e Atividade (Pedidos ao cliente, Histórico do contexto, Linha do tempo de Regras). A Estratégia deixou de ter aba e tela: o que ela sabe fazer é ferramenta do agente em `/chat` e `/clientes/[id]/estrategia/**` redireciona para `/chat` (ADR 0082); a configuração de comitês e modelos continua em `/config`. Nenhuma lógica de estado, permissão, rótulo ou validação nos componentes: eles só renderizam view-models de `src/modules/*/domain/painel/` e `src/modules/strategy/interface/`. Decisões nos ADRs 0036 e 0071; mudança de estrutura pede ADR novo.
- Arquivo do contexto sai só como `attachment` (ADR 0027); a única exceção é a logo do cliente, em linha e com os limites do ADR 0071.
- Página pública por token não vaza dado de outro cliente nem de outra organização.
- Acessibilidade: tela principal nova passa por axe sem violação.
- Cor, tipografia e azulejo vêm da identidade (`docs/marca/LEIA-ME.md`): azul só em ação e foco, laranja só em oportunidade, estado sempre com ícone e texto.
