---
status: accepted
date: 2026-11-28
---
# ADR-0077: Ferramentas e saída estruturada por capacidade do fornecedor, e cache de recusa por nível (24K-132)

Supera o ADR 0067 §5 e §7 só no ponto em que as ferramentas do Brain iam ao fornecedor Google junto da saída estruturada. Complementa os ADRs 0063, 0066 (três degraus de saída) e 0076.

## Contexto
Prova ponta a ponta local (Postgres com migrações, app e worker reais, chave pela Config da IA, `gemini-2.5-flash`), repetida duas vezes. Com as correções de prompt e de esquema a redação passou a gerar saída válida, mas o plano seguia sem concluir por transporte:
- 8 de 12 tentativas: HTTP 200 com `finishReason=MALFORMED_FUNCTION_CALL`, 0 tokens, cerca de 28 s. A tarefa `strategy_plan` declara `brain_consultar_catalogo` e `brain_consultar_item` e a porta as enviava sempre junto de `Output.object` ou `Output.json`.
- 4 de 12: o grupo `g1` teve o esquema completo recusado ("too many states"), o relaxado recusado ("too much branching") e o JSON livre recusado ("Function calling with a response mime type: 'application/json' is unsupported"), de novo por causa das ferramentas.
- Sondagem direta de texto livre, sem ferramentas, funcionou nas 4 chamadas: chave, cota e modelo estavam bem.

## Decisão
1. **Capacidade por fornecedor.** `ferramentasParaOFornecedor` (porta do AI SDK) devolve lista vazia para os fornecedores em `FORNECEDORES_SEM_FERRAMENTA_COM_SAIDA_ESTRUTURADA` (hoje só `google`, porque o Gemini 2.5 não combina function calling com saída estruturada nem com JSON). Os demais fornecedores continuam recebendo as ferramentas da tarefa, com o último passo sem ferramenta (ADR 0067 §10).
2. **O que se perde e por que é aceito.** No Google a consulta livre do ADR 0067 §5 fica indisponível. O motor já envia o pacote completo e o catálogo compacto em cada chamada (ADR 0067 §2), a URN citada fora de `entradas` continua sendo resolvida pelo motor contra o Brain real antes do Gate (§8) e o Gate não depende do que o modelo diz ter lido. A consulta era complemento, não requisito do plano.
3. **Reabilitar.** Quando um modelo Google passar a combinar as duas coisas (família Gemini 3 em diante), o fornecedor sai da lista por decisão nova, depois de passar na suíte de contrato `scripts/ia-contrato.ts` com saída estruturada e ferramenta na mesma chamada.
4. **Cache de recusa por nível.** A recusa do esquema completo e a do relaxado ficam lembradas por processo (fornecedor, modelo e impressão do esquema; até 200 entradas). Com as duas lembradas a chamada vai direto ao JSON livre; com só a primeira, direto ao relaxado. Antes, cada chamada de um esquema que o fornecedor recusa nos dois níveis pagava dois 400.
5. **Telemetria.** `tipoDoErro` passa a reconhecer `NoOutputGeneratedError` e `RetryError`, além dos tipos do ADR 0076.
6. **Raciocínio `minimal` na redação.** Na terceira rodada, 7 de 12 tentativas terminaram com `finishReason=length` em 99,8% do teto (6.482 a 6.486 de 6.500): o Gemini conta o raciocínio dentro de `maxOutputTokens`, e `low` gastou até 44% do orçamento pensando. Medição direta com o modelo real, mesma saída estruturada de cerca de 3.000 tokens, três chamadas por nível: `low` deu 4.213, 6.486 (truncada) e 4.669 tokens de saída em 20 a 29 s; `minimal` deu 3.000, 3.193 e 3.181 em 16 a 17 s, sem truncar. A tarefa `strategy_plan` passa a declarar `raciocinio: 'minimal'` (supera o `low` do ADR 0066 só para ela). O teto global `TETO_DO_ORCAMENTO` (8.000) não muda: é o controle de custo e segurança de todas as tarefas.
7. **Referência desconhecida em lista é descartada e contada.** Código curto (`e<n>`) que o modelo cita em `evidencias[].urn`, `fontes` ou `prova` e que não existe no pacote da chamada sai da lista antes da validação (`descartarRefsDesconhecidos`, dentro de `esquemaQueAceitaCodigos`); a quantidade vai para `refsDescartados` na linha `strategy.run.step`. Só entra no plano referência verificável contra o pacote, nada é inventado ou normalizado. Se o descarte tira a evidência que o esquema exige, a validação reprova com o caminho exato e o reparo guiado (ADR 0069) cobre a repetição. Texto livre e código desconhecido fora de lista continuam reprovando; URN inteira segue para a conferência do motor contra o pacote (`urn_fora_do_pacote`). Antes, um único código inventado derrubava a etapa inteira, 100 a 230 s e milhares de tokens perdidos.
8. **Id fora do formato não é normalizado no servidor.** Ajustar o id mudaria o dado do modelo e poderia colidir com outro id ou quebrar referências entre seções; a regra de formato fica na instrução (ADR 0076) e na dica do esquema relaxado, e o reparo guiado cobre o resto.

