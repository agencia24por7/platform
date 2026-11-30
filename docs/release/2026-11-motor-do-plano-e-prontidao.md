# Release: motor do plano completo, prontidão do cliente e gate por gravidade (ADRs 0077 e 0078, 24K-132)

Acompanha o merge `dev` → `main` que carregar a 24K-132 (PR #242). Segue o ADR 0034; não altera a ordem das camadas de infra dos outros roteiros.

## O que entra

- **Prontidão do cliente (ADR 0078):** o pedido de plano só inicia com limite de gasto e ao menos um limite de eficiência (custo por lead, custo por aquisição ou retorno) em Regras e limites. Sem eles o pedido é recusado com a lista do que falta e o formulário de novo plano mostra os itens com link para Regras.
- **Recuperações no servidor antes da validação:** textos aparados, listas ao máximo, reconciliação do rascunho, segmentos, lacuna de limite ausente, orçamento da mídia recalculado pela verba da campanha, restauração de `nao_faremos`, campo fora do catálogo removido. A auditoria `strategy.run.step` leva só contagens (`recuperacoesDaSaida`), nunca conteúdo.
- **Gate por modelo com gravidade:** só regra ou limite do cliente e copy proibida reprovam; o resto vira aviso e pendência do plano.
- **Porta de IA:** prazo total rígido por chamada, recusa de esquema lembrada por nível, sem ferramentas no Gemini com saída estruturada, 429 e 5xx classificados pelo último erro do SDK.
- **Reparo dentro da etapa** e reparo guiado de resposta faltando no ajuste.

## O que não muda

- Sem migração (0156 a 0159 já estão na `main`), sem mudança de infra, de n8n, de BigQuery, de segredo ou de variável de ambiente.
- Nenhum plano existente muda sozinho. A mudança de comportamento visível é a recusa do pedido de plano para cliente sem limites.

## Antes de mergear (agente)

1. `qualidade` e `integracao` verdes no head atual do PR de release.
2. `git diff origin/main..origin/dev --name-only`: só `src/`, `app/clientes/[id]/(painel)/estrategia/FormularioDeNovoPlano.tsx`, ADRs, testes e este roteiro; nada em `db/`, `infra/`, `n8n/` ou `.github/`.
3. VM `RUNNING` e snapshot do disco de dados com menos de 24 h (o pre-flight do deploy exige); aprovação do ambiente `producao` é da pessoa.

## Depois do deploy (humano)

1. Smoke do `deploy.yml` verde e `/api/health` 200.
2. Num cliente sem limites cadastrados, abrir o formulário de novo plano: deve listar limite de gasto e limite de custo ou retorno; cadastrar os dois e confirmar que o pedido é aceito.
3. "Tentar de novo" no plano da Credaz até `concluida`, lendo `strategy.run.step`: `recuperacoesDaSaida` só com contagens, nenhuma etapa repetida por `gate_reprovado` por gosto, avisos do gate como pendência.
4. Se o gate reprovar por conta do modelo escolhido para `gate`, trocar o modelo em `/config/ia`, sem novo release.

## Reversão

- Imagem anterior: volta o comportamento antigo (sem prontidão). Não há dado a desfazer nem esquema novo.
- A recusa por prontidão não tem chave de desligamento; reverter exige a imagem anterior.

## Não verificado antes deste release

- O E2E com modelo real rodou localmente com Gemini (Flash em todas as tarefas e Pro em `strategy_plan`), contra Postgres limpo com as 88 migrações; não rodou contra produção nem com Anthropic ou OpenAI.
- A gravidade do gate por modelo é escolhida pelo modelo; as checagens determinísticas seguem reprovando por código (risco residual no ADR 0077).
- A prontidão conta limite de qualquer escopo (risco residual no ADR 0078).
- Os achados do review automático de push (busca na web sem teto por provedor, tamanho da resposta do Apify lido depois de alocado, reserva de tokens sem `maxOutputTokens`) são de código da `dev` anterior a esta branch e seguem abertos.
