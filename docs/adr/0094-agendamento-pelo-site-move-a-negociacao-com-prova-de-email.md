---
status: accepted
date: 2026-12-06
---
# ADR-0094: O agendamento feito no site move a negociação para Apresentação quando o e-mail confere com o do contato

## Contexto

O ADR 0090 §4a diz que, pelo site, contato e negociação existentes nunca são movidos, "nem pelo agendamento feito no site", porque o telefone do chat do site não é verificado: qualquer pessoa pode digitar o telefone de outro. Na prática, o contato do lead do site já existe no RD desde a primeira mensagem, então uma reunião marcada pelo site deixava a negociação em Contato feito. O humano pediu em 2026-12-06 que o agendamento mova a negociação para Apresentação.

## Decisão

1. Só o fluxo de agendamento (`sdr-agendar-reuniao`), depois de criar o evento de verdade, pode pedir o movimento. O estágio dito pelo modelo nos fluxos de conversa continua limitado a Contato feito (ADR 0090 §4) e a conversa do site continua sem mover nem anotar contato existente.
2. Para o canal `site`, o movimento só acontece se o e-mail do agendamento for igual (sem diferença de caixa) a um e-mail do contato achado pelo telefone no RD. O e-mail do agendamento já precisa ter sido escrito pelo lead naquela sessão (regra do fluxo de agendamento). Quem digita o telefone de outra pessoa precisaria também do e-mail dela, gravado no RD.
3. O movimento é só para frente, só em negociação aberta, e sem nota. Contato sem e-mail no RD, ou com e-mail diferente, não é movido: a negociação fica em Contato feito.
4. O canal WhatsApp não muda: o telefone vem verificado do Omni.

## Consequências

- Risco residual: quem conhece telefone e e-mail de um contato do RD pode empurrar a negociação dele até Apresentação, sem acesso a dado nenhum. Isso exige os dois dados e deixa um evento de agenda com o e-mail do contato como convidado.
- A prova é de conhecimento do e-mail, não de posse: o e-mail que o RD guarda num contato criado pelo site também foi digitado sem verificação. Quem cria pelo site um contato com o telefone de outra pessoa e o próprio e-mail passa a ter a "prova" daquele contato, e se a pessoa real chegar depois pelo WhatsApp será atendida sobre a mesma negociação. O impacto é só de etapa, sem acesso a dado.
- Não verificado: que `GET /contacts?phone=` devolve `emails` na resposta. Se não devolver, a regra falha de forma segura e nunca move; o teste de produção do roteiro confirma.
- A ferramenta de agendamento aceita chamada só dos dois fluxos de conversa do SDR (`callerPolicy: workflowsFromAList` com `callerIds` no `sdr-agendar-reuniao`, aplica-se no release que leva este PR a `main`). Antes, qualquer fluxo do mesmo dono podia chamá-la com `canal: wa` e mover sem prova de e-mail. Quem criar um fluxo novo que precise agendar deve entrar na lista em `n8n/geradores/sdr.py`.
- Quem marca com outro e-mail que não o do formulário continua em Contato feito; a equipe move à mão.
- O ADR 0090 §4a vale com esta exceção.
