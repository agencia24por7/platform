BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  PERFORM set_config(
    'metricas.papel_app',
    (SELECT rolname FROM pg_roles WHERE rolname IN ('orla_app', 'tria_app') ORDER BY rolname = 'orla_app' DESC LIMIT 1),
    true
  );
  IF current_setting('metricas.papel_app') = '' THEN
    RAISE EXCEPTION 'papel do app ausente';
  END IF;
  IF to_regclass('core.strategy_plan_runs') IS NULL OR to_regclass('core.strategy_plan_versions') IS NULL THEN
    RAISE EXCEPTION 'Strategy Plan ausente; as migracoes 0143 a 0153 precisam ter rodado';
  END IF;
  IF to_regprocedure('core.decisao_chamador_e_app()') IS NULL OR to_regprocedure('core.decisao_chamador_e_worker()') IS NULL THEN
    RAISE EXCEPTION 'core.decisao_chamador_e_app ou _worker ausente; a migracao 0141 precisa ter rodado';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS core.strategy_plan_metricas (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id       uuid NOT NULL REFERENCES core.organizations(id) ON DELETE RESTRICT,
  client_id             uuid NOT NULL REFERENCES core.clients(id) ON DELETE CASCADE,
  plan_id               uuid NOT NULL,
  version_id            uuid,
  execution_id          uuid NOT NULL REFERENCES core.strategy_plan_runs(id) ON DELETE CASCADE,
  tipo                  text NOT NULL CHECK (tipo IN ('nota_de_membro', 'uso_do_passo')),
  comite                text CHECK (comite IS NULL OR comite ~ '^[a-z][a-z0-9_]{1,47}$'),
  membro                text CHECK (membro IS NULL OR membro ~ '^[a-z][a-z0-9_]{1,47}$'),
  nota                  numeric(3, 1) CHECK (nota IS NULL OR (nota >= 0 AND nota <= 10)),
  chamadas              integer CHECK (chamadas IS NULL OR chamadas >= 0),
  tokens_entrada        bigint CHECK (tokens_entrada IS NULL OR tokens_entrada >= 0),
  tokens_entrada_cache  bigint CHECK (tokens_entrada_cache IS NULL OR tokens_entrada_cache >= 0),
  tokens_saida          bigint CHECK (tokens_saida IS NULL OR tokens_saida >= 0),
  ms_ia                 bigint CHECK (ms_ia IS NULL OR ms_ia >= 0),
  created_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT strategy_plan_metricas_forma CHECK (
    (tipo = 'nota_de_membro' AND version_id IS NOT NULL AND nota IS NOT NULL AND comite IS NOT NULL AND membro IS NOT NULL
       AND chamadas IS NULL AND tokens_entrada IS NULL AND tokens_saida IS NULL)
    OR
    (tipo = 'uso_do_passo' AND nota IS NULL AND comite IS NULL AND membro IS NULL
       AND chamadas IS NOT NULL AND tokens_entrada IS NOT NULL AND tokens_saida IS NOT NULL)
  ),
  CONSTRAINT strategy_plan_metricas_plano_fk FOREIGN KEY (plan_id, organization_id, client_id)
    REFERENCES core.strategy_plans (id, organization_id, client_id) ON DELETE CASCADE,
  CONSTRAINT strategy_plan_metricas_versao_fk FOREIGN KEY (version_id, organization_id, client_id)
    REFERENCES core.strategy_plan_versions (id, organization_id, client_id) ON DELETE CASCADE
);

COMMENT ON TABLE core.strategy_plan_metricas IS
  'Metricas INTERNAS do planejador (24K-120): nota geral 0-10 que cada membro do comite da ao plano e tokens gastos por passo. So gravacao: o papel do app tem INSERT e nao tem SELECT, nenhuma tela, rota ou DTO le esta tabela, e a nota nunca entra no payload do parecer. Leitura so por operador com papel proprietario (scripts/plano-metricas.ts). Some com o cliente no expurgo.';

CREATE UNIQUE INDEX IF NOT EXISTS strategy_plan_metricas_nota_unica
  ON core.strategy_plan_metricas (version_id, comite, membro) WHERE tipo = 'nota_de_membro';
CREATE INDEX IF NOT EXISTS strategy_plan_metricas_plano ON core.strategy_plan_metricas (organization_id, plan_id, created_at);
CREATE INDEX IF NOT EXISTS strategy_plan_metricas_execucao ON core.strategy_plan_metricas (execution_id);

CREATE OR REPLACE FUNCTION core.strategy_plan_metricas_so_worker()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF core.decisao_chamador_e_app() AND NOT core.decisao_chamador_e_worker() THEN
    RAISE EXCEPTION 'metrica interna do planejador so pela credencial do worker' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS a_so_worker ON core.strategy_plan_metricas;
CREATE TRIGGER a_so_worker BEFORE INSERT ON core.strategy_plan_metricas
  FOR EACH ROW EXECUTE FUNCTION core.strategy_plan_metricas_so_worker();

CREATE OR REPLACE FUNCTION core.strategy_plan_metricas_imutavel()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'metrica interna e imutavel' USING ERRCODE = 'insufficient_privilege';
END $$;

DROP TRIGGER IF EXISTS b_imutavel ON core.strategy_plan_metricas;
CREATE TRIGGER b_imutavel BEFORE UPDATE ON core.strategy_plan_metricas
  FOR EACH ROW EXECUTE FUNCTION core.strategy_plan_metricas_imutavel();

DO $$
DECLARE
  papel text := current_setting('metricas.papel_app');
  condicao text := 'organization_id = core.current_organization() AND core.cliente_no_escopo(client_id)
                AND EXISTS (SELECT 1 FROM core.strategy_plan_runs r WHERE r.id = strategy_plan_metricas.execution_id
                              AND r.organization_id = strategy_plan_metricas.organization_id AND r.plan_id = strategy_plan_metricas.plan_id)';
BEGIN
  ALTER TABLE core.strategy_plan_metricas ENABLE ROW LEVEL SECURITY;
  ALTER TABLE core.strategy_plan_metricas FORCE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS strategy_plan_metricas_insercao ON core.strategy_plan_metricas;
  EXECUTE format('CREATE POLICY strategy_plan_metricas_insercao ON core.strategy_plan_metricas FOR INSERT TO %I WITH CHECK (%s)', papel, condicao);
  REVOKE ALL ON core.strategy_plan_metricas FROM PUBLIC;
  EXECUTE format('REVOKE ALL ON core.strategy_plan_metricas FROM %I', papel);
  EXECUTE format('GRANT INSERT ON core.strategy_plan_metricas TO %I', papel);
END $$;

COMMIT;
