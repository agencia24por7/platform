# RIPD — Relatório de impacto à proteção de dados: automação de leads e agente de atendimento da Credaz

- Versão: 2 (para aprovação) — 2026-12-22. Substitui a versão 1 (rascunho, 2026-11-20).
- Elaborado por: Agência 24/7 (operadora), para validação da Credaz (controladora)
- Encarregado da operadora: Filipe Jones, contato@agencia24por7.com
- Base: LGPD, art. 38; Guia de RIPD da ANPD
- Escopo: a automação de leads (Meta → RD Station) e o agente de atendimento no WhatsApp (ADR 0100, ADR 0101, ADR 0102)

> O RIPD é de responsabilidade da controladora (Credaz). Este documento descreve o tratamento que a Agência
> executa, para a Credaz completar com a parte dela (base legal, uso do CRM, retenção no RD Station) e aprovar.
> O agente só vai para produção depois desta versão aprovada.

## 1. Por que fazer este relatório

O público dos anúncios é de crédito consignado, FGTS, crédito na conta de luz e benefícios sociais (ex.: Bolsa
Família), o que indica titulares potencialmente vulneráveis e informação sobre situação financeira. Com o agente,
a Agência passa a tratar também documentos de identificação, dados bancários e o resultado da análise de crédito. A ANPD trata esse cenário como de
risco elevado (Resolução CD/ANPD nº 2/2022, art. 4º: uso de dados de grupos vulneráveis e tratamento em larga
escala de dados que afetam interesses dos titulares).

## 2. Descrição do tratamento

| Etapa | O que acontece | Dados | Onde |
|---|---|---|---|
| 1. Coleta | Pessoa preenche o formulário do anúncio no Facebook/Instagram | nome, telefone, e-mail, produto | Meta |
| 2. Aviso | A Meta avisa o webhook da automação (só IDs), assinatura conferida | ID do lead, do formulário e da página | n8n (Google Cloud, EUA) |
| 3. Consulta | A automação consulta o lead na Graph API com o token da Credaz | nome, telefone, e-mail, produto | em memória, não gravado |
| 4. Entrega | Cria a negociação no RD Station CRM da Credaz | nome, telefone, e-mail, produto | RD Station |
| 5. Controle | Guarda o par ID do lead ↔ ID da negociação para não duplicar | só IDs | tabela de controle do n8n |
| 6. Conversões | A cada mudança de etapa no RD, envia à Meta o evento com o ID do lead | ID do lead, evento, valor | Meta (API de Conversões) |
| 7. Tarefas | Cria tarefas no RD conforme a etapa | ID da negociação | RD Station |
| 8. Conciliação | De hora em hora, busca leads que não chegaram ao RD e reenvia | como na etapa 3 | em memória |
| 9. Conversa | O lead fala com o agente no WhatsApp. O agente lê o histórico do número no RD antes de responder | texto da conversa, nome, telefone, negociações anteriores (situação, valor, motivo de perda) | Z-API, n8n, Google Gemini |
| 10. Cadastro | O agente coleta os dados da proposta e os envia à Crefaz | CPF, data de nascimento, RG, nome da mãe, estado civil, profissão, endereço, referências, conta bancária, dados da conta de luz | Crefaz |
| 11. Documentos | O lead manda fotos de documento e da conta de luz. O arquivo é baixado da Z-API no envio à Crefaz e não fica com a Agência | fotos de documento e da conta de luz | Z-API, Crefaz; só a URL no n8n |
| 12. Análise e oferta | A Crefaz faz a pré-análise e devolve ofertas. O agente mostra as opções e registra o aceite do lead | resultado da pré-análise, limite, prazo, parcela, vencimento | Crefaz, n8n, RD Station (campos `CFZ - …`) |
| 13. Auditoria | Cada mensagem, chamada à Crefaz, aceite e evento da financeira é registrado | conversa e chamadas, com CPF, documentos, contas, datas de nascimento e e-mails mascarados | schema `credaz` do Postgres do n8n |
| 14. Atendimento humano | O lead pode pedir uma pessoa. O agente pausa e o time assume pelo RD | como na etapa 9 | RD Station |

