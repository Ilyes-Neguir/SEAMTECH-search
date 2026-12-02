#!/usr/bin/env python3
"""Fail early when required production Compose variables lack a declared source.

A variable is considered required when Compose uses ``${NAME}``, ``${NAME?…}``,
or ``${NAME:?…}``. Variables with ``-`` or ``:-`` defaults are optional.
The workflow source check intentionally reads only job-level ``env:`` blocks;
step-local values do not make the production job configuration complete.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INTERPOLATION = re.compile(r"\$\{([A-Za-z_][A-Za-z0-9_]*)(?:(:?[-?])[^}]*)?\}")
ENV_KEY = re.compile(r"^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=")
JOB_KEY = re.compile(r"^  [A-Za-z0-9_-]+:\s*(?:#.*)?$")
ENV_VALUE = re.compile(r"^      ([A-Za-z_][A-Za-z0-9_]*)\s*:")


def required_compose_variables(text: str) -> set[str]:
    """Return interpolated variables without a default value."""
    required: set[str] = set()
    for match in INTERPOLATION.finditer(text):
        operator = match.group(2)
        if operator in (None, "?", ":?"):
            required.add(match.group(1))
    return required


def workflow_job_environment_variables(text: str) -> set[str]:
    """Collect keys from top-level job ``env`` blocks in the workflow YAML."""
    variables: set[str] = set()
    in_jobs = False
    current_job = False
    in_job_env = False
    for line in text.splitlines():
        if line == "jobs:":
            in_jobs = True
            continue
        if not in_jobs:
            continue
        if JOB_KEY.match(line):
            current_job = True
            in_job_env = False
            continue
        if line and not line.startswith(" "):
            in_jobs = False
            current_job = False
            in_job_env = False
            continue
        if not current_job:
            continue
        if re.match(r"^    env:\s*$", line):
            in_job_env = True
            continue
        if in_job_env:
            indent = len(line) - len(line.lstrip(" "))
            if line.strip() and indent <= 4:
                in_job_env = False
                continue
            if indent == 6:
                match = ENV_VALUE.match(line)
                if match:
                    variables.add(match.group(1))
    return variables


def example_environment_variables(text: str) -> set[str]:
    """Collect active NAME= declarations from the checked-in production example."""
    variables: set[str] = set()
    for line in text.splitlines():
        match = ENV_KEY.match(line)
        if match and not line.lstrip().startswith("#"):
            variables.add(match.group(1))
    return variables


def missing_required_variables(compose_text: str, workflow_text: str, example_text: str) -> set[str]:
    required = required_compose_variables(compose_text)
    available = workflow_job_environment_variables(workflow_text) | example_environment_variables(example_text)
    return required - available


def main() -> int:
    compose_path = ROOT / "docker-compose.prod.yml"
    workflow_path = ROOT / ".github/workflows/ci.yml"
    example_path = ROOT / "deploy/.env.production.example"
    missing = missing_required_variables(
        compose_path.read_text(encoding="utf-8"),
        workflow_path.read_text(encoding="utf-8"),
        example_path.read_text(encoding="utf-8"),
    )
    if missing:
        print("Missing production Compose variable sources: " + ", ".join(sorted(missing)), file=sys.stderr)
        return 1
    print("Production Compose required variables are declared in workflow job env or deploy/.env.production.example.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