9. **Reparo dentro da chamada para erro de esquema.** Na quarta rodada o modelo errou o esquema em 11 de 12 tentativas (id fora do formato, texto acima do limite, segmento inexistente), com `finishReason=stop`, e cada erro derrubava a tentativa inteira: o motor refazia todos os grupos, até 228 s. Agora `executarIA` repete só aquela chamada, uma vez, com os problemas do esquema em `dados.corrigir` (até 8, caminho e tipo, nunca conteúdo) e uma regra na instrução, com chave de idempotência `<chave>:reparo`. Vale para toda tarefa de IA da Estratégia. Não repara saída truncada (a repetição da etapa usa o teto elástico, ADR 0066), falha do fornecedor, nem o que não traz problema identificado. O reparo é um só por chamada; a repetição por etapa (ADR 0069) e os tetos 2 por etapa e 6 por execução não mudam. A auditoria registra `reparosNaChamada` no passo e a chamada de reparo aparece em `ia[]` com `chamada` terminada em `:reparo`. Custo: uma chamada a mais só quando o esquema falha. Isso estende às demais tarefas o reparo guiado que o ADR 0069 limitava à redação.
10. **Ids já criados vão para a redação.** O pedido de cada grupo de redação traz `idsDisponiveis` (segmentos, canais e metas já redigidos) e a instrução manda citar só esses; `nao_faremos` com teste `publico_proibido` usa um id de `idsDisponiveis.segmentos`. Antes esse dado só ia ao ajuste, e o modelo inventava segmento (2 de 12 tentativas, `rascunho_fora_da_integridade`).

11. **Reserva de tokens pelos passos que podem ocorrer.** O executor reservava `tokensDeSaida × passos` mesmo sem ferramenta no pedido, quando só existe um passo; no Google, sem ferramentas, a redação reservava 3× o que podia gastar. Na quinta rodada isso, somado às falhas (que fecham a reserva inteira), levou um só plano de teste ao teto diário padrão de 2.000.000 tokens (70 chamadas, 27 não ok, pacotes de 19.500 a 38.000 tokens). `tokensReservados` agora usa 1 passo quando o pedido não tem ferramenta; com ferramenta continua `tokensDeSaida × passos`. A regra de capacidade (`ferramentasValemParaOFornecedor`) fica no domínio e é usada pelo executor, para reservar certo, e pela porta.
12. **Plano de mídia nasce com o teto elástico.** Três tentativas da quinta rodada truncaram no grupo do plano de mídia da Meta (6.484 de 6.500 tokens) mesmo com raciocínio `minimal`. As chamadas do grupo `plano_de_midia` passam a usar desde a primeira o teto elástico do ADR 0066 (6.500 × 1,6 = 10.400, abaixo de `TETO_ELASTICO_DE_SAIDA`, 12.000); as demais seguem em 6.500 até uma truncagem. O teto global não elástico (8.000) não muda.
13. **Dica concreta no reparo.** Problema em campo `urn` leva "urn deve ser um único ref de refsValidos, ex.: e12"; `id` com formato inválido leva a regra do id. O reparo repetia o mesmo erro quando só sabia o caminho e o tipo.
14. **Diagnóstico do limite.** A classe `teto_de_chamadas` virou `teto_de_uso_da_organizacao`, porque o limite que bloqueou foi o diário de tokens.

15. **A chamada de correção da mídia inventava nomes de seção.** Na sétima rodada (redação em `gemini-2.5-pro`), os grupos `g0` a `g3` passaram sempre e 9 de 12 tentativas caíram no mesmo erro do plano de mídia da Meta: `campaign_name`, `campaign_objective` e `campaign_status` "na seção fora do catálogo". Reproduzido com o modelo real e o catálogo real: a primeira chamada devolve as cinco seções do catálogo (`campaign`, `adset`, `targeting`, `ad`, `creative`); a chamada de correção, com o aviso genérico "cite só ids que existam em `secoesJaRedigidas` ou neste grupo", devolvia os mesmos campos em seções descritivas inventadas (`campanha_leads`, `conjunto_qualificados`, ...), 45 problemas de seção. Duas camadas: (a) o plano de mídia tem aviso próprio (`AVISO_DE_CORRECAO_DA_MIDIA`) que manda usar sempre a chave de seção de `catalogosDeCampos`; validado com o modelo real, a correção passou a manter as seções certas; (b) `alinharSecoesAoCatalogo` reposiciona, no servidor e antes da validação, cada campo na seção que o catálogo lhe dá (a chave do campo determina a seção), nas duas rotas do plano de mídia (redação e ajuste). Chave que não existe no catálogo fica onde o modelo a pôs e continua reprovando como "campo fora do catálogo"; nenhum valor, justificativa ou evidência muda. A auditoria registra `camposRealocados`.
16. **Observabilidade da referência malformada.** O passo registra `refsMalformadas`, só a contagem por forma (`varios_refs_no_mesmo_campo`, `ref_em_formato_diferente`, `vazia`, `outra`), nunca o valor. Na sétima rodada quase não apareceu, o que indica que os `evidencias.*.urn` inválidos das rodadas em `gemini-2.5-flash` eram do modelo, não de uma forma sistemática de ref.

17. **Ajustes da revisão de segurança.** (a) A reserva de tokens passa a somar a estimativa de entrada (`ceil(tamanho dos dados / 3)`, multiplicada pelos passos quando há ferramenta): a chamada que falha fecha sem uso medido e o livro conta só a reserva, que sem a entrada subestimava o gasto real do teto diário (entradas de 19.500 a 38.000 tokens). (b) O reparo na chamada soma os problemas da tentativa anterior da etapa (`corrigir`) aos do esquema, e é pulado quando `agora + tempo máximo da tarefa` passa do limite do passo, deixando a falha seguir para a repetição da etapa. (c) O descarte de referência desconhecida vale só para as chaves `evidencias`, `fontes` e `prova`.

