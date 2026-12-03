BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  PERFORM set_config(
    'conversas.papel_app',
    (SELECT rolname FROM pg_roles WHERE rolname IN ('orla_app', 'tria_app') ORDER BY rolname = 'orla_app' DESC LIMIT 1),
    true
  );
  IF current_setting('conversas.papel_app') = '' THEN
    RAISE EXCEPTION 'papel do app ausente; as migracoes 0070 e anteriores precisam ter rodado';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS core.agent_conversations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES core.organizations(id) ON DELETE CASCADE,
  owner_id         uuid NOT NULL REFERENCES core.users(id) ON DELETE CASCADE,
  title            text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);

COMMENT ON TABLE core.agent_conversations IS
  'Conversa de uma pessoa com o agente de mídia (ADR 0082). É da pessoa que a criou: a RLS exige a organização do contexto e owner_id igual ao usuário da sessão. Apagar a conversa apaga mensagens, vínculos e ações.';

CREATE INDEX IF NOT EXISTS agent_conversations_do_dono ON core.agent_conversations (organization_id, owner_id, updated_at DESC);

DROP TRIGGER IF EXISTS agent_conversations_touch ON core.agent_conversations;
CREATE TRIGGER agent_conversations_touch BEFORE UPDATE ON core.agent_conversations
  FOR EACH ROW EXECUTE FUNCTION core.touch_updated_at();

CREATE TABLE IF NOT EXISTS core.agent_conversation_clients (
  conversation_id  uuid NOT NULL,
  organization_id  uuid NOT NULL,
  client_id        uuid NOT NULL REFERENCES core.clients(id) ON DELETE CASCADE,
  added_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, client_id),
  FOREIGN KEY (conversation_id, organization_id) REFERENCES core.agent_conversations(id, organization_id) ON DELETE CASCADE
);

COMMENT ON TABLE core.agent_conversation_clients IS
  'Clientes em foco numa conversa (ADR 0082): zero, um ou vários. O vínculo só dá contexto ao agente; o alcance de cada ferramenta continua sendo o recorte de clientes do membro.';

CREATE TABLE IF NOT EXISTS core.agent_messages (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id  uuid NOT NULL,
  organization_id  uuid NOT NULL,
  role             text NOT NULL CHECK (role IN ('usuario', 'assistente', 'registro')),
  content          text NOT NULL CHECK (length(content) BETWEEN 1 AND 40000),
  tools            jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(tools) = 'array' AND pg_column_size(tools) <= 32768),
  request_id       text CHECK (request_id IS NULL OR length(request_id) BETWEEN 1 AND 64),
  created_at       timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (conversation_id, organization_id) REFERENCES core.agent_conversations(id, organization_id) ON DELETE CASCADE
);

COMMENT ON TABLE core.agent_messages IS
  'Mensagens de uma conversa com o agente (ADR 0082). Só acréscimo: o app não edita nem apaga mensagem, só a conversa inteira. tools guarda o nome e o desfecho das ferramentas chamadas naquele turno, nunca o resultado bruto. role registro é a nota do sistema sobre uma ação confirmada ou recusada.';

CREATE INDEX IF NOT EXISTS agent_messages_da_conversa ON core.agent_messages (conversation_id, id);

CREATE TABLE IF NOT EXISTS core.agent_actions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id  uuid NOT NULL,
  organization_id  uuid NOT NULL,
  client_id        uuid NOT NULL REFERENCES core.clients(id) ON DELETE CASCADE,
  tool             text NOT NULL CHECK (tool ~ '^[a-z][a-z0-9_]{2,63}$'),
  tool_class       text NOT NULL CHECK (tool_class IN ('reversivel_dentro_do_teto', 'irreversivel_ou_gasto_novo')),
  input            jsonb NOT NULL CHECK (jsonb_typeof(input) = 'object' AND pg_column_size(input) <= 16384),
  preview          jsonb NOT NULL CHECK (jsonb_typeof(preview) = 'object' AND pg_column_size(preview) <= 16384),
  status           text NOT NULL DEFAULT 'pendente'
                   CHECK (status IN ('pendente', 'executando', 'executada', 'falhou', 'recusada', 'expirada')),
  automatic        boolean NOT NULL DEFAULT false,
  requested_by     uuid NOT NULL REFERENCES core.users(id) ON DELETE CASCADE,
  decided_by       uuid REFERENCES core.users(id) ON DELETE SET NULL,
  decided_at       timestamptz,
  outcome          text CHECK (outcome IS NULL OR length(outcome) <= 2000),
  request_id       text CHECK (request_id IS NULL OR length(request_id) BETWEEN 1 AND 64),
  created_at       timestamptz NOT NULL DEFAULT now(),
  expires_at       timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
  FOREIGN KEY (conversation_id, organization_id) REFERENCES core.agent_conversations(id, organization_id) ON DELETE CASCADE
);

