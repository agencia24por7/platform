#!/usr/bin/env bash
set -euo pipefail

VM="${1:-tria-producao-vm}"
ZONE="${2:-us-central1-a}"
PROJETO="$(gcloud config get-value project 2>/dev/null)"
BUCKET="${PROJETO}-${VM%-vm}-backups"

if [ "${CONFIRMO_DERRUBAR_PRODUCAO:-}" != "1" ]; then
  echo "A VM de produção atende o endpoint de leads dos clientes e fica sempre ligada (ADR 0087)." >&2
  echo "Para desligar mesmo assim, com confirmação nomeada do humano: CONFIRMO_DERRUBAR_PRODUCAO=1 $0" >&2
  exit 2
fi

estado="$(gcloud compute instances describe "$VM" --zone "$ZONE" --format='value(status)')"

if [ "$estado" = "RUNNING" ] && [ "${SEM_BACKUP:-}" != "1" ]; then
  objeto="postgres/$(date -u +%Y%m%dT%H%M%SZ).sql.gz"
  echo "backup lógico do postgres do n8n em gs://${BUCKET}/${objeto} ..."
  if gcloud compute ssh "$VM" --zone "$ZONE" --tunnel-through-iap --quiet --command "bash -s" <<REMOTO
set -euo pipefail
arquivo="\$(mktemp)"
trap 'rm -f "\$arquivo"' EXIT
sudo docker exec n8n-postgres pg_dump -U n8n n8n | gzip -9 > "\$arquivo"
token="\$(gcloud auth print-access-token)"
curl -sSf -X POST \
  -H "Authorization: Bearer \$token" \
  -H "Content-Type: application/gzip" \
  --data-binary @"\$arquivo" \
  "https://storage.googleapis.com/upload/storage/v1/b/${BUCKET}/o?uploadType=media&ifGenerationMatch=0&name=${objeto//\//%2F}" > /dev/null
echo "tamanho: \$(du -h "\$arquivo" | cut -f1)"
REMOTO
  then
    echo "backup gravado."
  else
    echo "AVISO: o backup lógico falhou; o snapshot diário do disco continua valendo. Desligando mesmo assim." >&2
  fi
fi

echo "desligando $VM em $ZONE — n8n e o endpoint de leads dos clientes ficam fora do ar até religar."
gcloud compute instances stop "$VM" --zone "$ZONE"
echo "desligada."
