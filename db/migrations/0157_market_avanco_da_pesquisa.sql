BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  PERFORM set_config(
    'mercado.papel_app',
    (SELECT rolname FROM pg_roles WHERE rolname IN ('orla_app', 'tria_app') ORDER BY rolname = 'orla_app' DESC LIMIT 1),
    true
  );
  IF current_setting('mercado.papel_app') = '' THEN
    RAISE EXCEPTION 'papel do app ausente';
  END IF;
  IF to_regclass('core.market_research_runs') IS NULL THEN
    RAISE EXCEPTION 'core.market_research_runs ausente; a migracao 0156 precisa ter rodado';
  END IF;
END $$;

ALTER TABLE core.market_research_runs
  ADD COLUMN IF NOT EXISTS lentes_concluidas text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS lentes_com_falha text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS lease_ate timestamptz,
  ADD COLUMN IF NOT EXISTS tentativas integer NOT NULL DEFAULT 0 CHECK (tentativas >= 0);

ALTER TABLE core.market_research_runs DROP CONSTRAINT IF EXISTS market_research_runs_lentes_processadas;
ALTER TABLE core.market_research_runs ADD CONSTRAINT market_research_runs_lentes_processadas
  CHECK (lentes_concluidas <@ lentes AND lentes_com_falha <@ lentes AND NOT (lentes_concluidas && lentes_com_falha));

COMMENT ON COLUMN core.market_research_runs.lentes_concluidas IS 'Lentes ja pesquisadas com sucesso nesta execucao; o avanco retoma da primeira lente que nao esta aqui nem em lentes_com_falha.';
COMMENT ON COLUMN core.market_research_runs.lentes_com_falha IS 'Lentes que falharam (fornecedor ou saida invalida) sem derrubar as outras; o fim da execucao vira parcial.';
COMMENT ON COLUMN core.market_research_runs.lease_ate IS 'Trava do worker: enquanto no futuro, nenhum outro worker reivindica a execucao. Renovada a cada lente gravada e zerada so ao encerrar a execucao; entre passos o worker seguinte espera o fim da trava.';

COMMENT ON COLUMN core.market_research_runs.tentativas IS 'Reivindicacoes seguidas sem progresso (zera quando uma lente e gravada); a 6a reivindicacao encerra a execucao como falhou com erro tentativas_esgotadas. O codigo tem MAXIMO_DE_TENTATIVAS com o mesmo valor.';

GRANT UPDATE (lentes_concluidas, lentes_com_falha, lease_ate, tentativas) ON core.market_research_runs TO orla_worker;

CREATE OR REPLACE FUNCTION core.market_runs_pendentes(p_limite integer)
RETURNS TABLE (organization_id uuid, client_id uuid, id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT r.organization_id, r.client_id, r.id
    FROM core.market_research_runs r
   WHERE (r.estado = 'pendente' OR (r.estado = 'em_andamento' AND (r.lease_ate IS NULL OR r.lease_ate < now())))
     AND r.tentativas <= 5
     AND EXISTS (SELECT 1 FROM core.clients c WHERE c.id = r.client_id AND c.excluido_em IS NULL)
   ORDER BY r.criada_em, r.id
   LIMIT greatest(least(coalesce(p_limite, 0), 50), 0)
$$;

COMMENT ON FUNCTION core.market_runs_pendentes IS
  'Descoberta de trabalho do pesquisador de mercado entre inquilinos (molde de core.strategy_runs_pendentes): so (organization_id, client_id, id) de execucoes pendentes ou em andamento sem trava vigente, de clientes nao excluidos e com tentativas ate 5 (a que esta no teto e devolvida uma vez para a reivindicacao encerrar como tentativas_esgotadas), mais antigas primeiro, no maximo 50. Nenhum conteudo. SECURITY DEFINER; EXECUTE so do worker.';

REVOKE ALL ON FUNCTION core.market_runs_pendentes(integer) FROM PUBLIC;
DO $$
BEGIN
  EXECUTE format('REVOKE ALL ON FUNCTION core.market_runs_pendentes(integer) FROM %I', current_setting('mercado.papel_app'));
  GRANT EXECUTE ON FUNCTION core.market_runs_pendentes(integer) TO orla_worker;
END $$;

COMMIT;
