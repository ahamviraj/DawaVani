/* DawaVani — Main State Machine & UI Controller */
(function (global) {
  const state = {
    lang: "hi",
    forceEnglishMic: false,
    theme: "dark",
    userProfile: null,
    medicines: [],
    allergies: [],
    retryCount: 0,
    spellLetters: [],
    currentMatch: null,
    currentCandidates: [],
    selectedMedicine: null,
    micController: null,
    chatHistory: [],
  };

  const $ = (id) => document.getElementById(id);

  // Clean searchOptions boundary (swappable for live backend later)
  function searchOptions(salt, strength, form) {
    return state.medicines.filter((m) => {
      const sOk = m.salt_display.toLowerCase() === salt.toLowerCase();
      const fOk = !form || m.form.toLowerCase() === form.toLowerCase();
      const strOk = !strength || m.ingredients.some((i) => i.strength.toLowerCase() === strength.toLowerCase());
      return sOk && fOk && strOk;
    });
  }

  function t(key, vars = {}) {
    const dict = global.DAWAVANI_I18N[state.lang] || global.DAWAVANI_I18N.en;
    let str = dict[key] || global.DAWAVANI_I18N.en[key] || key;
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, v);
    }
    return str;
  }

  function showScreen(screenId) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    $(screenId).classList.add("active");
    $("tab-medicine").classList.toggle("active", screenId !== "screen-chat");
    $("tab-advisor").classList.toggle("active", screenId === "screen-chat");
    global.DawaSpeech?.stopSpeaking();
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    if ($("theme-icon")) {
      $("theme-icon").innerHTML = global.DawaIcons.svg(theme === "dark" ? "sun" : "moon");
    }
    if ($("txt-theme-label")) {
      $("txt-theme-label").textContent = theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode";
    }
    const logoPath = theme === "dark" ? "assets/logo-dark.svg" : "assets/logo-light.svg";
    $("header-logo").src = logoPath;
    $("app-favicon").href = logoPath;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", theme === "dark" ? "#06100C" : "#1B6B3A");
    try { localStorage.setItem("dawavani_theme", theme); } catch {}
  }

  function applyLanguage(langKey, shouldSpeak = false) {
    if (!global.DAWAVANI_I18N[langKey]) return;
    state.lang = langKey;
    const dict = global.DAWAVANI_I18N[langKey];

    if ($("current-lang-label")) $("current-lang-label").textContent = dict.label;
    $("hdr-tagline").textContent = dict.tagline;
    $("txt-tab-med").textContent = dict.tabMed;
    $("txt-tab-adv").textContent = dict.tabAdv;
    $("t-diabetes").textContent = dict.tDiabetes;
    $("t-chol").textContent = dict.tChol;
    $("t-thyroid").textContent = dict.tThyroid;
    $("listen-prompt").textContent = dict.listenPrompt;
    $("listen-hint").textContent = dict.listenHint;
    $("txt-mic-label").textContent = dict.micSpeak;
    $("txt-say-english").textContent = state.forceEnglishMic ? dict.altMicActive : dict.sayInEnglish;
    $("txt-allergy-btn").textContent = dict.allergyBtn;
    $("lbl-allergy").textContent = dict.allergyLabel;
    $("input-manual").placeholder = dict.manualPlaceholder;
    $("btn-manual-search").textContent = dict.searchBtn;
    $("txt-spell-btn").textContent = dict.spellBtn;
    $("txt-photo-btn").textContent = dict.photoBtn;
    $("lbl-try-examples").textContent = dict.tryExamples;
    $("txt-yes").textContent = dict.yesText;
    $("txt-no").textContent = dict.noText;
    $("lbl-voice-yesno").textContent = dict.voiceYesNo;
    $("lbl-pick-match").textContent = dict.pickMatch;
    $("txt-try-again").textContent = dict.tryAgain;
    $("lbl-ref-brand").textContent = dict.refBrand;
    $("lbl-cheaper-brand").textContent = dict.cheaperBrand;
    $("txt-replay").textContent = dict.replay;
    $("txt-remind-btn").textContent = dict.remindBtn;
    $("txt-order-btn").textContent = dict.orderBtn;
    $("lbl-where-buy").textContent = dict.whereBuy;
    $("txt-check-another").textContent = dict.checkAnother;
    $("txt-confirm-doctor").textContent = dict.confirmDoctor;
    $("txt-extra-care").textContent = dict.extraCare;
    $("action-title").textContent = dict.remindTitle;
    $("lbl-remind-sub").textContent = dict.remindSub;
    $("txt-save-rem").textContent = dict.saveRem;
    $("order-title").textContent = dict.orderTitle;
    $("txt-back-res").textContent = dict.backRes;
    $("txt-new-search").textContent = dict.newSearch;

    document.querySelectorAll(".lang-btn, .settings-lang-btn").forEach((b) => {
      b.classList.toggle("selected", b.dataset.lang === langKey);
    });

    if (shouldSpeak) {
      global.DawaSpeech.speak(`${dict.speakLangName}. ${dict.listenPrompt}`, dict.code, `welcome_${langKey}`);
    }
  }

  function detectVoiceLangSwitch(transcript) {
    const tl = transcript.toLowerCase();
    if (/(hindi|हिन्दी|हिंदी)\s*(mein|me|bolo|please)?/.test(tl) && /(bolo|switch|change|mein|बोला|बोलें)/.test(tl)) return "hi";
    if (/(english|अंग्रेजी|अंग्रेज़ी|इंग्रजी)\s*(mein|me|bolo|please)?/.test(tl) && /(bolo|switch|change|mein|बोला|बोलें)/.test(tl)) return "en";
    if (/(marathi|मराठी|मराठीत)\s*(mein|me|bolo|please)?/.test(tl) && /(bolo|switch|change|mein|बोला|बोलें|bol)/.test(tl)) return "mr";
    return null;
  }

  function parseVoiceReminderFallback(query) {
    const q = (query || "").trim();
    if (!/(remind|reminder|alarm|yaad|याद|अलार्म|बजे)/i.test(q)) return null;

    // Extract time expression (e.g. "at 8 pm", "subah 8 baje", "in 10 seconds", "in 5 min", "21:30", "night")
    let timeStr = "";
    const timeRegexes = [
      /(?:in|after)\s+(\d+\s*(?:sec|second|seconds|min|minute|minutes|सेकंड|मिनट))/i,
      /(?:subah|morning|dopahar|afternoon|shaam|evening|raat|night|सुबह|दोपहर|शाम|रात|सकाळ|रात्री)?\s*\d{1,2}(?::\d{2})?\s*(?:am|pm|baje|बजे)?/i,
      /(subah|morning|dopahar|afternoon|shaam|evening|raat|night|सुबह|दोपहर|शाम|रात|सकाळ|रात्री)/i,
    ];
    for (const rx of timeRegexes) {
      const m = q.match(rx);
      if (m && m[0].trim()) {
        timeStr = m[0].trim();
        break;
      }
    }

    // Strip reminder/time filler words to isolate the medicine name
    let medPart = q;
    if (timeStr) medPart = medPart.replace(timeStr, " ");
    medPart = medPart
      .replace(/\b(please|set|a|an|the|my|me|to|take|have|for|of|at|on|in|after|daily|remind|reminder|alarm|medicine|tablet|pill|dawai|dawa|ki|ka|ko|yaad|dilana|dila|dena|karna|kardo)\b/gi, " ")
      .replace(/[याददिलानाकरनादवाईदवाकीकोअलार्मबजे]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    return {
      intent: "set_reminder",
      medicine_query: medPart,
      reminder_time: timeStr,
    };
  }

  function openReminderScreen(prefillMed = "", prefillTime = "") {
    if ($("reminder-modal")) {
      $("reminder-modal").classList.remove("hidden");
    }
    if ($("input-remind-med")) {
      $("input-remind-med").value = prefillMed || (state.selectedMedicine ? state.selectedMedicine.salt_display : "");
    }
    if (prefillTime) $("input-remind-time").value = prefillTime;
    renderRemindersList();
  }

  function handleVoiceReminderIntent(medQuery, timeQuery) {
    let medName = (medQuery || "").trim();
    if (medName && state.medicines.length) {
      const m = global.DawaMatcher.matchMedicine(medName, state.medicines);
      if (m.best && m.confidence >= 0.65) {
        medName = m.best.record.salt_display;
      }
    }
    if (!medName) {
      medName = state.selectedMedicine ? state.selectedMedicine.salt_display : "Medicine";
    }

    const timeRaw = (timeQuery || "").trim();
    if (timeRaw) {
      const rem = global.DawaReminders.addReminder(
        medName,
        timeRaw,
        global.DAWAVANI_I18N[state.lang].code,
        (item) => {
          $("alarm-text").textContent = `Time for ${item.medicineName} (${item.timeDisplay})!`;
          $("active-alarm-banner").classList.remove("hidden");
        }
      );
      if (rem) {
        openReminderScreen(medName, rem.timeDisplay);
        global.DawaSpeech.speak(
          `Reminder set for ${medName} at ${rem.timeDisplay}`,
          global.DAWAVANI_I18N[state.lang].code,
          null,
          "medicine"
        );
        return;
      }
    }

    // Time missing or unparsed — open panel pre-filled so user can tap/speak time
    openReminderScreen(medName, timeRaw);
    $("input-remind-time").focus();
  }

  const SOS_STORAGE = "dawavani_sos_profile_v1";
  let sosTimerId = null;

  function loadSosProfile() {
    try {
      return JSON.parse(localStorage.getItem(SOS_STORAGE) || "{}") || {};
    } catch {
      return {};
    }
  }

  function saveSosProfile(profile) {
    try {
      localStorage.setItem(SOS_STORAGE, JSON.stringify(profile));
    } catch {}
  }

  function isSosTrigger(query) {
    return /\b(sos|bachao|emergency|call ambulance)\b|बचाओ|आपातकाल|एम्बुलेंस|मदद करो/i.test((query || "").trim());
  }

  function isRedFlagSymptom(text) {
    return /(chest pain|breathing|breathless|unconscious|bleeding|seizure|heart attack|stroke|fainting|सांस|सीने में दर्द|बेहोश|खून)/i.test(text || "");
  }

  function closeSosModal() {
    if (sosTimerId) {
      clearInterval(sosTimerId);
      sosTimerId = null;
    }
    $("sos-modal").classList.add("hidden");
    global.DawaSpeech?.stopSpeaking();
  }

  function activateSos() {
    if (sosTimerId) {
      clearInterval(sosTimerId);
      sosTimerId = null;
    }
    $("sos-countdown-wrap").classList.add("hidden");
    $("sos-active-wrap").classList.remove("hidden");

    const profile = loadSosProfile();
    const allergiesText = state.allergies.length ? state.allergies.join(", ") : "None recorded";
    const recentMed = state.selectedMedicine ? state.selectedMedicine.salt_display : "None selected";
    const blood = profile.blood || "Not set";
    $("sos-medical-summary").innerHTML =
      `<strong>Emergency Medical Card</strong><br>` +
      `Blood Group: <strong>${blood}</strong> · Allergies: <strong>${allergiesText}</strong><br>` +
      `Current/Recent Medicine: <strong>${recentMed}</strong>`;

    const famWrap = $("sos-family-actions");
    if (profile.phone) {
      famWrap.classList.remove("hidden");
      const cleanPhone = profile.phone.replace(/[^\d+]/g, "");
      $("btn-call-family").href = `tel:${cleanPhone}`;
      $("btn-call-family").textContent = `Call ${profile.name || "Family"} (${profile.phone})`;

      const waDigits = cleanPhone.replace(/^\+/, "");
      const buildWaText = (locUrl) => {
        const parts = [
          `EMERGENCY SOS from DawaVani!`,
          profile.blood ? `Blood Group: ${profile.blood}` : "",
          state.allergies.length ? `Allergies: ${state.allergies.join(", ")}` : "",
          state.selectedMedicine ? `Medicine: ${state.selectedMedicine.salt_display}` : "",
          locUrl ? `Location: ${locUrl}` : "",
        ].filter(Boolean);
        return `https://wa.me/${waDigits}?text=${encodeURIComponent(parts.join("\n"))}`;
      };
      $("btn-wa-family").href = buildWaText("");
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const loc = `https://maps.google.com/?q=${pos.coords.latitude},${pos.coords.longitude}`;
            $("btn-wa-family").href = buildWaText(loc);
          },
          () => {},
          { timeout: 4000 }
        );
      }
    } else {
      famWrap.classList.add("hidden");
    }

    const sosVoice = state.lang === "hi"
      ? "आपातकालीन एस ओ एस चालू है। एम्बुलेंस के लिए 108 या 112 दबाएं।"
      : state.lang === "mr"
      ? "आणीबाणी एस ओ एस सुरू आहे. रुग्णवाहिकेसाठी 108 किंवा 112 दाबा."
      : "Emergency SOS active. Tap 108 or 112 to call an ambulance.";
    global.DawaSpeech.speak(sosVoice, global.DAWAVANI_I18N[state.lang].code, null, "medicine");
  }

  function openSosModal(skipCountdown = false) {
    if (sosTimerId) {
      clearInterval(sosTimerId);
      sosTimerId = null;
    }
    $("sos-modal").classList.remove("hidden");
    if (skipCountdown) {
      activateSos();
      return;
    }
    $("sos-countdown-wrap").classList.remove("hidden");
    $("sos-active-wrap").classList.add("hidden");
    let left = 3;
    $("sos-countdown-num").textContent = String(left);
    $("sos-countdown-msg").textContent = `Activating emergency help in ${left} seconds...`;
    sosTimerId = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        activateSos();
      } else {
        $("sos-countdown-num").textContent = String(left);
        $("sos-countdown-msg").textContent = `Activating emergency help in ${left} seconds...`;
      }
    }, 1000);
  }

  async function handleMedicineQuery(query) {
    if (!query || !query.trim()) return;
    if (isSosTrigger(query)) {
      openSosModal(false);
      return;
    }
    const switchLang = detectVoiceLangSwitch(query);
    if (switchLang) {
      applyLanguage(switchLang, true);
      return;
    }

    $("transcript-box").classList.remove("hidden");
    $("transcript-text").textContent = query;
    $("voice-status").classList.add("hidden");

    // Deterministic voice reminder check first (works even offline / without Gemini)
    const fallbackRem = parseVoiceReminderFallback(query);

    // Quota guardrail: run deterministic matcher.js FIRST (0ms, 0 API calls)
    let res = global.DawaMatcher.matchMedicine(query, state.medicines);
    const looksConversational = /(\?|allergy|remind|reminder|alarm|yaad|baje|kaise|kyu|kya|what|why|how|when|fever|pain|bukhar|dard|ऐलर्जी|याद|अलार्म|बजे|क्यों|क्या|कैसे)/i.test(query);

    if ((res.confidence < 0.88 || looksConversational) && global.DawaGemini && global.DawaGemini.getApiKey()) {
      $("voice-status").textContent = "Google AI Studio understanding speech...";
      $("voice-status").classList.remove("hidden");
      const nlu = await global.DawaGemini.extractMedicineIntent(query, state.lang);
      $("voice-status").classList.add("hidden");

      if (nlu) {
        if (nlu.intent === "health_question") {
          $("tab-advisor").click();
          sendHealthMessage(query);
          return;
        }
        if (nlu.intent === "add_allergy" && nlu.allergy) {
          const al = nlu.allergy.trim().toLowerCase();
          if (al && !state.allergies.includes(al)) {
            state.allergies.push(al);
            renderAllergies();
          }
          $("allergy-drawer").classList.remove("hidden");
          global.DawaSpeech.speak(`Added allergy ${al}`, global.DAWAVANI_I18N[state.lang].code);
          return;
        }
        if (nlu.intent === "set_reminder") {
          handleVoiceReminderIntent(nlu.medicine_query || fallbackRem?.medicine_query, nlu.reminder_time || fallbackRem?.reminder_time);
          return;
        }
        if (nlu.medicine_query) {
          res = global.DawaMatcher.matchMedicine(nlu.medicine_query, state.medicines);
        }
      }
    }

    if (fallbackRem) {
      handleVoiceReminderIntent(fallbackRem.medicine_query, fallbackRem.reminder_time);
      return;
    }

    if (res.status === "not_found") {
      $("voice-status").textContent = t("notFoundMsg");
      $("voice-status").classList.remove("hidden");
      global.DawaSpeech.speak(t("notFoundMsg"), global.DAWAVANI_I18N[state.lang].code, "not_found");
      return;
    }

    state.currentMatch = res.best;
    state.currentCandidates = res.candidates;
    openConfirmScreen(res);
  }

  function openConfirmScreen(res) {
    showScreen("screen-confirm");
    const rec = res.best.record;
    const label = res.best.matchedLabel || rec.salt_display;
    const strText = rec.ingredients.map((i) => `${i.name} ${i.strength}`).join(" + ");

    if (res.status === "disambiguate") {
      $("confirm-single-card").classList.add("hidden");
      $("disambiguate-wrap").classList.remove("hidden");
      renderTop3(res.candidates);
      global.DawaSpeech.speak(t("pickMatch"), global.DAWAVANI_I18N[state.lang].code);
    } else {
      $("confirm-single-card").classList.remove("hidden");
      $("disambiguate-wrap").classList.add("hidden");
      const q = t("confirmQuestion", { name: label });
      $("confirm-question").textContent = q;
      $("confirm-salt-sub").textContent = `${strText} · ${rec.form} (${rec.release_type.replace("_", " ")})`;
      global.DawaSpeech.speak(q, global.DAWAVANI_I18N[state.lang].code);
    }
  }

  function renderTop3(candidates) {
    const list = $("top3-list");
    list.innerHTML = "";
    candidates.forEach((c) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "candidate-btn";
      const strText = c.record.ingredients.map((i) => `${i.name} ${i.strength}`).join(" + ");
      btn.innerHTML = `<strong>${c.matchedLabel}</strong><span class="sub-text">${strText} · ${c.record.form}</span>`;
      btn.onclick = () => showResults(c.record);
      list.appendChild(btn);
    });
  }

  function showResults(med) {
    state.selectedMedicine = med;
    showScreen("screen-results");

    const strText = med.ingredients.map((i) => `${i.name} ${i.strength}`).join(" + ");
    $("res-category").textContent = med.category;
    $("res-salt-title").textContent = strText;
    $("res-form-sub").textContent = `${med.form} · ${med.release_type.replace("_", " ")}`;

    const ref = med.reference_brand;
    $("res-ref-name").textContent = `${ref.name} (${ref.pack_units} ${med.form}s)`;
    $("res-ref-price").textContent = `₹${ref.price_pack} (₹${ref.price_per_unit.toFixed(2)}/u)`;
    $("res-brand-source").textContent = `Source: ${med.sources.brand_prices}`;

    const ja = med.jan_aushadhi;
    const samePackJaPrice = (ja.price_per_unit * ref.pack_units).toFixed(0);
    $("res-ja-name").textContent = `${ja.generic_name} (${ja.pack_units}'s)`;
    $("res-ja-price").textContent = `₹${ja.price_pack} (₹${ja.price_per_unit.toFixed(2)}/u)`;

    const pct = med.saving.percent_vs_jan_aushadhi;
    const monthEst = med.saving.per_month_estimate;
    $("res-savings-pill").textContent = monthEst
      ? `Save ${pct}% · ~₹${Math.round(monthEst)}/month`
      : `Save ${pct}% · ₹${med.saving.per_reference_pack}/pack`;
    $("res-ja-source").textContent = `Code #${ja.drug_code} · ${med.sources.jan_aushadhi}`;

    if (med.cheaper_brand) {
      $("cheaper-brand-card").classList.remove("hidden");
      $("res-cb-name").textContent = `${med.cheaper_brand.name} (${med.cheaper_brand.manufacturer})`;
      $("res-cb-price").textContent = `₹${med.cheaper_brand.price_pack}`;
    } else {
      $("cheaper-brand-card").classList.add("hidden");
    }

    // Allergy check (always warn first if matched!)
    const allergyHit = med.ingredients.find((ing) =>
      state.allergies.some((a) => ing.name.toLowerCase().includes(a) || a.includes(ing.name.toLowerCase()))
    );
    if (allergyHit) {
      $("allergy-alert-box").textContent = t("allergyAlert", { salt: allergyHit.name });
      $("allergy-alert-box").classList.remove("hidden");
    } else {
      $("allergy-alert-box").classList.add("hidden");
    }

    // Narrow-therapeutic-index safety banner
    $("extra-care-box").classList.toggle("hidden", !med.needs_extra_care);

    // Pharmacy deep links
    const linksWrap = $("pharmacy-links");
    linksWrap.innerHTML = "";
    global.DawaOrders.buildPharmacyLinks(med).forEach((lnk) => {
      const a = document.createElement("a");
      a.className = "pharm-link";
      a.href = lnk.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = lnk.label;
      linksWrap.appendChild(a);
    });

    // Google Search Availability & Nearby Jan Aushadhi Kendras (using onboarded City + State)
    const city = state.userProfile?.city || "";
    const stateName = state.userProfile?.state || "";
    const locLabel = [city, stateName].filter(Boolean).join(", ") || "India (set city in Settings)";
    if ($("kendra-location-badge")) $("kendra-location-badge").textContent = locLabel;

    const gLinksWrap = $("kendra-google-links");
    if (gLinksWrap && global.DawaOrders.buildGoogleSearchLinks) {
      gLinksWrap.innerHTML = "";
      global.DawaOrders.buildGoogleSearchLinks(med, city, stateName).forEach((lnk) => {
        const a = document.createElement("a");
        a.className = "pharm-link";
        a.href = lnk.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = lnk.label;
        gLinksWrap.appendChild(a);
      });
    }

    if ($("kendra-live-results")) {
      $("kendra-live-results").classList.add("hidden");
      $("kendra-live-results").textContent = "";
    }
    if ($("btn-search-kendra-live")) {
      $("btn-search-kendra-live").onclick = async () => {
        const box = $("kendra-live-results");
        if (!box) return;
        box.classList.remove("hidden");
        box.textContent = "Searching Google for online availability & nearby Jan Aushadhi Kendras...";
        const summary = global.DawaGemini?.searchAvailabilityAndKendras
          ? await global.DawaGemini.searchAvailabilityAndKendras(med, city, stateName, state.lang)
          : null;
        if (summary) {
          box.textContent = summary;
        } else {
          box.textContent = `Use the Google Search & Google Maps buttons above to view live availability and Jan Aushadhi Kendras near ${locLabel}.`;
        }
      };
    }

    speakResult(med, samePackJaPrice, allergyHit);
  }

  async function speakResult(med, samePackJaPrice, allergyHit) {
    const code = global.DAWAVANI_I18N[state.lang].code;
    const shortLang = state.lang;
    const monthSave = med.saving.per_month_estimate ? Math.round(med.saving.per_month_estimate) : null;
    let speech = null;

    const hasClip = global.DawaSpeech.hasPreRecordedClip && global.DawaSpeech.hasPreRecordedClip(code, med.id);
    if (!hasClip && !allergyHit && global.DawaGemini && global.DawaGemini.getApiKey()) {
      speech = await global.DawaGemini.explainResultNatural(med, samePackJaPrice, state.lang);
    }

    if (!speech) {
      speech = monthSave
        ? t("resultSpeech", {
            salt: med.salt_display,
            refPrice: Math.round(med.reference_brand.price_pack),
            jaPrice: samePackJaPrice,
            monthSave,
          })
        : t("resultSpeechShort", {
            salt: med.salt_display,
            refPrice: Math.round(med.reference_brand.price_pack),
            jaPrice: samePackJaPrice,
          });
    }

    if (allergyHit) {
      speech = `${t("allergyAlert", { salt: allergyHit.name })} ${speech}`;
    } else if (med.needs_extra_care) {
      speech = `${t("extraCare")} ${speech}`;
    }

    // Play allergy alert first if matched, otherwise play medicine result -> safety.mp3
    const playSafety = () => global.DawaSpeech.playClip(shortLang, "safety");
    if (allergyHit && hasClip) {
      await global.DawaSpeech.speak(t("allergyAlert", { salt: allergyHit.name }), code, null, "medicine", () => {
        global.DawaSpeech.speak(speech, code, med.id, "medicine", playSafety);
      });
    } else {
      await global.DawaSpeech.speak(speech, code, allergyHit ? null : med.id, "medicine", playSafety);
    }
  }

  function getActiveMicLangCode() {
    if (state.forceEnglishMic) {
      return state.lang === "en" ? "hi-IN" : "en-IN";
    }
    return global.DAWAVANI_I18N[state.lang].code;
  }

  function startMicFlow() {
    // If already listening, tapping Mic acts as fluent "Done speaking" trigger
    if (state.micController && global.DawaSpeech.isListening()) {
      state.micController.stop();
      return;
    }

    const langCode = getActiveMicLangCode();
    const micBtn = $("btn-mic");
    const waveWrap = $("waveform-wrap");
    const noiseWarn = $("noise-warning");

    state.micController = global.DawaSpeech.listen(langCode, {
      onStart: () => {
        micBtn.classList.add("listening");
        $("txt-mic-label").textContent = "Tap to Stop";
        waveWrap.classList.remove("hidden");
        noiseWarn.classList.add("hidden");
        $("voice-status").classList.add("hidden");
      },
      onInterim: (txt) => {
        $("transcript-box").classList.remove("hidden");
        $("transcript-text").textContent = txt;
      },
      onLowConfidence: () => {
        state.retryCount += 1;
        if (state.retryCount >= 2) {
          $("spell-drawer").classList.remove("hidden");
          $("voice-status").textContent = t("notFoundMsg");
        } else {
          $("voice-status").textContent = t("retryAudio");
        }
        $("voice-status").classList.remove("hidden");
        global.DawaSpeech.speak(t("retryAudio"), global.DAWAVANI_I18N[state.lang].code, "retry", "medicine");
      },
      onResult: (transcript) => {
        state.retryCount = 0;
        handleMedicineQuery(transcript);
      },
      onError: (errType) => {
        if (errType === "denied" || errType === "unsupported") {
          $("voice-status").textContent = t("micDenied");
          $("voice-status").classList.remove("hidden");
          $("input-manual").focus();
          global.DawaSpeech.playClip(state.lang, "error");
        } else if (errType === "silence") {
          state.retryCount += 1;
          $("voice-status").textContent = t("retryAudio");
          $("voice-status").classList.remove("hidden");
          global.DawaSpeech.speak(t("retryAudio"), global.DAWAVANI_I18N[state.lang].code, "retry", "medicine");
        } else {
          global.DawaSpeech.playClip(state.lang, "error");
        }
      },
      onEnd: () => {
        state.micController = null;
        micBtn.classList.remove("listening");
        $("txt-mic-label").textContent = t("micSpeak");
        waveWrap.classList.add("hidden");
      },
    });
  }

  function updateChatBadge() {
    const hasGemini = Boolean(global.DawaGemini && global.DawaGemini.getApiKey());
    const hasSarvam = Boolean(global.DawaSarvam && global.DawaSarvam.getApiKey());
    const hasEleven = Boolean(global.DawaElevenLabs && global.DawaElevenLabs.getApiKey());
    if (hasGemini) {
      $("chat-mode-badge").innerHTML = `${global.DawaIcons.svg("sparkles")} Google AI Studio (Gemini) Connected`;
    } else if (hasSarvam) {
      $("chat-mode-badge").innerHTML = `${global.DawaIcons.svg("check")} Sarvam AI Live Connected`;
    } else {
      $("chat-mode-badge").textContent = "Offline Safe Mode (add AI key in Settings for live AI)";
    }
    const parts = [];
    if (hasGemini) parts.push("Gemini key saved");
    if (hasSarvam) parts.push("Sarvam key saved");
    if (hasEleven) parts.push("ElevenLabs key saved");
    $("key-status-msg").textContent = parts.length ? parts.join(" · ") : "No keys set (offline safe mode active).";
  }

  function appendChatBubble(role, text, speakNow = false, showSosCta = false) {
    const box = $("chat-messages");
    const div = document.createElement("div");
    div.className = `chat-bubble ${role === "user" ? "user" : "bot"}`;
    const p = document.createElement("span");
    p.textContent = text;
    div.appendChild(p);

    let speakBtnRef = null;
    const setSpeakBtnState = (mode) => {
      if (!speakBtnRef) return;
      if (mode === "loading") {
        speakBtnRef.innerHTML = `<span class="tts-loading">${global.DawaIcons.svg("speaker")} <span class="tts-dots"><span>.</span><span>.</span><span>.</span></span></span>`;
      } else if (mode === "playing") {
        speakBtnRef.innerHTML = `${global.DawaIcons.svg("speaker")} Speaking`;
      } else {
        speakBtnRef.innerHTML = `${global.DawaIcons.svg("speaker")} सुनें`;
      }
    };

    if (role !== "user") {
      const spk = document.createElement("button");
      spk.type = "button";
      spk.className = "chat-speak-btn";
      speakBtnRef = spk;
      setSpeakBtnState("idle");
      // Health Advisor always uses chunked fast Sarvam TTS
      spk.onclick = () =>
        global.DawaSpeech.speak(
          text,
          global.DAWAVANI_I18N[state.lang].code,
          null,
          "advisor",
          () => setSpeakBtnState("idle"),
          {
            onLoadingStart: () => setSpeakBtnState("loading"),
            onPlaybackStart: () => setSpeakBtnState("playing"),
          }
        );
      div.appendChild(spk);

      if (showSosCta) {
        const sosBox = document.createElement("div");
        sosBox.className = "sos-inline-card";
        sosBox.innerHTML = `<span><strong>Emergency?</strong> Call 108 / 112</span>`;
        const sosBtn = document.createElement("button");
        sosBtn.type = "button";
        sosBtn.className = "sos-pill";
        sosBtn.textContent = "OPEN SOS";
        sosBtn.onclick = () => openSosModal(true);
        sosBox.appendChild(sosBtn);
        div.appendChild(sosBox);
      }
    }

    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
    if (speakNow && role !== "user") {
      // Health Advisor tab → chunked fast Sarvam live TTS
      global.DawaSpeech.speak(
        text,
        global.DAWAVANI_I18N[state.lang].code,
        null,
        "advisor",
        () => setSpeakBtnState("idle"),
        {
          onLoadingStart: () => setSpeakBtnState("loading"),
          onPlaybackStart: () => setSpeakBtnState("playing"),
        }
      );
    }
  }

  async function sendHealthMessage(rawText) {
    const text = (rawText || "").trim();
    if (!text) return;
    $("input-chat").value = "";
    appendChatBubble("user", text, false);

    const typingDiv = document.createElement("div");
    typingDiv.className = "chat-bubble bot";
    typingDiv.textContent = "Thinking...";
    $("chat-messages").appendChild(typingDiv);
    $("chat-messages").scrollTop = $("chat-messages").scrollHeight;

    let replyText = "";
    if (global.DawaGemini && global.DawaGemini.getApiKey()) {
      try {
        replyText = await global.DawaGemini.chatHealthAdvisor(state.chatHistory, text, state.lang, state.selectedMedicine, state.userProfile);
      } catch (err) {
        replyText = "";
        global.DawaSpeech.playClip(state.lang, "error");
      }
    }
    if (!replyText) {
      const res = await global.DawaSarvam.chat(
        state.chatHistory,
        text,
        state.lang,
        state.selectedMedicine,
        state.medicines
      );
      replyText = res.reply;
    }
    typingDiv.remove();

    state.chatHistory.push({ role: "user", content: text }, { role: "assistant", content: replyText });
    const redFlag = isRedFlagSymptom(text) || /108|112|emergency|तुरंत.*अस्पताल/i.test(replyText);
    appendChatBubble("assistant", replyText, true, redFlag);
  }

  function renderAllergies() {
    const wrap = $("allergy-chips");
    wrap.innerHTML = "";
    state.allergies.forEach((a, idx) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "demo-chip";
      chip.innerHTML = `${a} ${global.DawaIcons.svg("close")}`;
      chip.onclick = () => {
        state.allergies.splice(idx, 1);
        renderAllergies();
      };
      wrap.appendChild(chip);
    });
  }

  function renderRemindersList() {
    const list = global.DawaReminders.loadReminders();
    const wrap = $("saved-reminders-list");
    wrap.innerHTML = "";
    if (!list.length) {
      const empty = document.createElement("p");
      empty.className = "sub-text";
      empty.textContent = "No reminders saved yet. Speak or add one above.";
      wrap.appendChild(empty);
      return;
    }
    [...list].reverse().forEach((r) => {
      const div = document.createElement("div");
      div.className = "reminder-item";
      const left = document.createElement("span");
      left.innerHTML = `${global.DawaIcons.svg("pill")} ${r.medicineName}`;
      const right = document.createElement("span");
      right.className = "reminder-item-right";
      right.innerHTML = `${global.DawaIcons.svg("clock")} ${r.timeDisplay}`;
      const del = document.createElement("button");
      del.type = "button";
      del.className = "rem-del-btn";
      del.setAttribute("aria-label", `Delete ${r.medicineName}`);
      del.innerHTML = global.DawaIcons.svg("close");
      del.onclick = () => {
        global.DawaReminders.deleteReminder(r.id);
        renderRemindersList();
      };
      right.appendChild(del);
      div.appendChild(left);
      div.appendChild(right);
      wrap.appendChild(div);
    });
  }

  function wireEvents() {
    // Offline indicator
    const syncOnline = () => $("offline-banner").classList.toggle("hidden", navigator.onLine);
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", () => {
      syncOnline();
      global.DawaSpeech.playClip(state.lang, "offline");
    });
    syncOnline();

    // Theme toggle
    try {
      const savedTheme = localStorage.getItem("dawavani_theme");
      if (savedTheme === "dark" || savedTheme === "light") applyTheme(savedTheme);
    } catch {}
    $("btn-theme").onclick = () => applyTheme(state.theme === "dark" ? "light" : "dark");

    // Header navigation
    if ($("btn-open-lang")) $("btn-open-lang").onclick = () => showScreen("screen-lang");
    if ($("btn-open-reminders")) $("btn-open-reminders").onclick = () => openReminderScreen();
    if ($("btn-open-sos")) $("btn-open-sos").onclick = () => openSosModal(false);
    if ($("btn-close-sos")) $("btn-close-sos").onclick = closeSosModal;
    if ($("btn-cancel-sos")) $("btn-cancel-sos").onclick = closeSosModal;
    $("btn-home-logo").onclick = () => showScreen("screen-listen");

    // Language picker (onboarding screen + Settings drawer)
    document.querySelectorAll(".lang-btn").forEach((btn) => {
      btn.onclick = () => {
        state.forceEnglishMic = false;
        $("btn-say-english").classList.remove("active");
        showScreen("screen-listen");
        applyLanguage(btn.dataset.lang, true);
      };
    });
    document.querySelectorAll(".settings-lang-btn").forEach((btn) => {
      btn.onclick = () => {
        state.forceEnglishMic = false;
        $("btn-say-english").classList.remove("active");
        applyLanguage(btn.dataset.lang, true);
        $("settings-drawer").classList.add("hidden");
      };
    });

    // Listen screen controls
    $("btn-say-english").onclick = () => {
      state.forceEnglishMic = !state.forceEnglishMic;
      $("btn-say-english").classList.toggle("active", state.forceEnglishMic);
      applyLanguage(state.lang, false);
    };
    $("btn-allergy-toggle").onclick = () => $("allergy-drawer").classList.toggle("hidden");
    $("btn-save-allergy").onclick = () => {
      const val = $("input-allergy").value.trim().toLowerCase();
      if (val && !state.allergies.includes(val)) {
        state.allergies.push(val);
        $("input-allergy").value = "";
        renderAllergies();
      }
    };

    $("btn-mic").onclick = startMicFlow;
    $("btn-dock-mic").onclick = startMicFlow;
    $("btn-dock-type").onclick = () => {
      $("type-spell-drawer").classList.toggle("hidden");
      if (!$("type-spell-drawer").classList.contains("hidden")) $("input-manual").focus();
    };
    $("btn-dock-cancel").onclick = () => {
      if (state.micController && global.DawaSpeech.isListening()) {
        state.micController.stop();
      }
      global.DawaSpeech.stopSpeaking();
      $("transcript-box").classList.add("hidden");
      $("voice-status").classList.add("hidden");
      $("input-manual").value = "";
    };
    $("btn-manual-search").onclick = () => handleMedicineQuery($("input-manual").value);
    $("input-manual").addEventListener("keydown", (e) => {
      if (e.key === "Enter") handleMedicineQuery($("input-manual").value);
    });
    document.querySelectorAll(".demo-chip[data-query]").forEach((btn) => {
      btn.onclick = () => handleMedicineQuery(btn.dataset.query);
    });

    // Demo voice buttons for hero medicines (pre-recorded ElevenLabs clips)
    const DEMO_MEDS = [
      { id: "m007", label: "Metformin 500" },
      { id: "m035", label: "Atorvastatin 10" },
      { id: "m015", label: "Telmisartan 40" },
      { id: "m075", label: "Amoxicillin+Clav" },
      { id: "m103", label: "Levothyroxine 100" },
    ];

    function renderDemoVoiceBar() {
      const wrap = $("demo-voice-bar");
      if (!wrap) return;
      wrap.innerHTML = "";
      DEMO_MEDS.forEach(({ id, label }) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "demo-chip demo-voice-chip";
        btn.dataset.medId = id;
        btn.innerHTML = `${global.DawaIcons.svg("speaker")} ${label}`;
        btn.title = `Play pre-recorded demo for ${label}`;
        btn.onclick = () => {
          // Find medicine and show result + play clip
          const med = state.medicines.find((m) => m.id === id);
          if (med) {
            showResults(med);
          } else {
            // Fallback: just play the audio clip in the current language
            const shortLang = state.lang;
            global.DawaSpeech.playClip(shortLang, id);
          }
        };
        wrap.appendChild(btn);
      });
    }

    renderDemoVoiceBar();
    // Re-render after medicines load (in case called before init)
    document.addEventListener("dawavani:medicines_loaded", renderDemoVoiceBar, { once: true });

    // Spell-it mode
    $("btn-open-spell").onclick = () => $("spell-drawer").classList.toggle("hidden");
    $("btn-spell-mic").onclick = () => {
      global.DawaSpeech.listen("en-IN", {
        onResult: (txt) => {
          const letters = txt.replace(/[^a-zA-Z]/g, "").toUpperCase().split("");
          state.spellLetters.push(...letters);
          $("spell-chips").innerHTML = state.spellLetters.map((l) => `<span class="demo-chip">${l}</span>`).join("");
        },
      });
    };
    $("btn-spell-back").onclick = () => {
      state.spellLetters.pop();
      $("spell-chips").innerHTML = state.spellLetters.map((l) => `<span class="demo-chip">${l}</span>`).join("");
    };
    $("btn-spell-go").onclick = () => {
      if (state.spellLetters.length) handleMedicineQuery(state.spellLetters.join(""));
    };

    // Prescription / Medicine strip photo OCR (Real Gemini Vision if key set, else safe mock demo)
    $("btn-photo-mock").onclick = () => {
      if (global.DawaGemini && global.DawaGemini.getApiKey()) {
        $("input-photo-file").click();
      } else {
        $("transcript-box").classList.remove("hidden");
        $("transcript-text").textContent = "Demo Prescription OCR (add Gemini key in Settings for live photo scan): Metformin 500";
        handleMedicineQuery("Metformin 500");
      }
    };
    $("input-photo-file").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result || "");
        const b64 = dataUrl.split(",")[1] || "";
        $("voice-status").textContent = "Reading prescription with Google AI Studio...";
        $("voice-status").classList.remove("hidden");
        try {
          const ocr = await global.DawaGemini.ocrPrescriptionImage(b64, file.type || "image/jpeg");
          $("voice-status").classList.add("hidden");
          $("transcript-box").classList.remove("hidden");
          $("transcript-text").textContent = `Gemini OCR: ${ocr.primary_query}`;
          handleMedicineQuery(ocr.primary_query);
        } catch (err) {
          $("voice-status").textContent = `Could not read photo (${err.message}). Try typing or speaking.`;
          global.DawaSpeech.playClip(state.lang, "error");
        }
      };
      reader.readAsDataURL(file);
      e.target.value = "";
    });

    // Confirm screen
    $("btn-confirm-yes").onclick = () => {
      if (state.currentMatch) showResults(state.currentMatch.record);
    };
    $("btn-confirm-no").onclick = () => {
      $("confirm-single-card").classList.add("hidden");
      $("disambiguate-wrap").classList.remove("hidden");
      renderTop3(state.currentCandidates);
    };
    $("btn-replay-confirm").onclick = () => {
      if (state.currentMatch) {
        const q = t("confirmQuestion", { name: state.currentMatch.matchedLabel });
        global.DawaSpeech.speak(q, global.DAWAVANI_I18N[state.lang].code);
      }
    };
    $("btn-retry-mic").onclick = () => showScreen("screen-listen");

    // Results screen
    $("btn-replay-result").onclick = () => {
      if (state.selectedMedicine) showResults(state.selectedMedicine);
    };
    $("btn-check-another").onclick = () => showScreen("screen-listen");
    $("btn-go-remind").onclick = () => openReminderScreen();
    $("btn-go-order").onclick = () => {
      if (!state.selectedMedicine) return;
      const ord = global.DawaOrders.placeOrder(state.selectedMedicine);
      showScreen("screen-action");
      $("panel-order").classList.remove("hidden");
      $("order-summary").textContent = `${ord.orderId} · ${ord.medicineName} (${ord.packUnits}'s) — ₹${ord.pricePack}`;
    };

    // Reminder panel
    document.querySelectorAll(".remind-preset").forEach((btn) => {
      btn.onclick = () => { $("input-remind-time").value = btn.dataset.time; };
    });
    $("btn-remind-mic").onclick = () => {
      global.DawaSpeech.listen(global.DAWAVANI_I18N[state.lang].code, {
        onResult: (txt) => { $("input-remind-time").value = txt; },
      });
    };
    $("btn-rec-family").onclick = () => {
      global.DawaReminders.toggleFamilyRecording((msg) => {
        $("family-rec-status").textContent = msg;
      });
    };
    $("btn-save-reminder").onclick = () => {
      const timeRaw = $("input-remind-time").value.trim() || "08:00";
      const medInput = $("input-remind-med") ? $("input-remind-med").value.trim() : "";
      const medName = medInput || (state.selectedMedicine ? state.selectedMedicine.salt_display : "Medicine");
      const rem = global.DawaReminders.addReminder(
        medName,
        timeRaw,
        global.DAWAVANI_I18N[state.lang].code,
        (item) => {
          $("alarm-text").textContent = `Time for ${item.medicineName} (${item.timeDisplay})!`;
          $("active-alarm-banner").classList.remove("hidden");
        }
      );
      if (rem) {
        renderRemindersList();
        global.DawaSpeech.speak(`Reminder set for ${medName} at ${rem.timeDisplay}`, global.DAWAVANI_I18N[state.lang].code);
      }
    };
    $("btn-alarm-snooze").onclick = () => {
      global.DawaReminders.snoozeAlarm(10);
      $("active-alarm-banner").classList.add("hidden");
    };
    $("btn-alarm-done").onclick = () => {
      global.DawaReminders.acknowledgeAlarm();
      $("active-alarm-banner").classList.add("hidden");
    };

    $("btn-back-results").onclick = () => showScreen("screen-results");
    $("btn-new-search").onclick = () => showScreen("screen-listen");

    // Mode tabs & Settings drawer
    $("tab-medicine").onclick = () => showScreen("screen-listen");
    $("tab-advisor").onclick = () => {
      updateChatBadge();
      showScreen("screen-chat");
      if ($("chat-messages").children.length === 0) {
        const greet = state.lang === "hi"
          ? "नमस्ते! मैं आपका DawaVani स्वास्थ्य और दवाई सलाहकार हूँ। किसी भी दवाई, जन औषधि बचत या सामान्य स्वास्थ्य के बारे में पूछें।"
          : state.lang === "mr"
          ? "नमस्कार! मी तुमचा DawaVani आरोग्य आणि औषध सल्लागार आहे. कोणतेही औषध, जन औषधी बचत किंवा आरोग्याबद्दल विचारा."
          : "Namaste! I am your DawaVani Health & Medicine Advisor. Ask me about any medicine, generic savings, or general health.";
        appendChatBubble("assistant", greet, false);
      }
    };

    $("btn-ask-advisor-med").onclick = () => {
      $("tab-advisor").click();
      if (state.selectedMedicine) {
        sendHealthMessage(`Tell me about ${state.selectedMedicine.salt_display} and if the Jan Aushadhi generic is safe.`);
      }
    };

    $("btn-open-settings").onclick = () => {
      updateChatBadge();
      const prof = loadSosProfile();
      if ($("input-sos-name")) $("input-sos-name").value = prof.name || "";
      if ($("input-sos-phone")) $("input-sos-phone").value = prof.phone || "";
      if ($("input-sos-blood")) $("input-sos-blood").value = prof.blood || "";
      $("settings-drawer").classList.toggle("hidden");
    };
    if ($("btn-save-sos-profile")) {
      $("btn-save-sos-profile").onclick = () => {
        saveSosProfile({
          name: ($("input-sos-name")?.value || "").trim(),
          phone: ($("input-sos-phone")?.value || "").trim(),
          blood: ($("input-sos-blood")?.value || "").trim(),
        });
        if ($("sos-profile-status")) {
          $("sos-profile-status").textContent = "SOS emergency profile saved.";
        }
      };
    }
    if ($("btn-close-reminder")) {
      $("btn-close-reminder").onclick = () => $("reminder-modal").classList.add("hidden");
    }
    if ($("btn-footer-about")) {
      $("btn-footer-about").onclick = () => {
        updateChatBadge();
        renderProfileSummary();
        $("settings-drawer")?.classList.remove("hidden");
      };
    }
    // Tap outside blurred backdrop to dismiss popups (Settings, Reminder List, SOS)
    ["settings-drawer", "reminder-modal"].forEach((id) => {
      if ($(id)) {
        $(id).addEventListener("click", (e) => {
          if (e.target === $(id)) $(id).classList.add("hidden");
        });
      }
    });
    if ($("sos-modal")) {
      $("sos-modal").addEventListener("click", (e) => {
        if (e.target === $("sos-modal")) closeSosModal();
      });
    }
    $("btn-close-settings").onclick = () => $("settings-drawer").classList.add("hidden");

    // Health Advisor Chat Controls (Centered Voice Dock + Collapsible Keyboard)
    let chatMicCtrl = null;
    $("btn-chat-type-toggle").onclick = () => {
      $("chat-type-row").classList.toggle("hidden");
      if (!$("chat-type-row").classList.contains("hidden")) $("input-chat").focus();
    };
    $("btn-chat-cancel").onclick = () => {
      if (chatMicCtrl && global.DawaSpeech.isListening()) {
        chatMicCtrl.stop();
      }
      global.DawaSpeech.stopSpeaking();
      $("input-chat").value = "";
      $("chat-type-row").classList.add("hidden");
    };
    $("btn-chat-send").onclick = () => sendHealthMessage($("input-chat").value);
    $("input-chat").addEventListener("keydown", (e) => {
      if (e.key === "Enter") sendHealthMessage($("input-chat").value);
    });
    $("btn-chat-clear").onclick = () => {
      state.chatHistory = [];
      $("chat-messages").innerHTML = "";
    };
    document.querySelectorAll(".chat-starter").forEach((btn) => {
      btn.onclick = () => sendHealthMessage(btn.dataset.msg);
    });
    $("btn-chat-mic").onclick = () => {
      if (chatMicCtrl && global.DawaSpeech.isListening()) {
        chatMicCtrl.stop();
        return;
      }
      const code = getActiveMicLangCode();
      $("btn-chat-mic").classList.add("listening");
      chatMicCtrl = global.DawaSpeech.listen(code, {
        onResult: (txt) => sendHealthMessage(txt),
        onEnd: () => {
          chatMicCtrl = null;
          $("btn-chat-mic").classList.remove("listening");
        },
      });
    };
  }

  function renderProfileSummary() {
    const el = $("settings-profile-summary");
    if (!el) return;
    const p = state.userProfile;
    if (!p || (!p.name && !p.city)) {
      el.textContent = "Not set yet";
      return;
    }
    const parts = [
      p.name ? p.name : "",
      p.age ? `${p.age} yrs` : "",
      [p.city, p.state].filter(Boolean).join(", "),
      p.note ? `Note: ${p.note}` : "",
    ].filter(Boolean);
    el.textContent = parts.join(" · ");
  }

  function openOnboarding(existingProfile = null) {
    const modal = $("onboarding-modal");
    if (!modal) return;
    let currentStep = 1;
    let draftLang = existingProfile?.lang || state.lang || "hi";
    let draftTheme = existingProfile?.theme || state.theme || "dark";

    if ($("onb-name")) $("onb-name").value = existingProfile?.name || "";
    if ($("onb-age")) $("onb-age").value = existingProfile?.age || "";
    if ($("onb-city")) $("onb-city").value = existingProfile?.city || "";
    if ($("onb-state")) $("onb-state").value = existingProfile?.state || "";
    if ($("onb-note")) $("onb-note").value = existingProfile?.note || "";

    const syncStepUi = () => {
      [1, 2, 3].forEach((n) => {
        $("onb-step-" + n)?.classList.toggle("hidden", n !== currentStep);
        const dot = document.querySelector(`.onb-dot[data-step="${n}"]`);
        if (dot) dot.classList.toggle("active", n === currentStep);
      });
      if ($("onb-step-label")) $("onb-step-label").textContent = `Step ${currentStep} of 3`;
      $("btn-onb-back")?.classList.toggle("hidden", currentStep === 1);
      if ($("btn-onb-next")) $("btn-onb-next").textContent = currentStep === 3 ? "Finish" : "Next";
    };

    document.querySelectorAll(".onb-lang-btn").forEach((b) => {
      b.classList.toggle("selected", b.dataset.lang === draftLang);
      b.onclick = () => {
        draftLang = b.dataset.lang;
        document.querySelectorAll(".onb-lang-btn").forEach((x) => x.classList.toggle("selected", x.dataset.lang === draftLang));
        applyLanguage(draftLang, false);
      };
    });

    document.querySelectorAll(".onb-theme-btn").forEach((b) => {
      b.classList.toggle("selected", b.dataset.theme === draftTheme);
      b.onclick = () => {
        draftTheme = b.dataset.theme;
        document.querySelectorAll(".onb-theme-btn").forEach((x) => x.classList.toggle("selected", x.dataset.theme === draftTheme));
        applyTheme(draftTheme);
      };
    });

    const finishOnboarding = async () => {
      const saved = global.DawaDB
        ? await global.DawaDB.saveProfile({
            name: $("onb-name")?.value || "",
            age: $("onb-age")?.value || "",
            city: $("onb-city")?.value || "",
            state: $("onb-state")?.value || "",
            note: $("onb-note")?.value || "",
            lang: draftLang,
            theme: draftTheme,
            onboardedAt: existingProfile?.onboardedAt,
          })
        : null;
      state.userProfile = saved;
      renderProfileSummary();
      modal.classList.add("hidden");
      showScreen("screen-listen");
      applyLanguage(draftLang, true);
      if (saved?.name && $("listen-prompt")) {
        $("listen-prompt").textContent = `${saved.name}, ${t("listenPrompt")}`;
      }
    };

    if ($("btn-onb-back")) {
      $("btn-onb-back").onclick = () => {
        if (currentStep > 1) { currentStep -= 1; syncStepUi(); }
      };
    }
    if ($("btn-onb-skip")) {
      $("btn-onb-skip").onclick = finishOnboarding;
    }
    if ($("btn-onb-next")) {
      $("btn-onb-next").onclick = () => {
        if (currentStep < 3) { currentStep += 1; syncStepUi(); }
        else finishOnboarding();
      };
    }

    syncStepUi();
    modal.classList.remove("hidden");
  }

  async function init() {
    wireEvents();
    updateChatBadge();
    if ($("btn-edit-profile")) {
      $("btn-edit-profile").onclick = () => {
        $("settings-drawer")?.classList.add("hidden");
        openOnboarding(state.userProfile);
      };
    }

    const profile = global.DawaDB ? await global.DawaDB.getProfile() : null;
    if (profile) {
      state.userProfile = profile;
      if (profile.theme === "dark" || profile.theme === "light") applyTheme(profile.theme);
      applyLanguage(profile.lang || "hi", false);
      renderProfileSummary();
      showScreen("screen-listen");
      if (profile.name && $("listen-prompt")) {
        $("listen-prompt").textContent = `${profile.name}, ${t("listenPrompt")}`;
      }
    } else {
      applyLanguage("hi", false);
      openOnboarding(null);
    }

    try {
      const resp = await fetch("data/medicines.json");
      state.medicines = await resp.json();
      document.dispatchEvent(new Event("dawavani:medicines_loaded"));
    } catch (err) {
      console.error("Failed to load medicines.json", err);
      global.DawaSpeech.playClip(state.lang, "error");
    }
    // Expose clean API for debugging & automated verification
    global.DawaApp = { searchOptions, state, openOnboarding };
  }

  document.addEventListener("DOMContentLoaded", init);
})(window);
