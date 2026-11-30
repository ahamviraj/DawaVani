# DawaVani — Tonight's Build Plan (15:15 – 23:59, 30 Nov)

> *Say the medicine. Hear the cheaper option. Save.*

**Team:** ZYRON ASTRA (Solo builder for code, Docker, GitHub Pages & demo video; teammates on Pitch Deck PDF)
**Theme:** Healthcare Access (Scaler × Wispr Flow Hackathon — Round 2)
**Hard Deadline:** 30 Nov, **23:59 IST** (single final submission; draft auto-submits at deadline)

---

## 1. Locked Architecture & Rules

| Item | Decision |
|---|---|
| **Frontend Stack** | Vanilla HTML/CSS/JS (zero build step, fast debug, 300+ lines of own code) |
| **Responsive & PWA** | Mobile-first (`360px–430px` primary, `100dvh`, `52px+` tap targets, fluid `clamp()` type) + centered `460px` mobile shell on `#EFE7DA` desktop backdrop (`>=768px`) + `manifest.json` PWA |
| **Color System (60-30-10)** | **60%** `#FAF8F2` (warm cream bg) · **30%** `#1F2421` (charcoal text), `#EFE7DA` (warm tan: Original Brand card), `#E6ECE6` (soft sage: Jan Aushadhi Savings card) · **10%** `#1B6B3A` (Forest Green: Mic/Yes/Savings), `#C85A17` (Burnt Orange: `>=18px` bold secondary/demo actions only), `#B91C1C` (Crimson: strict medical/allergy warnings) |
| **Logo, Banner & Fallback** | SVG capsule + soundwave icon in `#1B6B3A` squircle (favicon + PWA); compact `64px–72px` header banner so Mic/languages stay above the fold on `360px` phones; 3 quick-demo chips when mic is unavailable (Firefox/judge VM); GitHub Pages (`main/docs`) enabled for HTTPS mobile testing |
| **Container** | `nginx:alpine` via `docker-compose.yml` (`ports: - "3000:80"`), starts with **zero secret keys** |
| **Web Root** | `docs/` (serves both Docker `http://localhost:3000` and GitHub Pages HTTPS for mobile mic testing) |
| **Env Config** | `.env.example` with placeholder keys only; app runs without `.env` |
| **Dataset** | 110 real medicines (`docs/data/medicines.json`) derived from MIT `indian_medicine_data.csv` + Jan Aushadhi mirror |
| **Languages (5)** | **Hindi (`hi-IN`)** & **Indian English (`en-IN`)** polished; **Bengali (`bn-IN`)**, **Punjabi (`pa-Guru-IN`)**, **Telugu (`te-IN`)** secondary UI + voice |
| **Voice Input (STT)** | Browser `SpeechRecognition` (`webkitSpeechRecognition`) + `"Say in English"` toggle + typing/spell fallback |
| **Voice Output (TTS)** | Browser `speechSynthesis` primary (₹0, zero-key) + `docs/audio/` hook + optional Sarvam AI TTS (`bulbul:v3`) |
| **AI Processing (Google AI Studio)** | Optional `GEMINI_API_KEY` (`gemini-4-hydrogen` / `gemini-3.5-flash-lite` via `v1/interactions`, `store: false`): (1) Multilingual NLU intent & allergy/time extraction, (2) Real Prescription/Strip Photo OCR, (3) Live Health & Medicine Advisor Chat (with Sarvam AI fallback), (4) Voice-friendly result summary. **Deterministic `matcher.js` + `medicines.json` always verifies salt, strength, form & price—AI never invents matches.** |
| **Indic Matching** | Pre-generated Indic script `aliases` (`devanagari`, `bengali`, `gurmukhi`, `telugu`) + JS Devanagari-to-Latin phonetic/transliteration fallback + edit distance |

---

## 2. Repo Structure (`DawaVani/`)

```text
DawaVani/
├─ docker-compose.yml
├─ Dockerfile
├─ .env.example
├─ .gitignore
├─ README.md
├─ PLAN.md
└─ docs/                        # Web root (Docker + GitHub Pages)
   ├─ index.html
   ├─ css/
   │  └─ styles.css
   ├─ js/
   │  ├─ app.js                 # State machine & UI orchestration
   │  ├─ i18n.js                # 5-language UI strings
   │  ├─ speech.js              # SpeechRecognition, waveform, speechSynthesis + audio/ hook
   │  ├─ matcher.js             # Alias, transliteration, phonetic & Levenshtein matching
   │  ├─ reminders.js           # Spoken time parser ("subah 8 baje") & "ho gaya" alarm loop
   │  └─ orders.js              # Mock "Order this" (DEMO) + pharmacy deep links
   ├─ audio/                    # Optional pre-recorded hero MP3s (ElevenLabs / Sarvam)
   └─ data/
      └─ medicines.json         # 110 medicines with Indic aliases
```

