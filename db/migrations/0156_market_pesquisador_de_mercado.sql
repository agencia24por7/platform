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
    RAISE EXCEPTION 'papel do app ausente; as migracoes 0070 e anteriores precisam ter rodado';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'orla_worker') THEN
    RAISE EXCEPTION 'papel orla_worker ausente; a 0070 precisa ter rodado antes';
  END IF;
  IF to_regprocedure('core.decisao_chamador_e_app()') IS NULL OR to_regprocedure('core.decisao_chamador_e_worker()') IS NULL THEN
    RAISE EXCEPTION 'core.decisao_chamador_e_app ou _worker ausente; a migracao 0141 precisa ter rodado';
  END IF;
  IF to_regclass('core.ai_settings') IS NULL THEN
    RAISE EXCEPTION 'core.ai_settings ausente; a migracao 0143 precisa ter rodado';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION core.texto_sem_invisiveis(p_texto text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog
AS $$
  SELECT p_texto IS NOT NULL
     AND p_texto !~ '[\u0001-\u001F\u007F-\u009F\u00AD\u0600-\u0605\u061C\u06DD\u070F\u0890\u0891\u08E2\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF\uFFF9-\uFFFB\U000110BD\U000110CD\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\U000E0001\U000E0020-\U000E007F]'
$$;

COMMENT ON FUNCTION core.texto_sem_invisiveis IS
  'Falso quando o texto traz caractere de controle ou invisivel (categorias Unicode Cc e Cf: C0, DEL, C1, hifen suave, marcas e isolados bidi, largura zero, BOM, caracteres de tag U+E0000 a U+E007F). O Postgres nao tem classe Unicode por categoria nas expressoes regulares, entao os intervalos de Cf sao listados explicitamente (Unicode 15); o dominio usa \p{Cc}\p{Cf} e troca por espaco antes de validar, de modo que o banco so ve texto limpo.';

CREATE OR REPLACE FUNCTION core.texto_de_achado_sem_pessoa(p_texto text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog
AS $$
  SELECT p_texto IS NOT NULL
     AND core.texto_sem_invisiveis(p_texto)
     AND p_texto !~ '(^|[^[:alnum:]_])@[[:alnum:]_.]{2,}'
     AND p_texto !~ '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}'
     AND p_texto !~ '\+55\s?\(?[0-9]{2}\)?\s?9?[0-9]{4}[-\s]?[0-9]{4}'
     AND p_texto !~ '\([0-9]{2}\)\s?9?[0-9]{4}[-\s]?[0-9]{4}'
     AND p_texto !~ '(^|[^0-9])[0-9]{2}\s9?[0-9]{4}-[0-9]{4}([^0-9]|$)'
     AND p_texto !~ '(^|[^0-9])[1-9][0-9]9[0-9]{8}([^0-9]|$)'
     AND p_texto !~ '[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}'
$$;

COMMENT ON FUNCTION core.texto_de_achado_sem_pessoa IS
  'Defesa final do banco para achados de mercado (24K-120, ADR 0077 §6): falso quando o texto traz caractere de controle ou invisivel (Cc, Cf), @handle, e-mail, telefone brasileiro ou CPF. O achado descreve organizacao e fenomeno publico, nunca pessoa fisica. A validacao completa fica no dominio; esta funcao cobre os padroes inequivocos e nao substitui revisao.';

CREATE TABLE IF NOT EXISTS core.market_research_runs (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id        uuid NOT NULL REFERENCES core.organizations(id) ON DELETE RESTRICT,
  client_id              uuid NOT NULL REFERENCES core.clients(id) ON DELETE CASCADE,
  versao                 integer NOT NULL CHECK (versao >= 1),
  estado                 text NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'em_andamento', 'concluida', 'parcial', 'falhou')),
  lentes                 text[] NOT NULL CHECK (
                           cardinality(lentes) BETWEEN 1 AND 6
                           AND lentes <@ ARRAY['cliente', 'audiencia', 'concorrencia', 'canais', 'setor', 'regulacao']::text[]),
  solicitado_por         uuid REFERENCES core.users(id) ON DELETE SET NULL,
  buscas                 integer NOT NULL DEFAULT 0 CHECK (buscas >= 0),
  achados                integer NOT NULL DEFAULT 0 CHECK (achados >= 0),
  descartados_sem_fonte  integer NOT NULL DEFAULT 0 CHECK (descartados_sem_fonte >= 0),
  descartados_pessoa     integer NOT NULL DEFAULT 0 CHECK (descartados_pessoa >= 0),
  descartados_invalidos  integer NOT NULL DEFAULT 0 CHECK (descartados_invalidos >= 0),
  tokens_entrada         bigint NOT NULL DEFAULT 0 CHECK (tokens_entrada >= 0),
  tokens_saida           bigint NOT NULL DEFAULT 0 CHECK (tokens_saida >= 0),
  criada_em              timestamptz NOT NULL DEFAULT now(),
  iniciada_em            timestamptz,
  concluida_em           timestamptz,
  erro                   text CHECK (erro IS NULL OR erro ~ '^[a-z][a-z0-9_]{1,63}$'),
  erro_de_lente          text CHECK (erro_de_lente IS NULL OR erro_de_lente ~ '^[a-z][a-z0-9_]{1,63}$'),
  CONSTRAINT market_research_runs_versao_cliente UNIQUE (client_id, versao),
  CONSTRAINT market_research_runs_id_inquilino UNIQUE (id, organization_id, client_id),
  CONSTRAINT market_research_runs_conclusao CHECK (concluida_em IS NULL OR estado IN ('concluida', 'parcial', 'falhou')),
  CONSTRAINT market_research_runs_erro_estado CHECK (erro IS NULL OR estado IN ('parcial', 'falhou'))
);

