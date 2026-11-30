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


def test_upload_chiffre_et_pull_restitue_octets_identiques(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SEAMTECH_BACKUP_ENCRYPTION_KEY", "une-cle-factice-de-test-de-32-caracteres")
    source = tmp_path / "dump"
    source.write_bytes(b"contenu de sauvegarde confidentiel" * 200)
    brut = FakeS3()
    client = EncryptedBackupClient(brut, "une-cle-factice-de-test-de-32-caracteres")

    client.upload_file(source, "backups/test.dump")
    assert brut.objets["backups/test.dump"] != source.read_bytes()
    assert b"contenu de sauvegarde confidentiel" not in brut.objets["backups/test.dump"]

    restaure = tmp_path / "restaure"
    client.download_file("backups/test.dump", restaure)
    assert restaure.read_bytes() == source.read_bytes()


def test_mauvaise_cle_refuse_le_dechiffrement(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SEAMTECH_BACKUP_ENCRYPTION_KEY", "mauvaise-cle-de-test-32-caracteres")
    brut = FakeS3()
    client = EncryptedBackupClient(brut, "bonne-cle-de-test-32-caracteres-longue")
    source = tmp_path / "source"
    source.write_bytes(b"octets")
    client.upload_file(source, "cle")

    mauvaise_cle = EncryptedBackupClient(brut, "autre-cle-de-test-32-caracteres-longue")
    with pytest.raises(BackupEncryptionError):
        mauvaise_cle.download_file("cle", tmp_path / "sortie")


def test_cle_trop_courte_est_refusee() -> None:
    with pytest.raises(BackupEncryptionError, match="32 caractères"):
        EncryptedBackupClient(FakeS3(), "court")
