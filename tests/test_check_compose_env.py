from pathlib import Path

from scripts.check_compose_env import (
    example_environment_variables,
    missing_required_variables,
    required_compose_variables,
    workflow_job_environment_variables,
)

ROOT = Path(__file__).resolve().parents[1]


def test_compose_interpolation_classifies_required_and_defaulted_variables() -> None:
    compose = """
    required_plain: ${PLAIN}
    required_empty: ${EMPTY:?provide value}
    required_unset: ${UNSET?provide value}
    optional: ${OPTIONAL:-default}
    optional_empty: ${OPTIONAL_EMPTY-default}
    """
    assert required_compose_variables(compose) == {"PLAIN", "EMPTY", "UNSET"}


def test_workflow_variables_come_from_job_level_env_only() -> None:
    workflow = """name: CI
jobs:
  production:
    env:
      POSTGRES_PASSWORD: sample
    steps:
      - name: local
        env:
          STEP_ONLY: value
  backend:
    env:
      BACKEND_ONLY: value
"""
    assert workflow_job_environment_variables(workflow) == {"POSTGRES_PASSWORD", "BACKEND_ONLY"}


def test_environment_guard_detects_missing_sources() -> None:
    compose = "service: ${PRESENT:?required} ${MISSING} ${OPTIONAL:-default}"
    workflow = "jobs:\n  production:\n    env:\n      PRESENT: value\n"
    example = "# MISSING=commented out\nPRESENT=example\n"
    assert missing_required_variables(compose, workflow, example) == {"MISSING"}


def test_current_production_compose_has_sources_for_all_required_variables() -> None:
    compose = (ROOT / "docker-compose.prod.yml").read_text(encoding="utf-8")
    workflow = (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")
    example = (ROOT / "deploy/.env.production.example").read_text(encoding="utf-8")
    assert not missing_required_variables(compose, workflow, example)
    assert "SEAMTECH_S3_ENDPOINT_URL" in example_environment_variables(example)
