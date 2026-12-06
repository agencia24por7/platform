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
