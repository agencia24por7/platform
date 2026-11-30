BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  PERFORM set_config(
    'estagio.papel_app',
    (SELECT rolname FROM pg_roles WHERE rolname IN ('orla_app', 'tria_app') ORDER BY rolname = 'orla_app' DESC LIMIT 1),
    true
  );
  IF current_setting('estagio.papel_app') = '' THEN
    RAISE EXCEPTION 'papel do app ausente; as migracoes 0070 e anteriores precisam ter rodado';
  END IF;
  IF to_regprocedure('core.decisao_chamador_e_app()') IS NULL OR to_regprocedure('core.decisao_chamador_e_worker()') IS NULL THEN
    RAISE EXCEPTION 'core.decisao_chamador_e_app ou _worker ausente; a migracao 0141 precisa ter rodado';
  END IF;
  IF to_regclass('core.strategy_plan_runs') IS NULL OR to_regclass('core.ai_settings') IS NULL THEN
    RAISE EXCEPTION 'core.strategy_plan_runs ou core.ai_settings ausente; as migracoes 0143 e 0147 precisam ter rodado';
  END IF;
  IF to_regprocedure('core.strategy_plan_run_atualizacao()') IS NULL OR to_regprocedure('core.memberships_of(uuid)') IS NULL THEN
    RAISE EXCEPTION 'funcoes das execucoes do plano ausentes; as migracoes 0147 e 0151 precisam ter rodado';
  END IF;
END $$;

ALTER TABLE core.ai_settings
  ADD COLUMN IF NOT EXISTS estagio_ligado boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS estagio_validade_dias integer NOT NULL DEFAULT 10 CHECK (estagio_validade_dias BETWEEN 1 AND 90);

COMMENT ON COLUMN core.ai_settings.estagio_ligado IS 'Retomada da execucao do Strategy Plan na etapa em que parou (24K-136, ADR 0079). Padrao ligada. Muda: owner ou admin (gatilho).';
COMMENT ON COLUMN core.ai_settings.estagio_validade_dias IS 'Dias, contados da criacao da execucao, em que a retomada na etapa vale (1 a 90, padrao 10). Depois disso a proxima execucao recomeca do zero. Muda: owner ou admin (gatilho).';

CREATE OR REPLACE FUNCTION core.ai_settings_estagio_escrita()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_usuario uuid;
  v_papel text;
  v_mudou boolean;
BEGIN
  IF NOT core.decisao_chamador_e_app() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_mudou := (NEW.estagio_ligado, NEW.estagio_validade_dias) IS DISTINCT FROM (OLD.estagio_ligado, OLD.estagio_validade_dias);
  ELSE
    v_mudou := (NEW.estagio_ligado, NEW.estagio_validade_dias) IS DISTINCT FROM (true, 10);
  END IF;
  IF NOT v_mudou THEN
    RETURN NEW;
  END IF;

  v_usuario := nullif(current_setting('app.user_id', true), '')::uuid;
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'mudar a retomada da execucao exige usuário na sessão' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT m.role INTO v_papel FROM core.memberships_of(v_usuario) m
   WHERE m.organization_id = NEW.organization_id
   ORDER BY (m.role = 'owner') DESC, (m.role = 'admin') DESC LIMIT 1;
  IF coalesce(v_papel, '') NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'mudar a retomada da execucao exige papel owner ou admin' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION core.ai_settings_estagio_escrita IS
  'BEFORE INSERT OR UPDATE de core.ai_settings, sem SECURITY DEFINER (24K-136, ADR 0079). Mudar estagio_ligado ou estagio_validade_dias exige owner ou admin e app.user_id na sessao. Gravacao que nao toca essas colunas passa sem checagem. No INSERT, valor igual ao padrao conta como nao tocado. Superusuario e dono passam direto.';

DROP TRIGGER IF EXISTS ai_settings_estagio_escrita ON core.ai_settings;
CREATE TRIGGER ai_settings_estagio_escrita BEFORE INSERT OR UPDATE ON core.ai_settings
  FOR EACH ROW EXECUTE FUNCTION core.ai_settings_estagio_escrita();

DO $$
DECLARE
  papel text := current_setting('estagio.papel_app');
BEGIN
  EXECUTE format('GRANT UPDATE (status, erro_codigo, falhas, lease_until) ON core.strategy_plan_runs TO %I', papel);
END $$;