COMMENT ON TABLE core.market_research_runs IS
  'Execucao do pesquisador de mercado por cliente (24K-120, ADR 0077 §8): um dossie versionado (versao crescente por cliente, atribuida pelo gatilho). O app so le e solicita (INSERT so das colunas organization_id, client_id e lentes, sempre pendente, por owner, admin ou operator); o worker avanca o estado para a frente e grava contagens, tokens medidos e erro. Ninguem apaga; some com o cliente no expurgo. erro e codigo curto, nunca corpo de resposta.';
COMMENT ON COLUMN core.market_research_runs.buscas IS 'Buscas realizadas pelo fornecedor nesta execucao; base do teto pesquisa_max_buscas_por_dossie.';
COMMENT ON COLUMN core.market_research_runs.descartados_pessoa IS 'Achados recusados por descreverem pessoa (@perfil, e-mail, telefone, CPF); so isso, nunca recusa por formato.';
COMMENT ON COLUMN core.market_research_runs.descartados_invalidos IS 'Achados recusados por forma invalida: data fora do intervalo, URL com credencial, longa ou nao normalizavel, campo vazio ou estranho, recusa do CHECK do banco. Nao inclui pessoa nem falta de fonte.';
COMMENT ON COLUMN core.market_research_runs.erro_de_lente IS 'Codigo curto da ultima lente que falhou por causa conhecida (ex.: sem_fonte_verificavel: o fornecedor cobrou busca mas nao devolveu fonte verificavel); vira o erro final da execucao quando ela termina parcial ou falhou por lente.';
COMMENT ON COLUMN core.market_research_runs.erro IS 'Codigo curto em minusculas (ex.: teto_de_buscas). Nunca corpo de resposta de fornecedor.';

