# Release: agente de atendimento da Credaz com a API da Crefaz (ADR 0034, ADR 0100)

## O que entra

- Fluxos novos `Credaz · Atendimento (WhatsApp)`, `Credaz · CFZ · Ferramentas do agente` e `Credaz · CFZ · Retorno da financeira`, com o gerador, a base `n8n/conhecimento/credaz.md`, o teste `tests/credaz-atendimento.test.mjs` e as entradas no manifesto.
- Tabelas `credaz_*` no Postgres do n8n, criadas pelos próprios fluxos (`create table if not exists`).

## O que não muda

- Os fluxos atuais da Credaz (Lead Meta → RD, tarefas, conversões, conciliação e coletor) e os do SDR da agência.

## Antes de mergear

1. Os passos 1 a 7 de `docs/credaz-atendimento.md` concluídos: credenciais criadas, JSON regerado com os ids reais (nenhum `a-definir` nos arquivos) e os 3 fluxos importados com os ids do manifesto, inativos.
2. Teste ponta a ponta em homologação com um negócio "Teste…", com os pontos em aberto do ADR 0100 conferidos.
3. RIPD da Credaz na versão 2, aprovado pela Credaz.

## Depois do deploy

1. Ativar o `Credaz · CFZ · Retorno da financeira` e depois o `Credaz · Atendimento (WhatsApp)`. O subfluxo de ferramentas é ativado pelo deploy (`ativar`).
2. Mandar "oi" de um número de teste e conferir a resposta, o negócio no RD e o `#pausar` / `#bot`.
3. Colocar o botão do WhatsApp na tela final do formulário de luz qualificado.

## Reversão

Desativar o `Credaz · Atendimento (WhatsApp)` no n8n. As propostas em andamento continuam no portal da Crefaz e o time segue à mão. Para retirar os fluxos, reverter o merge. As tabelas `credaz_*` podem ficar: só os fluxos novos as usam.
