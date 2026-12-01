#!/usr/bin/env python3
"""Collect actionable Compose health diagnostics and sanitized CI artifacts."""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARTIFACT_DIR = Path(os.environ.get("COMPOSE_DIAGNOSTICS_DIR", ROOT / "ci-artifacts"))


def _redactions() -> list[str]:
    sensitive = re.compile(
        r"(password|secret|token|private.?key|credential|encryption.?key|access.?key|database_url|redis_url)",
        re.I,
    )
    values = {value for key, value in os.environ.items() if sensitive.search(key) and value and len(value) >= 4}
    return sorted(values, key=len, reverse=True)


def _sanitize(text: str, values: list[str]) -> str:
    for value in values:
        text = text.replace(value, "[REDACTED]")
    # Defense in depth for secrets supplied through Compose's .env loading,
    # which are not necessarily present in the runner process environment.
    text = re.sub(
        r"(?im)^(\s*[^#\n]*(?:password|secret|token|private.?key|credential|access.?key|database_url|redis_url)[^:\n]*:\s*).*$",
        r"\1[REDACTED]",
        text,
    )
    text = re.sub(r"(?i)(://[^:/@\s]+:)[^@/\s]+(@)", r"\1[REDACTED]\2", text)
    text = re.sub(r"(?i)(authorization\s*[:=]\s*(?:bearer|basic)?\s*)\S+", r"\1[REDACTED]", text)
    return text


def _run(args: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(args, capture_output=True, text=True, check=False)


def _capture(path: Path, args: list[str], secrets: list[str]) -> str:
    result = _run(args)
    text = result.stdout + ("\n" + result.stderr if result.stderr else "")
    text = _sanitize(text, secrets)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text.rstrip() + "\n", encoding="utf-8")
    return text


def _container_ids(service: str) -> list[str]:
    result = _run(["docker", "compose", "ps", "--all", "--quiet", service])
    return [line.strip() for line in result.stdout.splitlines() if line.strip()]


def _snapshot_service(service: str, secrets: list[str]) -> dict:
    logs = _run(["docker", "compose", "logs", "--no-color", "--tail", "150", service])
    log_text = _sanitize(logs.stdout + ("\n" + logs.stderr if logs.stderr else ""), secrets)
    containers = []
    for container_id in _container_ids(service):
        state_result = _run(["docker", "inspect", "--format", "{{json .State}}", container_id])
        health_result = _run(["docker", "inspect", "--format", "{{json .State.Health}}", container_id])
        try:
            state = json.loads(state_result.stdout)
        except (json.JSONDecodeError, TypeError):
            state = {"raw": state_result.stdout.strip(), "stderr": state_result.stderr.strip()}
        try:
            health = json.loads(health_result.stdout)
        except (json.JSONDecodeError, TypeError):
            health = {"raw": health_result.stdout.strip(), "stderr": health_result.stderr.strip()}
        containers.append({"id": container_id, "state": state, "health": health})
    health_states = [((container["health"] or {}).get("Status")) for container in containers]
    exited_badly = any(
        container["state"].get("Status") in {"exited", "dead"} and int(container["state"].get("ExitCode", 0) or 0) != 0
        for container in containers
    )
    attention = "unhealthy" in health_states or any(
        container["state"].get("Status") in {"exited", "dead"} for container in containers
    )
    failed = "unhealthy" in health_states or exited_badly
    return {
        "service": service,
        "containers": containers,
        "logs": log_text,
        "failed": failed,
        "attention": attention,
    }


def _attention_rank(snapshot: dict) -> int:
    if any((container["health"] or {}).get("Status") == "unhealthy" for container in snapshot["containers"]):
        return 0
    if snapshot["failed"]:
        return 1
    if snapshot["attention"]:
        return 2
    return 3


def _display_state(snapshot: dict) -> str:
    if not snapshot["containers"]:
        return "No container returned by docker compose ps --all --quiet."
    rows = []
    for container in snapshot["containers"]:
        state = container["state"]
        health = container["health"]
        rows.append(
            f"id={container['id']} state={state.get('Status', 'unknown')} "
            f"exit={state.get('ExitCode', 'n/a')} "
            f"health={(health or {}).get('Status', 'no-healthcheck')}"
        )
        rows.append("State JSON: " + json.dumps(state, ensure_ascii=False, sort_keys=True))
        rows.append("Health JSON: " + json.dumps(health, ensure_ascii=False, sort_keys=True))
    return "\n".join(rows)


