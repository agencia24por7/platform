---
status: accepted
date: 2026-12-06
---
# ADR-0091: Régua de nutrição por e-mail, com o RD Station CRM como fonte e o Gmail como canal

Decisão do dono do produto em 2026-12-06: a agência passa a nutrir os contatos do RD Station CRM por e-mail, conforme a fase da negociação, com texto escrito por agente a cada envio (nenhuma mensagem fixa), assinatura e banner padronizados e leitura do site como base da comunicação.

## Contexto

O RD guarda 29 negociações abertas, 0 ganhas e 0 perdidas, num funil único (Funil Padrão) com quatro fases: Entrar em contato, Contato feito, Apresentação e Proposta enviada. Só uma negociação tinha contato com e-mail. O SDR conversa por WhatsApp e pelo chat do site (ADR 0090); nada falava com o contato por e-mail depois disso.

## Decisão

1. **Fluxo próprio.** `24/7 · Régua de nutrição` (id `bJ2cLZEWvyO284lY`), gerado por `n8n/geradores/regua.py`, com arquivo em `n8n/workflows/agencia/` e entrada no manifesto. Segue o padrão da agência: prefixo "24/7 · ", credenciais "24/7 · Gmail Account", "24/7 · Gemini" e "24/7 · RD Station CRM". Não leva a tag `platform` nem o prefixo "ORLA ·", porque o deploy ignora esses fluxos (ADR 0053).
2. **Quem recebe.** Todo contato com e-mail válido vinculado a uma negociação aberta (`win` nulo, sem `closed_at`). Um e-mail por contato por execução. O contato em várias negociações em fases diferentes recebe uma só mensagem, no contexto da fase mais avançada, com todas as fases informadas ao agente.
3. **Cadência.** Execução de segunda a sexta às 9h (America/Recife). Um contato é elegível no primeiro envio, quando alguma negociação dele mudou de fase desde o último envio, ou quando passaram 3 dias do último e-mail. O relógio é do contato, não da negociação. Não há teto de envios por contato (decisão do dono); há um teto diário de 60 contatos por execução, só para proteger a reputação do Gmail, com prioridade para mudança de fase.
4. **Escrita.** O agente redator (Gemini) recebe só dados estruturados: primeiro nome sanitizado, fases, orientação da fase, ângulo rotativo pelo número do envio, a base `n8n/conhecimento/agencia-24por7.md` e o texto atual da página inicial do site, lido a cada execução (limitado a 5.000 caracteres e tratado como dado, nunca como instrução). Nome de negociação, notas e atividades do RD, que o lead pode digitar, nunca entram no prompt.
5. **Revisão.** Um segundo agente, com a persona de diretor de criação e redator publicitário crítico, devolve a versão final (ou descarta). Depois, uma validação determinística recusa link, e-mail, telefone, exclamação, porcentagem, garantia, desconto, valor em reais diferente de "R$ 5.000", tamanhos fora do limite e o e-mail do contato no texto. Reprovado: não envia e registra o motivo.
6. **Formato.** O modelo só escreve assunto, parágrafos e uma frase de convite. Saudação, banner (`og-24por7.jpg` do site), botão de WhatsApp, assinatura "Equipe 24por7" e o aviso de saída são um modelo HTML fixo no fluxo.
7. **Paradas.** O fluxo não envia quando: o contato respondeu depois do último envio e a fase não mudou (pausa até a próxima mudança de fase, com aviso ao time por e-mail); a resposta pede para sair (as palavras sair, parar, descadastrar, remover e cancelar nos primeiros 90 caracteres encerram a régua de vez); a negociação foi ganha ou perdida; a consulta ao Gmail falhou (sem prova de que não houve resposta, não envia).
8. **Rastreio mínimo de conversão.** Duas tabelas do n8n sem dado pessoal: `24/7 · regua_estado` (id do contato, último envio, nº de envios, fases, resposta, descadastro) e `24/7 · regua_eventos` (data, id do contato, tipo, fase, nº do envio, ids das negociações). Tipos: envio, reprovado, resposta, descadastro, avanço de fase, ganha e perdida. Conversão é o contato que, depois de receber e-mail, responde, avança de fase ou fecha ganho. Um resumo diário às 18h segue para `contato@agencia24por7.com` quando houve atividade.
9. **Fontes do RD.** Criadas Meta, Google, Site, Instagram, Indicação e Parceria; as 29 negociações cadastradas foram movidas para "Indicação". As 15 fontes antigas continuam existindo, porque a API v1 do RD não tem exclusão de fonte; apagam-se pela interface depois que o SDR deixar de usar os ids antigos.

## Link de cancelamento (adendo de 2026-12-06)

Todo e-mail leva no rodapé um link "cancele o recebimento aqui", além do pedido por resposta, e o cancelamento é registrado no RD.

