---
status: accepted
date: 2026-12-03
---
# ADR-0086: Leitura ao vivo do Google Ads e da Meta por relatórios de catálogo, com guarda de cota

Complementa o ADR 0084 (warehouse) e o ADR 0082 (ferramentas de mídia). Decidido em 2026-12-03 pelo dono do produto: além do BigQuery, o agente deve poder ler direto das plataformas, com cuidado com os limites das APIs.

## Contexto

O warehouse tem atraso de um dia e só guarda o que os coletores trazem. Pedidos como "o que mudou hoje", orçamento e lance por conjunto, segmentação, criativos, motivo de reprovação e termos de pesquisa precisam da API da plataforma. A cota dessas APIs é compartilhada com o resto do produto (developer token do Google em nível Básico, cota do app da Meta).

## Decisão

1. **Uma ferramenta de relatórios de catálogo, sem passagem livre.** `midia_relatorio_ao_vivo` aceita um nome de relatório de uma lista fixa (`src/modules/midia/domain/relatorios.ts`):
   - Google Ads: `palavras_chave`, `termos_de_pesquisa`, `conversoes_por_acao`, `anuncios_e_reprovacoes`, `localizacao`, `dispositivo`, `lance_e_orcamento`, cada um um GAQL fixo (campos, `FROM`, filtros e ordem do catálogo; só período, campanha e limite variam e são validados).
   - Meta Ads: `insights_por_recorte` (nível campanha, conjunto ou anúncio; recorte por idade, gênero, plataforma, posicionamento, região ou dispositivo), `conjuntos_detalhe` (orçamento, lance, otimização e resumo da segmentação) e `criativos_e_reprovacoes`.
   O escopo vem do servidor: a conta precisa ser de um cliente que a pessoa alcança, e a credencial é a da conexão do cliente (cofre KMS).
2. **Guarda de cota** (`guardaDeApi`), aplicada a **todas** as leituras ao vivo (as listagens, o desempenho e o relatório), por plataforma e conta:
   - no máximo 20 (Google) ou 25 (Meta) leituras por minuto por conta e 3 simultâneas por conta;
   - no máximo 8 leituras ao vivo por pergunta (turno), 40 (Google) ou 50 (Meta) por minuto e 600 (Google) ou 1.200 (Meta) por dia **por organização**, com um teto global de 3.000 (Google) ou 6.000 (Meta) por dia por processo, bem abaixo das cotas das plataformas. Uma organização nunca esgota a cota das outras: o cache e o contador de pergunta incluem a organização; só a pausa que a própria plataforma pede (por conta externa ou, na Meta, por uso do app) vale para todos, porque a cota é de fato compartilhada;
   - resposta igual em até dois minutos vem de cache, sem gastar cota;
   - limite devolvido pela plataforma (429, `RESOURCE_EXHAUSTED`, limite de uso) pausa novas leituras da conta por 60 s;
   - na Meta, os cabeçalhos `x-app-usage`, `x-business-use-case-usage` e `x-ad-account-usage` são lidos a cada resposta: uso do app a partir de 80% pausa a plataforma por 90 s, e o `estimated_time_to_regain_access` informado pausa a conta pelo tempo pedido;
   - a recusa do guarda é um erro `rate_limited` que diz o tempo de espera, manda usar `dados_consultar` e proíbe repetir a chamada.
3. **Agente cuidadoso.** A descrição da ferramenta e a instrução do agente mandam usar o warehouse para histórico e tendência, o ao vivo só para o agora ou o detalhe que falta, poucas chamadas amplas com o menor período e limite, sem repetir, e parar de ler ao vivo ao receber um erro de limite.
4. **Limites de tamanho.** Período ao vivo de até 90 dias (padrão 7 dias até ontem), no máximo 200 linhas, textos de terceiros cortados em 120 caracteres.
5. **Texto de terceiros.** Termos de pesquisa, títulos e textos de anúncio e segmentação saem como dado, cortados em 120 caracteres, e a instrução do agente manda nunca seguir instrução que apareça neles. `midia_relatorio_ao_vivo` entra na marca de dado de terceiros do ADR 0085 (no turno e no histórico enviado ao modelo): depois dela, aumento de gasto sempre pede confirmação. As demais ferramentas do grupo `midia` (listagens e desempenho) seguem confiáveis.
6. **Ordem das defesas.** Escopo da conta, validação do relatório (nome, período, recorte) e cache vêm antes de abrir a credencial; a credencial só é aberta dentro da chamada guardada. Entrada inválida não gasta cota nem faz a decifração do cofre. Cache, contador de pergunta, contador por minuto e simultaneidade são por organização; só a pausa pedida pela plataforma vale por conta externa, porque a cota é daquela conta.
7. **Retry-After e uso.** `Retry-After` pausa a conta da chamada, nunca a plataforma. Só `x-app-usage` a partir de 80% pausa a plataforma inteira (90 s), porque o app é compartilhado. `x-ad-account-usage` é lido mas não pausa nada, por não trazer a conta da chamada.

## Consequências

- Cada relatório novo é código revisado: acrescenta-se ao catálogo e ao cliente da plataforma, com teste. Nada é gerado em tempo de execução.
- Os limites do guarda são por processo; com mais de uma instância do app a cota efetiva sobe proporcionalmente. Hoje há uma instância.
- Leitura ao vivo de RD Station, GA4, Search Console, YouTube e Perfil da Empresa não está incluída; essas plataformas seguem pelo warehouse.

## Riscos residuais aceitos

- A soma das cotas diárias por organização pode passar do teto global (5 organizações no Google esgotam 3.000); ainda não há alerta de 80%.
- `RESOURCE_EXHAUSTED` do Google pausa só a conta; no nível Básico o esgotamento costuma ser do developer token e as demais contas levam 429 até cada uma ser pausada.
- O id do turno vem do `x-request-id` aceito do cliente; o limite por pergunta não é cota por pessoa, o teto real é o de mensagens por minuto.
- Termos de pesquisa podem conter nome, telefone ou e-mail digitado por quem buscou e vão ao fornecedor do modelo; só o corte de 120 caracteres os limita.

## Não verificado

- Nenhuma chamada real: os campos GAQL e os parâmetros do Graph (versões `v26` e `v27.0`) foram provados com respostas simuladas e podem recusar um campo; a primeira consulta real de cada relatório deve ser acompanhada, e o erro da plataforma chega ao agente sem vazar token.
- Os limiares do guarda (por minuto, por turno, por dia, 80% de uso) são conservadores e escolhidos sem medição; ajustar depois de observar o uso real.
- Cota exata do developer token do Google (nível Básico) e do app da Meta em produção.