## Riscos residuais da revisão
- O descarte parcial de evidência pode deixar uma afirmação só com a prova contrária; o esquema barra quando a lista exigida fica vazia, mas não quando sobra só evidência `contra`. Exigir ao menos uma evidência a favor fica para o gate.
- `refsDescartados` e `refsMalformadas` podem sair infladas: o esquema com callbacks roda na validação da porta e de novo no motor. É telemetria de diagnóstico, não decisão.
- O custo real de uma chamada que falha continua estimado: o fornecedor não devolve uso nas falhas de validação que a porta trata; levar o uso medido até o fechamento da reserva fica como melhoria.

## Limite da prova local
Os campos obrigatórios e verificados pela API do catálogo da Meta (`adset_campaign_id`, `ad_adset_id`, `ad_creative`, `creative_page_id`, `creative_instagram_user_id`, `adset_po_pixel_id` e semelhantes) só podem ser preenchidos com dado do Brain do cliente (conexão, página, pixel); sem o dado, o modelo marca `a_confirmar`, que o gate recusa em campo verificado, e o plano de mídia não fecha. A organização de teste da prova local, montada com dados sintéticos, não tinha esses identificadores, então a prova não prova o plano de mídia da Meta de ponta a ponta; o cliente real de produção os tem.

## Consequências
- Plano no Gemini deixa de depender de function calling; cada chamada de redação é uma só chamada de saída estruturada (ou relaxada, ou JSON livre).
- Redução de chamadas e de latência no grupo `g1`.
- A lista de fornecedores sem a capacidade é código revisável, não configuração por organização.

## Riscos residuais
- A etapa `redigir` não grava progresso por grupo: uma falha no último grupo refaz os anteriores (na prova local, uma tentativa chegou a 228 s no grupo 4). Retomar por grupo pede uma tabela ou um evento novo e fica para um ADR próprio.
- Comitês, juiz e gate seguem em `raciocinio: 'low'` e ainda não foram provados com o Gemini real; se truncarem, o mesmo critério de medição vale.
- Fornecedor novo que não combine ferramentas com saída estruturada só será percebido pela suíte de contrato ou pela telemetria `finishReason` e `tipoDoErro`; entra na lista por PR.
- O cache de recusa se perde ao reiniciar o processo: a primeira chamada de cada esquema recusado paga os 400 de novo.

## Pendência: IDs e ativos da plataforma (Meta)
- O Brain do cliente não guarda o ID da página do Facebook nem o da conta do Instagram: `redes_sociais` traz só o nome e as conexões trazem só o pixel e a conta de anúncios (`integrations.connection_accounts`). Sem ferramentas (Google), o modelo também não lê o conteúdo de `redes_sociais`.
- Decisão provisória: Os campos do catálogo da Meta que são ID ou ativo da plataforma (`creative_page_id`, `creative_instagram_user_id`, `adset_po_page_id`, `adset_po_pixel_id`, `adset_po_application_id`, `ad_creative`, `creative_image_hash`, `creative_video_id`, `creative_object_story_id`) ganham `evidenciaDaApi: 'dado_externo_ao_plano'`. O modelo os vê marcados com `~`, aceita `a_confirmar` e o gate registra a pendência "ID ou ativo da plataforma que o plano e o Brain ainda não têm". O plano de mídia sai com essa pendência explícita, não reprovado, e o ID é preenchido antes de publicar na Meta.
- A resolver: guardar página, Instagram e pixel por cliente (campo de contexto ou leitura de `connection_accounts`) e entregá-los em `dados` do g4 da Meta. Quando existir, remover a marca dos dois campos.

## Recuperação determinística da saída do modelo e limites aceitos
- O servidor corrige a forma, nunca o conteúdo, antes do zod completo: extrai o código curto citado dentro de texto (ignorando o que está dentro de uma URN `orla:`) e separa vários refs do mesmo campo em evidências distintas; converte número, caixa e espaços para a opção do catálogo em campo `escolha`; normaliza data `DD/MM/AAAA` e `AAAA-M-D`; normaliza id (id já válido nunca muda; id longo ganha sufixo estável de 4 caracteres). Tudo é conferido contra o pacote e o catálogo, e as contagens (`refsMalformadas`, `refsDescartados`, `valoresNormalizados`) vão para a auditoria, sem conteúdo.
- Limites aceitos: `lerPlano` serve também à edição manual e à intenção do pedido, então ali o id e a data também passam pela normalização (data `12/01/2026` é lida como DD/MM, o padrão do Brasil); uma variante estrita só para essas entradas fica como melhoria. Evidência sem nenhum ref reconhecível é descartada, e se a prova é exigida o esquema reprova com o caminho.

## Correção do plano de mídia por campo
- A medição isolada do `g4` da Meta (10 saídas reais, Flash e Pro) mostrou que a chamada de correção recebia só a lista de problemas e regerava a plataforma inteira às cegas: campos certos sumiam (23 e 26 nas saídas com problema) e `adset_billing_event` e `adset_bid_strategy` voltavam como "obrigatório ausente".
- Agora a correção recebe `planoDeMidiaAnterior` e o servidor mescla por campo (`mesclarCorrecaoPorCampo`): campo que os problemas não citam mantém o valor anterior, o citado leva o da correção (ou sai, se foi removido) e campo novo entra. Sem nenhuma chave citada, vale a correção inteira. A auditoria ganha `camposPreservadosNaCorrecao`.
- Fora de escopo e aceito: valor padrão determinístico para campo obrigatório omitido (como `adset_billing_event`) não é injetado pelo servidor, porque escolher lance ou evento de cobrança é decisão do plano, não do transporte.