CREATE TABLE IF NOT EXISTS core.client_market_findings (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES core.organizations(id) ON DELETE RESTRICT,
  client_id        uuid NOT NULL REFERENCES core.clients(id) ON DELETE CASCADE,
  run_id           uuid NOT NULL,
  lente            text NOT NULL CHECK (lente IN ('cliente', 'audiencia', 'concorrencia', 'canais', 'setor', 'regulacao')),
  nivel            text NOT NULL CHECK (nivel IN ('micro', 'meso', 'macro')),
  tipo             text NOT NULL CHECK (tipo ~ '^[a-z][a-z0-9_]{1,47}$'),
  entidade         text CHECK (entidade IS NULL OR (length(entidade) BETWEEN 1 AND 160 AND entidade = btrim(entidade) AND core.texto_de_achado_sem_pessoa(entidade))),
  titulo           text NOT NULL CHECK (length(titulo) BETWEEN 1 AND 160 AND titulo = btrim(titulo) AND core.texto_de_achado_sem_pessoa(titulo)),
  resumo           text NOT NULL CHECK (length(resumo) BETWEEN 1 AND 600 AND resumo = btrim(resumo) AND core.texto_de_achado_sem_pessoa(resumo)),
  trecho           text NOT NULL CHECK (length(trecho) BETWEEN 1 AND 300 AND trecho = btrim(trecho) AND core.texto_de_achado_sem_pessoa(trecho)),
  fonte_url        text NOT NULL CHECK (length(fonte_url) <= 2048 AND core.texto_sem_invisiveis(fonte_url) AND fonte_url ~ '^https://[^\s/@?#]+([/?#]\S*)?$'),
  fonte_url_normalizada text NOT NULL CHECK (length(fonte_url_normalizada) <= 2048 AND core.texto_sem_invisiveis(fonte_url_normalizada) AND fonte_url_normalizada ~ '^https://[^\s/@?#]+([/?#]\S*)?$'),
  fonte_nome       text NOT NULL CHECK (length(fonte_nome) BETWEEN 1 AND 120 AND fonte_nome = btrim(fonte_nome) AND core.texto_de_achado_sem_pessoa(fonte_nome)),
  fonte_dominio    text NOT NULL CHECK (length(fonte_dominio) BETWEEN 3 AND 253 AND fonte_dominio ~ '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$'),
  classe_da_fonte  text NOT NULL CHECK (classe_da_fonte IN ('oficial', 'institucional', 'imprensa', 'aberta')),
  publicado_em     date,
  observado_em     date NOT NULL,
  valido_ate       date NOT NULL,
  nota_evidencia   text NOT NULL CHECK (nota_evidencia IN ('A', 'B', 'C', 'D')),
  criado_em        timestamptz NOT NULL DEFAULT now(),
  arquivado_em     timestamptz,
  CONSTRAINT client_market_findings_validade CHECK (valido_ate >= observado_em AND valido_ate <= observado_em + 90),
  CONSTRAINT client_market_findings_publicacao CHECK (publicado_em IS NULL OR (publicado_em <= observado_em AND publicado_em >= DATE '2000-01-01')),
  CONSTRAINT client_market_findings_nivel_da_lente CHECK (
    (lente IN ('cliente', 'audiencia') AND nivel = 'micro')
    OR (lente IN ('concorrencia', 'canais') AND nivel = 'meso')
    OR (lente IN ('setor', 'regulacao') AND nivel = 'macro')),
  CONSTRAINT client_market_findings_run_fk FOREIGN KEY (run_id, organization_id, client_id)
    REFERENCES core.market_research_runs (id, organization_id, client_id) ON DELETE CASCADE,
  CONSTRAINT client_market_findings_id_inquilino UNIQUE (id, organization_id, client_id)
);

COMMENT ON TABLE core.client_market_findings IS
  'Achados do dossie de mercado do cliente (24K-120, ADR 0077 §8): fato publico sobre organizacao ou fenomeno, nunca pessoa fisica, sempre com fonte, data e nota de evidencia atribuida pelo dominio da fonte. Alimentam o provedor market do Brain. Validade obrigatoria de ate 90 dias. So o worker insere (o app nao tem INSERT); o app le e arquiva (UPDATE de arquivado_em, por owner, admin ou operator, gatilho). Conteudo imutavel. Unico por cliente, URL normalizada da fonte, lente e dia observado; alem disso o worker nao grava achado cuja URL normalizada e lente ja exista arquivada para o cliente (NOT EXISTS na mesma instrucao de gravacao), para uma pesquisa de outro dia nao recriar o que a equipe arquivou. Some com o cliente no expurgo.';
