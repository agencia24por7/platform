# Release: agente usa tudo que a conexão permite, inclusive RD Station e web (ADR 0088)

Acompanha o merge `dev` → `main` desta entrega. Segue o ADR 0034. Sem migração, sem mudança de infra, sem corte destrutivo.

## O que entra

- `plataformas_capacidades`: por cliente, o que cada conexão permite, as ferramentas existentes e o que falta.
- RD Station (`crm_*`): leitura ao vivo de funis, etapas e negociações (sem nome nem contato de lead); escrita de tarefa, anotação, mudança de etapa e ganha/perdida, sempre com prévia, confirmação e auditoria. Só conexão por chave de API.
- `web_pesquisar`: busca na web com fontes, pelo executor de IA (tarefa nova `agente_pesquisa_web`, visível em `/config/ia`).
- Aviso de escrita sobe para a **versão 3** (cita o RD): todo operador aceita de novo no `/chat`.

## Depois do deploy

- Aceitar o aviso v3 no `/chat` (ato da pessoa, não do agente).
- Conferir em `/config/ia` o modelo da tarefa `agente_pesquisa_web` (classe raciocínio forte, fornecedor com busca).
- Primeira escrita real no RD acompanhada: confirmar que `win` no `PUT /deals` marca ganha/perdida (a documentação não diz); se o RD não mudar, o agente informa desfecho desconhecido e nada é dado como feito.
- Confirmar que a chave de API do RD do cliente tem permissão de escrita.