## Comitê, juiz e gate: teto de saída e raciocínio mínimo (rodadas 12 e 13)

O E2E real com Gemini mostrou o comitê `redator` truncado em `finishReason=length` a 4.984 de 5.000 tokens, porque o raciocínio `low` consome o orçamento de saída (mesmo mecanismo que truncava `strategy_plan`). Comitê, juiz e gate passam a `raciocinio: 'minimal'` e tetos de 8.000, 6.500 e 5.000 tokens. O teto por rodada de comitês sobe de 345.000 para 552.000 tokens de saída no pior caso; o teto diário continua valendo. O `trecho` do ponto do parecer passa por normalização de forma (acentos, caixa, separadores) antes do zod; o que não normaliza continua recusado.

## Limites do Google no catálogo, orçamento da Meta e recuperação de lacuna e hipótese (rodada 14)

- O catálogo compacto passa a mostrar, a partir da mesma tabela que o gate usa, o limite de itens e de caracteres das listas e o de caracteres dos textos do Google (`{2-4x90}`, `{x15}`). Antes o modelo só descobria o limite pela recusa do gate e errava `ad_descriptions` em seis chamadas.
- A mensagem de "orçamento no conjunto e na campanha" passa a citar as chaves dos dois níveis, para a correção por campo poder remover qualquer um deles.
- Afirmação ou meta que chega sem nenhuma evidência e com `hipotese: false` é marcada como hipótese antes do descarte de refs. É a direção conservadora: não inventa evidência. Ref citado que não existe no pacote continua sem essa recuperação e reprova a saída.
- `sugestao` de lacuna que contradiz o próprio esquema (origem hipótese com valor, valor sem origem em evidência, sem regra estruturada, tipo do valor incompatível com a natureza da regra) é descartada e a lacuna fica sem sugestão. A sugestão é enriquecimento opcional. A contagem vai para `recuperacoesDaSaida` na auditoria, sem conteúdo.

## Trecho do parecer por seção e evidência excedente (rodada 14)

- A rodada 14 mostrou o comitê `redator` falhando em `pontos.N.trecho:invalid_format` com o raciocínio já resolvido. `normalizarTrecho` passa a cortar o trecho a `seção` ou `seção/item` (no máximo dois segmentos; item truncado a 32 caracteres) e, se o item não ficar válido, cai para a seção. A seção é o que a consolidação usa para agrupar; a perda é só de precisão do item. Se a seção não normaliza, o valor continua recusado.
- Campo de plano de mídia com mais de 3 evidências, ou sugestão de lacuna com mais de 5, é cortado ao limite, mantendo primeiro as evidências contra. A contagem excedente vai para `recuperacoesDaSaida.evidenciasExcedentes`. Risco aceito: evidência a favor descartada além do limite (já listado em "descarte parcial de evidência").

## Texto acima do limite, item de anúncio longo e campo incoerente (rodadas 16 e 17)

Nas rodadas 16 (Flash) e 17 (Pro na redação), nenhum plano concluiu. As falhas eram de tamanho e de coerência, não de raciocínio: o modelo escreve acima do limite e o reparo repete o erro.

- **Texto livre acima do limite é cortado antes de validar.** `apararTextos.ts` percorre o esquema zod junto com a saída e corta, na última frase inteira que caiba (ou na palavra, com reticências), todo texto com `max` e sem formato, id, URN ou enum. O zod completo continua rodando depois. Vale para toda chamada do motor (redação, comitê, mesa, ajuste, juiz e gate) e é contado em `recuperacoesDaSaida.textosAparados`. O risco é perder o fim de um texto longo; por isso o corte só atua em prosa de leitura, nunca em valor literal.
- **Margem nos limites que são nossos.** `posicao` da mesa passou de 400 para 600 caracteres e o resumo da divergência e o consenso de 300 para 450. Limite da API do fornecedor (títulos, descrições e caminhos do Google) não ganha margem.
- **Copy de anúncio nunca é cortada no meio.** Item de lista do Google acima do limite de caracteres é descartado inteiro quando a lista continua com o mínimo exigido (`itensDeAnuncioDescartados`). Se o descarte deixaria menos que o mínimo, o gate reprova e a mensagem diz qual item tem quantos caracteres, para o reparo encurtar.
- **Coerência determinística.** `tg_age_max` abaixo de 65 sai quando `adset_targeting_automation` é verdadeiro (`camposIncoerentesRemovidos`); `medida` em lacuna que não é de limite ausente é descartada (`medidasDescartadas`).
- **Não resolvido por código:** segmento inexistente e campo que não se aplica ao objetivo seguem no reparo guiado, porque pedem decisão de conteúdo.
- **Lista de textos acima do máximo também é cortada** (rodada 18): `vereditos[].prova` do juiz veio com mais de 3 referências. O corte mantém os primeiros itens e só vale para lista cujo elemento é texto; lista de objetos (pontos, falas) segue com a regra própria de cada uma. A contagem entra em `textosAparados`.

## Resposta excedente no ajuste e ids válidos na mensagem de integridade (rodada 18)

- No `ajustar`, o modelo devolveu uma resposta a mais que os pontos pedidos (`esperadas3:dadas4`, quatro vezes) e a regra exigia contagem exata. Agora o servidor descarta resposta de ponto que não foi pedido e resposta repetida, e só falha se faltar resposta de ponto esperado ou se algum ponto a aplicar não for `acatado`. A contagem vai para `recuperacoesDaSaida.respostasExcedentes`. Risco: o modelo ter respondido a um ponto errado no lugar do certo; a falta do esperado continua reprovando.
- "Segmento inexistente", "Meta inexistente" e "Canal inexistente" passam a listar até 12 ids válidos do plano, para o reparo escolher um em vez de inventar outro (três tentativas de redação falharam assim).

