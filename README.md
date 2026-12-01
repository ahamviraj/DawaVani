<div align="center">

<img src="docs/assets/banner-dark.png" alt="DawaVani Banner" width="760" />

# DawaVani · दवावाणी

### **Say the medicine. Hear the cheaper option. Save.**

*A voice-first Indian medicine price-comparison, health advisor, smart reminder & emergency SOS companion — built for everyday families, seniors, and regional-language speakers.*

[![Scaler × Wispr Flow Hackathon](https://img.shields.io/badge/Hackathon-Scaler%20%C3%97%20Wispr%20Flow-10B981?style=for-the-badge)](https://github.com/zyron-astra/DawaVani)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-059669?style=for-the-badge&logo=github)](https://zyron-astra.github.io/DawaVani/)
[![Video Demo](https://img.shields.io/badge/Video%20Demo-YouTube-EF4444?style=for-the-badge&logo=youtube)](https://youtu.be/ZKkYkhK6Sys)
[![Team ZYRON ASTRA](https://img.shields.io/badge/Team-ZYRON%20ASTRA-0F172A?style=for-the-badge&logo=github)](https://github.com/zyron-astra)

![Languages](https://img.shields.io/badge/Languages-Hindi%20%7C%20English%20%7C%20Marathi-22C55E?style=flat-square)
![Gemini API](https://img.shields.io/badge/Gemini-v1%2Finteractions%20%2B%20Search%20Grounding-4285F4?style=flat-square&logo=google)
![ElevenLabs](https://img.shields.io/badge/ElevenLabs-Pre--Recorded%20%2B%20Live%20Fallback-111827?style=flat-square)
![Sarvam AI](https://img.shields.io/badge/Sarvam%20AI-bulbul%3Av3%20Streaming%20TTS-F59E0B?style=flat-square)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare%20Workers-Encrypted%20API%20Proxy-F38020?style=flat-square&logo=cloudflare)
![Docker](https://img.shields.io/badge/Docker-Ready%20(nginx%3Aalpine)-2496ED?style=flat-square&logo=docker)

[Live Demo](https://zyron-astra.github.io/DawaVani/) • [Video Demo](https://youtu.be/ZKkYkhK6Sys) • [API Security](#-zero-leak-api-security-cloudflare-worker-proxy) • [Architecture](#-architecture--dual-voice-pipeline) • [Judge Cheat-Sheet](#-try-these-voice-commands-judge-demo-cheat-sheet) • [UI Showcase](#-ui-showcase) • [Team](#-team--zyron-astra)

</div>

---

## Why DawaVani?

Millions of Indian families overpay **50%–85%** for branded prescriptions simply because they don't know that identical-salt **Jan Aushadhi** generics exist at a fraction of the cost — and existing pharmacy apps are text-heavy, English-only, and overwhelming for elderly or less-literate users.

**DawaVani** solves this with a **voice-first, Material 3 Aurora UI** that works across **Hindi (`hi-IN`)**, **Indian English (`en-IN`)**, and **Marathi (`mr-IN`)** — even in **Offline Safe Mode** with zero API keys.

---

## Key Features

| Feature | What It Does |
|---|---|
| **3-Step First-Time Onboarding** | Material 3 bottom-sheet/dialog wizard collecting **Name, Language, Age, City + State, Health Note, & Dark/Light Theme**, persisted locally in **IndexedDB** (`dawavani_db`). |
| **Voice-First Medicine Lookup** | Speak brand or salt names in Hindi, English, or Marathi (plus `"Speak in Hindi"` / `"Say in English"` mic flip, **Spell-It** mode, and **Prescription Photo OCR**). |
| **Exact Salt & Savings Match** | Matches **110 real Indian medicines** via Indic phonetic transliteration & fuzzy distance, comparing Branded MRP vs **Jan Aushadhi** generic & monthly savings in `₹`. |
| **Google Search & Nearby Kendras** | Uses onboarded **City + State** for 1-tap **Google Search** (online availability) & **Google Maps** (nearby Jan Aushadhi Kendras), plus **Gemini Google-Search Grounding**. |
| **Dual Separated Voice Providers** | **Find Medicine** uses pre-recorded **ElevenLabs** studio clips (`0ms` latency) + `safety.mp3` auto-play; **Health Advisor** uses **Sarvam AI** (`bulbul:v3`) chunked streaming TTS. |
| **Smart Alarms, Snooze & BGM** | Voice-activated reminders (`"Set a reminder for Metformin 500 at 8 pm"`), full Reminder List with delete, **10-min Snooze**, and looping `alarm_bg.ogg` + `alarm.mp3`. |
| **Emergency SOS** | Header **SOS** button (3s cancelable countdown), voice trigger (`"SOS"` / `"bachao"`), **108 / 112** calling, WhatsApp GPS alert + Medical Card, and Advisor red-flag detection. |

---

## Zero-Leak API Security (Cloudflare Worker Proxy)

Static sites on GitHub Pages cannot safely embed raw API keys in client-side JavaScript (public keys get scraped and auto-revoked). To make the live GitHub Pages demo work out of the box for judges while keeping all keys **100% hidden**:

- **Encrypted Cloudflare Secrets:** `GEMINI_API_KEY`, `SARVAM_API_KEY`, and `ELEVENLABS_API_KEY` are stored as encrypted secrets inside Cloudflare Workers (`wrangler secret put`), never in Git.
- **CORS-Locked Serverless Proxy (`cloudflare-worker/src/index.js`):** Exposes `/api/gemini`, `/api/sarvam/chat`, `/api/sarvam/tts`, and `/api/elevenlabs/tts`, restricted via CORS to `https://zyron-astra.github.io`, `https://ahamviraj.github.io`, and `localhost`.
- **Dual-Mode Frontend (`env-config.js`):**
  - **GitHub Pages (Live Demo):** Routes automatically through `API_PROXY_URL` (`https://dawavani-api-proxy.testtube596.workers.dev`).
  - **Local Docker (`docker-entrypoint-env.sh`):** Injects keys directly from `.env` at container startup.

---

## Architecture & Dual-Voice Pipeline

```mermaid
flowchart TD
    U["User Voice / Text / Photo"] --> M{"Deterministic Matcher<br/>110 Medicines (0ms, 0 API)"}
    M -->|"Confidence >= 0.88"| R["Results Screen + Savings Card"]
    M -->|"Reminder / SOS Trigger"| ACT["Reminder List (Snooze + BGM)<br/>or Emergency SOS (108/112 + GPS)"]
    M -->|"Low Confidence / Question"| CF["Cloudflare Worker Proxy<br/>(Encrypted Secrets, CORS-Locked)"]
    CF --> G["Gemini v1/interactions<br/>gemini-3.5-flash-lite (store: false)"]
    G -->|"find_medicine / OCR"| R
    G -->|"health_question"| ADV["Health Advisor Chat"]

    R -->|"Find Medicine Tab"| EL["ElevenLabs Clips (hi/en/mr)<br/>-> Live ElevenLabs (via Proxy) -> Sarvam"]
    EL -->|"onended"| SAF["Auto-Play safety.mp3"]
    R -->|"City + State (IndexedDB)"| GS["Gemini Google Search Grounding<br/>+ Google Search & Maps Links"]
    ADV -->|"Sentence-Chunked Pipeline"| SAR["Sarvam AI bulbul:v3 (priya, pace 1.15)<br/>via Proxy with '...' Loading Dots"]
```

### User Journey

```mermaid
flowchart LR
    A["First Visit:<br/>3-Step Onboarding"] -->|"Saved in IndexedDB"| B["Aurora Voice Hub"]
    B --> C["Speak / Type /<br/>Scan Prescription"]
    C --> D["Confirm Salt<br/>& Strength"]
    D --> E["Brand vs Jan Aushadhi<br/>+ Google/Maps Kendras"]
    E --> F["Set Reminder /<br/>Ask Health Advisor / SOS"]
```

---

## Voice & AI Provider Matrix

| Module / Tab | Primary Provider | Model / Voice | Quota & Latency Optimization |
|---|---|---|---|
| **Find Medicine (Static/Hero)** | Pre-recorded **ElevenLabs** `.mp3` | `en`: Pooja · `hi`/`mr`: Zara | `0` API calls, `0ms` latency (`36` clips in `docs/audio/`), auto-chains `safety.mp3` |
| **Find Medicine (Dynamic)** | Live **ElevenLabs** → **Sarvam** backup | `eleven_v3` (`Alice` / `Sarah`) | In-memory `sessionTtsCache`, stops retries on `402`/`429` |
| **Health Advisor** | **Sarvam AI** (female) | `bulbul:v3` (`speaker: "priya"`, `pace: 1.15`) | Splits reply on full stops (`। . ? !`), plays chunk `0` while prefetching chunk `1` |
| **NLU, OCR, Chat & Search** | **Google AI Studio (Gemini)** | `v1/interactions` (`gemini-3.5-flash-lite`) | `store: false` privacy, deterministic matcher runs first, `google_search` tool for Kendras |

---

## Try These Voice Commands (Judge Demo Cheat-Sheet)

| Category | Say or Type This | What Happens |
|---|---|---|
| **Hero Medicine (Pre-recorded)** | `"Metformin 500"` or tap **Demo Voices** | Plays pre-recorded ElevenLabs clip → auto-plays `safety.mp3` |
| **Narrow-Range Safety** | `"Thyrox 100"` | Shows extra-care warning banner + plays `m103.mp3` → `safety.mp3` |
| **Voice Reminder** | `"Set a reminder for Metformin 500 at 8 pm"` | Extracts medicine & time, saves reminder, opens Reminder List |
| **Quick Alarm Test** | Open **Reminders** → Tap **Test in 5s** → Save | Triggers alarm banner with `alarm_bg.ogg` BGM, `alarm.mp3`, & **10m Snooze** |
| **Emergency SOS** | `"bachao"` or `"SOS"` (or `"chest pain"` in Advisor) | Launches 3s cancelable SOS countdown → 108/112 + WhatsApp GPS + Medical Card |
| **Language Switch** | `"English mein bolo"` / `"Hindi mein bolo"` | Switches UI + speaks `welcome_{lang}.mp3` |

---

## UI Showcase

<table>
  <tr>
    <td align="center"><b>Aurora Home Hub</b></td>
    <td align="center"><b>Voice Orb Listening</b></td>
    <td align="center"><b>Savings &amp; Jan Aushadhi</b></td>
  </tr>
  <tr>
    <td><img src="design_inspirations/v2_aurora/02_aurora_home_hub.png" width="240" alt="Home Hub" /></td>
    <td><img src="design_inspirations/v2_aurora/03_aurora_voice_orb_listening.png" width="240" alt="Voice Orb" /></td>
    <td><img src="design_inspirations/v2_aurora/06_aurora_savings_results.png" width="240" alt="Savings Results" /></td>
  </tr>
</table>

<details>
<summary><b>View More Screens (Language Picker, Confirmation, Safety Warning, OCR, Health Advisor, Light Theme)</b></summary>
<br />
<table>
  <tr>
    <td align="center"><b>Language Picker</b></td>
    <td align="center"><b>Confirmation</b></td>
    <td align="center"><b>Top-3 Disambiguation</b></td>
  </tr>
  <tr>
    <td><img src="design_inspirations/v2_aurora/01_aurora_language_picker.png" width="230" alt="Language Picker" /></td>
    <td><img src="design_inspirations/v2_aurora/04_aurora_confirmation.png" width="230" alt="Confirmation" /></td>
    <td><img src="design_inspirations/v2_aurora/05_aurora_top3_disambiguate.png" width="230" alt="Top 3 Disambiguate" /></td>
  </tr>
  <tr>
    <td align="center"><b>Narrow-Range Warning</b></td>
    <td align="center"><b>Prescription OCR</b></td>
    <td align="center"><b>Health Advisor &amp; Light Mode</b></td>
  </tr>
  <tr>
    <td><img src="design_inspirations/v2_aurora/07_aurora_narrow_range_warning.png" width="230" alt="Safety Warning" /></td>
    <td><img src="design_inspirations/v2_aurora/08_aurora_prescription_scan.png" width="230" alt="Prescription Scan" /></td>
    <td><img src="design_inspirations/v2_aurora/09_aurora_health_advisor_chat.png" width="230" alt="Health Advisor" /></td>
  </tr>
</table>
</details>

---

## Quick Start (Docker & Local)

The app starts in **Offline Safe Mode** with zero API keys required, or automatically injects runtime keys from `.env` (`GEMINI_API_KEY`, `SARVAM_API_KEY`, `ELEVENLABS_API_KEY`) via `docker-entrypoint-env.sh`:

```bash
git clone https://github.com/zyron-astra/DawaVani.git
cd DawaVani
docker compose up -d --build
```

Open **http://localhost:3000** in Chrome or Edge (`localhost` is a secure context for Web Speech API & Geolocation).

---

## Project Structure

```text
DawaVani/
├── Dockerfile                  # nginx:alpine + runtime env injection
├── docker-compose.yml          # Exposes port 3000 with .env passthrough
├── docker-entrypoint-env.sh    # Writes docs/js/env-config.js at startup
├── cloudflare-worker/          # Serverless API proxy (encrypted secrets)
│   ├── wrangler.toml           # Cloudflare Worker config
│   └── src/index.js            # CORS-locked Gemini, Sarvam & ElevenLabs proxy
├── scripts/
│   ├── generate_audio.py       # Batch TTS generator for static clips
│   └── sync_audio_index.py     # Rebuilds docs/audio/index.json manifest
├── design_inspirations/        # Aurora UI concepts & showcase assets
└── docs/                       # Static root (GitHub Pages & Docker)
    ├── index.html              # Material 3 Aurora UI, Popups & Onboarding
    ├── css/styles.css          # Dual Dark/Light theme & M3 spring animations
    ├── data/medicines.json     # 110 Indian medicines + Jan Aushadhi prices
    ├── audio/{hi,en,mr}/       # 36 ElevenLabs .mp3 clips + alarm_bg.ogg
    └── js/
        ├── db.js               # IndexedDB onboarding profile store
        ├── gemini.js           # Gemini v1/interactions (NLU, OCR, Chat, Search)
        ├── elevenlabs.js       # Find Medicine TTS provider
        ├── sarvam.js           # Health Advisor TTS & offline fallback
        ├── speech.js           # Pipelined chunked TTS & SpeechRecognition
        ├── matcher.js          # Indic + Latin phonetic fuzzy matcher
        ├── reminders.js        # Alarms, 10m Snooze, & alarm_bg.ogg BGM
        ├── orders.js           # Pharmacy links + Google Search/Maps Kendras
        └── app.js              # Main state machine, SOS & UI controller
```

---

## Data Sources & Medical Disclaimer

- **Dataset:** 110 Indian medicines cross-referenced with Jan Aushadhi generic pricing snapshots ([janaushadhi.gov.in](https://janaushadhi.gov.in)).
- **Medical & SOS Disclaimer:** DawaVani is an informational hackathon prototype. It never diagnoses conditions or changes prescribed doses — always confirm with a doctor or pharmacist before switching medicines, and use **108 / 112** for real medical emergencies.

---

## Team · ZYRON ASTRA

<div align="center">

| Member | Age | Role | GitHub |
|---|---|---|---|
| **Viraj Dayal** | 16 | Project Manager, Frontend & Database | [@ahamviraj](https://github.com/ahamviraj) |
| **Deepak Verma** | 17 | Backend | [zyron-astra](https://github.com/zyron-astra) |
| **Divyansh Kapil** | 17 | Research & Presentation | [zyron-astra](https://github.com/zyron-astra) |

**Team Organization:** [github.com/zyron-astra](https://github.com/zyron-astra) · **Scaler × Wispr Flow Hackathon**

</div>
