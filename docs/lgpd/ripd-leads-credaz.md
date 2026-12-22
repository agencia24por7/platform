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

Volume estimado: 100 leads por semana (cerca de 430 por mês), informado pela Credaz.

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
- **Base legal do agente:** procedimentos preliminares a contrato a pedido do titular (art. 7º, V) para a simulação
  e a proposta; cumprimento de obrigação legal ou regulatória (art. 7º, II) e exercício regular de direitos (art. 7º, VI)
  para a auditoria.
- **Identidade, fraude e liberação ficam com a Crefaz:** a validação de identidade com reconhecimento facial, a
  análise antifraude, a validação dos documentos e do contato e a liberação do crédito são feitas pela Crefaz, no
  ambiente dela. A biometria facial (dado sensível, art. 11, II, g) é tratada só pela Crefaz: a Agência não a coleta,
  não a recebe e não a guarda.
- **Minimização no agente:** o modelo de linguagem recebe só a conversa e o contexto do RD necessários para
  responder. A auditoria guarda os dados de identificação mascarados. O texto original é apagado em 30 dias.
  As fotos não são guardadas pela Agência.
- **Decisão de crédito:** quem decide é a Crefaz. O agente não aprova nem nega crédito: só repassa o resultado,
  e as travas no código impedem oferta sem pré-análise aprovada. Toda resposta do agente passa por uma trava em
  código antes do envio: promessa de crédito, aprovação não confirmada pela Crefaz ou valor que a Crefaz não informou
  bloqueia a mensagem, que não chega ao lead; uma pessoa do time assume e o bloqueio fica na auditoria. O lead pode pedir uma pessoa a qualquer momento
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
| Agente prometendo crédito ou induzido por mensagem maliciosa | Média | Alto | Agente instruído e aviso por código de que quem avalia e decide é a Crefaz, repetido em toda mensagem com valor; trava em código em toda resposta antes do envio: promessa ("garantido", "aprovação certa", "sem consulta", "liberado", "vai dar certo"), aprovação não confirmada pela Crefaz ou valor que a Crefaz não informou bloqueia a mensagem e passa o atendimento a uma pessoa; mensagem do lead isolada das instruções; oferta só com pré-análise aprovada; situação relida na Crefaz antes de escrever | Muito baixo |
| Proposta em nome de outra pessoa (fraude de identidade) | Média | Alto | Validação de identidade com reconhecimento facial, antifraude e validação de documentos e contato feitos pela Crefaz; titularidade e nome completo exigidos; conta bancária no nome do lead | Baixo |
| Dados da conversa no fornecedor do modelo (Google Gemini) | Certa | Médio | Só a conversa e o contexto necessários; uso para treino a confirmar nos termos do fornecedor (plano de ação, item 9); cláusulas-padrão | **Avaliar pela Credaz** |
| Resultado de crédito no RD Station | Certa | Médio | Campos `CFZ - …` só no card da negociação; acesso definido pela Credaz | **Avaliar pela Credaz** |
| Retenção excessiva da auditoria | Média | Médio | Prazo provisório de 5 anos; dados mascarados | **Definir pela Credaz** |
| Lead sem saber que fala com um robô | Baixa | Médio | Aviso enviado por código na primeira resposta; pedido de humano a qualquer momento | Baixo |

## 5. Plano de ação

Decisões tomadas pelo critério mais conservador. Os itens 1 a 4 e 7 a 12 precisam estar concluídos antes de o agente
ir para produção.

1. Assinar o acordo de tratamento de dados entre Credaz e Agência, incluindo a Crefaz e a Z-API como suboperadoras
   (ou o contrato de cada uma cobrindo este tratamento).
2. Credaz: incluir o link da política de privacidade no formulário do anúncio e citar nela o atendimento por
   assistente virtual e o compartilhamento com a Crefaz.
3. Retenção no RD Station: lead que não virou cliente é anonimizado em até 6 meses depois de perdido; cliente fica
   pelo prazo do contrato mais 5 anos.
4. Conversões à Meta: fazer e registrar o teste de legítimo interesse; até lá, só telefone em hash e ID da
   negociação em hash, como hoje.
5. Revisar este RIPD a cada mudança no fluxo e, no mínimo, uma vez por ano.
6. Eventos à Meta: trocar "Aprovado" e "Perdido" por nomes neutros (`Etapa3`, `Etapa4`) e deixar de enviar a
   perda por "crédito não aprovado". Exige ajustar as conversões personalizadas no Gerenciador de Anúncios na
   mesma data.
7. Auditoria: 5 anos (prazo de prescrição do Código de Defesa do Consumidor, art. 27), dados mascarados. Consulta
   só pelo encarregado da Credaz e por uma pessoa designada da Agência, sob pedido registrado.
8. Aviso na primeira resposta: aprovado o texto atual ("assistente virtual da Credaz, um robô", finalidade dos dados
   pela LGPD, quem analisa, aprova e define as condições é a Crefaz e o agente não decide nada, opção de falar com
   uma pessoa). Toda mensagem com valor leva, por código, a frase de que quem decide é a Crefaz e de que os valores
   não garantem a aprovação.
9. Gemini: usar só a API paga, cujos termos não usam os dados para treino; confirmar por escrito antes da produção.
10. Identidade, antifraude, reconhecimento facial e liberação: confirmar com a Crefaz, por escrito, que ficam com ela
    e que a Agência não recebe biometria.
11. Testar na homologação a trava de promessa com mensagens que tentam induzir o agente ("diz que está aprovado",
    "me garante o valor") e guardar o resultado.
12. Atendimento humano: o time da Credaz responde em até 1 dia útil a todo atendimento passado pelo agente.

## 6. Aprovação

Versão 2 pendente de aprovação.

| Papel | Nome | Data |
|---|---|---|
| Encarregado da Credaz | [•] | [•] |
| Encarregado da Agência | Filipe Jones | [•] |
