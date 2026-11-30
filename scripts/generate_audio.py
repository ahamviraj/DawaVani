#!/usr/bin/env python3
"""
Pre-generate static repeating voice clips (greetings, retries, safety, hero medicines)
into docs/audio/{hi,en,mr}/ using Sarvam AI (bulbul:v3) or ElevenLabs,
and update docs/audio/index.json so zero live TTS quota is spent on repeated phrases.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env"
AUDIO_DIR = ROOT / "docs" / "audio"
MEDS_FILE = ROOT / "docs" / "data" / "medicines.json"

PROMPTS = {
    "hi": {
        "lang_code": "hi-IN",
        "welcome_hi": "हिन्दी। दवाई का नाम बोलें।",
        "retry": "साफ़ सुनाई नहीं दिया। कृपया फिर से बोलें।",
        "not_found": "दवाई नहीं मिली। कृपया लिखें या अक्षर बोलकर खोजें।",
        "safety": "दवाई बदलने से पहले अपने डॉक्टर या फ़ार्मासिस्ट से ज़रूर पूछें।",
        "alarm": "दवाई लेने का समय हो गया है। लेने के बाद हो गया बोलें।",
    },
    "en": {
        "lang_code": "en-IN",
        "welcome_en": "Indian English. Tell me your medicine name.",
        "retry": "Could not hear clearly. Please speak again.",
        "not_found": "Medicine not found. Please type or spell it below.",
        "safety": "Please confirm with your doctor or pharmacist before switching.",
        "alarm": "Time to take your medicine. Say done after taking it.",
    },
    "mr": {
        "lang_code": "mr-IN",
        "welcome_mr": "मराठी। औषधाचे नाव सांगा।",
        "retry": "स्पष्ट ऐकू आले नाही. कृपया पुन्हा बोला.",
        "not_found": "औषध सापडले नाही. कृपया नाव लिहा किंवा अक्षरे बोला.",
        "safety": "औषध बदलण्यापूर्वी तुमच्या डॉक्टरांचा किंवा फार्मासिस्टचा सल्ला नक्की घ्या.",
        "alarm": "औषध घेण्याची वेळ झाली आहे. घेतल्यानंतर हो म्हणा.",
    },
}

HERO_SALTS = [
    ("Metformin", "500mg"),
    ("Levothyroxine", "100mcg"),
    ("Amoxicillin + Clavulanic Acid", "500mg"),
    ("Atorvastatin", "10mg"),
    ("Telmisartan", "40mg"),
]


def load_env() -> dict[str, str]:
    env = dict(os.environ)
    if ENV_FILE.exists():
        for ln in ENV_FILE.read_text(encoding="utf-8").splitlines():
            ln = ln.strip()
            if not ln or ln.startswith("#") or "=" not in ln:
                continue
            k, v = ln.split("=", 1)
            env.setdefault(k.strip(), v.strip())
    return env


def synth_sarvam(text: str, lang_code: str, api_key: str) -> bytes:
    payload = {
        "inputs": [text[:480]],
        "target_language_code": lang_code,
        "model": "bulbul:v3",
        "pace": 0.95,
    }
    req = urllib.request.Request(
        "https://api.sarvam.ai/text-to-speech",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "api-subscription-key": api_key},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=25) as r:
        data = json.loads(r.read().decode("utf-8"))
    return base64.b64decode(data["audios"][0])


def synth_elevenlabs(text: str, voice_id: str, api_key: str) -> bytes:
    payload = {
        "text": text[:500],
        "model_id": "eleven_multilingual_v2",
        "voice_settings": {"stability": 0.55, "similarity_boost": 0.75},
    }
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "xi-api-key": api_key, "Accept": "audio/mpeg"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=25) as r:
        return r.read()


def build_hero_texts(med: dict) -> dict[str, str]:
    ref_p = round(med["reference_brand"]["price_pack"])
    ja_p = round(med["jan_aushadhi"]["price_per_unit"] * med["reference_brand"]["pack_units"])
    month = round(med["saving"]["per_month_estimate"]) if med["saving"].get("per_month_estimate") else None
    salt = med["salt_display"]

    hi = (
        f"{salt} की ब्रांडेड दवाई करीब {ref_p} रुपये की है। जन औषधि में यही दवाई {ja_p} रुपये में मिलती है"
        + (f", जिससे हर महीने करीब {month} रुपये बच सकते हैं।" if month else "।")
        + " बदलने से पहले डॉक्टर या फ़ार्मासिस्ट से पूछें।"
    )
    en = (
        f"For {salt}, the reference brand costs {ref_p} rupees. The same salt at Jan Aushadhi costs {ja_p} rupees"
        + (f", saving about {month} rupees per month." if month else ".")
        + " Ask your doctor or pharmacist before switching."
    )
    mr = (
        f"{salt} च्या ब्रँडेड औषधाची किंमत सुमारे {ref_p} रुपये आहे. जन औषधी केंद्रात हेच औषध {ja_p} रुपयांत मिळते"
        + (f", ज्यामुळे महिन्याला सुमारे {month} रुपये वाचू शकतात." if month else ".")
        + " बदलण्यापूर्वी डॉक्टरांचा सल्ला घ्या."
    )
    if med.get("needs_extra_care"):
        hi = "सावधानी: डॉक्टर से पूछे बिना ब्रांड न बदलें। " + hi
        en = "Caution: Ask your doctor before changing brands. " + en
        mr = "महत्त्वाची सूचना: डॉक्टरांच्या सल्ल्याशिवाय ब्रँड बदलू नका. " + mr
    return {"hi": hi, "en": en, "mr": mr}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=["sarvam", "elevenlabs"], default="sarvam")
    parser.add_argument("--voice-id", default="21m00Tcm4TlvDq8ikWAM", help="ElevenLabs voice ID")
    args = parser.parse_args()

    env = load_env()
    if args.provider == "sarvam":
        api_key = env.get("SARVAM_API_KEY", "").strip()
        ext = "wav"
        if not api_key:
            print("ERROR: SARVAM_API_KEY not found in DawaVani/.env or environment.")
            sys.exit(1)
    else:
        api_key = env.get("ELEVENLABS_API_KEY", "").strip()
        ext = "mp3"
        if not api_key:
            print("ERROR: ELEVENLABS_API_KEY not found in DawaVani/.env or environment.")
            sys.exit(1)

    meds = json.loads(MEDS_FILE.read_text(encoding="utf-8"))
    hero_meds = []
    for salt, strength in HERO_SALTS:
        match = next(
            (m for m in meds if m["salt_display"].lower() == salt.lower() and any(i["strength"].lower() == strength.lower() for i in m["ingredients"])),
            None,
        )
        if match:
            hero_meds.append(match)

    manifest: dict[str, str] = {}
    if (AUDIO_DIR / "index.json").exists():
        manifest = json.loads((AUDIO_DIR / "index.json").read_text(encoding="utf-8"))

    jobs: list[tuple[str, str, str, str]] = []
    for lang, items in PROMPTS.items():
        lcode = items["lang_code"]
        for key, text in items.items():
            if key == "lang_code":
                continue
            jobs.append((lang, key, lcode, text))

    for med in hero_meds:
        texts = build_hero_texts(med)
        for lang in ("hi", "en", "mr"):
            jobs.append((lang, med["id"], PROMPTS[lang]["lang_code"], texts[lang]))

    generated = 0
    for lang, key, lcode, text in jobs:
        rel_path = f"{lang}/{key}.{ext}"
        out_path = AUDIO_DIR / rel_path
        out_path.parent.mkdir(parents=True, exist_ok=True)
        if out_path.exists() and out_path.stat().st_size > 1000:
            manifest[f"{lang}/{key}"] = rel_path
            continue
        try:
            audio_bytes = synth_sarvam(text, lcode, api_key) if args.provider == "sarvam" else synth_elevenlabs(text, args.voice_id, api_key)
            out_path.write_bytes(audio_bytes)
            manifest[f"{lang}/{key}"] = rel_path
            generated += 1
            print(f"Generated {rel_path} ({len(audio_bytes)} bytes)")
        except urllib.error.HTTPError as e:
            print(f"FAILED {rel_path}: HTTP {e.code} {e.read().decode('utf-8', 'replace')[:120]}")

    (AUDIO_DIR / "index.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Done. Newly generated: {generated}, Total manifest clips: {len(manifest)}")


if __name__ == "__main__":
    main()