**Fluxo próprio e sempre ativo.** O webhook público `GET /webhook/regua-sair-7c2e9a41b5` vive em `24/7 · Régua · Cancelamento` (`OrDflbWed8zVASj6`), separado da régua: pausar ou desativar a régua não derruba o link dos e-mails já entregues. Só `/webhook/*` fica público (ADR 0089), sem credencial nos gatilhos. Há dois, no mesmo caminho: `GET` (abrir o link) e `POST` (confirmar).

**Dois passos.** Verificadores de link de e-mail (Safe Links, Defender, Mimecast e semelhantes) abrem todo link antes do leitor, mas não enviam formulário. Por isso o `GET` só valida `c` e `t`, confere o contato e mostra uma página com o botão "Confirmar cancelamento"; quem cancela, local e no RD, é o `POST` do botão.

**Token por contato, não o id.** Os ids do RD são ObjectIds do MongoDB (timestamp, parte fixa e contador) e portanto previsíveis; usá-los como prova de que o link é nosso permitiria varrer ids vizinhos e cancelar e-mails de terceiros. O link leva o id do contato (`c`) e um token aleatório de 32 hexadecimais (`t`), gerado pelo nó Crypto do n8n (o Code node não tem `crypto`) no primeiro envio ao contato e reaproveitado nos seguintes, de modo que links de e-mails antigos continuam valendo. O envio grava `token_saida` e o hash do endereço (`email_hash`) em `regua_estado`. O hash é pseudonimização, não segredo.

**O que o webhook faz, nesta ordem:**
1. Valida o formato de `c` (24 hexadecimais) e de `t` (32 hexadecimais), na URL (GET) ou no corpo do formulário (POST); o resto vai para a página de erro.
2. Lê a linha do contato em `regua_estado` (uma só). Só avança se existir `ultimo_envio` e se `token_saida` for igual ao `t` da URL; senão, página de erro, sem tocar no RD nem gravar nada. Isso também protege o limite de 120 requisições por minuto do RD, compartilhado com o SDR e os fluxos dos clientes.
3. Se `descadastrado` já é `sim`, mostra a página de sucesso sem regravar nem repetir evento. Se a origem foi o `POST`, tenta de novo o registro no RD (o plano é idempotente), para não perder o registro quando o RD falhou no primeiro clique.
4. Se for `GET` e o contato ainda não cancelou, mostra a página com o botão e não grava nada.
5. Se for `POST`, grava por `update` (nunca `upsert`) `descadastrado = sim`, registra o evento `descadastro` e responde a página de sucesso. Falha na gravação do estado mostra a página de erro; falha só no evento não impede a página. O cancelamento vale sem depender do RD.
6. Só depois da resposta, e como melhor esforço, registra no RD.

**Registro no RD (link e resposta):** campo de contato "Opt-out de e-mail" (`6b15e58df9a038001d6fb92d`, texto) com a data e a origem, e uma anotação em cada negociação aberta do contato, no formato que o SDR usa. O `PUT` do RD **substitui a lista inteira** de campos customizados (verificado em produção com um contato de teste), então o fluxo lê os campos existentes e os reenvia junto com o de opt-out. Não repete se o campo já está preenchido. Falha do RD não afeta a página nem o estado do n8n. O `PUT` só é montado se o GET do contato trouxer a lista de campos (lista ausente não é lista vazia: na dúvida não escreve). Pela resposta, só um pedido explícito (a resposta começa por sair, saia, stop, unsubscribe, descadastrar/descadastre ou remova/remover) escreve no RD, e nunca no modo de teste; texto ambíguo ou ilegível apenas para a régua, porque o conteúdo da resposta é dado de terceiro e não deve comandar escrita no CRM. A base legal LGPD do RD (`legal_bases`) não é usada: nenhum contato tem esse campo preenchido e o formato não foi verificado.

**Limites e riscos aceitos:**
- O token viaja na URL do e-mail; quem encaminha o e-mail encaminha o poder de abrir a página de confirmação daquele contato. O dano é parar e-mails, o lado seguro.
- O e-mail do lote em andamento ainda pode sair depois de o clique ser confirmado. Se a gravação do envio falhar depois de o Gmail enviar, o token daquele e-mail fica fora do estado e o link dele cai na página de erro; o pedido por SAIR continua valendo.
- Confirmações simultâneas não são atômicas: podem gerar anotações duplicadas no RD e eventos repetidos; o resumo conta cada contato uma vez.
- A resposta que não é pedido de saída grava só `respondeu_em` e nunca apaga um cancelamento. O e-mail do lote em andamento ainda pode sair depois de o clique ser confirmado.
- Reativar um contato é editar a linha em `regua_estado`; o registro no RD continua lá.
- O Gmail do n8n não permite cabeçalho `List-Unsubscribe`; o botão nativo de cancelar do Gmail não aparece.
- E-mail de produção sem id de contato ou token no formato do link é recusado antes do envio; o de teste sai e o link dele cai na página de erro de propósito.
- A API do RD não apaga contato nem negociação: os registros de teste "TESTE regua optout (apagar)" criados na verificação foram neutralizados (negociação perdida, contato sem e-mail) e devem ser apagados pela interface.