Volume estimado: [preencher pela Credaz: leads/mês e conversas/mês].

Retenção na Agência:
- automação de leads: só IDs, excluídos em até 30 dias após o fim do contrato;
- texto original das mensagens do lead (`credaz.wa_mensagens`), das respostas enviadas (`credaz.wa_saidas`) e URL dos arquivos (`credaz.wa_midias`): 30 dias. O texto original serve para o agente ler a conversa e para conferir o aceite;
- eventos da financeira (`credaz.cfz_*`): 90 dias;
- auditoria (`credaz.auditoria`, só inclusão, encadeada por hash, dados mascarados): 5 anos, **provisório, a definir pela Credaz**.

Retenção no RD Station: definida pela Credaz.

## 3. Necessidade e proporcionalidade

- **Finalidade:** atender quem pediu contato sobre um produto de crédito. Legítima e informada no formulário.
- **Base legal (a confirmar pela Credaz):** procedimentos preliminares a contrato a pedido do titular (art. 7º, V)
  para o contato comercial; legítimo interesse (art. 7º, IX), com teste de balanceamento, para as conversões
  enviadas à Meta.
- **Minimização:** a Agência não grava o conteúdo do lead do formulário. O evento de conversão leva o ID do
  lead, o SHA-256 do telefone (`ph`) e o SHA-256 do ID da negociação (`external_id`). Os nomes dos eventos
  incluem etapas de crédito ("Análise de crédito", "Aprovado", "Perdido"). Por isso, a Meta recebe um sinal de
  resultado de crédito ligado a um telefone pseudonimizado. **A Credaz decide** se mantém esses nomes e o
  evento de perda (ver plano de ação). Execuções com erro ficam salvas no n8n para diagnóstico (ADR 0092) e
  podem conter nome, telefone e e-mail do lead, inclusive nos backups.
- **Base legal do agente (a confirmar pela Credaz):** procedimentos preliminares a contrato a pedido do titular
  (art. 7º, V) para a simulação e a proposta; cumprimento de obrigação legal ou regulatória (art. 7º, II) para a
  auditoria; dados de documento tratados para prevenção à fraude e segurança do titular (art. 11, II, g, se houver
  biometria ou dado sensível nas fotos).
- **Minimização no agente:** o modelo de linguagem recebe só a conversa e o contexto do RD necessários para
  responder. A auditoria guarda os dados de identificação mascarados. O texto original é apagado em 30 dias.
  As fotos não são guardadas pela Agência.
- **Decisão de crédito:** quem decide é a Crefaz. O agente não aprova nem nega crédito: só repassa o resultado,
  e as travas no código impedem oferta sem pré-análise aprovada. O lead pode pedir uma pessoa a qualquer momento
  (art. 20: revisão de decisão automatizada fica com a Credaz e a Crefaz).
- **Transparência:** o formulário do anúncio deve linkar a política de privacidade da Credaz [confirmar]. Na
  primeira resposta, o agente avisa por código que é assistente virtual, para que servem os dados e que dá para
  falar com uma pessoa. Texto final do aviso: [confirmar pela Credaz].

## 4. Riscos e medidas

