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
       USING (organization_id = core.current_organization() AND automatic AND status IN (''pendente'', ''executando'', ''executada'')
              AND core.cliente_no_escopo(client_id))',
    papel
  );
END $$;

COMMENT ON POLICY agent_actions_automaticas_da_organizacao ON core.agent_actions IS
  'ADR 0085: quem alcança o cliente enxerga as ações automáticas em curso ou aplicadas da organização para somar os aumentos de gasto de todas as pessoas antes de aplicar mais um. Só leitura; a política de autor continua a única que dá acesso às demais ações.';

COMMIT;
