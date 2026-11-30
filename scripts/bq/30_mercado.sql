CREATE TABLE IF NOT EXISTS `{{DATASET}}.gov_apify_chamadas` (
  organization_id  STRING NOT NULL,
  client_id        STRING NOT NULL,
  execucao_id      STRING NOT NULL,
  lente            STRING NOT NULL,
  tipo             STRING NOT NULL,
  consultas        INT64 NOT NULL,
  sinais           INT64 NOT NULL,
  status           STRING NOT NULL,
  falha            STRING,
  duracao_ms       INT64 NOT NULL,
  custo_estimado_usd NUMERIC NOT NULL,
  chamado_em       TIMESTAMP NOT NULL
)
PARTITION BY DATE(chamado_em)
CLUSTER BY organization_id, client_id;
