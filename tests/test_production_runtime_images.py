from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]


def test_production_runtime_wrappers_are_based_on_pinned_multiarch_images() -> None:
    compose = yaml.safe_load((ROOT / "docker-compose.prod.yml").read_text(encoding="utf-8"))
    postgres = compose["services"]["postgres"]
    redis = compose["services"]["redis"]
    assert postgres["build"]["dockerfile"] == "postgres.Dockerfile"
    assert redis["build"]["dockerfile"] == "redis.Dockerfile"
    assert postgres["image"] == "${SEAMTECH_POSTGRES_IMAGE:-seamtech-postgres:prod}"
    assert redis["image"] == "${SEAMTECH_REDIS_IMAGE:-seamtech-redis:prod}"

    postgres_dockerfile = (ROOT / "deploy/postgres.Dockerfile").read_text(encoding="utf-8")
    redis_dockerfile = (ROOT / "deploy/redis.Dockerfile").read_text(encoding="utf-8")
    assert "golang:1.26-bookworm@sha256:" in postgres_dockerfile
    assert "pgvector/pgvector:pg16@sha256:" in postgres_dockerfile
    assert (
        "go install github.com/tianon/gosu@29b939aa5bd4dc588af765b8248f6e39150d2565"
        in postgres_dockerfile
    )
    assert "go install github.com/tianon/gosu@v1.20" not in postgres_dockerfile
    assert "ARG TARGETOS\nARG TARGETARCH" in postgres_dockerfile
    assert "GOOS=${TARGETOS} GOARCH=${TARGETARCH}" in postgres_dockerfile
    assert "apt-get upgrade -y --no-install-recommends" in postgres_dockerfile
    assert "redis:7-alpine@sha256:" in redis_dockerfile
    assert "apk upgrade --no-cache" in redis_dockerfile
    frontend_dockerfile = (ROOT / "frontend/Dockerfile").read_text(encoding="utf-8")
    assert "# Refresh the pinned base image's OpenSSL packages and print installed versions." in frontend_dockerfile
    assert "RUN apk upgrade --no-cache libcrypto3 libssl3 busybox busybox-binsh ssl_client \\\n && apk list -I libcrypto3 libssl3 busybox busybox-binsh ssl_client \\\n && test \"$(apk list -I libcrypto3 | wc -l)\" -eq 1 \\\n && test \"$(apk list -I libssl3 | wc -l)\" -eq 1 \\\n && test \"$(apk list -I busybox | wc -l)\" -eq 1 \\\n && test \"$(apk list -I busybox-binsh | wc -l)\" -eq 1 \\\n && test \"$(apk list -I ssl_client | wc -l)\" -eq 1" in frontend_dockerfile
    assert "apk info -v" not in frontend_dockerfile
    assert "3.5.9-r2" not in frontend_dockerfile
    assert 'apk add --no-cache \'libcrypto3=' not in frontend_dockerfile
    assert 'apk add --no-cache \'libssl3=' not in frontend_dockerfile
    assert "gosu" not in redis_dockerfile

    minio_builder = (ROOT / "scripts/construire_image_minio.sh").read_text(encoding="utf-8")
    assert "gosu" not in minio_builder
    assert "go install github.com/tianon/gosu@" not in minio_builder


def test_production_ci_builds_scans_and_smoke_tests_derived_images_on_both_platforms() -> None:
    workflow = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8"))
    job = workflow["jobs"]["production-stack"]
    assert job["strategy"]["matrix"]["platform"] == ["linux/amd64", "linux/arm64"]
    run_steps = [step.get("run", "") for step in job["steps"]]
    all_run = "\n".join(run_steps)
    assert '"$SEAMTECH_POSTGRES_IMAGE"' in all_run
    assert '"$SEAMTECH_REDIS_IMAGE"' in all_run
    assert '-f deploy/postgres.Dockerfile deploy/' in all_run
    assert '-f deploy/redis.Dockerfile deploy/' in all_run
    assert '-f postgres.Dockerfile deploy/' not in all_run
    assert '-f redis.Dockerfile deploy/' not in all_run
    assert "trivy image" in all_run
    image_scan = next(
        step["run"]
        for step in job["steps"]
        if step.get("name", "").startswith("Scan every production image with Trivy")
    )
    assert "Trivy finding image={image} cve={cve} package={package} installed={installed} fixed={fixed}" in image_scan
    assert "::error title=Trivy {image}::" in image_scan
    fs_scan = next(step["run"] for step in job["steps"] if step.get("name", "").startswith("Scan filesystem with Trivy"))
    assert "--ignorefile .trivyignore.yaml" in fs_scan
    assert "GITHUB_STEP_SUMMARY" in fs_scan
    assert "CauseMetadata" in fs_scan and "::error" in fs_scan
    assert "pgvector/pgvector:pg16 redis:7-alpine" not in all_run
    assert "docker compose down -v --remove-orphans" in all_run

    runtime_checks = [
        step for step in job["steps"]
        if step.get("name", "").startswith((
            "Start production Compose",
            "Production entrypoint smoke test",
            "Coordinated backup then restore smoke test",
        ))
    ]
    assert len(runtime_checks) == 3
    assert all("if" not in step for step in runtime_checks)


def test_trivy_postgres_root_exception_is_single_file_scoped_and_expiring() -> None:
    exceptions = yaml.safe_load((ROOT / ".trivyignore.yaml").read_text(encoding="utf-8"))[
        "misconfigurations"
    ]
    assert len(exceptions) == 1
    exception = exceptions[0]
    assert exception["id"] == "AVD-DS-0002"
    assert exception["paths"] == ["deploy/postgres.Dockerfile"]
    assert exception["expired_at"].isoformat() == "2027-01-31"
    assert "entrypoint" in exception["statement"].lower()


def test_digest_updater_scans_production_runtime_dockerfiles() -> None:
    script = (ROOT / "scripts/pin-digests.sh").read_text(encoding="utf-8")
    assert 'Path("deploy/postgres.Dockerfile")' in script
    assert 'Path("deploy/redis.Dockerfile")' in script