| Risco | Probabilidade | Impacto | Medidas existentes | Risco residual |
|---|---|---|---|---|
| Vazamento do conteúdo dos leads pela automação | Baixa | Alto | Só execuções com erro são salvas; tráfego TLS; acesso administrativo por IAP | Baixo |
| Sinal de resultado de crédito enviado à Meta | Média | Alto | Telefone só como hash; nenhum dado de crédito além do nome do evento | **Avaliar pela Credaz** |
| Aviso falso injetando leads | Baixa | Médio | Assinatura `X-Hub-Signature-256` conferida; lead sempre reconsultado na Graph API | Baixo |
| Token de acesso da Credaz exposto | Baixa | Alto | Token cifrado no cofre; nunca exibido; revogável na Meta | Baixo |
| Uso do dado para outra finalidade (ex.: venda de listas) | Baixa | Alto | Contrato de operador proíbe; a Agência não guarda os dados | Baixo |
| Perfilamento discriminatório por condição financeira | Média | Alto | Fora da Agência: depende da segmentação dos anúncios e do uso no CRM pela Credaz | **Avaliar pela Credaz** |
| Retenção excessiva no CRM | Média | Médio | Fora da Agência | **Avaliar pela Credaz** |
| Transferência internacional | Certa | Baixo | Cláusulas-padrão dos fornecedores (Google, Meta) | Baixo |
| Falha da automação perdendo leads | Média | Médio | Conciliação horária e alerta de falha por e-mail | Baixo |
| Vazamento da conversa ou de documentos | Baixa | Alto | Auditoria mascarada; texto original por 30 dias; fotos não guardadas; banco só na VM, sem acesso público | Baixo |
| Contratação sem o aceite do lead | Baixa | Alto | Aceite conferido em código contra o texto realmente enviado; registro do aceite na auditoria | Baixo |
| Agente prometendo crédito ou induzido por mensagem maliciosa | Média | Alto | Mensagem do lead delimitada; oferta só com pré-análise aprovada; situação relida na Crefaz antes de escrever | Baixo |
| Proposta em nome de outra pessoa (fraude de identidade) | Média | Alto | Titularidade e nome completo exigidos; conta bancária no nome do lead; validação dos documentos pela Crefaz | Médio |
| Dados da conversa no fornecedor do modelo (Google Gemini) | Certa | Médio | Só a conversa e o contexto necessários; uso para treino a confirmar nos termos do fornecedor (plano de ação, item 9); cláusulas-padrão | **Avaliar pela Credaz** |
| Resultado de crédito no RD Station | Certa | Médio | Campos `CFZ - …` só no card da negociação; acesso definido pela Credaz | **Avaliar pela Credaz** |
| Retenção excessiva da auditoria | Média | Médio | Prazo provisório de 5 anos; dados mascarados | **Definir pela Credaz** |
| Lead sem saber que fala com um robô | Baixa | Médio | Aviso enviado por código na primeira resposta; pedido de humano a qualquer momento | Baixo |

## 5. Plano de ação

1. Assinar o acordo de tratamento de dados com a Credaz (minuta mantida fora do repositório).
2. Credaz: confirmar a base legal e o link de privacidade no formulário do anúncio.
3. Credaz: definir prazo de retenção dos leads no RD Station.
4. Credaz: avaliar o teste de legítimo interesse para o envio de conversões.
5. Revisar este RIPD a cada mudança no fluxo ou anualmente.
6. Credaz: decidir se os eventos "Aprovado" e "Perdido" continuam com esses nomes ou passam a nomes neutros
   (por exemplo, `Etapa3`). Também decidir se o evento de perda por "crédito não aprovado" continua sendo enviado.
   A mudança exige ajustar as conversões personalizadas no Gerenciador de Anúncios.
7. Credaz: confirmar a base legal do agente, o prazo de retenção da auditoria e quem pode consultá-la.
8. Credaz: aprovar o texto do aviso enviado na primeira resposta.
9. Agência: confirmar nos termos do Google que os dados enviados ao Gemini não são usados para treino.
10. Incluir a Crefaz e a Z-API no acordo de tratamento de dados ou confirmar que os contratos delas cobrem o tratamento.

## 6. Aprovação

Versão 2 pendente de aprovação.

| Papel | Nome | Data |
|---|---|---|
| Encarregado da Credaz | [•] | [•] |
| Encarregado da Agência | Filipe Jones | [•] |