COMMENT ON TABLE core.agent_actions IS
  'Ação que altera conta de anúncio, proposta pelo agente numa conversa (ADR 0082). Nasce pendente com a prévia; só sai de pendente por decisão da pessoa dona da conversa (ou no modo automático da organização, com automatic = true). O estado executando é a reserva que impede aplicar duas vezes; uma ação presa em executando tem desfecho desconhecido e nunca é repetida sozinha.';

CREATE INDEX IF NOT EXISTS agent_actions_da_conversa ON core.agent_actions (conversation_id, created_at);

CREATE TABLE IF NOT EXISTS core.agent_settings (
  organization_id  uuid PRIMARY KEY REFERENCES core.organizations(id) ON DELETE CASCADE,
  auto_mode        boolean NOT NULL DEFAULT false,
  updated_by       uuid REFERENCES core.users(id) ON DELETE SET NULL,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE core.agent_settings IS
  'Configuração do agente de mídia por organização (ADR 0082). auto_mode desligado (padrão) faz toda ação que altera conta pedir confirmação; ligado, a ação dentro dos limites do cliente roda sem perguntar.';

CREATE OR REPLACE FUNCTION core.agent_action_transicao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.organization_id IS DISTINCT FROM OLD.organization_id OR NEW.client_id IS DISTINCT FROM OLD.client_id
     OR NEW.tool IS DISTINCT FROM OLD.tool OR NEW.tool_class IS DISTINCT FROM OLD.tool_class
     OR NEW.input IS DISTINCT FROM OLD.input OR NEW.preview IS DISTINCT FROM OLD.preview
     OR NEW.automatic IS DISTINCT FROM OLD.automatic OR NEW.requested_by IS DISTINCT FROM OLD.requested_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION 'ação do agente: só o desfecho muda' USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.status = 'pendente' AND NEW.status IN ('executando', 'recusada', 'expirada') THEN
    IF NEW.status = 'executando' AND OLD.expires_at <= now() THEN
      RAISE EXCEPTION 'ação do agente vencida: peça de novo' USING ERRCODE = 'check_violation';
    END IF;
    NEW.decided_by := core.current_user_id();
    NEW.decided_at := now();
    RETURN NEW;
  END IF;

  IF OLD.status = 'executando' AND NEW.status IN ('executada', 'falhou') THEN
    NEW.decided_by := OLD.decided_by;
    NEW.decided_at := OLD.decided_at;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'ação do agente: transição de % para % não existe', OLD.status, NEW.status USING ERRCODE = 'check_violation';
END $$;

DROP TRIGGER IF EXISTS agent_actions_transicao ON core.agent_actions;
CREATE TRIGGER agent_actions_transicao BEFORE UPDATE ON core.agent_actions
  FOR EACH ROW EXECUTE FUNCTION core.agent_action_transicao();

DO $$
DECLARE
  papel text := current_setting('conversas.papel_app');
  da_organizacao text := 'organization_id = core.current_organization()';
  do_dono text := 'organization_id = core.current_organization() AND owner_id = core.current_user_id()';
  da_conversa text := 'organization_id = core.current_organization()
    AND EXISTS (SELECT 1 FROM core.agent_conversations c
                WHERE c.id = %1$I.conversation_id AND c.organization_id = %1$I.organization_id AND c.owner_id = core.current_user_id())';
  do_cliente text := ' AND core.cliente_no_escopo(client_id)
    AND EXISTS (SELECT 1 FROM core.clients k WHERE k.id = %1$I.client_id AND k.organization_id = %1$I.organization_id)';
  administra text := ' AND core.current_clients() IS NULL AND EXISTS (SELECT 1 FROM core.members m
    WHERE m.organization_id = agent_settings.organization_id AND m.user_id = core.current_user_id()
      AND m.role IN (''owner'', ''admin'') AND m.revoked_at IS NULL)';
  tabela text;
  condicao text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY['agent_conversations', 'agent_conversation_clients', 'agent_messages', 'agent_actions', 'agent_settings']
  LOOP
    EXECUTE format('ALTER TABLE core.%I ENABLE ROW LEVEL SECURITY', tabela);
    EXECUTE format('ALTER TABLE core.%I FORCE ROW LEVEL SECURITY', tabela);
    EXECUTE format('DROP POLICY IF EXISTS %I ON core.%I', tabela || '_acesso', tabela);
    EXECUTE format('DROP POLICY IF EXISTS %I ON core.%I', tabela || '_leitura', tabela);
    EXECUTE format('DROP POLICY IF EXISTS %I ON core.%I', tabela || '_escrita', tabela);
    EXECUTE format('DROP POLICY IF EXISTS %I ON core.%I', tabela || '_mudanca', tabela);
    EXECUTE format('REVOKE ALL ON core.%I FROM PUBLIC', tabela);
    EXECUTE format('REVOKE ALL ON core.%I FROM %I', tabela, papel);
  END LOOP;

  EXECUTE format('CREATE POLICY agent_conversations_acesso ON core.agent_conversations FOR ALL TO %I USING (%s) WITH CHECK (%s)', papel, do_dono, do_dono);

  condicao := format(da_conversa || do_cliente, 'agent_conversation_clients');
  EXECUTE format('CREATE POLICY agent_conversation_clients_acesso ON core.agent_conversation_clients FOR ALL TO %I USING (%s) WITH CHECK (%s)', papel, condicao, condicao);

  condicao := format(da_conversa, 'agent_messages');
  EXECUTE format('CREATE POLICY agent_messages_acesso ON core.agent_messages FOR ALL TO %I USING (%s) WITH CHECK (%s)', papel, condicao, condicao);

  condicao := format(da_conversa || do_cliente, 'agent_actions') || ' AND requested_by = core.current_user_id()';
  EXECUTE format('CREATE POLICY agent_actions_acesso ON core.agent_actions FOR ALL TO %I USING (%s) WITH CHECK (%s)', papel, condicao, condicao);

  EXECUTE format('CREATE POLICY agent_settings_leitura ON core.agent_settings FOR SELECT TO %I USING (%s)', papel, da_organizacao);
  EXECUTE format(
    'CREATE POLICY agent_settings_escrita ON core.agent_settings FOR INSERT TO %I WITH CHECK (%s)', papel, da_organizacao || administra);
  EXECUTE format(
    'CREATE POLICY agent_settings_mudanca ON core.agent_settings FOR UPDATE TO %I USING (%s) WITH CHECK (%s)',
    papel, da_organizacao || administra, da_organizacao || administra);

  EXECUTE format('GRANT SELECT, DELETE ON core.agent_conversations TO %I', papel);
  EXECUTE format('GRANT INSERT (organization_id, owner_id, title) ON core.agent_conversations TO %I', papel);
  EXECUTE format('GRANT UPDATE (title, updated_at) ON core.agent_conversations TO %I', papel);

  EXECUTE format('GRANT SELECT, DELETE ON core.agent_conversation_clients TO %I', papel);
  EXECUTE format('GRANT INSERT (conversation_id, organization_id, client_id) ON core.agent_conversation_clients TO %I', papel);

  EXECUTE format('GRANT SELECT ON core.agent_messages TO %I', papel);
  EXECUTE format('GRANT INSERT (conversation_id, organization_id, role, content, tools, request_id) ON core.agent_messages TO %I', papel);

  EXECUTE format('GRANT SELECT ON core.agent_actions TO %I', papel);
  EXECUTE format(
    'GRANT INSERT (conversation_id, organization_id, client_id, tool, tool_class, input, preview, automatic, requested_by, request_id) ON core.agent_actions TO %I', papel);
  EXECUTE format('GRANT UPDATE (status, outcome) ON core.agent_actions TO %I', papel);

  EXECUTE format('GRANT SELECT ON core.agent_settings TO %I', papel);
  EXECUTE format('GRANT INSERT (organization_id, auto_mode, updated_by) ON core.agent_settings TO %I', papel);
  EXECUTE format('GRANT UPDATE (auto_mode, updated_by, updated_at) ON core.agent_settings TO %I', papel);
END $$;

COMMIT;