## Ponto a aplicar devolvido como não acatado (rodada 20)

- O `ajustar` falhou 4 vezes porque o modelo respondeu `nao_acatado` a ponto que o juiz mandou aplicar, e o motor recusava a resposta inteira. Agora a resposta honesta do modelo (com o motivo) é mantida e a contagem vai para `recuperacoesDaSaida.pontosNaoAcatados`; o motor não reescreve a decisão para `acatado`.
- A proteção que continua valendo: `validarAjuste` reprova o ajuste quando uma pendência obrigatória volta não acatada, e o gate roda depois sobre o plano ajustado. Risco aceito: um ponto do juiz que não é pendência obrigatória segue como não acatado, visível no evento de ajuste, em vez de travar o plano.

## Anúncio longo sem item para descartar, mídia truncada e mensagens acionáveis (rodada 21)

- **Orçamento elástico da mídia:** `FATOR_ELASTICO_DE_SAIDA` passou de 1,6 para 2,2 (6.500 → 14.300 tokens). O plano de mídia da Meta truncou duas vezes com 10.400. O custo só sobe quando a chamada usa o teto.
- **Item de anúncio acima do limite sem item para descartar:** quando descartar deixaria a lista abaixo do mínimo, cada item longo é cortado na última frase inteira, desde que essa frase ocupe pelo menos metade do limite (`itensDeAnuncioEncurtados`). Sem frase aproveitável, a lista segue intacta e o gate reprova com tamanho por item. Nunca se corta no meio da frase.
- **Mensagens que dizem o que fazer:** plataforma não escolhida lista as escolhidas; campo que não se aplica ao objetivo diz "remova o campo"; orçamento que não fecha traz as somas e o total em centavos.
- **Não alterado de propósito:** o `nao_faremos_preservado` continua sendo pego pelo Gate e restaurado pela etapa `corrigir` (testes existentes e desenho do ADR 0066). Segmento inexistente segue só no reparo guiado, com os ids válidos na mensagem.

## Resposta faltando no ajuste: reparo guiado em vez de falha (rodada 22)

- Revisão da decisão da rodada 20: ponto a aplicar devolvido como `nao_acatado` deixa de ser só contado. A resposta faltando a um ponto, ou não acatada num ponto que o juiz mandou aplicar, agora aciona um reparo guiado: uma segunda chamada do mesmo grupo (ou da plataforma, no plano de mídia) com `dados.corrigir` citando cada ponto ("Falta a resposta ao ponto persona/ponto", "o ponto X é para aplicar"). O servidor não inventa resposta: o ajuste é conferido contra o veredito do juiz e uma decisão fabricada derrubaria o ajuste do mesmo jeito.
- Se a segunda chamada ainda faltar ou não acatar, a etapa falha como antes (`respostas_do_grupo` ou `ponto_a_aplicar_nao_acatado`), com a contagem de repetições da etapa. A chamada extra conta em `chamadas` do passo e em `reparos`.
- `respostasExcedentes` continua sendo descartado sem reparo (resposta a mais não muda o plano).

## Contradição entre regra e plano, orçamento por canal e pai de meta (rodada 22)

O gate reprovou nos três ciclos por conteúdo que o modelo não corrigia. As causas e o que mudou:

- **`nao_faremos` com `publico_proibido` apontando para o segmento que as campanhas usam.** O único id aceito no teste é o de um segmento do plano, então o modelo escolhia o segmento das próprias campanhas e todas violavam a regra. Dois ajustes: a instrução diz que esse id nunca é de segmento que campanha vá usar e que público a evitar que não é segmento vai só no texto; e, no rascunho recém-redigido (sem versão base), o teste que contradiz as próprias campanhas é removido e o texto do "não faremos" fica (`testesDePublicoRemovidos`). Passa a ser avaliado por modelo no Gate. Risco: perder a checagem estruturada de uma regra real. Só vale na redação, nunca no ajuste, onde o `nao_faremos_preservado` continua exigindo o teste da base (testes existentes cobrem esse desenho).
- **`orcamento_fecha`: soma por canal diferente do total** com as campanhas fechando o total. `por_canal` é recalculado a partir das campanhas quando cada campanha casa com um único canal por (canal, plataforma) e a soma resultante é o total (`orcamentoPorCanalRecalculado`, na redação e no ajuste). Sem casamento exato, nada muda e o Gate reprova como antes. A fonte de verdade é a campanha, que já é conferida contra o total.
- **Meta de nível negócio com `pai_id`.** A regra já diz que deve ser nulo; o servidor zera (`paisDeMetaNormalizados`). Meta de canal não é tocada.

## Prazo total por chamada, canal faltando no orçamento e segmento desconhecido (rodada 23)

