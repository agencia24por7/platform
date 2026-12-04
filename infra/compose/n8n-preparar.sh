#!/usr/bin/env bash
set -euo pipefail

uso() {
  cat <<'AJUDA'
Prepara o ambiente do n8n novo na VM: cria as chaves no Secret Manager (por pipe, sem eco)
e monta o arquivo de ambiente do compose em /opt/n8n (modo 600). Não sobe contêiner.

Uso (rode na VM):
  n8n-preparar.sh --n8n-host HOST --platform-host HOST --acme-email EMAIL [--prefixo P] [--projeto ID] [--aplicar]

Sem --aplicar só imprime o alvo e sai. Nenhum valor de segredo é impresso.
AJUDA
}

N8N_HOST=""
PLATFORM_HOST=""
ACME_EMAIL=""
PREFIXO="tria-producao"
PROJETO="tria-platform"
APLICAR=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --n8n-host) N8N_HOST="${2:?}"; shift 2 ;;
    --platform-host) PLATFORM_HOST="${2:?}"; shift 2 ;;
    --acme-email) ACME_EMAIL="${2:?}"; shift 2 ;;
    --prefixo) PREFIXO="${2:?}"; shift 2 ;;
    --projeto) PROJETO="${2:?}"; shift 2 ;;
    --aplicar) APLICAR=1; shift ;;
    --help|-h) uso; exit 0 ;;
    *) echo "argumento desconhecido: $1" >&2; uso >&2; exit 2 ;;
  esac
done

if [ -z "$N8N_HOST" ] || [ -z "$PLATFORM_HOST" ] || [ -z "$ACME_EMAIL" ]; then
  uso >&2
  exit 2
fi

PASTA=/opt/n8n
echo "alvo: projeto $PROJETO, segredos ${PREFIXO}-n8n-novo-*, pasta $PASTA, hosts $N8N_HOST e $PLATFORM_HOST"
if [ "$APLICAR" != 1 ]; then
  echo "simulação: nada foi feito (use --aplicar)."
  exit 0
fi

criar_se_faltar() {
  local nome="${PREFIXO}-n8n-novo-$1"
  if gcloud secrets versions list "$nome" --project "$PROJETO" --limit 1 --format='value(name)' | grep -q .; then
    echo "segredo $nome já tem versão; mantido."
    return 0
  fi
  openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add "$nome" --project "$PROJETO" --data-file=- > /dev/null
  echo "versão criada em $nome."
}

valor_de() {
  gcloud secrets versions access latest --secret "${PREFIXO}-n8n-novo-$1" --project "$PROJETO"
}

criar_se_faltar db-password
criar_se_faltar encryption-key

sudo install -d -m 700 "$PASTA"
umask 077
{
  printf 'N8N_DB_PASSWORD=%s\n' "$(valor_de db-password)"
  printf 'N8N_ENCRYPTION_KEY=%s\n' "$(valor_de encryption-key)"
  printf 'N8N_HOST=%s\n' "$N8N_HOST"
  printf 'PLATFORM_HOST=%s\n' "$PLATFORM_HOST"
  printf 'N8N_WEBHOOK_URL=https://%s/\n' "$N8N_HOST"
  printf 'ACME_EMAIL=%s\n' "$ACME_EMAIL"
} | sudo tee "$PASTA/ambiente" > /dev/null
sudo chmod 600 "$PASTA/ambiente"
echo "$PASTA/ambiente escrito."
