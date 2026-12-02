from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]


def _compose() -> dict:
    with (ROOT / "docker-compose.prod.yml").open(encoding="utf-8") as handle:
        return yaml.safe_load(handle)


def test_production_publishes_only_the_frontend_entrypoint() -> None:
    services = _compose()["services"]
    deployed = {name: spec for name, spec in services.items() if "ci" not in (spec.get("profiles") or [])}
    published = {name: spec.get("ports", []) for name, spec in deployed.items() if spec.get("ports")}
    assert set(published) == {"frontend"}
    assert "3000:3000" in published["frontend"][0]
    assert services["minio-ci"]["profiles"] == ["ci"]


def test_production_internal_services_have_no_external_ports_and_are_private() -> None:
    services = _compose()["services"]
    assert services["redis"]["environment"]["REDIS_PASSWORD"] == "${REDIS_PASSWORD:?Set REDIS_PASSWORD}"
    for name in ("postgres", "redis", "provisionner-extensions", "web", "worker", "sauvegarde"):
        assert not services[name].get("ports"), name
        assert "private" in services[name]["networks"], name
    assert _compose()["networks"]["private"]["internal"] is True


def test_production_backup_is_explicitly_external_and_encrypted() -> None:
    backup = _compose()["services"]["sauvegarde"]
    env = backup["environment"]
    for name in (
        "SEAMTECH_BACKUP_ENDPOINT_URL", "SEAMTECH_BACKUP_REGION", "SEAMTECH_BACKUP_BUCKET",
        "SEAMTECH_BACKUP_ACCESS_KEY", "SEAMTECH_BACKUP_SECRET_KEY", "SEAMTECH_BACKUP_ENCRYPTION_KEY",
    ):
        assert ":?" in env[name], name
    assert "minio" not in " ".join(env.values()).lower()
    assert set(backup["networks"]) == {"private", "backup-egress"}


def test_production_allowed_hosts_and_disabled_rescue_login() -> None:
    web_env = _compose()["services"]["web"]["environment"]
    assert web_env["SEAMTECH_PRODUCTION"] == "true"
    assert ":?" in web_env["SEAMTECH_ALLOWED_HOSTS"]
    frontend_env = _compose()["services"]["frontend"]["environment"]
    assert frontend_env["SEAMTECH_UI_PASSWORD"] == "${SEAMTECH_UI_PASSWORD:-}"


def test_production_resource_budget_and_log_rotation() -> None:
    compose = _compose()
    services = compose["services"]
    limites = [int(spec["mem_limit"].removesuffix("g")) for spec in services.values() if "mem_limit" in spec]
    assert sum(limites) <= 12
    for name, spec in services.items():
        assert spec.get("restart") in {"unless-stopped", "no"}, name
        assert spec.get("logging", {}).get("options", {}).get("max-size") == "10m", name
        if name not in {"provisionner-extensions"}:
            assert "healthcheck" in spec, name
