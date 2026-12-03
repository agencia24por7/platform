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

CREATE TABLE IF NOT EXISTS core.agent_write_consents (
  organization_id  uuid NOT NULL REFERENCES core.organizations(id) ON DELETE CASCADE,
  user_id          uuid NOT NULL REFERENCES core.users(id) ON DELETE CASCADE,
  notice_version   integer NOT NULL CHECK (notice_version BETWEEN 1 AND 1000),
  accepted_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, user_id, notice_version)
);

COMMENT ON TABLE core.agent_write_consents IS
  'Aceite do aviso de que o agente de mídia pode alterar contas de anúncio (ADR 0083). Uma linha por pessoa, organização e versão do aviso: texto novo sobe a versão e pede novo aceite. Só a própria pessoa lê e grava o seu aceite; o app não atualiza nem apaga.';

DO $$
DECLARE
  papel text := current_setting('conversas.papel_app');
  propria text := 'organization_id = core.current_organization() AND user_id = core.current_user_id()';
BEGIN
  ALTER TABLE core.agent_write_consents ENABLE ROW LEVEL SECURITY;
  ALTER TABLE core.agent_write_consents FORCE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS agent_write_consents_leitura ON core.agent_write_consents;
  DROP POLICY IF EXISTS agent_write_consents_escrita ON core.agent_write_consents;
  REVOKE ALL ON core.agent_write_consents FROM PUBLIC;
  EXECUTE format('REVOKE ALL ON core.agent_write_consents FROM %I', papel);
  EXECUTE format('CREATE POLICY agent_write_consents_leitura ON core.agent_write_consents FOR SELECT TO %I USING (%s)', papel, propria);
  EXECUTE format('CREATE POLICY agent_write_consents_escrita ON core.agent_write_consents FOR INSERT TO %I WITH CHECK (%s)', papel, propria);
  EXECUTE format('GRANT SELECT ON core.agent_write_consents TO %I', papel);
  EXECUTE format('GRANT INSERT (organization_id, user_id, notice_version) ON core.agent_write_consents TO %I', papel);
END $$;

COMMIT;