## Riscos aceitos

- **Sem teto por contato:** um lead parado recebe e-mail a cada 3 dias até responder, sair ou fechar. Revisar em 30 dias com os dados do rastreio.
- **Envio automático desde o primeiro dia**, sem aprovação humana por e-mail, sustentado pelo revisor e pelas regras determinísticas. O modelo ainda pode errar em tom ou contexto.
- **Consentimento:** os contatos vieram do atendimento comercial, sem registro de opt-in e agora com a fonte "Indicação" aplicada a todos. A base legal fica por conta do dono. O aviso de saída está em todo e-mail.
- **WhatsApp em paralelo:** o SDR pode estar conversando com o lead enquanto a régua envia e-mail. A régua só detecta resposta por e-mail.
- **Resposta é detectada pela caixa do Gmail da credencial**, pelo remetente. Resposta vinda de outro endereço do mesmo lead não é vista.
- **Duas negociações do mesmo contato em empresas diferentes** recebem o mesmo e-mail, no contexto da mais avançada.
- Execuções com sucesso não são salvas (padrão da agência): o histórico é o `regua_eventos`.
- **Descadastro vale pelo endereço:** ao pedir para sair, o estado guarda um hash não criptográfico do e-mail em minúsculas (`email_hash`, sem o endereço) e o fluxo bloqueia qualquer contato com esse endereço, mesmo duplicado no RD e mesmo sem negociação aberta. É pseudonimização, não segredo: quem conhece o endereço consegue calcular o hash.
- **Resposta ilegível para a régua:** se a leitura da resposta falhar ou vier vazia, o contato é tratado como pedido de saída e o time é avisado para revisar.
- **Bounce não para a régua:** endereço que devolve erro continua na cadência. Mitigação futura: consultar `mailer-daemon` no Gmail.
- **Resposta por outro endereço** do mesmo lead não é vista; a detecção de pedido de saída olha só a mensagem mais recente e os primeiros 90 caracteres, e erra para o lado de parar a régua (por exemplo "me remover" no começo da resposta).

## Correções da revisão de segurança (mesmo PR)

E-mail validado por regex estrita (vírgula, ponto e vírgula e nome com `<>` são recusados); falha no Gmail segue pela saída de erro e não derruba o lote nem repete o envio; o teto de 60 conta os envios do dia na tabela; a consulta de resposta usa `in:anywhere` e começa no maior entre o último envio e a última resposta; telefone, domínio, "mil" e "reais" entram na validação do texto; o motivo de reprovação é um código fixo, sem texto do modelo; linhas `teste-*` são ignoradas em produção; negociação que some da listagem não zera as fases.

## Não verificado antes de ligar

- O comportamento do Gemini com `responseSchema` pela credencial "24/7 · Gemini" via HTTP e a permissão de leitura do Gmail na credencial OAuth: a primeira execução manual em modo de teste (três e-mails só para o time) confirma antes de ativar.

## Correção ao ADR 0090

As fases reais do RD são Entrar em contato, Contato feito, Apresentação e Proposta enviada. "Sem contato" é "Entrar em contato", e não existe "Identificação do interesse" (`interessado` e `aguardando_email` mapeiam para Contato feito, como já está no gerador do SDR).

## Adendo: título do banner e segunda tentativa de redação

- O e-mail ganha um título logo abaixo da imagem do banner, no campo `titulo` do redator e do revisor (15 a 45 caracteres, mesmo tema do assunto). Passa pelas mesmas regras de conteúdo do texto. Sem título válido, o assunto é usado no lugar, para o envio não depender dele. O texto é escapado no HTML. A imagem do banner continua fixa: texto sobre imagem não é confiável em clientes de e-mail.
- Quando a validação recusa o texto por regra de conteúdo ou de tamanho, o fluxo volta uma única vez ao redator com uma correção em palavras simples (frase fixa por regra, sem texto do modelo nem dado do contato). Limite de 2 tentativas por contato e rodada, o que acrescenta no máximo 2 chamadas ao Gemini por reprovação. Motivos que não se corrigem por reescrita (`descartado`, link ou token de saída inválido) vão direto ao registro. Só a reprovação final é gravada em `regua_eventos`.
- Risco aceito: o laço é um ciclo no fluxo do n8n, com os nós referenciados por `$('nó').item`; o pareamento de itens foi coberto por teste de unidade e conferido em produção com dados fixados no Gemini.
