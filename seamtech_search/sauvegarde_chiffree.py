"""Chiffrement GPG côté client des objets avant leur transfert S3.

GPG utilise le format OpenPGP avec AES-256 et son contrôle d'intégrité. La clé
est fournie à GPG par un pipe (jamais en argument de processus), n'est jamais
ajoutée au manifeste ni stockée dans le bucket. Le SHA-256 du contenu
déchiffré, conservé dans le manifeste, est aussi vérifié par la restauration.
"""
from __future__ import annotations

import subprocess
import tempfile
from collections.abc import Sequence
from pathlib import Path
from typing import Any


class BackupEncryptionError(RuntimeError):
    """Chiffrement ou déchiffrement d'un objet de sauvegarde impossible."""


class EncryptedBackupClient:
    """Décorateur S3 transparent qui chiffre les uploads et déchiffre les pulls."""

    def __init__(self, client: Any, key: str, *, gpg: str | Sequence[str] = "gpg") -> None:
        if len(key.strip()) < 32:
            raise BackupEncryptionError("SEAMTECH_BACKUP_ENCRYPTION_KEY doit contenir au moins 32 caractères")
        self.client = client
        self.key = key
        # Accept an argv prefix as well as the normal executable name. This is
        # useful for portable test doubles (e.g. ``python fake_gpg.py``), and
        # preserves argument boundaries for paths containing spaces.
        self.gpg = (gpg,) if isinstance(gpg, str) else tuple(gpg)

    def _run(self, source: Path, destination: Path, *, decrypt: bool) -> None:
        destination.parent.mkdir(parents=True, exist_ok=True)
        commande = [
            *self.gpg,
            "--batch",
            "--yes",
            "--pinentry-mode",
            "loopback",
            "--passphrase-fd",
            "0",
            "--no-symkey-cache",
            "--output",
            str(destination),
            "--decrypt" if decrypt else "--symmetric",
        ]
        if not decrypt:
            commande.extend(["--cipher-algo", "AES256"])
        commande.append(str(source))
        try:
            resultat = subprocess.run(
                commande,
                input=self.key.encode("utf-8") + b"\n",
                capture_output=True,
                check=False,
            )
        except OSError as exc:
            raise BackupEncryptionError(f"GPG indisponible ({type(exc).__name__})") from None
        if resultat.returncode:
            destination.unlink(missing_ok=True)
            raise BackupEncryptionError("Objet de sauvegarde chiffré invalide ou clé de déchiffrement incorrecte")
        try:
            destination.chmod(0o600)
        except OSError:
            pass

    def upload_file(self, source_path: Path, remote_key: str, **kwargs: Any) -> str:
        with tempfile.TemporaryDirectory(prefix="seamtech-backup-encrypt-") as directory:
            encrypted = Path(directory) / "payload.enc"
            self._run(Path(source_path), encrypted, decrypt=False)
            return self.client.upload_file(encrypted, remote_key, **kwargs)

    def download_file(self, remote_key: str, destination_path: Path, **kwargs: Any) -> Path:
        destination_path = Path(destination_path)
        with tempfile.TemporaryDirectory(prefix="seamtech-backup-decrypt-") as directory:
            encrypted = Path(directory) / "payload.enc"
            self.client.download_file(remote_key, encrypted, **kwargs)
            self._run(encrypted, destination_path, decrypt=True)
        return destination_path

    def list_keys(self, prefix: str) -> list[str]:
        return self.client.list_keys(prefix)

    def delete_file(self, remote_key: str) -> bool:
        return self.client.delete_file(remote_key)
