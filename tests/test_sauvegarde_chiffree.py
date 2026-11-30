import sys
from pathlib import Path

import pytest

from seamtech_search.sauvegarde_chiffree import BackupEncryptionError, EncryptedBackupClient


class FakeS3:
    def __init__(self) -> None:
        self.objets: dict[str, bytes] = {}

    def upload_file(self, source_path: Path, remote_key: str, **kwargs: object) -> str:
        self.objets[remote_key] = Path(source_path).read_bytes()
        return remote_key

    def download_file(self, remote_key: str, destination_path: Path, **kwargs: object) -> Path:
        Path(destination_path).write_bytes(self.objets[remote_key])
        return Path(destination_path)


@pytest.fixture()
def fake_gpg(tmp_path: Path) -> Path:
    """Small command double for the GPG CLI contract; actual GPG runs in Docker CI."""
    executable = tmp_path / "fake-gpg"
    executable.write_text(
        f"#!{sys.executable}\n"
        "import hashlib, hmac, pathlib, sys\n"
        "args = sys.argv[1:]\n"
        "output = pathlib.Path(args[args.index('--output') + 1])\n"
        "source = pathlib.Path(args[-1])\n"
        "key = sys.stdin.buffer.readline().rstrip(b'\\n')\n"
        "raw = source.read_bytes()\n"
        "def mask(data):\n"
        "    return bytes(value ^ key[i % len(key)] for i, value in enumerate(data))\n"
        "if '--decrypt' in args:\n"
        "    if not raw.startswith(b'FAKE-GPG\\0') or len(raw) < 40: sys.exit(2)\n"
        "    tag, payload = raw[9:41], raw[41:]\n"
        "    if not hmac.compare_digest(tag, hmac.new(key, payload, hashlib.sha256).digest()): sys.exit(2)\n"
        "    output.write_bytes(mask(payload))\n"
        "else:\n"
        "    payload = mask(raw)\n"
        "    output.write_bytes(b'FAKE-GPG\\0' + hmac.new(key, payload, hashlib.sha256).digest() + payload)\n",
        encoding="utf-8",
    )
    executable.chmod(0o700)
    return executable


def test_upload_chiffre_et_pull_restitue_octets_identiques(tmp_path: Path, fake_gpg: Path) -> None:
    source = tmp_path / "dump"
    source.write_bytes(b"contenu de sauvegarde confidentiel" * 200)
    brut = FakeS3()
    client = EncryptedBackupClient(brut, "une-cle-factice-de-test-de-32-caracteres", gpg=str(fake_gpg))

    client.upload_file(source, "backups/test.dump")
    assert brut.objets["backups/test.dump"] != source.read_bytes()
    assert b"contenu de sauvegarde confidentiel" not in brut.objets["backups/test.dump"]

    restaure = tmp_path / "restaure"
    client.download_file("backups/test.dump", restaure)
    assert restaure.read_bytes() == source.read_bytes()


def test_mauvaise_cle_refuse_le_dechiffrement(tmp_path: Path, fake_gpg: Path) -> None:
    brut = FakeS3()
    client = EncryptedBackupClient(brut, "bonne-cle-de-test-32-caracteres-longue", gpg=str(fake_gpg))
    source = tmp_path / "source"
    source.write_bytes(b"octets")
    client.upload_file(source, "cle")

    mauvaise_cle = EncryptedBackupClient(brut, "autre-cle-de-test-32-caracteres-longue", gpg=str(fake_gpg))
    with pytest.raises(BackupEncryptionError):
        mauvaise_cle.download_file("cle", tmp_path / "sortie")


def test_cle_trop_courte_est_refusee() -> None:
    with pytest.raises(BackupEncryptionError, match="32 caractères"):
        EncryptedBackupClient(FakeS3(), "court")
