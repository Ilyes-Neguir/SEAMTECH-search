#!/usr/bin/env bash
# Pull encrypted off-site backup objects to a separately mounted disk/folder.
# rclone remote configuration and credentials must be provisioned out-of-band.
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "Usage: SEAMTECH_RCLONE_SOURCE=<remote:path> $0 <external-disk-folder>" >&2
  exit 2
fi
: "${SEAMTECH_RCLONE_SOURCE:?Set the provider-neutral rclone remote source (remote:path)}"
command -v rclone >/dev/null || { echo "rclone is required" >&2; exit 127; }

destination=$1
if [[ ! -d "$destination" || ! -w "$destination" ]]; then
  echo "Destination must be an existing writable external disk/folder" >&2
  exit 2
fi
rclone copy "$SEAMTECH_RCLONE_SOURCE" "$destination" \
  --checksum --check-first --transfers 2 --log-level NOTICE
