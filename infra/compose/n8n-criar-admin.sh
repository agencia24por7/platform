#!/usr/bin/env bash
set -euo pipefail

uso() {
  cat <<'AJUDA'
Cria o usuário admin do n8n novo (contêiner n8n-app) e grava a senha no Secret Manager.

Uso (rode na VM):
  n8n-criar-admin.sh --email EMAIL [--secret NOME] [--projeto ID] [--aplicar]

Sem --aplicar só imprime o alvo e sai. A senha é gerada aqui, enviada por pipe ao
Secret Manager e ao n8n, e nunca é impressa.

Para ler depois, no seu terminal:
  gcloud secrets versions access latest --secret NOME --project ID
AJUDA
}

EMAIL=""
SECRET="tria-producao-n8n-novo-admin-senha"
PROJETO="tria-platform"
APLICAR=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --email) EMAIL="${2:?}"; shift 2 ;;
    --secret) SECRET="${2:?}"; shift 2 ;;
    --projeto) PROJETO="${2:?}"; shift 2 ;;
    --aplicar) APLICAR=1; shift ;;
    --help|-h) uso; exit 0 ;;
    *) echo "argumento desconhecido: $1" >&2; uso >&2; exit 2 ;;
  esac
done

[ -n "$EMAIL" ] || { echo "falta --email" >&2; uso >&2; exit 2; }

echo "alvo: contêiner n8n-app, projeto $PROJETO, segredo $SECRET, admin $EMAIL"
[ "$APLICAR" = 1 ] || { echo "simulação: nada foi feito (use --aplicar)."; exit 0; }

docker inspect -f '{{.State.Running}}' n8n-app | grep -q true || { echo "n8n-app não está rodando" >&2; exit 1; }

if [ -n "$(docker ps -q --filter name=^n8n-proxy$)" ]; then
  echo "recusado: o proxy n8n-proxy está no ar e o n8n já está exposto; crie o admin antes da virada." >&2
  exit 1
fi

SENHA="$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-20)Aa1"

printf '%s' "$SENHA" | gcloud secrets versions add "$SECRET" --project "$PROJETO" --data-file=- > /dev/null
echo "senha gravada no Secret Manager ($SECRET)."

printf '%s\n%s' "$EMAIL" "$SENHA" | docker exec -i n8n-app node -e '
const fs = require("fs");
const [email, password] = fs.readFileSync(0, "utf8").split("\n");
fetch("http://localhost:5678/rest/owner/setup", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email, firstName: "Admin", lastName: "n8n", password }),
}).then(async (r) => {
  const corpo = await r.json().catch(() => ({}));
  const confere = r.status === 200 && corpo?.data?.email === email;
  console.log("status", r.status, confere ? "dono confere" : "dono NAO confere");
  process.exit(confere ? 0 : 1);
}).catch((e) => { console.error(e.message); process.exit(1); });
'
unset SENHA
echo "admin criado."