COMMENT ON COLUMN core.client_market_findings.titulo IS 'O gatilho e o CHECK recusam @handle, e-mail, telefone e CPF (tambem em entidade, resumo, trecho e fonte_nome).';
COMMENT ON COLUMN core.client_market_findings.resumo IS 'Chega ao modelo como conteudo nao confiavel: e dado, nunca instrucao.';
COMMENT ON COLUMN core.client_market_findings.fonte_url IS 'Link https publico, sem credencial. Fica no app; o catalogo leva so o dominio.';
COMMENT ON COLUMN core.client_market_findings.fonte_url_normalizada IS 'URL da fonte normalizada pelo dominio (https, host em minusculas sem www, parametros ordenados e sem rastreadores utm_*, ref, fbclid, gclid, mc_cid, mc_eid e igshid, sem barra final e sem fragmento); chave de unicidade e de repeticao de achado arquivado.';
COMMENT ON COLUMN core.client_market_findings.nota_evidencia IS 'A a D, funcao da classe do dominio e da corroboracao; nota D nunca sustenta meta.';

CREATE UNIQUE INDEX IF NOT EXISTS client_market_findings_fonte_lente_dia
  ON core.client_market_findings (client_id, fonte_url_normalizada, lente, observado_em);
CREATE INDEX IF NOT EXISTS client_market_findings_arquivados
  ON core.client_market_findings (client_id, lente, fonte_url_normalizada) WHERE arquivado_em IS NOT NULL;
CREATE INDEX IF NOT EXISTS client_market_findings_vigencia
  ON core.client_market_findings (client_id, lente, valido_ate DESC) WHERE arquivado_em IS NULL;
CREATE INDEX IF NOT EXISTS client_market_findings_run
  ON core.client_market_findings (run_id);

DO $$
DECLARE
  papel text := current_setting('mercado.papel_app');
  tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY['market_research_runs', 'client_market_findings']
  LOOP
    EXECUTE format('ALTER TABLE core.%I ENABLE ROW LEVEL SECURITY', tabela);
    EXECUTE format('ALTER TABLE core.%I FORCE ROW LEVEL SECURITY', tabela);
    EXECUTE format('DROP POLICY IF EXISTS %I ON core.%I', tabela || '_leitura', tabela);
    EXECUTE format('DROP POLICY IF EXISTS %I ON core.%I', tabela || '_insercao', tabela);
    EXECUTE format('DROP POLICY IF EXISTS %I ON core.%I', tabela || '_atualizacao', tabela);
    EXECUTE format(
      'CREATE POLICY %I ON core.%I FOR SELECT TO %I USING (organization_id = core.current_organization() AND core.cliente_no_escopo(client_id)
         AND EXISTS (SELECT 1 FROM core.clients c WHERE c.id = %I.client_id AND c.organization_id = %I.organization_id))',
      tabela || '_leitura', tabela, papel, tabela, tabela);
    EXECUTE format(
      'CREATE POLICY %I ON core.%I FOR INSERT TO %I WITH CHECK (organization_id = core.current_organization() AND core.cliente_no_escopo(client_id)
         AND EXISTS (SELECT 1 FROM core.clients c WHERE c.id = %I.client_id AND c.organization_id = %I.organization_id))',
      tabela || '_insercao', tabela, papel, tabela, tabela);
    EXECUTE format(
      'CREATE POLICY %I ON core.%I FOR UPDATE TO %I USING (organization_id = core.current_organization() AND core.cliente_no_escopo(client_id)
         AND EXISTS (SELECT 1 FROM core.clients c WHERE c.id = %I.client_id AND c.organization_id = %I.organization_id))
         WITH CHECK (organization_id = core.current_organization() AND core.cliente_no_escopo(client_id)
         AND EXISTS (SELECT 1 FROM core.clients c WHERE c.id = %I.client_id AND c.organization_id = %I.organization_id))',
      tabela || '_atualizacao', tabela, papel, tabela, tabela, tabela, tabela);
    EXECUTE format('REVOKE ALL ON core.%I FROM PUBLIC', tabela);
    EXECUTE format('REVOKE ALL ON core.%I FROM %I', tabela, papel);
    EXECUTE format('REVOKE ALL ON core.%I FROM orla_worker', tabela);
  END LOOP;

  EXECUTE format('GRANT SELECT ON core.market_research_runs TO %I', papel);
  EXECUTE format('GRANT INSERT (organization_id, client_id, lentes) ON core.market_research_runs TO %I', papel);
  GRANT UPDATE (estado, buscas, achados, descartados_sem_fonte, descartados_pessoa, descartados_invalidos, tokens_entrada, tokens_saida, iniciada_em, concluida_em, erro, erro_de_lente)
    ON core.market_research_runs TO orla_worker;

  EXECUTE format('GRANT SELECT ON core.client_market_findings TO %I', papel);
  EXECUTE format('GRANT UPDATE (arquivado_em) ON core.client_market_findings TO %I', papel);
  EXECUTE format('GRANT INSERT ON core.client_market_findings TO %I', papel);