def _annotation(snapshot: dict) -> str:
    lines = snapshot["logs"].splitlines()[-25:]
    # Keep every one of the requested 25 lines in the annotation, even when a
    # single log line is huge; full untruncated lines are in the artifact.
    compact_lines = [line[:36] + ("…" if len(line) > 36 else "") for line in lines]
    message = "last 25 log lines: " + " | ".join(compact_lines)
    state = _display_state(snapshot).splitlines()
    message += "; state: " + (state[0] if state else "unknown")
    message = message.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
    service = snapshot["service"].replace("%", "%25").replace(",", "%2C")
    return f"::error title=Compose service {service} unhealthy or exited::{message}"


def collect(
    *,
    summary_path: Path | None = None,
    artifact_dir: Path | None = None,
    emit_annotations: bool = False,
) -> list[dict]:
    summary_path = summary_path or Path(os.environ.get("GITHUB_STEP_SUMMARY", "/dev/null"))
    artifact_dir = artifact_dir or ARTIFACT_DIR
    secrets = _redactions()
    artifact_dir.mkdir(parents=True, exist_ok=True)

    compose_ps = _capture(
        artifact_dir / "docker-compose-ps-a.txt", ["docker", "compose", "ps", "--all", "--no-trunc"], secrets
    )
    _capture(artifact_dir / "docker-compose-config.yml", ["docker", "compose", "config", "--no-interpolate"], secrets)
    docker_ps = _capture(artifact_dir / "docker-ps-a.txt", ["docker", "ps", "--all", "--no-trunc"], secrets)
    _capture(artifact_dir / "docker-compose-logs.txt", ["docker", "compose", "logs", "--no-color"], secrets)

    services_result = _run(["docker", "compose", "config", "--services"])
    services = [line.strip() for line in services_result.stdout.splitlines() if line.strip()]
    snapshots = [_snapshot_service(service, secrets) for service in services]
    snapshots.sort(key=lambda item: (_attention_rank(item), item["service"]))

    with summary_path.open("a", encoding="utf-8") as summary:
        summary.write("\n## Production Compose diagnostics\n\n")
        summary.write("### `docker compose ps --all`\n\n```text\n" + compose_ps + "```\n\n")
        summary.write("### `docker ps --all`\n\n```text\n" + docker_ps + "```\n\n")
        if not snapshots:
            summary.write("No Compose services were returned by `docker compose config --services`.\n")
        for snapshot in snapshots:
            summary.write(f"### Service `{snapshot['service']}`\n\n```text\n")
            summary.write(_display_state(snapshot) + "\n")
            summary.write(snapshot["logs"] or "(no service logs returned)\n")
            summary.write("```\n\n")
        summary.write("Full sanitized `docker compose config` and logs are attached as an artifact.\n")
        summary.flush()

    if emit_annotations:
        for snapshot in [item for item in snapshots if item["failed"]][:5]:
            print(_annotation(snapshot))

    # Keep the full command outputs and per-service evidence as artifact files too.
    for snapshot in snapshots:
        service_dir = artifact_dir / "services" / snapshot["service"]
        service_dir.mkdir(parents=True, exist_ok=True)
        (service_dir / "state-and-health.json").write_text(
            json.dumps(snapshot["containers"], ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        (service_dir / "logs-tail-150.txt").write_text(snapshot["logs"] or "(no logs)\n", encoding="utf-8")
    return snapshots


def main() -> int:
    failed = os.environ.get("COMPOSE_DIAGNOSTICS_FAILURE", "false").lower() in {"1", "true", "yes"}
    snapshots = collect(emit_annotations=failed)
    if failed:
        print(f"Collected diagnostics for {len(snapshots)} Compose service(s). Full artifact directory: {ARTIFACT_DIR}")
    else:
        print(f"Collected Compose evidence for {len(snapshots)} service(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
