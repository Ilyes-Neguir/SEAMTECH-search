import pytest

from seamtech_search import sauvegarde_planifiee


def test_planificateur_refuse_de_demarrer_sans_cible_hors_site_en_production(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SEAMTECH_PRODUCTION", "true")
    monkeypatch.setattr(sauvegarde_planifiee, "_client_s3_depuis_env", lambda: None)
    with pytest.raises(RuntimeError, match="cible hors-site obligatoire"):
        sauvegarde_planifiee._valider_cible_sauvegarde_production()


def test_planificateur_conserve_le_mode_local_hors_production(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SEAMTECH_PRODUCTION", raising=False)
    monkeypatch.setattr(sauvegarde_planifiee, "_client_s3_depuis_env", lambda: None)
    sauvegarde_planifiee._valider_cible_sauvegarde_production()
