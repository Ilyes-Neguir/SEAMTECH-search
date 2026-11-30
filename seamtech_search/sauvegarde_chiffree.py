"""Chiffrement côté client des objets de sauvegarde avant leur transfert S3.

Le chiffrement utilise OpenSSL AES-256-CBC + PBKDF2. La clé est fournie par
l'environnement ``SEAMTECH_BACKUP_ENCRYPTION_KEY`` et n'est jamais ajoutée au
manifeste ni stockée dans le bucket. Le SHA-256 du contenu déchiffré, conservé
dans le manifeste, est vérifié par les chemins de restauration existants.
"""
from __future__ import annotations

import os
import subprocess
import tempfile
from pathlib import Path
from typing import Any


class BackupEncryptionError(RuntimeError):
    """Chiffrement ou déchiffrement d'un objet de sauvegarde impossible."""


class EncryptedBackupClient:
    """Décorateur S3 transparent qui chiffre les uploads et déchiffre les pulls."""

    def __init__(self, client: Any, key: str, *, openssl: str = "openssl") -> None:
        if len(key.strip()) < 32:
            raise BackupEncryptionError("SEAMTECH_BACKUP_ENCRYPTION_KEY doit contenir au moins 32 caractères")
        self.client = client
        self.key = key
        self.openssl = openssl

    def _run(self, source: Path, destination: Path, *, decrypt: bool) -> None:
        destination.parent.mkdir(parents=True, exist_ok=True)
        commande = [self.openssl, "enc", "-d" if decrypt else "-e", "-aes-256-cbc", "-salt", "-pbkdf2",
                    "-iter", "600000", "-pass", "env:SEAMTECH_BACKUP_ENCRYPTION_KEY",
                    "-in", str(source), "-out", str(destination)]
        environnement = os.environ.copy()
        environnement["SEAMTECH_BACKUP_ENCRYPTION_KEY"] = self.key
        try:
            resultat = subprocess.run(commande, capture_output=True, check=False, env=environnement)
        except OSError as exc:
            raise BackupEncryptionError(f"OpenSSL indisponible ({type(exc).__name__})") from None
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
