---
status: proposed
date: 2026-12-22
---
# ADR-0102: Auditoria da conversa no schema `credaz` e travas de crédito no código

## Contexto

Uma revisão completa dos 8 fluxos da Credaz foi conferida contra a documentação da API Parceiro V2 da Crefaz (66 páginas). Ela encontrou três grupos de problemas:

1. **Não havia registro de auditoria.**
   - Execuções com sucesso não ficam salvas (`saveDataSuccessExecution: none`).
   - A memória do agente (`n8n_chat_histories`) pode ser alterada, guardava blocos de contexto inteiros, misturava pessoas que usam o mesmo número e nunca era apagada.
   - Não havia prova do "sim" do lead à oferta.
2. **Regras de crédito existiam só no prompt:**
   - situação da proposta em que cada ação é permitida;
   - nome do proponente;
   - titularidade da conta de luz e da conta bancária;
   - pré-aprovação antes das ofertas;
   - valores aceitos pela tabela da financeira;
   - profissão.

   Pela documentação, `PUT produtos-ofertados` e `PUT proposta-credito` também atualizam uma proposta que já existe. Por isso, uma chamada fora de hora mudaria um contrato já aprovado.
3. **Confiabilidade:**
   - reservas que nunca eram liberadas;
   - evento da financeira marcado como tratado antes dos efeitos;
   - gravações concorrentes do estado;
   - consulta da proposta engolindo a mudança de situação.

## Decisão

1. **Schema próprio `credaz` no Postgres do n8n.** As tabelas `public.credaz_*` são movidas e renomeadas na primeira execução de "Garantir tabelas", sem perder dados: `credaz.wa_*` e `credaz.cfz_*`. A migração é idempotente, protegida por lock consultivo e registrada em `credaz.versao_esquema`. O Postgres foi escolhido em vez do S3 porque a infraestrutura é GCP e não há chave AWS no n8n.
2. **`credaz.auditoria`, tabela só de inclusão.**
   - **Uma linha por fato.** Os tipos de fato são:
     - `entrada`: mensagem do lead;
     - `saida`: resposta do agente ou aviso do retorno;
     - `ferramenta`: pedido e resposta de cada chamada;
     - `aceite`: oferta e mensagem do lead que a aceitou, em `selecionar_oferta` e `finalizar_proposta`;
     - `retorno`: evento da financeira;
     - `comando`: `#pausar` ou `#bot` do time.
   - **Campos de cada linha:** horário, telefone, negociação, proposta, `message_id`, id da execução, fluxo, versão do prompt (hash) e modelo.
   - **Proteção contra alteração:** cada linha leva o hash da anterior (`hash_anterior` e `hash`, SHA-256). Um gatilho barra `update` e `truncate`. Também barra `delete`, exceto de linhas com mais de 5 anos.
   - **Dado pessoal:** a auditoria guarda a conversa inteira, mas com máscara. Sequências de 5 dígitos ou mais (CPF, RG, conta, CEP, telefone, número da instalação) viram `***25`. Datas com ano até 2019 viram `[data]`, e-mails viram `[e-mail]`. Valores com `R$` ficam.
     - No pedido das ferramentas, só os campos de uma lista de campos não pessoais ficam abertos (prazo, valor, cidade, banco…); os demais viram `***` mais os 2 últimos caracteres.
     - O SHA-256 da linha é calculado sobre o conteúdo já mascarado. Um hash do pedido completo seria reversível por força bruta no caso de um CPF, por isso não é guardado.
     - O conteúdo de documento em base64 nunca é guardado.
     - O texto original da mensagem do lead fica só em `credaz.wa_mensagens.texto`, e o texto original de cada resposta enviada fica só em `credaz.wa_saidas`. Os dois são apagados em 30 dias. O agente lê a conversa a partir da primeira tabela, e a trava de aceite confere a oferta a partir da segunda.
     - O titular não pode pedir que se apague a auditoria antes do prazo, porque ela é guarda por obrigação legal (art. 16, I, da LGPD). Como ela não tem documento nem dado bancário em claro, o que fica é o mínimo para provar o atendimento.