CREATE OR REPLACE FUNCTION core.strategy_plan_run_atualizacao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_novo      jsonb := to_jsonb(NEW);
  v_velho     jsonb := to_jsonb(OLD);
  v_usuario   uuid;
  v_do_worker text[] := ARRAY['status', 'etapa', 'rodada', 'tentativas', 'falhas', 'erro_codigo', 'lease_until', 'updated_at'];
  v_da_retomada text[] := ARRAY['status', 'falhas', 'erro_codigo', 'lease_until', 'updated_at'];
  v_encerrada boolean := false;
  v_ligado    boolean;
  v_dias      integer;
BEGIN
  IF NOT core.decisao_chamador_e_app() THEN
    IF NEW.requested_by IS NULL AND OLD.requested_by IS NOT NULL AND (v_novo - 'requested_by') = (v_velho - 'requested_by') THEN
      RETURN NEW;
    END IF;
    IF coalesce(current_setting('orla.redigindo_plano', true), '') <> ''
       AND NEW.pedido = '{"redigido": true}'::jsonb AND (v_novo - 'pedido') = (v_velho - 'pedido')
       AND EXISTS (SELECT 1 FROM core.strategy_plan_versions v
                    WHERE v.id::text = current_setting('orla.redigindo_plano', true) AND v.plan_id = OLD.plan_id) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'execução do plano é imutável fora do worker e da pessoa que cancela ou retoma' USING ERRCODE = 'restrict_violation';
  END IF;

  IF OLD.status IN ('falhou', 'cancelada') AND NEW.status = 'pendente' AND NOT core.decisao_chamador_e_worker() THEN
    v_usuario := nullif(current_setting('app.user_id', true), '')::uuid;
    IF v_usuario IS NULL OR NOT EXISTS (
         SELECT 1 FROM core.memberships_of(v_usuario) m
          WHERE m.organization_id = OLD.organization_id AND m.role IN ('owner', 'admin', 'operator')) THEN
      RAISE EXCEPTION 'retomar execução exige papel owner, admin ou operator' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF (v_novo - v_da_retomada) <> (v_velho - v_da_retomada) THEN
      RAISE EXCEPTION 'a retomada só muda status, falhas, erro_codigo e lease_until' USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW.erro_codigo IS NOT NULL OR NEW.falhas <> 0 OR NEW.lease_until IS NOT NULL THEN
      RAISE EXCEPTION 'a retomada zera falhas, erro_codigo e lease_until' USING ERRCODE = 'restrict_violation';
    END IF;
    IF core.current_clients() IS NOT NULL THEN
      RAISE EXCEPTION 'membro com recorte de clientes não retoma execução: a configuração da organização não é visível a ele' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.kind = 'corrigir_gate' OR OLD.etapa = 'fim' THEN
      RAISE EXCEPTION 'esta execução não se retoma' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.status = 'cancelada' AND OLD.kind <> 'criar' THEN
      RAISE EXCEPTION 'só a execução criar cancelada se retoma' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.tentativas > 14 THEN
      RAISE EXCEPTION 'execução com mais de 14 reservas não se retoma' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM core.strategy_plan_runs r WHERE r.plan_id = OLD.plan_id AND r.created_at > OLD.created_at) THEN
      RAISE EXCEPTION 'só a última execução do plano se retoma' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.status = 'falhou' AND OLD.erro_codigo NOT IN ('ia_limite', 'ia_saida_invalida', 'ia_falha', 'ia_tempo', 'brain_indisponivel', 'interno') THEN
      RAISE EXCEPTION 'a falha % não se retoma', OLD.erro_codigo USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM core.strategy_plans p WHERE p.id = OLD.plan_id AND p.organization_id = OLD.organization_id AND p.removido_em IS NULL) THEN
      RAISE EXCEPTION 'plano removido não retoma execução' USING ERRCODE = 'check_violation';
    END IF;
    SELECT s.estagio_ligado, s.estagio_validade_dias INTO v_ligado, v_dias
      FROM core.ai_settings s WHERE s.organization_id = OLD.organization_id;
    IF NOT FOUND THEN
      v_ligado := true;
      v_dias := 10;
    END IF;
    IF NOT v_ligado OR OLD.created_at + make_interval(days => v_dias) < now() THEN
      RAISE EXCEPTION 'a retomada está desligada ou a validade da execução passou' USING ERRCODE = 'check_violation';
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF OLD.status IN ('concluida', 'falhou', 'cancelada') THEN
    RAISE EXCEPTION 'execução em estado final (%) não muda', OLD.status USING ERRCODE = 'check_violation';
  END IF;

  IF core.decisao_chamador_e_worker() THEN
    IF NEW.rodada < OLD.rodada OR NEW.tentativas < OLD.tentativas OR NEW.falhas < OLD.falhas THEN
      RAISE EXCEPTION 'rodada, tentativas e falhas só crescem' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.tentativas <> OLD.tentativas AND NOT (
         NEW.tentativas = OLD.tentativas + 1 AND NEW.status = 'rodando'
         AND (OLD.status = 'pendente' OR (OLD.status = 'rodando' AND (OLD.lease_until IS NULL OR OLD.lease_until < now())))) THEN
      RAISE EXCEPTION 'tentativas só sobem de 1 e só junto da reserva (pendente ou lease vencido, para rodando)' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.status = 'rodando' AND NEW.tentativas <> OLD.tentativas + 1
       AND (OLD.status = 'pendente' OR (OLD.status = 'rodando' AND (OLD.lease_until IS NULL OR OLD.lease_until < now()))) THEN
      RAISE EXCEPTION 'toda reserva (pendente para rodando, ou rodando com lease vencido) sobe tentativas em exatamente 1' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.tentativas > OLD.tentativas AND NEW.tentativas > 20 THEN
      NEW.status := 'falhou';
      NEW.erro_codigo := 'interno';
      NEW.lease_until := NULL;
      v_novo := to_jsonb(NEW);
      v_encerrada := true;
    END IF;
    IF (v_novo - v_do_worker) <> (v_velho - v_do_worker) THEN
      RAISE EXCEPTION 'o worker só muda status, etapa, rodada, tentativas, falhas, erro_codigo e lease_until' USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND (OLD.status, NEW.status) NOT IN
         (('pendente', 'rodando'), ('rodando', 'concluida'), ('rodando', 'falhou'), ('rodando', 'pendente'))
       AND NOT (v_encerrada AND OLD.status = 'pendente' AND NEW.status = 'falhou') THEN
      RAISE EXCEPTION 'transição inválida de execução: % para %', OLD.status, NEW.status USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    v_usuario := nullif(current_setting('app.user_id', true), '')::uuid;
    IF v_usuario IS NULL OR NOT EXISTS (
         SELECT 1 FROM core.memberships_of(v_usuario) m
          WHERE m.organization_id = OLD.organization_id AND m.role IN ('owner', 'admin', 'operator')) THEN
      RAISE EXCEPTION 'cancelar execução exige papel owner, admin ou operator' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF (v_novo - 'status' - 'updated_at') <> (v_velho - 'status' - 'updated_at') OR NEW.status <> 'cancelada' THEN
      RAISE EXCEPTION 'pessoa só cancela a execução: status pendente ou rodando para cancelada' USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION core.strategy_plan_run_atualizacao IS
  'BEFORE UPDATE de core.strategy_plan_runs (sem DEFINER). Teto de reservas: a reserva que leva tentativas acima de 20 (pendente ou rodando com lease vencido para rodando) é reescrita aqui para falhou com erro_codigo interno e sem lease, e pendente para falhou só vale nesse caso (a 21ª reserva), nunca por UPDATE direto; toda reserva sobe tentativas em exatamente 1, e tentativas só sobe de 1 e só junto da transição para rodando de uma execução pendente ou de uma rodando com o lease vencido (reserva); o código tem a constante MAXIMO_DE_RESERVAS com o mesmo valor. Fora do app e do worker só vale o SET NULL de requested_by e a redação do pedido dentro de core.redigir_plano. Estado final não muda, com uma exceção (0159, ADR 0079): a pessoa com papel owner, admin ou operator, sem recorte de clientes, retoma a última execução do plano que falhou (erro repetível, kind menos corrigir_gate, etapa fora de fim, no máximo 14 reservas) ou que foi cancelada (só kind criar), levando-a a pendente na mesma etapa, rodada e tentativas, com falhas zeradas, erro_codigo e lease_until nulos e mais nenhuma coluna mudada, se o plano não foi removido, a retomada está ligada em core.ai_settings (padrão ligada) e a execução tem no máximo estagio_validade_dias (padrão 10) dias desde created_at. Worker: só status, etapa, rodada, tentativas, falhas, erro_codigo, lease_until e updated_at, com pendente para rodando, rodando para concluida, falhou ou pendente, e rodada, tentativas e falhas que só crescem. Pessoa com papel owner, admin ou operator: status de pendente ou rodando para cancelada. updated_at é now().';

COMMIT;
