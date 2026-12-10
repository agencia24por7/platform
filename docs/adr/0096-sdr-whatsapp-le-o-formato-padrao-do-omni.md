---
status: accepted
date: 2026-12-09
---
# ADR-0096: O SDR do WhatsApp lê o formato padrão do Omni e continua aceitando o formato clássico da Z-API

## Contexto

Na troca de canal (ADR 0090, PR #345) o webhook de entrada do SDR passou a receber os eventos do Z-API Omni. O nó "Normalizar" do fluxo `24/7 · SDR · Atendimento (WhatsApp)` só entendia o formato clássico da Z-API (`type`, `phone`, `messageId` e `text.message` na raiz).

No primeiro teste em produção (09/12/2026) o webhook da conta respondeu 200, mas o SDR não respondeu: o Omni entrega o webhook da conta sempre no formato padrão dele, com a mensagem em `message.contents[]`. A documentação do Omni diz que o campo de formato (`Z_API`) vale só para webhooks de canal. Como a execução termina sem erro, ela não é guardada (ADR 0092) e a falha fica invisível.

Segundo teste (10/12/2026), já com o formato tratado, o SDR continuou mudo. No fluxo do WhatsApp o nó `Config` fica entre o webhook e o `Normalizar` e devolve só `{ canalId }`. O `Normalizar` lia `$input`, que era a saída do `Config`, e nunca via o corpo do webhook, em nenhum formato. O teste anterior passava o corpo em `$input` e não reproduzia o caminho real.

## Decisão

1. O "Normalizar" lê os dois formatos. No formato padrão do Omni: telefone em `message.sender.identifier`, id em `message._id`, texto em `message.contents[0].message`, tipo do evento em `contents[0].external_information.webhook_type`, mensagem própria em `metadata.from_me` e grupo em `internal_information.group_id` ou `group_name`.
2. A regra de ignorar não muda: mensagem própria, de grupo, de newsletter ou lista de transmissão, evento que não é `ReceivedCallback`, sem texto (áudio, imagem e vídeo sem legenda viram o pedido para o lead escrever), telefone curto ou sem id.
3. O `Normalizar` lê o corpo pelo nome do nó do webhook (`$('WhatsApp (Omni)')`), não pelo `$input`. O teste passa em `$input` só a saída do `Config`, como no fluxo.
4. O formato clássico segue aceito, para o caso de o webhook voltar a ser de canal com formato `Z_API`.

## Riscos conhecidos e aceitos

- O formato padrão do Omni é próprio da plataforma. Se ele mudar, a mensagem é descartada sem erro. O teste `tests/sdr-fluxos.test.mjs` fixa o corpo observado em produção; a conferência prática é mandar um "oi" depois de cada mudança do Omni.
- Mensagem só com tipos que não são texto nem mídia comum (contato, botão, formulário) é ignorada.
- Só o primeiro item de `contents` é lido.

## Consequências

- Só `sdr-atendimento.json` muda no JSON gerado. Os outros fluxos do SDR ficam iguais.
- O deploy aplica o fluxo pelo manifesto (ADR 0053). Não há mudança de credencial nem de webhook: o webhook de entrada precisa continuar com o header `X-API-Key` igual ao da credencial "24/7 · SDR · entrada do webhook".
