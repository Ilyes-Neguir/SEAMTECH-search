import os
import subprocess
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]


def test_storage_provisioner_waits_for_minio_and_fails_closed_on_http_000() -> None:
    script = (ROOT / "scripts/provisionner_stockage.sh").read_text(encoding="utf-8")

    assert "command -v curl" in script
    assert script.count("curl --noproxy '*'") == 3
    assert '"$URL_SONDE/minio/health/ready"' in script
    assert "for tentative in $(seq 1 120)" in script
    assert '"$code_sante" = "200"' in script
    assert "après 120 secondes" in script
    assert "MinIO pas encore prêt après ${tentative}s" in script

    # A connection failure is HTTP 000, not evidence that anonymous access is denied.
    assert 'if [ "$code_anonyme" = "000" ]; then' in script
    assert 'if [ "$code_anonyme_sauv" = "000" ]; then' in script
    assert script.count('if [ "$code_anonyme" != "403" ]; then') == 1
    assert script.count('if [ "$code_anonyme_sauv" != "403" ]; then') == 1
    assert "probe anonyme du bucket $BUCKET impossible (HTTP 000" in script
    assert "probe anonyme du bucket $BUCKET_SAUVEGARDE impossible (HTTP 000" in script


def _run_provisioner_with_mocked_http(
    tmp_path: Path, *, anonymous_code: str, health_code: str = "200", defer_http_probes: bool = False
) -> subprocess.CompletedProcess[str]:
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    mc = bin_dir / "mc"
    mc.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    mc.chmod(0o755)

    curl = bin_dir / "curl"
    curl.write_text(
        "#!/bin/sh\n"
        '[ -z "$CURL_CALL_MARKER" ] || touch "$CURL_CALL_MARKER"\n'
        "for arg do url=$arg; done\n"
        'case "$url" in\n'
        f"  */minio/health/ready) printf {health_code} ;;\n"
        f"  *) printf {anonymous_code} ;;\n"
        "esac\n",
        encoding="utf-8",
    )
    curl.chmod(0o755)
    sleep = bin_dir / "sleep"
    sleep.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    sleep.chmod(0o755)

    env = {
        **os.environ,
        "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}",
        "SEAMTECH_MINIO_MC": str(mc),
        "SEAMTECH_MINIO_URL": "http://minio.local:9000",
        "SEAMTECH_MINIO_PROBE_URL": "http://127.0.0.1:19000",
        "SEAMTECH_MINIO_DEFER_HTTP_PROBES": "true" if defer_http_probes else "false",
        "CURL_CALL_MARKER": str(tmp_path / "curl-called"),
        "MINIO_ROOT_USER": "root-user",
        "MINIO_ROOT_PASSWORD": "root-password",
        "SEAMTECH_S3_ACCESS_KEY": "app-user",
        "SEAMTECH_S3_SECRET_KEY": "app-password",
        "SEAMTECH_BACKUP_ACCESS_KEY": "backup-user",
        "SEAMTECH_BACKUP_SECRET_KEY": "backup-password",
    }
    return subprocess.run(
        ["bash", str(ROOT / "scripts/provisionner_stockage.sh")],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )


@pytest.mark.skipif(os.name == "nt", reason="POSIX shell fixture; exercised on Linux CI")
def test_minio_readiness_http_000_fails_closed_after_bounded_wait(tmp_path: Path) -> None:
    result = _run_provisioner_with_mocked_http(tmp_path, anonymous_code="403", health_code="000")

    assert result.returncode != 0
    assert "MinIO inaccessible ou non prêt" in result.stderr
    assert "après 120 secondes (health HTTP 000)" in result.stderr
    assert "Vérifier qu'aucune politique anonyme" not in result.stderr


@pytest.mark.skipif(os.name == "nt", reason="POSIX shell fixture; exercised on Linux CI")
def test_storage_probe_http_000_fails_as_unreachable(tmp_path: Path) -> None:
    result = _run_provisioner_with_mocked_http(tmp_path, anonymous_code="000")

    assert result.returncode != 0
    assert "HTTP 000 : MinIO injoignable" in result.stderr
    assert "Provisionnement terminé" not in result.stdout


@pytest.mark.skipif(os.name == "nt", reason="POSIX shell fixture; exercised on Linux CI")
@pytest.mark.parametrize("anonymous_code", ["403"])
def test_storage_probe_403_is_accepted_after_readiness(tmp_path: Path, anonymous_code: str) -> None:
    result = _run_provisioner_with_mocked_http(tmp_path, anonymous_code=anonymous_code)

    assert result.returncode == 0, result.stderr
    assert "MinIO joignable et prêt" in result.stdout
    assert "PASS : readiness MinIO HTTP 200; probes anonymes HTTP 403" in result.stdout
    assert "Provisionnement terminé" in result.stdout


def test_production_ci_probes_minio_from_compose_network_with_backend_curl() -> None:
    workflow = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8"))
    job = workflow["jobs"]["production-stack"]
    steps = job["steps"]
    provisioning = next(step["run"] for step in steps if "provisionner_stockage.sh" in step.get("run", ""))

    assert "curlimages/curl" not in "\n".join(step.get("run", "") for step in steps)
    assert 'docker run --rm --network "$NET" --entrypoint curl "$SEAMTECH_BACKEND_IMAGE"' in provisioning
    assert "http://minio-ci:9000/minio/health/ready" in provisioning
    assert '[ "$ready_code" = 200 ]' in provisioning
    assert "SEAMTECH_MINIO_DEFER_HTTP_PROBES=true" in provisioning
    assert 'if [ "$c" != 403 ]; then' in provisioning
    assert '"${status:-000}"' in provisioning
    assert "000 = unreachable" in provisioning
    assert "AccessDenied" not in provisioning
    assert "container_ip=" not in provisioning
    assert "SEAMTECH_MINIO_PROBE_URL=" not in provisioning


@pytest.mark.skipif(os.name == "nt", reason="POSIX shell fixture; exercised on Linux CI")
def test_storage_provisioner_can_defer_host_probes_for_network_scoped_ci(tmp_path: Path) -> None:
    result = _run_provisioner_with_mocked_http(tmp_path, anonymous_code="403", defer_http_probes=True)

    assert result.returncode == 0, result.stderr
    assert "sondes HTTP différées" in result.stdout
    assert not (tmp_path / "curl-called").exists()
    assert "PASS : readiness MinIO HTTP 200" not in result.stdout