3. **A memória do agente vem da auditoria.** O nó de memória do LangChain saiu. O contexto traz as últimas falas de lead e agente (30 dias). A mensagem atual vai entre `<mensagem_do_lead>` e `</mensagem_do_lead>`, com `<` e `>` neutralizados. As sessões `credaz:wa:*` de `n8n_chat_histories` são apagadas pelo relógio.
4. **Uma vez por telefone (`credaz.vez`).** O turno do agente e o retorno da financeira esperam a vez, até cerca de 60 s, antes de ler e gravar o estado. A vez expira em 5 minutos. Mensagens seguidas são respondidas juntas no turno da mais nova.
5. **Travas no código (Planejar):**
   - **Escrita só com a situação relida na Crefaz** (`GET proposta-credito`) e numa fase permitida:
     - selecionar: Pré-análise, Seleção Oferta ou Aguard. Cadastro;
     - documentos e finalizar: Seleção Oferta, Aguard. Cadastro ou Proposta Pendente.
     Se não for possível confirmar a situação, a ferramenta recusa.
   - **Pré-análise:** exige o nome completo dito pelo lead (pelo menos duas palavras) e `titular=sim` confirmado na conversa. O nome também é gravado no contato do RD.
   - **Ofertas:** só com a pré-análise aprovada. Se a pré-análise der erro técnico, ela pode ser refeita: uma nova proposta é criada e a anterior é cancelada com `PUT cancelamento`.
   - **Valor:** é ajustado para o valor permitido de `tabelaJurosValores` logo abaixo do pedido.
   - **Aceite conferido no código:** `selecionar_oferta` e `finalizar_proposta` leem a última mensagem enviada ao lead e todas as mensagens dele depois dela.
     - Uma mensagem que falhou no envio não conta como mostrada.
     - A mensagem mostrada precisa ter o valor e o par prazo e parcela ("20x de R$ 279,40") exatos da oferta (da simulação vigente, para selecionar; da oferta escolhida, para finalizar). Uma oferta simulada depois daquela mensagem tem outros números e não passa.
     - A última resposta precisa ser curta (até 60 caracteres), sem pergunta, sem ressalva ("não", "mas", "antes", "qual", "mais", "menos", "outra"…) e sem nada além de palavras de concordância. Palavras de ressalva valem em qualquer flexão ("cancelar", "mudei", "pensando"). As mensagens anteriores, ainda sem resposta, só podem ser saudação ou concordância curta com o mesmo prazo; qualquer outra coisa recusa. Todas ficam no registro do aceite.
       - Para selecionar, a resposta precisa dizer o prazo ("20x"). Um "sim" sozinho só vale quando a mensagem não citou nenhum outro prazo nem outra parcela da simulação, em qualquer redação.
       - Em qualquer caso, a mensagem mostrada não pode citar outro valor em reais além do valor da oferta e das parcelas da simulação, nem outro par com o mesmo prazo. Finalizar segue a mesma regra, aceitando só o valor e a parcela da oferta escolhida. Valor e parcela precisam estar escritos com `R$`. Do resto da mensagem, tiram-se os valores com `R$`, os percentuais, as datas, os prazos da simulação e dois contextos permitidos: ordinal (`1ª`) e "dia 10" ou "30 dias". A conferência usa o texto realmente enviado ao lead, sem máscara, guardado em `credaz.wa_saidas` (ligado à linha de auditoria e apagado em 30 dias). Ler a versão mascarada da auditoria esconderia o significado de um número ("proposta 20.000" vira "proposta ***00"). Qualquer outro número que sobre recusa o aceite. Também recusam um valor por extenso ("mil", "cem", "reais"…) e um número sem `R$` logo depois de um prazo. A regra recusa o que não sabe explicar, em vez de listar formatos de dinheiro. Outro número recusa.
       - Para finalizar, só "sim", "confirmo", "aceito", "correto" ou "pode seguir/enviar", sem números.
     - Se a regra não for cumprida, a ferramenta recusa e pede ao agente que mostre a oferta e espere. Se ela for cumprida, o aceite é gravado com o texto mostrado, a resposta e a regra aplicada.
   - **Finalizar exige:**
     - profissão mapeada para a tabela oficial (`n8n/conhecimento/crefaz-profissoes.json`, 360 itens);
     - conta bancária no nome do lead;
     - tempo de conta e de emprego informados.
   - **Documento:** o arquivo enviado é o da própria mensagem (`message_id`), não "o último".
   - **Lista de ofertas:** `bloqueio` e `produtosNegados` param o agente.