- **Prazo total rígido por chamada de IA.** Três chamadas do `ajustar` levaram 968 a 1.030 segundos (as demais, 14 a 16) e a execução falhou com `ia_tempo` depois de 17 minutos: o `AbortSignal.timeout` do SDK não cortou a conexão travada. `comPrazoTotal` (`portaAiSdk.ts`) corre a chamada contra um temporizador de `tempoMs` mais 5 segundos de margem, aborta o sinal e rejeita com `TimeoutError`, que o adaptador já classifica como indisponível por tempo.
- **Orçamento por canal.** O recálculo de `por_canal` passa a incluir o canal que tem campanha e não constava no orçamento (a causa provável de a soma por canal ficar 10% abaixo do total) e a tirar o canal sem campanha. Continua exigindo que as campanhas fechem o total, que cada campanha case com um único canal por (canal, plataforma) e no máximo 12 canais.
- **Segmento desconhecido.** Com um único segmento no plano, a campanha que cita outro id passa para ele (`campanhasReatribuidas`): não há outro destino possível. Com vários segmentos nada é adivinhado e o reparo guiado segue valendo. Teste de público proibido com segmento que não existe é removido e o texto do "não faremos" fica (`testesDePublicoRemovidos`), na redação e no ajuste; se a base tinha o teste, o `nao_faremos_preservado` continua barrando o afrouxamento.

## Orçamento que não fecha e a_confirmar em campo opcional (rodada 24)

A estrutura do plano reprovado na rodada 24 mostrou o que o gate via: total 1.500.000, campanhas somando 1.540.000 e `por_canal` somando 1.275.000 (o total menos a `verba_de_teste`, ou seja, o modelo somou a verba de teste por fora). Duas campanhas Google casavam com dois canais de mesmo tipo e plataforma.

- **Instrução:** campanhas e `por_canal` somam exatamente o total; a `verba_de_teste` está dentro do total.
- **Campanhas ao total:** quando a soma das campanhas difere do total em até 5%, a verba de cada campanha é escalada proporcionalmente (resto em centavos para as maiores), com contagem em `campanhasEscaladas`. Acima de 5%, nada muda e o Gate reprova. Risco aceito: a divisão entre campanhas muda em até 5% sem o modelo decidir.
- **`por_canal` pelas campanhas:** vários canais de mesmo tipo e plataforma dividem o total da chave na proporção que o plano declarou para eles. Sem proporção declarada, nada muda.
- **`a_confirmar` em campo opcional que a API verifica** (ex.: `adset_po_pixel_rule`): o campo é omitido (`aConfirmarOmitidos`). Campo obrigatório ou que tolera `a_confirmar` não é tocado.

## Contradição com o pedido, meta sem medição e campo fora do catálogo (rodada 25)

Com o orçamento resolvido, o gate passou a reprovar só por duas checagens e as falhas do ajuste ficaram em três tipos.

- **`nao_faremos` com `plataforma_proibida` para plataforma que o próprio pedido escolheu.** O modelo traduziu a regra "sem cookies não essenciais" em teste que proíbe a Meta, e o pedido era Meta e Google. Na redação (sem versão base), esse teste é removido e o texto fica (`testesDePlataformaRemovidos`), como já se faz com o de público. Risco: uma regra real do cliente que proíba uma plataforma pedida deixa de ser checada de forma estruturada e passa para o Gate por modelo; a contradição fica visível no texto.
- **Meta sem item de medição** (a meta criada pelo ajuste para a campanha de marca): o rascunho agora reprova com a mensagem "A meta X não tem item de medição: adicione um item com meta_id X, como_medir e fonte", na redação e, com um reparo guiado, depois de cada grupo do ajuste. A regra não entra no esquema do plano, para não impedir a leitura de versões antigas.
- **Campo fora do catálogo** (`tg_location_type_description`, `campaign_budget_id`): é removido do plano de mídia e contado (`foraDoCatalogoRemovidos`). Antes ficava para o Gate reprovar, e o reparo não o resolvia; a API não aceitaria o campo de qualquer jeito.

## Teste contraditório criado no ajuste e campo inaplicável ao objetivo (rodada 26)

- O `nao_faremos_e8_publico` (público proibido = o único segmento do plano) e o rodízio de testes que o `nao_faremos_preservado` reprovou nasceram no **ajuste**: o modelo cria "não faremos" novos para os pontos do Comitê e os testes contradizem as campanhas ou o pedido. O ajuste agora aplica a mesma remoção da redação, só ao item novo ou cujo teste foi alterado em relação à versão anterior (`testesContraditoriosRemovidosNoAjuste`); item que já existia com o mesmo teste fica para o Gate, que continua protegendo a preservação.
- **Campo que não se aplica ao objetivo declarado** (campos de Search num plano Display, derrubando uma tentativa de redação): o campo é removido do plano de mídia junto com o alinhamento ao catálogo, só quando o objetivo declarado existe no catálogo (`inaplicaveisRemovidos`). Sem objetivo válido, nada é removido e o Gate reprova como antes.
- **Não resolvido de propósito:** a plataforma `whatsapp` num canal ou campanha (a escolha é entre Meta e Google, depende de conteúdo) segue no reparo guiado. `gate_reprovado` continua sem "Tentar de novo": o plano fica em rascunho e a mensagem manda pedir mudança ao agente ou editar (`visaoDoPlano.ts`).

## Gate por modelo que reprova por gosto e sem trecho; ponto do Google no ajuste da Meta (rodada 27)

Na rodada 27 as 13 checagens determinísticas passaram pela primeira vez e o Gate reprovou só pela checagem por modelo, com 8 problemas, todos com `trecho` vazio.

