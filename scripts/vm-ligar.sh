#!/usr/bin/env bash
set -euo pipefail

VM="${1:-tria-producao-vm}"
ZONE="${2:-us-central1-a}"

gcloud compute instances start "$VM" --zone "$ZONE"

echo "aguardando o n8n responder..."
for tentativa in $(seq 1 30); do
  if curl -sf "https://${N8N_HOSTNAME:-n8n.agencia24por7.com}/healthz" > /dev/null; then
    echo "no ar."
    exit 0
  fi
  sleep 5
done

echo "a VM subiu mas o n8n ainda não respondeu depois de ~2.5min — confira manualmente." >&2
exit 1
