# Agente de atendimento da Credaz (crédito na conta de luz)

Decisão: ADR 0100. Três fluxos em `n8n/workflows/clientes/credaz/`, gerados por `n8n/geradores/credaz_atendimento.py` (não edite o JSON à mão). A base do agente é `n8n/conhecimento/credaz.md`.

## Ponta a ponta

1. O lead preenche o formulário de luz na Meta. O fluxo `Credaz · Lead Meta → RD` cria o negócio com titular, conta em dia e ocupação.
2. Na tela final do formulário, o botão abre o WhatsApp da Credaz com uma mensagem pronta. O Z-API Omni entrega a mensagem ao webhook do `Credaz · Atendimento (WhatsApp)`.
3. O fluxo descarta mensagem repetida, mensagem de grupo e número pausado, guarda foto ou PDF e acha o negócio pelo telefone. Se não houver negócio, cria um com a fonte Digital e o produto conta de luz. Depois lê o estado da proposta e chama o agente.
4. O agente segue o passo a passo da API e usa as ferramentas:

| Ferramenta | Rota da API | Grava |
|---|---|---|
| criar_pre_analise | POST propostas/pre-analise (assíncrona) | nº da proposta no RD na hora, etapa Análise de crédito |
| listar_ofertas | GET propostas/{id}/produtos-ofertados | convênio, tabela e renda presumida (estado) |
| calcular_vencimento | POST propostas/{id}/calculo-vencimento | vencimento |
| consultar_limite | POST propostas/{id}/limite-credito | limite |
| simular_oferta | POST propostas/{id}/simulacao-credito | simulação; valor diferente invalida a oferta e volta para Condições comerciais |
| selecionar_oferta | PUT propostas/{id}/produtos-ofertados/{produto} (assíncrona) | oferta, unidade consumidora e "Valor" no RD |
| listar_documentos | POST Propostas/tipos-documentos | lista de documentos |
| enviar_documento | PUT propostas/{id}/documento | documento enviado, etapa Coleta de dados |
| finalizar_proposta | PUT propostas/{id}/proposta-credito (assíncrona) | etapa Proposta no banco |
| consultar_proposta | GET propostas/{id}/proposta-credito | situação; lê o CRM antes, a API no máximo a cada 10 min |

5. O `Credaz · CFZ · Retorno da financeira` recebe o webhook, relê processamento e proposta na API e então age. Ele atualiza o RD, avisa o lead no WhatsApp, registra o aviso na memória do agente e, em caso de pendência, cria tarefa para o time.
6. Situação da financeira e etapa do RD:

| Situação | Etapa |
|---|---|
| Pré-análise | Análise de crédito |
| Seleção Oferta | Condições comerciais |
| Aguard. Cadastro | Coleta de dados |
| Aguard. Análise, Em Análise, Proposta Pendente, Fila Contato | Proposta no banco |
| Aguard. Assinatura, Aguard. Efetivação, Fila Pagamento | Aprovado |
| Operação Paga | Ganha, com "Valor liberado (R$)" |
| Negada, Cancelada | Perdida ("Crédito não aprovado") |

## O time no controle

- **Pelo card (preferido):** o campo `Agente IA - pausado até` manda. Escreva uma data futura (`dd/mm/aaaa hh:mm`, ou só a data, que vale até 23:59) para pausar; apague para religar. Vale a partir da próxima mensagem do lead.
- **Pelo WhatsApp:** `#pausar` enviado pelo WhatsApp da Credaz, dentro da conversa com o lead, pausa o agente para aquele número por 7 dias. `#bot` religa. O comando vai para o card na próxima mensagem do lead.

## O RD é a fonte da verdade (ADR 0101)

| Campo da negociação | Quem decide | O que acontece se o time editar |
|---|---|---|
| `Valor` | time e lead | um valor novo derruba a oferta, volta para "Condições comerciais" e o agente simula de novo com o lead |
| `Agente IA - pausado até` | time | pausa ou religa o agente |
| `CFZ - Proposta`, `CFZ - Situação`, `CFZ - Oferta`, `CFZ - Unidade consumidora`, `CFZ - Pré-análise`, `CFZ - Limite (R$)`, `CFZ - Vencimento`, `CFZ - Prazo (meses)`, `CFZ - Parcela (R$)`, `CFZ - Documentos` | Crefaz (espelho) | nada; o fluxo regrava o valor certo no passo seguinte |

Antes de responder, o agente confere todos os contatos do RD com aquele WhatsApp e lê até 5 outras negociações do número (ganhas, perdidas e abertas).
- Quando o lead pede uma pessoa, o fluxo cria uma tarefa no RD e pausa o agente por 24 horas.
- Cancelar proposta fica com o time, no portal da Crefaz. O agente não cancela.

## Implantação (passos do humano)

1. **Crefaz:** pedir ao gerente comercial login, senha e API Key da API Parceiro V2, de homologação e de produção.
2. **RD da Credaz** (feito em 22/12/2026): 11 campos de negociação. Os 4 do ADR 0100 (`CFZ - Proposta`, `CFZ - Situação`, `CFZ - Oferta`, `CFZ - Unidade consumidora`) e os 7 do ADR 0101. O fluxo acha os campos pelo nome exato; não renomeie.
3. **n8n, credenciais:**
   - `Credaz · CFZ · login`, do tipo Custom Auth, com o JSON `{"body": {"usuario": {"login": "…", "senha": "…", "apiKey": "…"}}}`.
   - `Credaz · Atendimento · entrada do webhook`, do tipo Header Auth, nome `X-API-Key` e um valor aleatório longo.
4. **Z-API Omni:** criar o canal do número (81) 99401-7872 e anotar o `canalId`. Cadastrar o webhook de mensagens recebidas para `https://n8n.agencia24por7.com/webhook/credaz-omni-entrada-9d2c4a7e1b36`, com o header `X-API-Key`. Ativar o envio das mensagens enviadas pelo próprio número, que é o que faz `#pausar` e `#bot` funcionarem.
5. **Regerar** com os ids reais, primeiro em homologação:
   ```
   python3 -I n8n/geradores/credaz_atendimento.py n8n/workflows/clientes/credaz <canalId> <idCredEntrada> <idCredCfz> homologacao "Sergio Gabriel" 81994017872
   ```
6. **Importar uma vez** os 3 JSONs no n8n, inativos e com os ids do manifesto (`CredazAtendWa0001`, `CredazCfzFerram01`, `CredazCfzRetorn01`). Depois disso, o deploy aplica as mudanças (ADR 0053).
7. **Testar em homologação** com um negócio "Teste…" do começo ao fim. Na mesma rodada, validar os pontos em aberto do ADR 0100.
8. **Ir para produção:** regerar com `producao`, mergear, ativar o retorno e o atendimento e colocar o botão do WhatsApp na tela final do formulário de luz qualificado (Gerenciador de Anúncios).

## Fora da v1

- Crédito do Trabalhador, CP Veículo e CDC Energia (rotas próprias na API).
- Primeira mensagem ativa para o lead do formulário: na v1, quem abre a conversa é o lead, pelo botão.
- Áudio: o agente pede que o lead escreva.
