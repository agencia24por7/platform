# Release: Credaz com pedido para outra pessoa, vários pedidos por WhatsApp, produtos da pré-análise no RD e atendimento revisado

Acompanha o merge `dev` → `main`. Sem Terraform e sem corte destrutivo. O esquema `credaz` sobe da versão 3 para a 5 pelo próprio fluxo (`create table if not exists` e `add column if not exists`), sem passo manual na VM.

## O que entra

PR #384, nos três fluxos da Credaz (`atendimento-whatsapp.json`, `cfz-ferramentas.json`, `cfz-retorno.json`), mais o ADR 0103 e a documentação.

- **Conversa.**
  - As opções da simulação saem todas numeradas, e o lead escolhe pelo número. Antes de selecionar a oferta, o agente repete a opção escolhida e pede um sim.
  - A financeira vira "financeira parceira", e o nome Crefaz só aparece se o lead perguntar. Um filtro troca o nome também nos textos da própria financeira.
  - O aviso de que quem decide é a financeira sai uma vez por pedido.
  - A pergunta "de quem é a conta de luz?" vem antes da pré-análise.
  - Sai o "liberou". A mensagem de aprovação da pré-análise passa a ser "Agora vou consultar as condições que a financeira parceira calculou. Posso seguir?".
- **Pedido para outra pessoa.**
  - `criar_pre_analise` recebe `pedido_para`, `vinculo`, `telefone_titular`, `autorizacao_titular` e a ocupação do titular.
  - O titular vira um contato próprio no RD, ligado à negociação, e o contato do WhatsApp não é mais renomeado. Um contato existente só é reaproveitado se o celular e o nome baterem; com o mesmo celular e outro nome, nasce um contato novo com uma anotação para o time conferir.
  - Se o titular usa o mesmo WhatsApp de quem pede, o pedido segue para outra pessoa (`fone_compartilhado`), sem criar contato novo.
  - A pré-análise e a finalização mandam à financeira o celular do titular.
- **Vários pedidos no mesmo WhatsApp.**
  - Nova tabela `credaz.wa_pedido_ativo` e duas ferramentas novas, `novo_pedido` e `trocar_pedido`.
  - O retorno da financeira não troca sozinho o pedido ativo se o lead estiver em outro pedido: a mensagem sai com o prefixo "Sobre o pedido de X:".
  - Cada documento fica preso ao pedido em que chegou: nova coluna `wa_midias.deal_id`, e `recebido_em` passa a guardar a hora real de chegada. Na dúvida sobre o pedido, `enviar_documento` recusa.
- **RD.**
  - Uma anotação "Agente IA:", sem CPF, em cada marco: pré-análise, retornos, limite, simulação, escolha, documento, finalização e troca de pedido.
  - O campo "Titular da conta de luz" passa a ser preenchido, e o telefone é gravado com o nono dígito.
  - Nova coluna `cfz_operacoes.resultado`.
- **Produtos da pré-análise.**
  - `listar_ofertas` guarda todos os produtos liberados e negados, com o motivo, numa anotação do RD e no CONTEXTO do agente.
  - O agente segue só com a conta de luz e conta ao lead, uma vez, os outros produtos, cada um com o link da página em www.credaz.com.br.
  - O CDC Energia fica só no RD. Se a conta de luz não for liberada, o agente conta os outros produtos e passa para o time.

## Alvo e precondição

- Alvo: os três fluxos da Credaz pelo deploy (`scripts/n8n-aplicar-clientes.mjs`, ADR 0053), após aprovação no ambiente `producao`.
- Precondição provada:
  - `npm test` 273/273 e `qualidade` e `integracao` verdes no head do #384 (`57d52c57`);
  - `ambiente:verificar` ok;
  - revisão independente e quatro rodadas de security review, com os achados aplicados.
- Não exercitado de ponta a ponta: o pedido para outra pessoa, os vários pedidos e a resposta com mais de um produto. Os testes cobrem os nós, mas não a API real do RD nem uma resposta da Crefaz com vários produtos.

## Como desfazer

Reverter o merge e rodar o deploy. A cópia anterior dos fluxos fica em `/var/backups/tria-n8n/` na VM. As tabelas e colunas novas do esquema 5 são aditivas e não atrapalham a versão anterior.

## Depois do deploy

1. **Esquema.** Conferir `credaz.versao_esquema` = 5 e a existência de `credaz.wa_pedido_ativo`.
2. **Pedido próprio.** Pelo WhatsApp de teste (+55 81 9145-1419), com o CPF de teste aprovado, ir até a simulação e conferir:
   - as opções numeradas;
   - "financeira parceira" no lugar do nome;
   - o aviso uma única vez;
   - a anotação "resultado da pré-análise por produto" no RD.
3. **Pedido para outra pessoa.** Abrir um pedido para outra pessoa com `novo_pedido` e conferir no RD:
   - o contato novo do titular, ligado à negociação;
   - o nome da negociação e a anotação do vínculo;
   - que o contato do WhatsApp continua ligado à primeira negociação. A documentação do RD não diz se um `PUT /contacts` com `deal_ids` soma ou substitui; o fluxo manda a lista completa.
4. **Busca por telefone.** Conferir que a busca de contato acha o número com e sem o nono dígito.
5. **Limpeza.** Cancelar as propostas de teste que ficarem abertas na homologação, entre elas a `1028876128`, em Seleção Oferta.