6. **Aviso inicial por código.** Na primeira resposta a um número, o sistema envia um texto fixo: assistente virtual (robô), uso dos dados pela LGPD e opção de falar com uma pessoa.
7. **Confiabilidade:**
   - **Consultar a proposta só lê.** Se a situação mudou, a ferramenta chama o fluxo de retorno, que decide e avisa.
   - **Evento da financeira:**
     - entra como `processando`;
     - os efeitos acontecem (RD, encerramento, tarefa, WhatsApp e só então o estado);
     - depois vira `feito` ou `falhou`. `falhou` volta a ser processado e dispara um alerta.
     - Se o WhatsApp falhar, o aviso não é marcado como enviado. Se o RD falhar, a situação anterior é mantida para nova tentativa.
   - **Operação sem resposta da Crefaz** (`desconhecida`): depois de 30 minutos, vira `conferir`, com tarefa no RD. Ela é liberada em 48 horas.
   - **Criação da negociação:** a chave inclui a última negociação do número e é liberada se o POST falhar. Um contato que já existe é reaproveitado (`deal_ids` no contato) em vez de duplicado.
   - **Relógio:** passa de 10 para 2 minutos.
   - **Prazo das tarefas:** é calculado em dia útil e horário comercial, sem o erro da virada do mês.
   - **"Valor liberado (R$)":** vem de `operacao.valorSolicitado` da consulta da proposta.
8. **Não foi feito:**
   - **Guardar o token da Crefaz para reaproveitar o login.** O token daria acesso à API por 12 horas a quem lesse o banco. Fazer login a cada ferramenta custa uma chamada a mais, mas não guarda segredo fora do cofre de credenciais.
   - **Mudar os nomes dos eventos enviados à Meta.** Eles alimentam as conversões configuradas no Gerenciador de Anúncios. A decisão fica no RIPD.

## Riscos e pendências

- **Para conferir em homologação:**
  - se `deal_ids` no `PUT contacts` substitui ou acrescenta (o fluxo manda a lista completa);
  - o significado de `bloqueio`;
  - qual campo é o valor liberado (`operacao.valorSolicitado` ou `operacao.operacao`);
  - se, quando a pré-análise dá erro, a Crefaz prefere uma proposta nova ou o reenvio na mesma.
- **Retenção:** os 5 anos da auditoria são um ponto de partida. O prazo, a base legal e quem pode consultar dependem do jurídico e do contrato com a Crefaz.
- **Limite da proteção:** o dono do banco consegue desligar o gatilho. O encadeamento por hash não impede essa alteração, mas faz ela aparecer. Uma cópia diária para um bucket com retenção travada fica como próximo passo, se o jurídico exigir.
- **Apelidos de profissão:** são um mapeamento nosso (por exemplo, "aposentado" vira `196 INSS`) e precisam ser validados com a Crefaz.

## Consequências

- O atendimento passa a ter um registro completo e verificável por telefone, negociação e proposta.
- As regras de crédito não dependem mais de o modelo obedecer ao prompt.
- O fluxo do atendimento passa de 68 para 85 nós, o das ferramentas de 44 para 61 e o do retorno de 38 para 53.

## Adendo: trava de promessa na saída do agente (22/12/2026)

O prompt pede ao agente que não prometa crédito, mas instrução ao modelo não é garantia. Por isso toda resposta passa,
antes do envio, pelo nó `Preparar resposta`, que relê o estado da proposta em `credaz.cfz_estado` (nó `Estado após o
agente`, porque as ferramentas mudam o estado durante a resposta) e bloqueia a mensagem quando ela:

- promete crédito: "garantido", "100%", "aprovação certa", "com certeza vai aprovar", "sem consulta", "liberado",
  "depositado", "cai na conta";
