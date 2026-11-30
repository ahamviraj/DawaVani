# DawaVani · दवावाणी

> **Say the medicine. Hear the cheaper option. Save.**  
> Built by **Team ZYRON ASTRA** for the **Scaler × Wispr Flow Hackathon**

**Live Demo:** https://ahamviraj.github.io/DawaVani/  
**Repository:** https://github.com/ahamviraj/DawaVani · **Team GitHub:** https://github.com/zyron-astra

DawaVani is a mobile-first, voice-first Indian medicine & health companion built for everyday families — including elderly or less-literate users — who overpay for branded medicines without knowing cheaper, identical-salt **Jan Aushadhi** alternatives exist.

---

## Architecture & Tech Stack

- **Frontend & Local Persistence:** Vanilla HTML/CSS/JS (Aurora dual Dark/Light theme, Material 3 bottom-sheet/dialog popups, custom SVG icon system, **IndexedDB** first-time user onboarding profile).
- **Deterministic + Gemini NLU (`v1/interactions`):**
  - Runs local Indic + Latin phonetic fuzzy matching against **110 real Indian medicines** first (`0ms`, `0` API calls).
  - Falls back to **Google AI Studio (`gemini-3.5-flash-lite`)** with `store: false` for conversational speech NLU, Prescription Photo OCR, Health Advisor chat, and **Google Search Grounding** (`tools: [{ type: "google_search" }]`) for online availability & nearby Jan Aushadhi Kendras.
- **Separated Dual Voice Providers:**
  - **Find Medicine Tab:** Pre-recorded **ElevenLabs** `.mp3` clips (`Pooja` for `en`, `Zara` for `hi`/`mr` across UI prompts + 5 hero medicines + `safety.mp3`, `offline.mp3`, `error.mp3`) with free-tier premade ElevenLabs fallback (`Alice` / `Sarah`) and Sarvam backup.
  - **Health Advisor Tab:** **Sarvam AI (`bulbul:v3` / `priya`)** with sentence-chunked pipelined streaming TTS (`pace: 1.15`) and `...` loading feedback.

---

## Key Features

- **3-Step First-Time Onboarding (IndexedDB):** Collects Language, Dark/Light Theme, Name, Age, City + State, and Health Note; personalizes greetings, Health Advisor context, and nearby Jan Aushadhi Kendra searches.
- **Voice-First Medicine Lookup:** Hindi (`hi-IN`), Indian English (`en-IN`), and Marathi (`mr-IN`), plus a `"Speak in Hindi"` / `"Say in English"` toggle, Spell-It mode, and Prescription Photo OCR.
- **Online Availability & Nearby Jan Aushadhi Kendras:** Uses the onboarded City + State for 1-tap Google Search & Google Maps Kendra links plus Gemini Google-Search-grounded summaries.
- **Smart Medicine Reminders:** Voice-activated reminders (`"Set a reminder for Metformin 500 at 8 pm"` / `"subah 8 baje"`), full Reminder List with delete support, **10-minute Snooze**, and looping `alarm_bg.ogg` + spoken `alarm.mp3`.
- **Emergency SOS:** Header **SOS** button with 3-second cancelable countdown, voice trigger (`"SOS"` / `"bachao"`), 1-tap **108 / 112** calling, WhatsApp alert with GPS location + Medical Card, and automatic red-flag detection in Health Advisor.

---

## Quick Start (Docker & Local)

The app runs in **Offline Safe Mode** with zero API keys, or automatically injects keys from `.env` at container startup:

```bash
docker compose up -d --build
```

Open **http://localhost:3000** in Chrome or Edge (`localhost` is a secure context for microphone access).

### Environment Variables (`.env`)
See `.env.example` for optional runtime keys (`GEMINI_API_KEY`, `SARVAM_API_KEY`, `ELEVENLABS_API_KEY`). Keys are never committed to Git.

---

## UI Showcase

| Aurora Voice Orb | Confirmation Flow | Reminder & Order |
|---|---|---|
| ![Voice Orb](design_inspirations/v2_aurora/02_voice_listening.jpg) | ![Confirmation](design_inspirations/v2_aurora/03_confirmation_disambiguate.jpg) | ![Reminder](design_inspirations/v2_aurora/05_reminder_order.jpg) |

---

## Data Sources & Safety Note

- **Dataset:** 110 Indian medicines cross-referenced with Jan Aushadhi generic pricing snapshots.
- **Safety & SOS Disclaimer:** DawaVani is an informational prototype — it never diagnoses conditions or changes prescribed doses. Narrow-therapeutic-index drugs carry explicit extra-care warnings, and `safety.mp3` reminds users to consult a doctor or pharmacist before switching.

---

## Team · ZYRON ASTRA

| Member | Age | Role |
|---|---|---|
| **Viraj Dayal** ([@ahamviraj](https://github.com/ahamviraj)) | 16 | Project Manager, Frontend & Database |
| **Deepak Verma** | 17 | Backend |
| **Divyansh Kapil** | 17 | Research & Presentation |

- Team GitHub: https://github.com/zyron-astra
- Hackathon: **Scaler × Wispr Flow Hackathon**