- **Instrução do Gate por modelo.** Pedia "metas plausíveis frente ao histórico", e o modelo reprovava meta marcada como hipótese por não ter histórico. Agora: incoerência verificável entre seções; meta com `hipotese: true` é aceita sem histórico e só reprova se o histórico a contradiz de forma concreta; sem reprovação por gosto, justificativa curta ou plausibilidade sem dado. A violação de "não faremos" e de regra do cliente continua reprovando.
- **Trecho do problema.** O Gate zerava o trecho que não casava com `seção` ou `seção/item`, e problema sem trecho não vai a nenhum grupo do ajuste (o ajuste não consegue corrigir). `trechoDoGateDoModelo` converte `plano.diagnostico.x` e `metas.0` em `diagnostico` e `metas_e_metricas`, e a instrução exige a forma `secao/id`.
- **Ponto de outra plataforma no ajuste da mídia.** Ponto sem plataforma no trecho ia sempre para a primeira plataforma (Meta), e o modelo recusava os que eram do Google. Agora a plataforma citada de forma inequívoca no id do ponto ou no texto (google, pmax, demand_gen; meta_ads, facebook, instagram, advantage) decide o destino; sem citação única, vale a regra anterior. A palavra "meta" sozinha não conta, porque também é "meta" de resultado.

## "Não faremos" perdido no ajuste é restaurado pelo servidor na rodada seguinte (rodada 28)

Na rodada 28 só restou uma checagem reprovada: `nao_faremos_preservado`, porque o ajuste do modelo reescrevia o grupo da estratégia e deixava de fora o `teste` estruturado de regras que vinham da versão base. O Gate reprovava, o ajuste seguinte repetia o mesmo e o plano nunca fechava. Isso **substitui** o trecho "não alterado de propósito" da rodada 21.

- Quando o Gate reprova por `nao_faremos_preservado`, a etapa `ajustar` restaura no servidor os itens das versões base (a mesma função que a etapa `corrigir` já usava) antes de chamar o modelo, tira essa pendência da lista que o modelo recebe e conta em `recuperacoesDaSaida.naoFaremosRestaurados`. A restauração só vale se for estável (aplicá-la de novo não restaura nada).
- A garantia que o Gate dava continua: a perda é detectada e o item nunca sai do plano. O Gate reprova a versão com a perda e a versão seguinte já nasce restaurada. Os testes de bases (vigente, proposta rejeitada ou cancelada, revogação) foram ajustados para exigir essa sequência em vez de `gate_reprovado` final.
- Não muda a regra de quem vale como base: a edição manual de pessoa que removeu o item continua valendo.

## Limite ausente declarado pelo servidor e restauração também depois do ajuste (rodada 29)

Na rodada 29, o `limites_do_cliente` voltou a reprovar em todas as versões ("limite de gasto ausente e não declarado em lacunas"), e o `nao_faremos_preservado` reprovou de novo mesmo com a restauração: o ajuste do modelo reescreve o grupo da estratégia depois dela.

- **Lacuna de limite ausente.** Quando o Gate informa `limite de X ausente e não declarado` (o cliente não tem limite cadastrado, a regra exige que o plano o declare como lacuna `limite_ausente`), o `ajustar` acrescenta no servidor a lacuna `lim_<medida>`, com texto fixo e verdadeiro (o cliente não tem limite cadastrado; o plano não foi conferido contra esse teto), antes e depois da chamada do modelo, e tira o trecho da pendência. Só vale para medida conhecida, sem duplicar lacuna existente e respeitando o máximo de 30 lacunas. Contagem: `lacunasDeLimiteDeclaradas`. Não inventa limite nem valor; só declara a ausência, que é um fato.
- **Restauração também depois do ajuste.** Quando o Gate reprovou por `nao_faremos_preservado`, a restauração dos itens da base roda antes e depois da chamada ao modelo, porque o modelo reescrevia o texto de novo na mesma rodada.
- **Não resolvido por código:** meta de contagem com `medida_de_limite: custo_por_lead` (unidade incomparável). Descartar a medida deixaria o limite de CPL sem meta que o avalie, o que o Gate também reprova; a correção é decidir se a meta deve ser de custo, e isso é conteúdo do plano.

## Teste estruturado que o próprio plano viola (rodada 30, Pro)

Com a Pro, nenhuma etapa falhou e o Gate reprovou só por `nao_faremos`: `nf_busca_de_marca_isolada` com teste `canal_proibido/busca` (o plano tem campanha de busca) e `nf_promessa_clinica_garantida` com `formato_proibido/imagem` (a campanha Meta usa imagem). É a mesma falha do público e da plataforma, agora em canal e formato: o modelo traduz uma regra de conteúdo ("sem busca de marca isolada", "sem promessa clínica") num teste que proíbe o canal ou o formato inteiro.

- A remoção deixa de ser por tipo de teste e passa a ser a regra do próprio Gate: qualquer teste estruturado que algum uso do plano (campanha, canal, plano de mídia, plataformas do pedido) viole é removido do item, e o texto do "não faremos" fica (`testesContraditoriosRemovidos`). Na redação vale para todo item; no ajuste, só para item novo ou com teste alterado, e o `nao_faremos_preservado` continua protegendo o que já existia na base. Substitui as contagens `testesDePublicoRemovidos`, `testesDePlataformaRemovidos` e `testesContraditoriosRemovidosNoAjuste`.
- Risco aceito, igual ao anterior: uma regra real do cliente que o plano de fato viole deixa de ser pega pelo teste estruturado e passa para o Gate por modelo ("avaliar por modelo"), com o texto da regra preservado.

## Preservação versus remoção de teste contraditório, e unidade do limite da meta (rodada 31)

