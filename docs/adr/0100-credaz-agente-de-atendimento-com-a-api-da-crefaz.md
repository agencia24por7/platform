---
status: proposed
date: 2026-12-22
---
# ADR-0100: Agente de atendimento da Credaz conduz o crédito na conta de luz pela API Parceiro V2 da Crefaz

## Contexto

Dos 415 negócios da Credaz criados de 01 a 22/12/2026, 275 foram perdidos. Os motivos mais comuns foram "Sem retorno do cliente" (129) e "Crédito não aprovado" (83). O atendimento é manual, e o lead do formulário espera horas pelo primeiro contato. A Crefaz oferece a API Parceiro V2 (`api-externo[-stag].crefazon.com.br/api/v2`). Ela cobre o crédito na conta de luz ponta a ponta: pré-análise, ofertas, vencimento, limite, simulação, seleção, documentos e finalização. As rotas que acionam o motor de crédito são assíncronas: respondem 202 e mandam o resultado por webhook para o `urlNotificacao`.

## Decisão

1. Três fluxos novos em `n8n/workflows/clientes/credaz/`, gerados por `n8n/geradores/credaz_atendimento.py`. O JSON não se edita à mão.
   - `Credaz · Atendimento (WhatsApp)`: recebe a conversa pelo Z-API Omni e roda o agente (Gemini, memória no Postgres com a chave `credaz:wa:<telefone>`).
   - `Credaz · CFZ · Ferramentas do agente`: um subfluxo só, chamado por 10 ferramentas, uma por método do produto Energia mais a consulta da proposta. A ação de cada ferramenta é fixa, e o telefone vem da conversa, nunca do modelo. A política de chamada aceita só o fluxo de atendimento.
   - `Credaz · CFZ · Retorno da financeira`: recebe o webhook da Crefaz. A cada 10 minutos, consulta de novo o que ficou pendente (a rota de processamento é o plano B da própria documentação).
2. O modelo não move etapa e não fecha negócio. Quem move a etapa é o código: as ferramentas e o retorno, sempre para a frente, conforme a situação da proposta. Ganha e perdida vêm só da situação lida na API ("Operação Paga", "Negada", "Cancelada"). Na ganha, o fluxo grava "Valor liberado (R$)" com o valor contratado, de onde a conversão de venda (ADR 0099) lê o valor.
3. Regra do valor. Simular outro valor ou receber um limite novo menor que a oferta escolhida invalida a oferta, volta a etapa para "Condições comerciais" e exige simular e selecionar de novo antes de finalizar. A parcela enviada vem da simulação vigente, nunca do texto do modelo. É a única volta de etapa permitida.
4. Toda proposta criada vai na hora para o card do RD: campos "CFZ - Proposta", "CFZ - Situação", "CFZ - Oferta", "CFZ - Unidade consumidora" e "Valor" (valor simulado, ADR 0099). O estado técnico completo (convênio, tabela, vencimento, limite, simulação, documentos) fica em `credaz_cfz_estado`, no Postgres do n8n, porque não cabe em campo de texto do RD. As ferramentas leem esse estado antes de chamar a API, e a consulta da proposta usa o que está gravado, salvo pedido explícito (no máximo a cada 10 minutos).
5. Escrita que não pode repetir (pré-análise, seleção e finalização) reserva uma chave única em `credaz_cfz_operacoes` (`insert … on conflict do nothing`) antes de chamar a API. É o mesmo objetivo da trava do ADR 0095, com a atomicidade do próprio banco. Se o desfecho for desconhecido (sem resposta ou erro 5xx), a operação não se repete sozinha. Se a API recusar com erro 4xx, a reserva é liberada para a correção.
6. O retorno nunca confia no corpo do webhook, que não tem assinatura. Ele usa o webhook só como gatilho, procura a proposta nas tabelas próprias (proposta desconhecida é descartada) e relê processamento e proposta na API antes de agir. Cada mudança é processada uma vez (`credaz_cfz_eventos`), e cada aviso ao lead sai uma vez só.
   - Quando o corpo traz um processo, a proposta vem só da operação que registramos para esse processo. Se o corpo trouxer outra proposta, ou um processo que não é nosso, o evento é descartado. Quando a API devolve o processo de outra proposta, o resultado é ignorado.
   - O que sobra: quem conhece a URL só consegue fazer o fluxo reler propostas que já são nossas. O custo são chamadas a mais à API. A documentação não oferece assinatura nem header próprio no `urlNotificacao`.
