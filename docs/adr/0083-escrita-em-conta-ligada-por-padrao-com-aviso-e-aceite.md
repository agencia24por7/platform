---
status: accepted
date: 2026-12-03
---
# ADR-0083: Escrita em conta de anúncio ligada por padrão, com aviso e aceite por pessoa

Supera o ADR 0082 onde ele manda a escrita nascer desligada (§4: escopo da Meta atrás de `META_ESCOPO_DE_GESTAO=false` e Google "não configurado" por decisão de padrão). Não supera o portão de ações, a prévia, a confirmação nem o modo automático restrito do ADR 0082 §3, que continuam como estão. Decidido em 2026-12-03 pelo dono do produto, na sessão.

## Contexto

O ADR 0082 entregou o agente de mídia com escrita atrás de duas travas de configuração: o developer token do Google Ads ausente do ambiente do app e o escopo `ads_management` da Meta fora do pedido de autorização. O dono do produto decidiu que a escrita deve nascer ligada sempre que a conexão já tiver a permissão, e que a pessoa precisa ser avisada e dar o seu ok antes de o agente alterar conta.

## Decisão

### 1. Sem interruptor de "ligar"

- Onde a conexão da conta tem permissão de gestão, a escrita funciona. Não existe mais configuração que a deixe desligada por padrão.
- A autorização da Meta passa a pedir `ads_management` por padrão (`META_ESCOPO_DE_GESTAO` com padrão `true`). A variável fica como **desligador de emergência**: `false` volta ao pedido sem o escopo de gestão.
- O developer token do Google Ads vira o segredo `<prefixo>-google-ads-developer-token`, declarado no Terraform (`secrets.tf`), lido pelo startup da VM e por `completar-env.sh` a cada deploy, sem reiniciar a VM. O secret nasce sem versão: sem valor, as ferramentas do Google respondem "não configurado" e nenhuma chamada sai.
- Permissão continua sendo da conexão: conexão sem `ads_management` (Meta) ou sem acesso à conta (Google) recebe a recusa da plataforma e a mensagem "reautorize a conexão". O agente não contorna isso.

### 2. Aviso e aceite por pessoa

- Quem tem papel de operação (`owner`, `admin`, `operator`) vê, no topo do `/chat`, o aviso de que o agente pode alterar contas de anúncio: o que ele pode fazer, que cada alteração tem prévia e confirmação, que o modo automático só dispensa pausa e redução de verba, que tudo fica na auditoria em nome da pessoa e que ela responde pelo que confirma.
- O aceite é um botão ("Li e autorizo") e grava uma linha em `core.agent_write_consents`: organização, pessoa, versão do aviso e data. A auditoria registra `agente.aviso_de_escrita.aceito` com a versão. O app só insere; não atualiza nem apaga. Texto novo sobe `VERSAO_DO_AVISO_DE_ESCRITA` e pede novo aceite de todos.
- O aceite é por pessoa e por organização. Leitor (`viewer`) não vê o aviso nem aceita, porque nunca altera conta.

### 3. Aplicado no servidor, não só na tela

- Sem o aceite, o agente trata a escrita como não permitida: a ferramenta que altera conta responde que falta o aceite, nenhuma ação é proposta, e o modelo é instruído a dizer isso à pessoa. Leitura não depende do aceite.
- `decidirAcao` recusa **confirmar** sem o aceite da versão vigente, mesmo que a ação já exista (por exemplo, criada antes de uma nova versão do aviso). Recusar não exige o aceite.
- O aceite de uma pessoa não vale para outra; a RLS impede ler ou gravar o aceite alheio.

## O que não muda

Prévia validada na plataforma, limites do cliente, confirmação por ação, reserva contra execução dupla, teto de cinco ações automáticas por turno, modo automático desligado por padrão e restrito a quem não aumenta gasto, campanha nova sempre pausada, auditoria com a pessoa como ator, e a regra do ADR 0056 §6 de que o primeiro uso real em cada plataforma e cliente é acompanhado pela pessoa.

## Alternativas consideradas

- **Aceite por organização (um administrador aceita por todos).** Rejeitada: quem confirma a ação responde por ela; o aviso precisa chegar a cada pessoa que opera contas.
- **Aceite dentro de cada diálogo de confirmação.** Rejeitada como único mecanismo: o diálogo já mostra o alvo e o valor, mas não explica o alcance geral do agente. Os dois convivem.
- **Aceite único que dispensa a confirmação por ação.** Rejeitada: equivaleria a ligar o modo automático para aumento de gasto, que a revisão de segurança do ADR 0082 mandou manter travado.

## Consequências

- Todo operador precisa de um clique antes de o agente escrever em conta; a primeira conversa de cada pessoa tem esse passo.
- Texto do aviso é código (`src/modules/conversas/domain/avisoDeEscrita.ts`): mudar o alcance do agente exige subir a versão.
- Em produção a escrita no Google só funciona depois que alguém guarda o valor do token no Secret Manager; na Meta, depois da aprovação do escopo e da reautorização das conexões. Até lá o comportamento visível é "não configurado" e "reautorize a conexão".

## Endurecimentos da revisão (mesmo PR)

- Turno que falha espera até 90 s pelas ferramentas ainda em curso e grava no registro o que elas fizeram; o registro de falha leva ao modelo as ferramentas e os ids curtos das ações.
- A primeira mensagem de uma conversa nova vai num cookie httpOnly de 10 minutos amarrado ao id da conversa, não em `sessionStorage`.
- A tela relê mensagens e ações do servidor depois de cada `refresh`; erro depois de a mensagem do usuário ter sido gravada não oferece reenviar o texto.
- Ação que vence antes da decisão deixa registro na conversa. Novo orçamento é arredondado para a unidade da moeda antes da prévia, para a prévia mostrar o que será aplicado.
- Turno que falha informa à reserva o uso por passo, em vez de cobrar a reserva inteira.
- Estados `estrategia_*` que dependiam de botões removidos ficam congelados: o agente só lê planos existentes.

## Não verificado

- Se a Meta aceita pedidos de autorização com `ads_management` enquanto o escopo não estiver aprovado no app: se recusar, novas autorizações falham até a aprovação ou até `META_ESCOPO_DE_GESTAO=false`.
- Com `config_id` (Login for Business) a Meta usa as permissões da configuração; o parâmetro `scope` pode ser ignorado. O passo no painel da Meta é humano.
- O aviso não foi conferido em celular nem passou por axe.