- diz "aprovado" ou "pré-aprovado" sem a pré-análise aprovada pela Crefaz. Só passa "pré-análise foi/está/saiu
  aprovada", e só com `pre === true`. A negação só é aceita quando governa o verbo direto ("não foi aprovada", "ainda
  não foi liberado"): "Não se preocupe, seu crédito foi aprovado" é bloqueada;
- tem número que não está explicado. A conferência falha fechada: tirando datas, horas, percentuais, prazos ("12x",
  "12 parcelas", "30 dias"), ordinais, "dia N" e contagens até 31 sem centavos, todo número da resposta, com ou sem
  "R$", precisa ser valor da Crefaz (limite, simulação, oferta escolhida). Os valores em dinheiro ("R$", "reais",
  "mil", "k", "milhão", "Nx de V", milhar separado por espaço) são lidos antes de qualquer outra coisa e nunca contam
  como contagem pequena; um número perto de "parcela", "limite", "valor", "taxa" ou "por mês" também não. Centena e
  "mil" por extenso bloqueiam em qualquer lugar, e número por extenso perto de limite, valor, parcela ou taxa também. Um número que o lead escreveu só passa numa frase que é exatamente um
  eco ("vou simular R$ X pra você", "você pediu R$ X, certo"), com o limite da Crefaz já conhecido e o valor abaixo
  dele.

- tranquiliza sobre o resultado: "vai dar certo", "fica tranquila que o crédito sai", "não se preocupe com a
  análise", "é só aguardar o dinheiro".

O agente também não se apresenta como quem decide. O prompt diz que ele não é responsável pela oferta nem pela
aprovação, o aviso inicial (enviado por código) diz que quem analisa, aprova e define as condições é a Crefaz, e
toda mensagem com valor em reais ganha, por código, uma última parte fixa: quem decide é a Crefaz e os valores não
garantem a aprovação.

Bloqueada, a mensagem não sai. O lead recebe um texto fixo: o agente não garante aprovação, valor nem prazo, e quem
decide é a Crefaz. Junto vai a última pergunta da resposta original, se ela passar sozinha na trava e não tiver
número; se não houver uma, vai "Podemos seguir com o seu pedido?". A auditoria guarda o motivo e a resposta original
mascarada.

Revisão de 22/12/2026, depois do 1º teste real: a trava **não** passa mais a conversa para o time. Antes, todo
bloqueio virava `chamar_humano` (tarefa e pausa de 24 h), e um lead que só pediu garantia de aprovação perdia o
atendimento. Agora o agente só chama o time quando o lead pede uma pessoa explicitamente, ou nos casos de sistema
(negociação encerrada ou não encontrada, outro pedido aberto, falha técnica). A tarefa no RD diz se foi pedido do
lead ou falha técnica, e o texto ao lead promete retorno "no horário de atendimento", não "em instantes".

A trava erra para o lado seguro: uma frase legítima que caia num padrão também é trocada pelo texto fixo.

Duas travas a mais, de 22/12/2026, depois do teste até a pré-análise:

- **Promessa de ação sem ferramenta.** O agente respondeu "Vou tentar enviar… Só um instante" sem chamar nenhuma ferramenta, e o lead ficou esperando por nada. Agora o nó do agente devolve os passos intermediários. Se a resposta promete uma ação imediata ("vou tentar/enviar/consultar…", "só um instante") e nenhuma ferramenta rodou naquela vez, a resposta é trocada por um texto honesto pedindo para o lead mandar de novo.
- **Transbordo sem pedido.** O agente decidiu sozinho chamar o time depois de falhas da financeira. `chamar_humano` só vale se a mensagem do lead pedir uma pessoa (pessoa, atendente, vendedor, Sergio, "falar com alguém"), sem negação, ou nos casos de sistema (negociação encerrada ou não encontrada). Fora disso, o estágio volta a `conversando` e o lead ouve que pode pedir uma pessoa quando quiser.

As duas ficam na auditoria como `bloqueio`, com o motivo e a resposta original mascarada. A frequência desses
bloqueios é conferida na homologação e no começo da produção. Avisos de aprovação e de liberação ao lead saem só do
`Credaz · CFZ · Retorno da financeira`, por código, a partir da situação lida na Crefaz.
