# SDR da agência no n8n

Dois fluxos em `n8n/workflows/agencia/`, gerados por `n8n/geradores/sdr.py` (não edite o JSON à mão):

- **24/7 · SDR · Atendimento (WhatsApp)**: webhook do Omni, agente Gemini 3.1 Flash Lite com memória no Postgres, resposta em até 3 mensagens curtas com intervalo, atualização do lead e aviso ao time quando pede atendimento humano. Áudio, imagem e arquivo recebem pedido gentil para escrever.
- **24/7 · SDR · Agendar reunião**: ferramenta do agente. Valida horário (seg–sex, 09–18, 30 min), exige que o e-mail apareça escrito pelo lead, limita 15 reuniões por dia, checa duplicidade e agenda livre, cria o evento com Meet, confirma por e-mail e WhatsApp e cria negociação, contato e fonte no RD CRM (Funil Padrão, etapa Apresentação).

## Base de conhecimento

`n8n/conhecimento/agencia-24por7.md` é embutida no prompt na geração. Reflete o site (agencia24por7.com). Mudou o site, serviços, preço mínimo ou prazos: atualize o arquivo e regenere.

Regenerar (ids reais de credencial):

```
python3 -I n8n/geradores/sdr.py n8n/workflows/agencia <canalId> SdrEntradaHook001 SdrPgMemoria0001 Yfk7hZsrVJ1NN9Z8
```

## Regras que o agente segue

Só informa o que está na base; o que não está vai para o especialista. Nunca cita os números do painel de exemplo do site como resultado. Valor da taxa mensal não é público. Verba mínima de anúncios: R$ 5.000 por mês por 3 meses.

## Antes de ativar

Definir o `canalId` do Omni, cadastrar o webhook no Omni com a chave `X-API-Key` (mesmo valor da credencial de entrada) e testar uma conversa real. O fluxo lê o formato padrão do Omni e o clássico da Z-API (ADR 0096).
