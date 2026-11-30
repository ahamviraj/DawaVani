#!/usr/bin/env python3
"""Scan DawaVani/docs/audio/{hi,en,mr}/ for .mp3/.wav clips and update docs/audio/index.json."""

from __future__ import annotations

import json
import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "docs" / "audio"


def main() -> None:
    manifest: dict[str, str] = {}
    for lang in ("hi", "en", "mr"):
        lang_dir = AUDIO_DIR / lang
        if not lang_dir.exists():
            continue
        for p in sorted(lang_dir.iterdir()):
            if p.suffix.lower() in (".mp3", ".wav", ".ogg", ".m4a") and p.stat().st_size > 0:
                key = f"{lang}/{p.stem}"
                manifest[key] = f"{lang}/{p.name}"

    out = AUDIO_DIR / "index.json"
    out.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Synced {len(manifest)} audio clip(s) -> {out}")


if __name__ == "__main__":
    main()
