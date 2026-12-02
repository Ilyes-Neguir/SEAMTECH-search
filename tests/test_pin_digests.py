from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_digest_pinner_refuses_single_arch_and_requires_both_platforms() -> None:
    script = (ROOT / "scripts/pin-digests.sh").read_text(encoding="utf-8")
    assert "docker buildx imagetools inspect --raw" in script
    assert "application/vnd.oci.image.index.v1+json" in script
    assert "application/vnd.docker.distribution.manifest.list.v2+json" in script
    assert '("linux", "amd64")' in script
    assert '("linux", "arm64")' in script
    assert "curlimages/curl" not in script
    assert 'Path(".github/workflows/ci.yml")' in script


def test_digest_workflow_pushes_pins_without_becoming_a_ci_gate() -> None:
    workflow = (ROOT / ".github/workflows/pin-image-digests.yml").read_text(encoding="utf-8")
    assert "workflow_dispatch:" in workflow
    assert '"frontend/Dockerfile"' in workflow
    assert "contents: write" in workflow
    assert "actions: write" not in workflow
    assert ".github/workflows scripts/construire_image_minio.sh" not in workflow
    assert 'git fetch origin "$TARGET_BRANCH"' in workflow
    assert 'git rebase "origin/$TARGET_BRANCH"' in workflow
    assert 'git push --porcelain origin "HEAD:$TARGET_BRANCH"' in workflow
    assert "gh workflow run ci.yml --ref" not in workflow
    assert "gh run watch" not in workflow
    assert "Digest pins were pushed" in workflow
    assert "workflow_dispatch:" in (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")


def test_local_docker_desktop_verifier_does_not_delete_volumes() -> None:
    script = (ROOT / "deploy/verify-local.sh").read_text(encoding="utf-8")
    assert "scripts/construire_image_minio.sh" in script
    assert "scripts/provisionner_stockage.sh" in script
    assert "docker compose up -d --build" in script
    assert "docker compose down -v" not in script
    assert "api/health" in script