7. Arquivo do lead: o fluxo só baixa de URL https em hosts de mídia conhecidos (`MIDIA_HOSTS` no gerador: `z-api.io` e `whatsapp.net`; um bucket de armazenamento entra só pelo nome exato, nunca por sufixo de nuvem, que pode resolver para endereço interno), lida de campos de URL com nome exato e conferida de novo antes do download. Nenhuma chamada segue redirecionamento. Antes de baixar, um HEAD confere o Content-Length: ausente ou acima de 5 MB, o arquivo é recusado sem ser baixado (um lead pode mandar um PDF de até 2 GB pelo WhatsApp). Depois do download, o tamanho é conferido de novo antes de carregar o arquivo em memória. O n8n não interrompe um download no meio, então o limite depende do Content-Length informado pelos hosts da lista, que são do provedor.
8. O time assume a conversa quando quiser. `#pausar` enviado do WhatsApp da Credaz pausa o agente naquele número por 7 dias, e `#bot` religa. Quando o lead pede uma pessoa, o fluxo cria uma tarefa no RD e pausa o agente por 24 horas.
9. Credenciais novas: `Credaz · CFZ · login` (Custom Auth, com login, senha e apiKey no corpo do login; o token de 12 horas é obtido a cada uso e não é guardado) e `Credaz · Atendimento · entrada do webhook`. Enquanto o id delas for `a-definir…`, o deploy recusa os fluxos (ADR 0053).

## Riscos conhecidos e aceitos

- O agente coleta dados sensíveis de um público vulnerável (CPF, RG, nome da mãe, conta bancária). Esses dados vão para a memória da conversa, para a Crefaz e para o fornecedor do modelo. O RIPD da Credaz precisa da versão 2 antes de ir para produção. As tabelas novas guardam só ids, a URL do arquivo e o estado da proposta. Mensagens e arquivos são apagados em 30 dias, e eventos em 90.
- A confirmação do lead antes de selecionar e finalizar é por texto, interpretado pelo modelo. O código limita o dano: o modelo não escolhe a parcela, e a mesma operação não se repete.
- Confirmado na documentação (22/12): os códigos de ocupação da rota `contextos/ocupacoes` são os que o fluxo usa (1 Assalariado, 2 Funcionário Público, 3 Aposentado, 4 Pensionista, 5 Autônomo, 6 Profissional Liberal, 7 Empresário, 8 Outros). O telefone segue o exemplo da documentação, só números com DDD e sem o 55; o WhatsApp entrega celular brasileiro sem o nono dígito (`55 81 9999-0000`), então o fluxo devolve o 9 a todo número de 10 dígitos que começa em 6 a 9 depois do DDD. Fixo (2 a 5) fica com 10 dígitos.
- Pontos não confirmados na documentação, a validar em homologação: o login aceitar credencial Custom Auth no corpo, `profissaoId` igual ao `ocupacaoId`, `bancario.conta = 1`, a tabela de UF em ordem alfabética (o exemplo bate com SP = 25 e PR = 16), o campo e o host da URL do arquivo no webhook do Omni (se o host não estiver em `MIDIA_HOSTS` ou houver redirecionamento, o envio de documento falha de forma segura) e o fechamento de negócio pela API v1 do RD (`win`, `deal_lost_reason_id`).
- Duas mensagens simultâneas de um número sem negócio criam um negócio só (reserva). A segunda conversa segue sem contexto até a próxima mensagem.
- Mudanças de etapa feitas pelo agente disparam as tarefas por etapa e as conversões para a Meta, como as feitas à mão.

## Consequências

- O lead do formulário vai para o agente pelo botão do WhatsApp na tela final do formulário. O agente acha o negócio pelo telefone e não repete as perguntas do formulário.
- Operação, implantação e o que fica fora da v1: `docs/credaz-atendimento.md`.
