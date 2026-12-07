from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]


def test_production_ci_builds_both_architectures_scans_and_restores_synthetic_data() -> None:
    workflow = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8"))
    job = workflow["jobs"]["production-stack"]
    assert job["runs-on"] == "${{ matrix.platform == 'linux/arm64' && 'ubuntu-24.04-arm' || 'ubuntu-24.04' }}"
    assert job["strategy"]["matrix"]["platform"] == ["linux/amd64", "linux/arm64"]
    textes = "\n".join(step.get("run", "") + " " + step.get("name", "") for step in job["steps"])
    assert "setup-qemu-action" in "\n".join(str(step.get("uses", "")) for step in job["steps"])
    assert "trivy fs" in textes and "trivy image" in textes
    assert "SEAMTECH_POSTGRES_IMAGE" in job["env"]
    assert "SEAMTECH_REDIS_IMAGE" in job["env"]
    assert "-f deploy/postgres.Dockerfile deploy/" in textes
    assert "-f deploy/redis.Dockerfile deploy/" in textes
    assert "-f postgres.Dockerfile deploy/" not in textes
    assert "-f redis.Dockerfile deploy/" not in textes
    assert "sauvegarde_complete sauvegarder" in textes
    assert "sauvegarde_complete restaurer" in textes
    assert "restore-proof" in textes and "synthetic-only" in textes
    production_start = next(
        step["run"] for step in job["steps"] if step.get("name", "").startswith("Start production Compose")
    )
    assert "minio-healthcheck-failed" in production_start
    assert "storage-provisioning-failed" in production_start
    assert "GITHUB_STEP_SUMMARY" in production_start
    assert "{{json .State.Health}}" in production_start
    assert "production-compose-start-failed" in production_start
    assert "production-health-wait-failed" in production_start
    assert "docker run --rm --entrypoint id \"$SEAMTECH_BACKEND_IMAGE\" -u" in production_start
    assert "sudo chown -R \"$uid:$gid\" data logs" in production_start
    assert "-v \"$PWD/data:/app/data\" -v \"$PWD/logs:/app/logs\"" in production_start
    assert "Application bind mounts are writable" in production_start
    assert "Service log tail:" in production_start
    assert "docker compose ps -a --no-trunc" in production_start
    assert "docker compose logs --no-color --tail 40" in production_start
    assert 'Compose logs (last 40 lines):\\n%s' in production_start
    assert '"$logs"' in production_start
    assert job["steps"][1]["name"] == "Check required production Compose variables"
    assert job["steps"][1]["run"] == "python scripts/check_compose_env.py"
    diagnostics = next(step for step in job["steps"] if step.get("name") == "Collect production Compose diagnostics")
    artifact = next(step for step in job["steps"] if step.get("name") == "Upload production Compose diagnostics")
    assert diagnostics["if"] == "always()"
    assert diagnostics["run"] == "python scripts/collect_production_compose_diagnostics.py"
    assert artifact["if"] == "always()"
    assert artifact["uses"] == "actions/upload-artifact@v7"
    assert "production-compose-diagnostics" in artifact["with"]["path"]
    smoke_steps = [
        step
        for step in job["steps"]
        if step.get("name", "").startswith("Start production Compose")
        or step.get("name", "").startswith("Production entrypoint smoke test")
    ]
    assert len(smoke_steps) == 2
    assert all("if" not in step for step in smoke_steps)
    postgres_entrypoint = next(
        step for step in job["steps"] if step.get("name", "").startswith("Verify pinned PostgreSQL entrypoint")
    )
    assert "exec[[:space:]]+gosu[[:space:]]+postgres" in postgres_entrypoint["run"]
    assert "/proc/1/status" in postgres_entrypoint["run"]
    assert "sha256sum" in postgres_entrypoint["run"]
    assert 'docker compose exec -T postgres cat "$entrypoint"' in postgres_entrypoint["run"]

    role_job_step = next(
        step
        for step in workflow["jobs"]["backend"]["steps"]
        if step.get("name", "").startswith("Run role-enforcement tests")
    )
    assert role_job_step["if"] == "always() && matrix.python-version == '3.12'"
    sqlite_step = next(
        step for step in workflow["jobs"]["backend"]["steps"] if step.get("name") == "Run SQLite suite"
    )
    backend_steps = workflow["jobs"]["backend"]["steps"]
    assert backend_steps.index(role_job_step) < backend_steps.index(sqlite_step)
    assert "SEAMTECH_TEST_DATABASE_URL" in role_job_step["env"]
    assert "pytest -m role_enforcement -q -rf" in role_job_step["run"]
    assert "skipped" in role_job_step["run"]
    assert "failed=" in role_job_step["run"]
    assert 'echo "$role_summary" >> "$GITHUB_STEP_SUMMARY"' in role_job_step["run"]
    provisioning = next(
        step for step in workflow["jobs"]["backend"]["steps"]
        if step.get("name", "").startswith("Provisionner les extensions PostgreSQL")
    )
    assert provisioning["if"] == "always()"

    arm_probe = workflow["jobs"]["native-arm64-runner-check"]
    assert arm_probe["runs-on"] == "ubuntu-24.04-arm"
    assert "uname -m" in arm_probe["steps"][0]["run"]
    assert arm_probe["continue-on-error"] is True
    assert job["env"]["SEAMTECH_CORPUS_HOST_PATH"] == "./data/empty-corpus"
    assert job["env"]["SEAMTECH_CORPUS_HOST_PATH"] != "./donnees/etape0"


