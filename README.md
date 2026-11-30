# DawaVani

> **Say the medicine. Hear the cheaper option. Save.**

DawaVani is a mobile-first, voice-first web application built for patients in India who overpay for branded medicines without knowing cheaper, same-salt alternatives exist.

## Quick Start (Docker)

The app starts with **zero API keys** and no `.env` file required:

```bash
docker compose up --build
```

Open **http://localhost:3000** in Chrome or Edge (`localhost` is treated as a secure context, so microphone access works out of the box).

### Environment Variables

See `.env.example`. **Zero keys are required** for the core prototype (voice matching, 110-medicine dataset, reminders, and Offline Safe Health Mode all run out of the box). Optional **Google AI Studio (`GEMINI_API_KEY`)** and **Sarvam AI (`SARVAM_API_KEY`)** keys can be pasted in the in-app **⚙️ Settings** drawer to enable live Gemini NLU, Prescription Vision OCR, and AI Health Advisor chat.

## Features (v1 Prototype)

- **3 Tuned Languages (+ Coming Soon):** Hindi (`hi-IN`), Indian English (`en-IN`), and Marathi (`mr-IN`) tuned end-to-end, with more Indian languages coming soon.
- **Quota-Smart Voice & AI:** Pre-recorded clips (`docs/audio/`) + in-memory session audio/AI caching + deterministic matching before invoking Google AI Studio (`gemini-3.5-flash-lite`), so free-tier quota is never wasted.
- **Voice-First Medicine Lookup:** Speak a brand or salt name (or switch to `"Say in English"` / typing fallback). Matches against **110 real Indian medicines** using Indic script aliases, Devanagari-to-Latin phonetic transliteration, and fuzzy edit distance.
- **Exact Salt, Strength & Form Matching:** Compares reference brand pack prices against **Jan Aushadhi** generics and cheaper large-manufacturer brands, showing monthly savings in ₹.
- **Safety-First Guardrails:** AI never invents matches or doses. Displays price sources, warns on narrow-therapeutic-index drugs (e.g., Levothyroxine, Warfarin), and always reminds users to consult a doctor or pharmacist before switching.
- **Spoken Reminders & Demo Ordering:** Set spoken reminders (`"subah 8 baje"`) acknowledged with `"ho gaya"`, plus pharmacy deep links and a clearly labeled demo order flow.

## Repository Layout

```text
DawaVani/
├─ docker-compose.yml
├─ Dockerfile
├─ .env.example
├─ README.md
├─ PLAN.md
└─ docs/                # Static web root (served by nginx & GitHub Pages)
   ├─ index.html
   ├─ css/styles.css
   ├─ js/
   └─ data/medicines.json
```

## Data Sources & Disclaimer

- **Brand prices:** Indian Medicine Dataset (MIT License). Prices are historical snapshots and may vary by location.
- **Jan Aushadhi prices:** Third-party Jan Aushadhi mirror (Aug 2026); verify current MRPs at [janaushadhi.gov.in](https://janaushadhi.gov.in).
- **Medical Disclaimer:** DawaVani is an informational prototype. It does not diagnose conditions or recommend doses. Always confirm with a doctor or pharmacist before switching medicines.
