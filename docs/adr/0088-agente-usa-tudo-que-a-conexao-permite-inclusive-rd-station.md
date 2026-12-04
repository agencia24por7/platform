# ADR-0088: O agente usa tudo que a conexão permite, inclusive o RD Station, e sabe o que cada conexão concede

- Status: accepted
- Data: 2026-12-04
- Supera em parte: ADR-0082 ("Fora desta entrega": criar conjunto, anúncio, criativo, segmentação, lance) e a decisão de 2026-12-03 de manter o RD Station só em leitura.

## Contexto

O agente lê Google Ads, Meta e o warehouse, e escreve em mídia por prévia, portão e aceite por pessoa (ADR 0082, 0083, 0085, 0086). O humano pediu que ele use tudo que a conexão do cliente permite, que conheça o que cada conexão concede, e que escreva também no RD Station. A medida de segurança que sobra é a mesma do portão: nada é aplicado sem prévia, e o que a conexão não permite a plataforma recusa.

## Decisão

1. **Mapa de capacidades.** A ferramenta de leitura `plataformas_capacidades` devolve, para os clientes do escopo da pessoa, cada plataforma ligada, o que a conexão concede (leitura, escrita) e quais ferramentas o agente tem para ela, mais o que falta (por exemplo, reautorizar a Meta com `ads_management`). A resposta sai do cadastro de contas e das permissões gravadas na conexão, nunca de texto de plataforma, e não traz token nem dado pessoal. A instrução manda consultá-la antes de dizer que não consegue algo.
2. **RD Station como módulo `crm`.** Cliente da API v1 do RD (CRM), só com conexão por **chave de API** (conexão OAuth é do RD Marketing e é recusada), aberta pelo cofre num ponto só. Leitura ao vivo de funis, etapas e negociações, sem nome nem contato de lead. Escrita pelo portão: criar tarefa, registrar anotação (irreversível), mudar etapa e marcar ganha ou perdida. Toda escrita no RD sempre pede confirmação, mesmo no modo automático; a prévia mostra o texto completo e o estado atual; mudar etapa e marcar ganha ou perdida conferem o resultado lendo a negociação depois, e se a leitura não confirmar o desfecho fica "desconhecido". **Não** há criar negociação (exigiria dado de contato) nem leitura de tarefas. A API v1 só aceita o token na query string; é uma exceção à regra de nunca pôr segredo em URL, mitigada por `redirect: manual`, nenhum log de URL e erros sem endereço. O aviso de escrita sobe para a versão 3 e cita o RD.
3. **Escrita de mídia ampliada em fases**, na ordem em que a conexão concede: lances e estratégia de lance, público e localização, anúncios e criativos, palavras-chave e negativas. Cada ferramenta nova segue o contrato do registro interno (`classe`, `previa`, `grupo`), entra no portão e é validada na plataforma antes da confirmação (`validate_only` na Meta, `validateOnly` no Google).
4. **Web.** `web_pesquisar` usa a busca do fornecedor de IA pelo executor (teto de 5 buscas, domínios bloqueados, falha se não houver fonte). Todo conteúdo da web e do RD conta como dado de terceiros no modo automático, inclusive o das ferramentas `crm_` de escrita. Não há leitura de URL arbitrária.
5. **Limites que não mudam.** O portão de confirmação, o aceite por pessoa e por versão do aviso, os tetos do cliente e a auditoria em nome da pessoa continuam valendo. Aumento de gasto acima do teto, retomada, criação e toda escrita no RD nunca são automáticos. Texto devolvido por ferramenta segue sendo dado de terceiros.
6. **O que o agente não ganha.** Terraform, SSH, segredos, UI de produção, aceite de termos legais e fluxos n8n com tag `credaz` ou `agencia` (ADR 0053) ficam fora. O acesso novo é o das APIs das plataformas, dentro do que cada conexão concede.

## Alternativas consideradas

- **Dar ao agente as mesmas credenciais do operador.** Rejeitada: mistura infraestrutura com dado de cliente, sem prévia nem aceite.
- **Escrita no RD sem prévia.** Rejeitada: mudar etapa e ganha/perdida altera CAC e o funil sem rastro.
- **Mapa de capacidades estático no prompt.** Rejeitada: fica errado quando uma conexão é reautorizada.

## Consequências

- O RD passa a ter caminho de escrita dentro do app; o coletor n8n continua só lendo.
- A superfície de ferramentas cresce; cada fase passa por `security-reviewer` e por teste de isolamento entre clientes.
- Escrita no RD depende de a chave de API do cliente ter permissão de escrita; sem ela o RD recusa e o agente diz isso.

## Não verificado

- Que a chave de API do RD de cada cliente tenha permissão de escrita.
- Os limites de taxa da API do RD; o módulo `crm` usa a mesma guarda de cota da mídia até medir.
