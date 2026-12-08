# Outils Phase 0 — inventaire d'archive et banc d'extraction

Two read-only instruments for the fiche-technique refonte (plan v3.0). Both are proven never to modify the
scanned tree: tests hash every file (size + SHA-256 + mtime) before/after a run.

**`scripts/inventaire_archive.py` — archive inventory (Phase 0).** Walks one or more roots read-only and
reports: folder/file counts, per-type and per-year volumes (file mtime), probable duplicates (size +
SHA-256, capped at `--limite-empreinte` Mo), native PDFs vs probable scans (`unavailable: no embedded
text` marker from the extractor, OCR deliberately off), and TWO fiche views: (a) the existing anchor
classifier, (b) structural detection from the configurable lexicon `config/lexique_fiches.json`
(vocabulary + detected table grid, explained score) — plus a `desaccords` section listing documents the
current classifier misses (the Phase 0 blind spot). Gabarit families use alphabetic-label fingerprints
with page-relative positions, exact grouping then Jaccard ≥ 0.85 merge. See `docs/DETECTION_FICHES.md`. Writes `inventaire.json` + two CSVs (`;`-separated, utf-8-sig) to an
output dir that must live **outside** the scanned roots — refused otherwise. No network, no OCR, no
dependency added.

```bash
python scripts/inventaire_archive.py D:/SEAMTECH/DesignFiles --sortie ./rapports/inv-01
python scripts/inventaire_archive.py ./sample_data --sortie /tmp/inv --sans-empreintes
```

**`scripts/validate_extraction.py --verite truth.json` — extraction bench, field by field (Phase 0).**
Compares `extract_structured_pdf` output against a hand-written ground-truth JSON
(`{"fiche.pdf": {"gabarit": ..., "attendu": {"reference": ..., "dimensions": {"length": 6.6, "unit": "m"}}}}`),
prints per-field verdicts (OK / ECART / MANQUANT / SUSPECT / INATTENDU / OK_ABSENCE) and per-field /
per-gabarit / global correct-read rates with timing; `--sortie-json` exports the calibration report,
`--seuil X` turns the global rate into a hard gate. Dimensions are compared in millimetres (1 mm or 0.1 %
tolerance) so unit rendering cannot fake a miss. The report refuses to be written inside the measured
sheets' folders. Without `--verite`, the harness keeps its historical per-document review behavior
(pinned by existing tests). The plan v3.0's `benchmark_gabarit.py` is realized as this mode rather than a
second script.

Phase 0 blind spot (now covered): sheets whose labels sit outside `TECHNICAL_ANCHORS` (e.g. `Guindant`,
`Bordure`, `Tissu` on genoa variants) are classified `plan_pdf` by the current classifier. The structural
detection above catches them and the inventory lists the disagreements. Measured numbers:
`docs/PHASE0_RAPPORT.md`.