END $$;

CREATE OR REPLACE FUNCTION core.market_research_run_escrita()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_usuario uuid;
  v_antes integer;
  v_depois integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('market_research_runs:' || NEW.client_id::text, 0));
    NEW.versao := coalesce((SELECT max(r.versao) FROM core.market_research_runs r WHERE r.client_id = NEW.client_id), 0) + 1;
  END IF;

  IF NOT core.decisao_chamador_e_app() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NOT core.decisao_chamador_e_worker() THEN
      RAISE EXCEPTION 'só o worker atualiza a execução do pesquisador' USING ERRCODE = 'insufficient_privilege';
    END IF;
    v_antes := CASE OLD.estado WHEN 'pendente' THEN 0 WHEN 'em_andamento' THEN 1 ELSE 2 END;
    v_depois := CASE NEW.estado WHEN 'pendente' THEN 0 WHEN 'em_andamento' THEN 1 ELSE 2 END;
    IF v_depois < v_antes OR (v_antes = 2 AND NEW.estado IS DISTINCT FROM OLD.estado) THEN
      RAISE EXCEPTION 'a execução do pesquisador só avança de estado' USING ERRCODE = 'restrict_violation';
    END IF;
    IF v_depois = 2 AND NEW.concluida_em IS NULL THEN
      NEW.concluida_em := now();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.organization_id IS DISTINCT FROM core.current_organization() OR NOT core.cliente_no_escopo(NEW.client_id)
     OR NOT EXISTS (SELECT 1 FROM core.clients c WHERE c.id = NEW.client_id AND c.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'organização ou cliente fora do contexto da sessão' USING ERRCODE = 'insufficient_privilege';
  END IF;
  NEW.criada_em := now();

  IF core.decisao_chamador_e_worker() THEN
    RETURN NEW;
  END IF;

  v_usuario := nullif(current_setting('app.user_id', true), '')::uuid;
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'solicitar pesquisa de mercado exige usuário na sessão' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (
       SELECT 1 FROM core.memberships_of(v_usuario) m
        WHERE m.organization_id = NEW.organization_id AND m.role IN ('owner', 'admin', 'operator')) THEN
    RAISE EXCEPTION 'solicitar pesquisa de mercado exige papel owner, admin ou operator' USING ERRCODE = 'insufficient_privilege';
  END IF;
  NEW.estado := 'pendente';
  NEW.solicitado_por := v_usuario;
  NEW.buscas := 0;
  NEW.achados := 0;
  NEW.descartados_sem_fonte := 0;
  NEW.descartados_pessoa := 0;
  NEW.descartados_invalidos := 0;
  NEW.erro_de_lente := NULL;
  NEW.tokens_entrada := 0;
  NEW.tokens_saida := 0;
  NEW.iniciada_em := NULL;
  NEW.concluida_em := NULL;
  NEW.erro := NULL;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION core.market_research_run_escrita IS
  'BEFORE INSERT OR UPDATE de core.market_research_runs, sem SECURITY DEFINER. INSERT sempre atribui versao = maior da versao do cliente + 1 (trava de aviso por cliente; UNIQUE (client_id, versao) e a rede). App: organizacao e cliente iguais aos da sessao, usuario com papel owner, admin ou operator; a solicitacao nasce pendente, com contagens zeradas e solicitado_por fixado pelo servidor. UPDATE so pelo worker e so para a frente (pendente, em_andamento, terminal); estado terminal nao muda. Superusuario e dono passam direto (migracao e testes).';

DROP TRIGGER IF EXISTS market_research_runs_escrita ON core.market_research_runs;
CREATE TRIGGER market_research_runs_escrita BEFORE INSERT OR UPDATE ON core.market_research_runs
  FOR EACH ROW EXECUTE FUNCTION core.market_research_run_escrita();

CREATE OR REPLACE FUNCTION core.client_market_finding_escrita()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_usuario uuid;
  v_hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF NOT core.decisao_chamador_e_app() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - 'arquivado_em') IS DISTINCT FROM (to_jsonb(OLD) - 'arquivado_em') THEN
      RAISE EXCEPTION 'achado de mercado só se arquiva; o conteúdo não se edita' USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW.arquivado_em IS NOT DISTINCT FROM OLD.arquivado_em THEN
      RETURN NEW;
    END IF;
    IF OLD.arquivado_em IS NOT NULL OR NEW.arquivado_em IS NULL THEN
      RAISE EXCEPTION 'achado de mercado só se arquiva, uma vez' USING ERRCODE = 'restrict_violation';
    END IF;
    IF NOT core.cliente_no_escopo(OLD.client_id) OR OLD.organization_id IS DISTINCT FROM core.current_organization() THEN
      RAISE EXCEPTION 'organização ou cliente fora do contexto da sessão' USING ERRCODE = 'insufficient_privilege';
    END IF;
    v_usuario := nullif(current_setting('app.user_id', true), '')::uuid;
    IF v_usuario IS NULL OR NOT EXISTS (
         SELECT 1 FROM core.memberships_of(v_usuario) m
          WHERE m.organization_id = OLD.organization_id AND m.role IN ('owner', 'admin', 'operator')) THEN
      RAISE EXCEPTION 'arquivar achado de mercado exige papel owner, admin ou operator' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.arquivado_em := now();
    RETURN NEW;
  END IF;

  IF NOT core.decisao_chamador_e_worker() THEN
    RAISE EXCEPTION 'só o worker grava achado de mercado' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.organization_id IS DISTINCT FROM core.current_organization() OR NOT core.cliente_no_escopo(NEW.client_id)
     OR NOT EXISTS (SELECT 1 FROM core.clients c WHERE c.id = NEW.client_id AND c.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'organização ou cliente fora do contexto da sessão' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.observado_em > v_hoje + 1 THEN
    RAISE EXCEPTION 'observado_em no futuro' USING ERRCODE = 'check_violation';
  END IF;
  NEW.criado_em := now();
  NEW.arquivado_em := NULL;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION core.client_market_finding_escrita IS
  'BEFORE INSERT OR UPDATE de core.client_market_findings, sem SECURITY DEFINER. INSERT so pelo worker (o gatilho recusa o app; o privilegio e do papel do app, que o worker herda, ADR 0043), com organizacao e cliente iguais aos da sessao; observado_em nao passa de amanha (America/Sao_Paulo). UPDATE so aceita arquivar, uma vez, por pessoa com papel owner, admin ou operator (o worker herda o papel do app e por isso tambem passa pelo mesmo gatilho: sem usuario na sessao nao arquiva). Superusuario e dono passam direto (migracao e testes).';

DROP TRIGGER IF EXISTS client_market_findings_escrita ON core.client_market_findings;
CREATE TRIGGER client_market_findings_escrita BEFORE INSERT OR UPDATE ON core.client_market_findings
  FOR EACH ROW EXECUTE FUNCTION core.client_market_finding_escrita();

ALTER TABLE core.ai_settings
  ADD COLUMN IF NOT EXISTS pesquisa_ligada boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pesquisa_max_buscas_por_dossie integer NOT NULL DEFAULT 30 CHECK (pesquisa_max_buscas_por_dossie BETWEEN 1 AND 200),
  ADD COLUMN IF NOT EXISTS pesquisa_max_tokens_por_dossie integer NOT NULL DEFAULT 300000 CHECK (pesquisa_max_tokens_por_dossie BETWEEN 10000 AND 2000000),
  ADD COLUMN IF NOT EXISTS pesquisa_max_dossies_por_dia integer NOT NULL DEFAULT 5 CHECK (pesquisa_max_dossies_por_dia BETWEEN 1 AND 50),
  ADD COLUMN IF NOT EXISTS pesquisa_ttl_dias integer NOT NULL DEFAULT 30 CHECK (pesquisa_ttl_dias BETWEEN 1 AND 90);

COMMENT ON COLUMN core.ai_settings.pesquisa_ligada IS 'Liga o pesquisador de mercado (24K-120, ADR 0077 §10). Padrao desligada: busca na web e egress e custo novos. Liga e desliga: owner ou admin (gatilho).';
COMMENT ON COLUMN core.ai_settings.pesquisa_max_buscas_por_dossie IS 'Teto de buscas por dossie (1 a 200). Muda so o owner (gatilho).';
COMMENT ON COLUMN core.ai_settings.pesquisa_max_tokens_por_dossie IS 'Teto de tokens medidos por dossie (10 mil a 2 milhoes). Muda so o owner (gatilho).';
COMMENT ON COLUMN core.ai_settings.pesquisa_max_dossies_por_dia IS 'Teto de dossies por dia e organizacao (1 a 50). Muda so o owner (gatilho).';
COMMENT ON COLUMN core.ai_settings.pesquisa_ttl_dias IS 'Validade dos achados em dias (1 a 90). Muda so o owner (gatilho).';

CREATE OR REPLACE FUNCTION core.ai_settings_pesquisa_escrita()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_usuario uuid;
  v_tetos boolean;
  v_liga boolean;
  v_papel text;
BEGIN
  IF NOT core.decisao_chamador_e_app() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_tetos := (NEW.pesquisa_max_buscas_por_dossie, NEW.pesquisa_max_tokens_por_dossie, NEW.pesquisa_max_dossies_por_dia, NEW.pesquisa_ttl_dias)
               IS DISTINCT FROM (OLD.pesquisa_max_buscas_por_dossie, OLD.pesquisa_max_tokens_por_dossie, OLD.pesquisa_max_dossies_por_dia, OLD.pesquisa_ttl_dias);
    v_liga := NEW.pesquisa_ligada IS DISTINCT FROM OLD.pesquisa_ligada;
  ELSE
    v_tetos := (NEW.pesquisa_max_buscas_por_dossie, NEW.pesquisa_max_tokens_por_dossie, NEW.pesquisa_max_dossies_por_dia, NEW.pesquisa_ttl_dias)
               IS DISTINCT FROM (30, 300000, 5, 30);
    v_liga := NEW.pesquisa_ligada;
  END IF;

  IF NOT v_tetos AND NOT v_liga THEN
    RETURN NEW;
  END IF;

  v_usuario := nullif(current_setting('app.user_id', true), '')::uuid;
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'mudar a configuração de pesquisa de mercado exige usuário na sessão' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT m.role INTO v_papel FROM core.memberships_of(v_usuario) m
   WHERE m.organization_id = NEW.organization_id
   ORDER BY (m.role = 'owner') DESC, (m.role = 'admin') DESC LIMIT 1;
  IF v_tetos AND v_papel IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'só o owner muda os tetos da pesquisa de mercado' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_liga AND coalesce(v_papel, '') NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'ligar ou desligar a pesquisa de mercado exige papel owner ou admin' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION core.ai_settings_pesquisa_escrita IS
  'BEFORE INSERT OR UPDATE de core.ai_settings, sem SECURITY DEFINER (24K-120, ADR 0077 §10). Mudar pesquisa_max_* ou pesquisa_ttl_dias exige owner; mudar pesquisa_ligada exige owner ou admin; ambos exigem app.user_id na sessao. Gravacao que nao toca as colunas de pesquisa passa sem checagem (as colunas anteriores seguem com o regime do servico). No INSERT, valor igual ao padrao conta como nao tocado. Superusuario e dono passam direto.';

DROP TRIGGER IF EXISTS ai_settings_pesquisa_escrita ON core.ai_settings;
CREATE TRIGGER ai_settings_pesquisa_escrita BEFORE INSERT OR UPDATE ON core.ai_settings
  FOR EACH ROW EXECUTE FUNCTION core.ai_settings_pesquisa_escrita();

COMMIT;
