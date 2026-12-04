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

DO $$
DECLARE
  papel text := current_setting('conversas.papel_app');
BEGIN
  DROP POLICY IF EXISTS agent_actions_automaticas_da_organizacao ON core.agent_actions;
  EXECUTE format(
    'CREATE POLICY agent_actions_automaticas_da_organizacao ON core.agent_actions FOR SELECT TO %I
       USING (organization_id = core.current_organization() AND core.cliente_no_escopo(client_id)
              AND ((automatic AND status IN (''pendente'', ''executando'', ''executada'')) OR status IN (''executando'', ''executada'')))',
    papel
  );
END $$;

COMMENT ON POLICY agent_actions_automaticas_da_organizacao ON core.agent_actions IS
  'ADR 0085: quem alcança o cliente enxerga as ações em curso ou aplicadas da organização (automáticas ou confirmadas, de qualquer autor) para somar os aumentos de gasto antes de aplicar mais um. Só leitura; a política de autor continua a única que dá acesso às demais ações.';

UPDATE core.agent_settings SET auto_mode = false WHERE auto_mode;

COMMIT;