---

## 3. Core Flow & Safety Rules

1. **Language Picker:** 5 large native-script buttons; speaks language name on tap; switchable anytime.
2. **Voice Input:** Large mic button + live waveform + recognized text + `"Say in English"` button + typing fallback if mic denied.
3. **Matching & Confirmation:** When a Google AI Studio key is set, `gemini.js` (`gemini-3.5-flash-lite`) cleans messy Hinglish/dialect speech into `{ intent, medicine_query, strength, form, reminder_time, allergy }`; `matcher.js` always deterministically verifies against the 110-record `medicines.json` (Indic aliases + transliteration + fuzzy edit distance). Never auto-continues below 80% confidence (shows top-3 guesses as large buttons). Confirms `"Did you say X?"` via tap or `"haan"` / `"nahi"`.
   - **Prescription / Strip Photo OCR:** Real `<input type="file" accept="image/*" capture="environment">` uses Gemini Vision (`gemini-4-hydrogen`) to read the brand/salt + strength from a prescription or strip photo, then runs deterministic `matcher.js` verification (falls back to mock demo if no key is set).
4. **Live Health Advisor (`💬 Health Advisor`):** Powered by Google AI Studio (`gemini-4-hydrogen`, `store: false`) with optional Sarvam AI (`sarvam-m`) and Offline Safe Mode fallback. Answers wellness, side-effect, and generic-equivalence questions in the user's language, injects active medicine context, and strictly blocks diagnosis/dosing.
4. **Results Card (Displayed & Spoken):**
   - Original reference brand + pack price vs **Jan Aushadhi** generic + **cheaper large-manufacturer brand** (same salt, strength, form, release type).
   - Monthly savings in ₹ (`saving.per_month_estimate` for long-term meds) + price source (`Jan Aushadhi mirror` / `Indian Medicine Dataset`).
   - **Safety Banner:** Always show & speak `"Ask your doctor or pharmacist before switching."` High-visibility red/amber warning for `needs_extra_care: true` (e.g., Levothyroxine, Warfarin, antiepileptics).
   - Deep links to Jan Aushadhi Kendra locator + Apollo, PharmEasy, 1mg, Netmeds.
5. **Actions:**
   - **Remind me:** Spoken time (`"subah 8 baje"`) -> scheduled spoken banner + 10-min repeat until `"ho gaya"`.
   - **Order this:** Clearly labeled **DEMO** confirmation with COD & mock ETA.
6. **Error Handling:** Silence / low confidence (< 0.6) -> 2 retries then offer Spell/Type; background noise indicator; mic denied -> large typing box.

---

## 4. Hero Demo Scenarios (for ≤3-Min YouTube Video)

1. **Happy Path + High Savings (Hindi):** Say a common diabetes/BP medicine (e.g., *Metformin* / *Telmisartan*) -> confirm `"haan"` -> hear Jan Aushadhi price & monthly ₹ savings -> set `"subah 8 baje"` reminder.
2. **Safety-First Narrow-Range Drug (English/Hindi):** Search *Levothyroxine* -> trigger red/amber `needs_extra_care` warning banner & spoken caution.
3. **Error Recovery:** Intentionally mispronounce / partial name -> show top-3 disambiguation buttons -> pick match -> show demo order confirmation.

---

## 5. Schedule (15:15 – 23:59)

| Time | Milestone |
|---|---|
| **15:15 – 16:15** | **Phase 1 — Data & Scaffold:** Enrich `medicines.json` (110 records) with Indic script aliases; scaffold `DawaVani/` with `Dockerfile`, `docker-compose.yml`, `.env.example`, `docs/`. |
| **16:15 – 19:00** | **Phase 2 — Core Voice Flow:** Build `i18n.js`, `speech.js`, `matcher.js`, `app.js`, `styles.css` (language picker, mic + waveform, confirmation, results, safety banners, pharmacy links). |
| **19:00 – 20:30** | **Phase 3 — Actions & Edge Cases:** Build `reminders.js` (`"subah 8 baje"` + `"ho gaya"`), `orders.js` (DEMO order), noise/silence/mic-denied/top-3 error states. |
| **20:30 – 22:00** | **Phase 4 — Docker, Pages & Polish:** Test `docker compose up` on `localhost:3000` + GitHub Pages HTTPS on phone. Optional: ElevenLabs/Sarvam hero audio clips or `MediaRecorder` Family Voice Reminder. **HARD CODE FREEZE AT 22:00.** |
| **22:00 – 23:30** | **Phase 5 — Video & Submit:** Record ≤3-min YouTube demo (unlisted/public), push final commit to public GitHub, collect teammates' Pitch Deck PDF (<10 MB, text-readable), submit before **23:30** (30-min safety buffer). |
