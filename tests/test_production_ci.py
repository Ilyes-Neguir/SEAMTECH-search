from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]


def test_production_ci_builds_both_architectures_scans_and_restores_synthetic_data() -> None:
    workflow = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8"))
    job = workflow["jobs"]["production-stack"]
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
    assert "Service log tail:" in production_start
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
    assert job["env"]["SEAMTECH_CORPUS_HOST_PATH"] == "./data/empty-corpus"
    assert job["env"]["SEAMTECH_CORPUS_HOST_PATH"] != "./donnees/etape0"
