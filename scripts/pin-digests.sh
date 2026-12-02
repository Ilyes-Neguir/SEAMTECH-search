#!/usr/bin/env bash
# Resolve every external base/service image to its immutable multi-arch index.
# Run on a Docker Buildx runner with registry access; never guess digests.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

command -v docker >/dev/null || { echo "docker is required" >&2; exit 1; }
docker buildx version >/dev/null
command -v python3 >/dev/null || { echo "python3 is required" >&2; exit 1; }

images=(
  'python:3.12-slim'
  'node:22-alpine'
  'curlimages/curl:8.12.1'
  'pgvector/pgvector:pg16'
  'redis:7-alpine'
  'golang:1.26-bookworm'
  'debian:bookworm-slim'
)

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
: > "$tmp/pins.tsv"

for image in "${images[@]}"; do
  echo "Inspecting multi-architecture manifest: $image"
  details="$(docker buildx imagetools inspect "$image")"
  digest="$(awk '$1 == "Digest:" { print $2; exit }' <<<"$details")"
  [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || {
    echo "Could not resolve immutable digest for $image" >&2
    exit 1
  }
  raw="$(docker buildx imagetools inspect --raw "$image")"
  printf '%s' "$raw" > "$tmp/manifest.json"
  python3 - "$image" "$digest" "$tmp/manifest.json" <<'PY'
import json
import sys
from pathlib import Path

image, digest, manifest_path = sys.argv[1:]
manifest = json.loads(Path(manifest_path).read_text())
media_type = manifest.get("mediaType", "")
if media_type not in {
    "application/vnd.oci.image.index.v1+json",
    "application/vnd.docker.distribution.manifest.list.v2+json",
}:
    raise SystemExit(f"{image}: digest resolves to a single-platform manifest ({media_type!r})")
platforms = {
    (entry.get("platform", {}).get("os"), entry.get("platform", {}).get("architecture"))
    for entry in manifest.get("manifests", [])
}
required = {("linux", "amd64"), ("linux", "arm64")}
missing = required - platforms
if missing:
    raise SystemExit(f"{image}: manifest list lacks required platforms: {sorted(missing)}")
print(f"  {digest}: verified linux/amd64 + linux/arm64")
PY
  printf '%s\t%s\n' "$image" "$digest" >> "$tmp/pins.tsv"
done

python3 - "$tmp/pins.tsv" <<'PY'
from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

root = Path.cwd()
pins: dict[str, str] = {}
for line in Path(sys.argv[1]).read_text().splitlines():
    image, digest = line.split("\t", 1)
    pins[image] = digest

# Include every Dockerfile, Compose file, and the digest-pinned CI curl helper.
# Other CI service images are separately scanned. MinIO itself
# is built locally from source;
# its two upstream build stages are pinned above, not its non-existent registry
# release image.
files = [
    Path("Dockerfile"),
    Path("frontend/Dockerfile"),
    Path(".github/workflows/ci.yml"),
    Path("docker-compose.yml"),
    Path("docker-compose.prod.yml"),
    Path("scripts/construire_image_minio.sh"),
    Path("deploy/postgres.Dockerfile"),
    Path("deploy/redis.Dockerfile"),
]
seen: dict[str, int] = {image: 0 for image in pins}
for relative in files:
    path = root / relative
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines(keepends=True)
    for index, line in enumerate(lines):
        # Keep human-readable tag comments intact; only actual Dockerfile,
        # Compose, and embedded Dockerfile references receive digest suffixes.
        if line.lstrip().startswith("#"):
            continue
        for image, digest in pins.items():
            # Idempotent: replace a tag whether unpinned or already pinned.
            pattern = re.compile(re.escape(image) + r"(?![A-Za-z0-9_.-])(?:@sha256:[0-9a-f]{64})?")
            lines[index], count = pattern.subn(f"{image}@{digest}", lines[index])
            seen[image] += count
    updated = "".join(lines)
    if updated != text:
        path.write_text(updated, encoding="utf-8", newline="")

missing = [image for image, count in seen.items() if count == 0]
if missing:
    raise SystemExit("Image references not found in expected files: " + ", ".join(missing))

# Guard that every external FROM and the production runtime services are pinned.
for relative in [Path("Dockerfile"), Path("frontend/Dockerfile"), Path("scripts/construire_image_minio.sh")]:
    for number, line in enumerate((root / relative).read_text().splitlines(), 1):
        if re.match(r"\s*FROM\s+", line):
            reference = line.split()[1]
            if "@sha256:" not in reference:
                raise SystemExit(f"Unpinned base image at {relative}:{number}: {reference}")
for relative in [Path("docker-compose.yml"), Path("docker-compose.prod.yml")]:
    for number, line in enumerate((root / relative).read_text().splitlines(), 1):
        if re.match(r"\s*image:\s+(pgvector/pgvector:|redis:)", line):
            if "@sha256:" not in line:
                raise SystemExit(f"Unpinned production service at {relative}:{number}: {line.strip()}")

report = {
    "generated_at_utc": datetime.now(timezone.utc).isoformat(),
    "platforms_verified": ["linux/amd64", "linux/arm64"],
    "images": [{"reference": image, "digest": digest} for image, digest in pins.items()],
}
Path("deploy").mkdir(exist_ok=True)
Path("deploy/image-digests.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
PY

echo "All upstream base/service image references now use verified multi-arch manifest digests."