def test_production_allowed_hosts_include_the_frontend_backend_service_name() -> None:
    compose = yaml.safe_load((ROOT / "docker-compose.prod.yml").read_text(encoding="utf-8"))
    workflow = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8"))
    deploy_example = (ROOT / "deploy/.env.production.example").read_text(encoding="utf-8")
    root_example = (ROOT / ".env.production.example").read_text(encoding="utf-8")
    workflow_hosts = workflow["jobs"]["production-stack"]["env"]["SEAMTECH_ALLOWED_HOSTS"]
    production_requirement = compose["x-app-env"]["SEAMTECH_ALLOWED_HOSTS"]

    assert "web" in workflow_hosts.split(",")
    assert "SEAMTECH_ALLOWED_HOSTS=search.example.invalid,web" in deploy_example
    assert "SEAMTECH_ALLOWED_HOSTS=app.example.invalid,web" in root_example
    assert "${SEAMTECH_ALLOWED_HOSTS:?" in production_requirement


def test_filled_production_env_files_are_ignored_by_git() -> None:
    ignores = (ROOT / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert "/.env.production" in ignores
    assert "/deploy/.env.production" in ignores


def test_production_redis_aof_uses_a_named_persistent_volume() -> None:
    compose = yaml.safe_load((ROOT / "docker-compose.prod.yml").read_text(encoding="utf-8"))
    redis = compose["services"]["redis"]

    assert "--appendonly" in redis["command"]
    assert "yes" in redis["command"]
    assert "--appendfsync" in redis["command"]
    assert "everysec" in redis["command"]
    assert "redis-data:/data" in redis["volumes"]
    assert "redis-data" in compose["volumes"]


def test_reserve_qualification_runs_the_minio_image_built_from_archived_sources() -> None:
    workflow = yaml.safe_load((ROOT / ".github/workflows/qualification-reserves.yml").read_text(encoding="utf-8"))
    steps = workflow["jobs"]["qualification"]["steps"]
    build = next(step["run"] for step in steps if step.get("name") == "MinIO officiel depuis les sources archivées")
    start = next(step["run"] for step in steps if step.get("name") == "Démarrer MinIO")

    assert "scripts/construire_image_minio.sh" in build
    assert "seamtech-minio:local server /data" in start
    assert "quay.io/minio/minio" not in start


def test_ocr_negative_control_publishes_red_then_green_summary() -> None:
    workflow = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8"))
    ocr_job = workflow["jobs"]["ocr"]
    guard = next(step for step in ocr_job["steps"] if step.get("name", "").startswith("Garde-fou OCR étage 3"))
    assert 'echo "NEGATIVE CONTROL: red as expected" >> "$GITHUB_STEP_SUMMARY"' in guard["run"]
    assert 'echo "GUARD: green" >> "$GITHUB_STEP_SUMMARY"' in guard["run"]
