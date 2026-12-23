# Release: chamadas da Credaz à Crefaz voltam a levar o corpo; simulação e erro da financeira corrigidos

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- PR #381, no fluxo `Credaz · CFZ · Ferramentas do agente`:
  - **Corpo das chamadas.** `CFZ · chamada` tinha `sendBody` em expressão, e o n8n 2.46.6 descarta o `jsonBody` nesse caso: todo POST/PUT à Crefaz saía sem corpo (415 e depois 400 `A non-empty request body is required.`). Isso travava a pré-análise e as demais escritas. Agora `Leva corpo?` separa POST/PUT (`CFZ · chamada`, `sendBody: true`) de GET (`CFZ · consulta`, sem corpo).
  - **Simulação.** A homologação devolve os prazos em `data.proposta.operacao.prazoValor`, e não em `data.proposta.prazoValor` como diz a documentação. O fluxo passa a ler a primeira lista com itens.
  - **Erro da financeira.** O 400 de validação vem como `application/problem+json`, que o n8n entrega como texto em `data`. `corpoDaResposta` faz o parse, o motivo chega ao agente e vai para `erro_financeira`, e um erro sem corpo é gravado como `resposta vazia`.
  - **Auditoria.** `resposta_ao_agente` passa a ser gravada mascarada (CPF, nome e valores enviados), igual a `erro_financeira`.
- `atendimento-whatsapp.json` e `cfz-retorno.json` mudam só pelo prelúdio comum regenerado (`corpoDaResposta`), sem mudança de comportamento.

## Alvo e precondição

- Alvo: os três fluxos da Credaz em `n8n/workflows/clientes/credaz/`, pelo deploy (`scripts/n8n-aplicar-clientes.mjs`, ADR 0053), após aprovação no ambiente `producao`.
- Precondição provada:
  - `npm test` 252/252 e `qualidade` e `integracao` verdes no head do #381;
  - revisão adversarial independente sem bugs, com os achados menores e do security review aplicados;
  - nós do JSON regenerado executados no n8n 2.46.6 local (mesmo digest de produção): POST e PUT levam o corpo, GET sai sem corpo.
- Teste direto na homologação da Crefaz (CPF de teste e dados fictícios): login; cidade Recife/PE (`cidadeId 339`, `ufId 17`, o que confirma a tabela de UF em ordem alfabética do ADR 0100); pré-análise 200 (não 202), aprovada e em Seleção Oferta em cerca de 30 s; produtos (Energia, CELPE 12, tabela 613); vencimento, limite e simulação 200; cancelamento por PUT sem corpo 200. A proposta de teste `1028876072` ficou Cancelada.

## Como desfazer

Reverter o merge e rodar o deploy. A cópia anterior dos fluxos fica em `/var/backups/tria-n8n/` na VM.

## Depois do deploy

1. Pelo WhatsApp de teste (+55 81 9145-1419), com a negociação de teste `6b2af0a7cbefce00210ee8de` no RD sem pausa, refazer a conversa até a pré-análise.
2. Conferir em `credaz.auditoria` (tipo `ferramenta`) que `criar_pre_analise` volta com `http` 2xx e que o retorno da Crefaz chega ao fluxo `Credaz · CFZ · Retorno da financeira` (situação Seleção Oferta).
3. Seguir até a simulação e conferir que o agente oferece prazos. `listar_documentos` só deve ser usado depois da seleção de oferta: em Seleção Oferta a Crefaz responde 400 "Nenhum registro encontrado!".
4. Seleção de oferta e finalização ainda não foram exercitadas contra a Crefaz, porque exigem unidade consumidora real. Se falharem, o motivo agora aparece em `erro_financeira`.