- **Preservação e remoção se contradiziam.** O servidor remove o teste estruturado que o próprio plano viola (ADR acima), mas o `nao_faremos_preservado` reprovava a versão porque o teste da base tinha sumido, e a restauração o devolvia, e o Gate voltava a reprovar o `nao_faremos`. Agora, `problemaDoItem` aceita o item com o **mesmo texto** e **sem** o teste da base quando o plano atual viola esse teste de fato; teste removido sem esse motivo, ou com o texto alterado, continua reprovado, e a restauração usa a mesma regra para não devolver um teste que o plano viola. A regra continua protegida pelo texto e pelo Gate por modelo.
- **Meta com `medida_de_limite` e previsto em contagem** (`limites_do_cliente`: unidade incomparável) vira problema do rascunho, na redação e, com o reparo guiado, em cada grupo do ajuste, com a saída dita: informar o previsto em `brl_centavos` ou tirar a medida da meta e usar outra meta em `brl_centavos` para o limite.

## Gravidade do problema do Gate por modelo (rodada 32, Pro)

Com a Pro, todas as checagens determinísticas passaram e o Gate reprovou só pelo modelo, com problemas diferentes a cada versão (verba contra meta de leads, CPL do canal contra o teto, localização do Google contra a região da regra). O modelo reprovava por julgamento de qualidade com o mesmo peso de violação de regra, e cada rodada de ajuste corrigia um apontamento e revelava outro, sem convergir.

- Cada problema do Gate por modelo ganha `gravidade`: `bloqueia` (viola regra ou limite do cliente; número, unidade, id ou local que se contradizem de forma verificável; copy que promete o que uma regra proíbe) ou `aviso` (plausibilidade, justificativa curta, sugestão de melhoria). Só `bloqueia` reprova. Se todos os problemas forem `aviso`, o Gate aprova e os avisos ficam registrados no evento do Gate como pendência visível. Sem `gravidade` o problema conta como `bloqueia` (compatível com versões e testes antigos), e `reprovado` sem problema continua reprovado.
- Risco aceito: o modelo classificar como `aviso` algo que deveria bloquear. A proteção é que as violações de regra do cliente, os limites e as contradições numéricas verificáveis têm checagem determinística própria antes do modelo, e o Gate por modelo é a segunda barreira.

## Orçamento da mídia recalculado em código (rodada 34, Flash)

Na primeira rodada que concluiu (33, Pro) o plano passou; a rodada 34 (Flash, mesmo HEAD) reprovou só no Gate por modelo, em três versões seguidas, sempre na mesma área: orçamento diário do Google contra a verba da campanha e o horizonte (R$ 55,56 por dia em 90 dias dão R$ 5.000,40; a campanha tem R$ 7.500,00). Conta é trabalho do código, não do modelo.

- `reconciliarOrcamentoDaMidia` recalcula o orçamento da plataforma a partir da verba e do período da campanha, quando há uma única campanha da plataforma: Google `budget_amount_micros` (diário: verba por dia, em micros e múltiplo de 10.000; `CUSTOM_PERIOD`: verba inteira) e Meta `campaign_daily_budget`, `adset_daily_budget` (verba por dia, em centavos) e `campaign_lifetime_budget`, `adset_lifetime_budget` (verba inteira). Só troca o valor se diferir da conta em mais de 1% (margem para arredondamento e centavos), e só em campo numérico inteiro. Contagem: `orcamentosDaMidiaRecalculados`.
- Roda na redação e no ajuste, depois do recálculo das campanhas e do `por_canal`. Com mais de uma campanha na plataforma não há conta única e nada muda.
- A instrução do Gate por modelo diz que essa conta é feita em código e que ele não deve reprovar arredondamento. Risco aceito: a verba da campanha passa a mandar sobre o orçamento que o modelo escolheu na mídia.

## O Gate por modelo só bloqueia por regra, limite ou copy proibida (rodada 35, Flash)

Na rodada 35 o orçamento diário do Google estava certo (111,11 por dia em 90 dias fecham os R$ 10.000 da campanha) e o modelo ainda o reprovou como `bloqueia`, contra um "limite mensal"; na Meta, que tinha duas campanhas, o recálculo em código não se aplica (não há campanha única da plataforma) e o modelo apontou o adset contra a verba de uma delas. O modelo errava conta e, pior, bloqueava o plano por isso. `orcamentosDaMidiaRecalculados` não apareceu porque a conta do Google já estava certa e a Meta tem duas campanhas.

- `gravidade: bloqueia` fica reservada ao que o desenho original do Gate por modelo pretendia: violação de regra ou entrada do cliente, limite declarado como não aplicável sem justificativa e copy que promete o que uma regra proíbe. Incoerência entre seções, conta, soma, orçamento, unidade, id, local, plausibilidade e justificativa são `aviso`, porque somas, orçamentos e ids já têm checagem em código. Os avisos continuam registrados como pendência no evento do Gate e voltam ao ajuste como ponto a considerar.
- Risco aceito: uma incoerência real que só o modelo veria deixa de bloquear e vira pendência visível. As checagens determinísticas (soma de campanhas, `por_canal`, limites, medição, "não faremos", cobertura da mídia) continuam bloqueando.

## Risco residual (revisão de segurança)
- A gravidade do Gate por modelo (`bloqueia` ou `aviso`) é escolhida pelo próprio modelo; `reprovado` com todos os problemas em `aviso` vira `aprovado` e os avisos viram pendência. Regra e limite do cliente e copy proibida seguem cobertos pelas checagens determinísticas do Gate, que reprovam por código; a camada do modelo é consultiva além delas.
- Erros 429 e 5xx chegam do SDK como `RetryError`; a porta classifica pelo último erro (`lastError`) e mantém `tipoDoErro: RetryError`.
