#!/usr/bin/env python3
"""Enrich medicines.json with Devanagari, Bengali, Gurmukhi, and Telugu aliases."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parent.parent
SRC_JSON = ROOT.parent / "dataset_out" / "medicines.json"
OUT_JSON = ROOT / "docs" / "data" / "medicines.json"

# Script Unicode offsets & base mappings from Devanagari block (U+0900..U+097F)
# Devanagari: 0x0900, Bengali: 0x0980 (+0x80), Gurmukhi: 0x0A00 (+0x100), Telugu: 0x0C00 (+0x300)
DEVA_TO_OTHER_OFFSET = {
    "bengali": 0x0080,
    "gurmukhi": 0x0100,
    "telugu": 0x0300,
}

# Curated high-accuracy Devanagari spellings for top salts & brands
CURATED_DEVA = {
    "metformin": "मेटफॉर्मिन",
    "glimepiride": "ग्लिमेपिराइड",
    "gliclazide": "ग्लिक्लाजाइड",
    "glibenclamide": "ग्लिबेनक्लामाइड",
    "sitagliptin": "सिटाग्लिप्टिन",
    "vildagliptin": "विल्डाग्लिप्टिन",
    "teneligliptin": "टेनेलिग्लिप्टिन",
    "dapagliflozin": "डापाग्लिफ्लोजिन",
    "atorvastatin": "एटोरवास्टेटिन",
    "rosuvastatin": "रोसुवास्टेटिन",
    "telmisartan": "टेल्मिसर्टन",
    "amlodipine": "एम्लोडिपाइन",
    "losartan": "लोसार्टन",
    "olmesartan": "ओल्मेसार्टन",
    "ramipril": "रामीप्रिल",
    "enalapril": "एनालाप्रिल",
    "metoprolol": "मेटोप्रोलोल",
    "atenolol": "एटेनोलोल",
    "bisoprolol": "बिसोप्रोलोल",
    "nebivolol": "नेबिवोलोल",
    "clopidogrel": "क्लोपिडोग्रेल",
    "aspirin": "एस्पिरिन",
    "furosemide": "फ्यूरोसेमाइड",
    "torsemide": "टोर्सेमाइड",
    "pantoprazole": "पैंटोप्राजोल",
    "omeprazole": "ओमेप्राजोल",
    "rabeprazole": "राबेप्राजोल",
    "esomeprazole": "एसोमेप्राजोल",
    "domperidone": "डोमपेरिडोन",
    "ondansetron": "ओन्डेनसेट्रोन",
    "cetirizine": "सेटिरिजिन",
    "levocetirizine": "लेवोसेटिरिजिन",
    "fexofenadine": "फेक्सोफेनाडिन",
    "montelukast": "मोंटेलुकास्ट",
    "paracetamol": "पैरासिटामोल",
    "ibuprofen": "इबुप्रोफेन",
    "diclofenac": "डाइक्लोफेनाक",
    "aceclofenac": "एसेक्लोफेनाक",
    "amoxicillin": "अमोक्सिसिलिन",
    "clavulanic acid": "क्लैवुलैनिक एसिड",
    "azithromycin": "एजिथ्रोमाइसिन",
    "cefixime": "सेफिक्सिम",
    "ciprofloxacin": "सिप्रोफ्लोक्सासिन",
    "ofloxacin": "ओफ्लोक्सासिन",
    "levofloxacin": "लेवोफ्लोक्सासिन",
    "doxycycline": "डॉक्सीसाइक्लिन",
    "fluconazole": "फ्लुकोनाजोल",
    "itraconazole": "इट्राकोनाजोल",
    "albendazole": "एल्बेंडाजोल",
    "levothyroxine": "लेवोथायरोक्सिन",
    "allopurinol": "एलोप्यूरिनॉल",
    "febuxostat": "फेबुक्सोस्टेट",
    "calcium": "कैल्शियम",
    "cholecalciferol": "कोलेकैल्सिफेरॉल",
    "folic acid": "फोलिक एसिड",
    "methylcobalamin": "मेथिलकोबालामिन",
    "glycomet": "ग्लाइकोमेट",
    "thyronorm": "थायरोनॉर्म",
    "eltroxin": "एल्ट्रोक्सिन",
    "augmentin": "ऑगमेंटिन",
    "dolo": "डोलो",
    "crocin": "क्रोसिन",
    "calpol": "कैलपोल",
    "ecosprin": "इकोस्प्रिन",
    "pan": "पैन",
    "shelcal": "शेलकैल",
    "telma": "टेल्मा",
    "stamlo": "स्टैमलो",
    "atorva": "एटोरवा",
    "azithral": "एजिथ्रल",
    "allegra": "एलेग्रा",
    "montair": "मोंटेयर",
    "amaryl": "एमरिल",
}

DIGRAPH_DEVA = [
    ("ph", "फ"), ("bh", "भ"), ("th", "थ"), ("dh", "ध"), ("kh", "ख"), ("gh", "घ"),
    ("ch", "च"), ("jh", "झ"), ("sh", "श"), ("ng", "ंग"), ("nk", "ंक"),
    ("ai", "ै"), ("au", "ौ"), ("ee", "ी"), ("oo", "ू"), ("aa", "ा"),
]

CONS_DEVA = {
    "k": "क", "g": "ग", "c": "स", "j": "ज", "t": "ट", "d": "ड", "n": "न",
    "p": "प", "f": "फ", "b": "ब", "m": "म", "y": "य", "r": "र", "l": "ल",
    "v": "व", "w": "व", "s": "स", "h": "ह", "z": "ज", "q": "क", "x": "क्स",
}

VOWEL_INIT_DEVA = {"a": "अ", "e": "ए", "i": "इ", "o": "ओ", "u": "उ"}
VOWEL_MATRA_DEVA = {"a": "ा", "e": "े", "i": "ि", "o": "ो", "u": "ु"}


def latin_word_to_deva(word: str) -> str:
    w = re.sub(r"[^a-z]", "", word.lower())
    if not w:
        return ""
    if w in CURATED_DEVA:
        return CURATED_DEVA[w]

    out = []
    i = 0
    prev_was_cons = False
    while i < len(w):
        matched = False
        for dg, dv in DIGRAPH_DEVA:
            if w.startswith(dg, i):
                if dg in ("ai", "au", "ee", "oo", "aa"):
                    out.append(dv if prev_was_cons else {"ai": "ऐ", "au": "औ", "ee": "ई", "oo": "ऊ", "aa": "आ"}[dg])
                    prev_was_cons = False
                else:
                    if prev_was_cons:
                        out.append("्")
                    out.append(dv)
                    prev_was_cons = True
                i += len(dg)
                matched = True
                break
        if matched:
            continue

        ch = w[i]
        if ch in VOWEL_INIT_DEVA:
            if prev_was_cons:
                if ch != "a":
                    out.append(VOWEL_MATRA_DEVA[ch])
                # short 'a' is inherent in consonant
            else:
                out.append(VOWEL_INIT_DEVA[ch])
            prev_was_cons = False
        elif ch in CONS_DEVA:
            if prev_was_cons and i + 1 < len(w):
                # simple cluster handling without excessive halant
                pass
            out.append(CONS_DEVA[ch])
            prev_was_cons = True
        i += 1
    return "".join(out)


def convert_deva_to_script(deva: str, target: str) -> str:
    """Convert Devanagari Unicode characters to Bengali/Gurmukhi/Telugu block equivalents."""
    offset = DEVA_TO_OTHER_OFFSET[target]
    res = []
    for ch in deva:
        cp = ord(ch)
        if 0x0900 <= cp <= 0x097F:
            # Map common Devanagari vowels/consonants/matras by block offset
            mapped_cp = cp + offset
            # Special fix: Devanagari 'ऑ' (0x0911) or 'ॉ' (0x0949) not in all blocks
            if cp in (0x0911, 0x0912):
                mapped_cp = 0x0913 + offset
            elif cp in (0x0949, 0x094A):
                mapped_cp = 0x094B + offset
            elif cp == 0x0945:
                mapped_cp = 0x0947 + offset
            elif cp == 0x090D:
                mapped_cp = 0x090F + offset
            # Gurmukhi lacks 0x0A35? Actually 0x0A35 is 'ਵ' (va) which exists!
            # Gurmukhi lacks 'ऋ' matra 0x0A43; fallback to 'रि'
            if target == "gurmukhi" and cp == 0x0943:
                res.append("ਰਿ")
                continue
            res.append(chr(mapped_cp))
        else:
            res.append(ch)
    return "".join(res)


def main() -> None:
    if not SRC_JSON.exists():
        print(f"ERROR: Missing {SRC_JSON}")
        sys.exit(1)

    data = json.loads(SRC_JSON.read_text(encoding="utf-8"))
    for rec in data:
        deva_set = []
        seen = set()
        # Salt names + top brand base names
        candidates = [ing["name"] for ing in rec["ingredients"]]
        for b in rec["brands"][:6]:
            # First word of brand name (e.g. "Glycomet" from "Glycomet 500 Tablet SR")
            first_w = b["name"].split()[0].strip("-.,")
            candidates.append(first_w)

        for cand in candidates:
            cl = cand.lower().strip()
            if cl in CURATED_DEVA:
                d = CURATED_DEVA[cl]
            else:
                parts = [latin_word_to_deva(w) for w in cl.split() if len(w) >= 2]
                d = " ".join(p for p in parts if p)
            if d and d not in seen:
                seen.add(d)
                deva_set.append(d)

        rec["aliases"] = {
            "devanagari": deva_set,
            "bengali": [convert_deva_to_script(d, "bengali") for d in deva_set],
            "gurmukhi": [convert_deva_to_script(d, "gurmukhi") for d in deva_set],
            "telugu": [convert_deva_to_script(d, "telugu") for d in deva_set],
        }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Enriched {len(data)} records -> {OUT_JSON} ({OUT_JSON.stat().st_size} bytes)")
    # Print 2 sample alias sets
    for sample in data[:2]:
        print(f"  {sample['id']} {sample['salt_display']}: deva={sample['aliases']['devanagari'][:3]}")


if __name__ == "__main__":
    main()
