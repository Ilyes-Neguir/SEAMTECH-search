from __future__ import annotations

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

from scripts import collect_production_compose_diagnostics as diagnostics


def test_compose_diagnostics_prioritize_services_and_write_sanitized_artifacts(tmp_path: Path, capsys) -> None:
    ids = {"postgres": "cid-pg", "redis": "cid-redis", "web": "cid-web", "provisionner-extensions": "cid-ext"}
    states = {
        "cid-pg": {"Status": "running", "ExitCode": 0},
        "cid-redis": {"Status": "running", "ExitCode": 0},
        "cid-web": {"Status": "exited", "ExitCode": 1},
        "cid-ext": {"Status": "exited", "ExitCode": 0},
    }
    health = {
        "cid-pg": {"Status": "healthy"},
        "cid-redis": {"Status": "unhealthy", "Log": [{"ExitCode": 1, "Output": "NOAUTH"}]},
        "cid-web": None,
        "cid-ext": None,
    }

    def fake_run(args: list[str]) -> subprocess.CompletedProcess[str]:
        if args[:3] == ["docker", "compose", "config"] and args[-1] == "--services":
            output = "postgres\nredis\nweb\nprovisionner-extensions\n"
        elif args[:4] == ["docker", "compose", "ps", "--all"] and "--quiet" not in args:
            output = "ps all status\n"
        elif args[:3] == ["docker", "compose", "config"]:
            output = "services:\n  web:\n    password: ci-only-secret\n"
        elif args[:3] == ["docker", "ps", "--all"]:
            output = "all docker containers\n"
        elif args[:3] == ["docker", "compose", "logs"]:
            if "--tail" in args:
                service = args[-1]
                output = "\n".join(f"{service} log {i}" for i in range(30))
            else:
                output = "all compose logs\n"
        elif args[:4] == ["docker", "compose", "ps", "--all"] and "--quiet" in args:
            output = ids[args[-1]] + "\n"
        elif args[:3] == ["docker", "inspect", "--format"]:
            template, container_id = args[3], args[4]
            value = health[container_id] if "Health" in template else states[container_id]
            output = json.dumps(value)
        else:
            raise AssertionError(f"Unexpected command: {args}")
        return subprocess.CompletedProcess(args, 0, output, "")

    summary = tmp_path / "summary.md"
    artifact_dir = tmp_path / "artifact"
    with (
        patch.object(diagnostics, "_run", side_effect=fake_run),
        patch.dict("os.environ", {"CI_TEST_SECRET": "ci-only-secret"}, clear=False),
    ):
        snapshots = diagnostics.collect(summary_path=summary, artifact_dir=artifact_dir, emit_annotations=True)

    assert [snapshot["service"] for snapshot in snapshots][:2] == ["redis", "web"]
    assert snapshots[0]["failed"] is True
    assert snapshots[1]["failed"] is True
    report = summary.read_text(encoding="utf-8")
    assert report.index("Service `redis`") < report.index("Service `postgres`")
    assert "NOAUTH" in report
    assert "provisionner-extensions log 29" in report
    assert "ci-only-secret" not in report
    assert (artifact_dir / "docker-compose-logs.txt").read_text(encoding="utf-8").strip()
    assert "[REDACTED]" in (artifact_dir / "docker-compose-config.yml").read_text(encoding="utf-8")
    assert (artifact_dir / "docker-ps-a.txt").exists()
    assert (artifact_dir / "services" / "redis" / "state-and-health.json").exists()

    annotations = [line for line in capsys.readouterr().out.splitlines() if line.startswith("::error")]
    assert len(annotations) == 2  # unhealthy Redis and failed web; successful one-shot exit is summary-only
    assert all(len(line) < 1500 for line in annotations)
    redis_annotation = next(line for line in annotations if "Compose service redis" in line)
    assert all(f"redis log {line}" in redis_annotation for line in range(5, 30))
    assert "health=unhealthy" in redis_annotation


def test_compose_diagnostics_caps_annotations_at_five(tmp_path: Path, capsys) -> None:
    services = [f"svc-{n}" for n in range(8)]

    def fake_run(args: list[str]) -> subprocess.CompletedProcess[str]:
        if args[:3] == ["docker", "compose", "config"] and args[-1] == "--services":
            output = "\n".join(services)
        elif args[:3] == ["docker", "compose", "logs"]:
            output = "\n".join("error line" for _ in range(30))
        elif args[:4] == ["docker", "compose", "ps", "--all"] and "--quiet" in args:
            output = f"cid-{args[-1]}\n"
        elif args[:3] == ["docker", "inspect", "--format"]:
            template = args[3]
            value = {"Status": "running", "ExitCode": 0}
            if "Health" in template:
                value = {"Status": "unhealthy"}
            output = json.dumps(value)
        else:
            output = "diagnostic output\n"
        return subprocess.CompletedProcess(args, 0, output, "")

    with patch.object(diagnostics, "_run", side_effect=fake_run):
        diagnostics.collect(
            summary_path=tmp_path / "summary.md", artifact_dir=tmp_path / "artifacts", emit_annotations=True
        )

    annotations = [line for line in capsys.readouterr().out.splitlines() if line.startswith("::error")]
    assert len(annotations) == 5
    assert all(len(line) < 1500 for line in annotations)
