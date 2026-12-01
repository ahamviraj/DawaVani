/* DawaVani — Sarvam AI Integration (Chat + Optional TTS/STT) + Safe Offline Health Fallback */
(function (global) {
  const KEY_STORAGE = "dawavani_sarvam_key";

  function getProxyUrl() {
    return ((global.__DAWAVANI_ENV__ && global.__DAWAVANI_ENV__.API_PROXY_URL) || "").trim().replace(/\/+$/, "");
  }

  function getDirectKey() {
    try {
      const local = (localStorage.getItem(KEY_STORAGE) || "").trim();
      if (local) return local;
    } catch {}
    return ((global.__DAWAVANI_ENV__ && global.__DAWAVANI_ENV__.SARVAM_API_KEY) || "").trim();
  }

  function getApiKey() {
    const direct = getDirectKey();
    if (direct) return direct;
    return getProxyUrl() ? "__PROXY__" : "";
  }

  function setApiKey(key) {
    try {
      const k = (key || "").trim();
      if (k) localStorage.setItem(KEY_STORAGE, k);
      else localStorage.removeItem(KEY_STORAGE);
    } catch { /* ignore */ }
  }

  function buildSystemPrompt(langKey, activeMedicine) {
    const langNames = {
      hi: "Hindi (simple everyday Hindi, Devanagari or gentle Hinglish)",
      en: "simple Indian English",
      mr: "Marathi (simple everyday Marathi)",
    };
    const targetLang = langNames[langKey] || "simple Indian English";
    const medCtx = activeMedicine
      ? `The user is currently viewing: ${activeMedicine.salt_display} (${activeMedicine.ingredients.map((i) => `${i.name} ${i.strength}`).join(" + ")}), ${activeMedicine.form}, category: ${activeMedicine.category}, Jan Aushadhi MRP ₹${activeMedicine.jan_aushadhi.price_pack} vs Reference Brand ₹${activeMedicine.reference_brand.price_pack}.`
      : "No specific medicine is selected right now.";

    return [
      `You are DawaVani Health & Medicine Advisor, a warm, clear, voice-first assistant for families in India.`,
      `Reply concisely (2-4 short sentences, easy to listen to aloud) in ${targetLang}.`,
      medCtx,
      `STRICT SAFETY RULES:`,
      `1. You may explain general wellness, hydration, diet, when to see a doctor, how generic salts compare to brands, and general side-effect awareness.`,
      `2. NEVER diagnose a disease, NEVER prescribe a new medicine, and NEVER suggest changing or stopping a doctor's dose.`,
      `3. For emergency symptoms (chest pain, trouble breathing, severe swelling, fainting, high fever in infants), tell them to seek urgent medical care immediately.`,
      `4. Always encourage confirming medicine switches with a doctor or pharmacist.`,
    ].join("\n");
  }

  function offlineSafeFallback(userText, langKey, activeMedicine, dataset) {
    const q = userText.toLowerCase();
    const isHi = langKey === "hi";

    // Emergency red-flag check
    if (/(chest pain|breathing|breathless|unconscious|bleeding|seizure|सांस|सीने में दर्द|बेहोश)/.test(q)) {
      return isHi
        ? "चेतावनी: यह गंभीर लक्षण हो सकते हैं। कृपया तुरंत नज़दीकी अस्पताल जाएं या 108/112 पर कॉल करें। मैं डॉक्टर की जगह नहीं ले सकता।"
        : "Warning: These could be urgent warning symptoms. Please visit the nearest emergency clinic or call 108/112 immediately.";
    }

    // Active medicine context question (check before generic fuzzy match on long sentences)
    if (activeMedicine && (q.includes(activeMedicine.salt_display.toLowerCase()) || /(side effect|safe|generic|switch|kaise|kab|when|food|khana|नुकसान|सही|जन औषधि)/.test(q))) {
      return isHi
        ? `${activeMedicine.salt_display} और जन औषधि की दवाई में सक्रिय सॉल्ट एक ही होता है। इसे हमेशा डॉक्टर के बताए समय और खुराक के अनुसार लें, और ब्रांड बदलने से पहले फ़ार्मासिस्ट या डॉक्टर से पूछें।`
        : `${activeMedicine.salt_display} at Jan Aushadhi uses the same active salt and strength as the branded strip. Always follow your doctor's timing and dose, and confirm with them before switching.`;
    }

    // Check if user asks about a medicine in the 110-record dataset
    if (global.DawaMatcher && dataset && dataset.length) {
      const m = global.DawaMatcher.matchMedicine(userText, dataset);
      if (m.best && m.confidence >= 0.72) {
        const rec = m.best.record;
        const ja = rec.jan_aushadhi;
        const ref = rec.reference_brand;
        const care = rec.needs_extra_care
          ? (isHi ? " ध्यान दें: यह संवेदनशील दवाई है, बिना डॉक्टर से पूछे ब्रांड न बदलें।" : " Note: This is a narrow-range medicine—do not switch brands without your doctor.")
          : (isHi ? " बदलने से पहले डॉक्टर या फ़ार्मासिस्ट से पूछें।" : " Please confirm with your doctor or pharmacist before switching.");
        return isHi
          ? `${rec.salt_display} (${rec.category}) के लिए ब्रांडेड दवाई करीब ₹${ref.price_pack} की है, जबकि जन औषधि में यही सॉल्ट ₹${ja.price_pack} में उपलब्ध है।${care}`
          : `${rec.salt_display} (${rec.category}): the reference brand is ₹${ref.price_pack}, while the same salt at Jan Aushadhi is ₹${ja.price_pack}.${care}`;
      }
    }

    // General wellness / fever / diabetes / BP guidance
    if (/(fever|bukhar|cold|cough|बुखार|जुकाम|खांसी)/.test(q)) {
      return isHi
        ? "बुखार या जुकाम में पर्याप्त पानी पिएं और आराम करें। अगर बुखार 2-3 दिन से ज़्यादा रहे, तेज़ हो, या सांस लेने में दिक्कत हो तो डॉक्टर को ज़रूर दिखाएं।"
        : "For mild fever or cold, stay well hydrated and rest. If fever lasts more than 2–3 days, spikes high, or causes breathing trouble, see a doctor promptly.";
    }
    if (/(sugar|diabetes|bp|pressure|शुगर|बीपी)/.test(q)) {
      return isHi
        ? "शुगर और बीपी की दवाइयाँ रोज़ तय समय पर लेना बहुत ज़रूरी है। बिना डॉक्टर से पूछे खुराक कम या बंद न करें, और हर महीने जन औषधि विकल्प से बचत की जांच कर सकते हैं।"
        : "For diabetes or blood pressure, taking your medicine at the same time daily is vital. Never skip or alter doses without your doctor's advice.";
    }

    return isHi
      ? "मैं आपका DawaVani स्वास्थ्य सहायक हूँ। (लाइव AI चैट के लिए Settings में API Key डालें — अभी ऑफ़लाइन सुरक्षित मोड चालू है।) आप दवाई के सॉल्ट, जन औषधि बचत या सामान्य स्वास्थ्य के बारे में पूछ सकते हैं।"
      : "I'm your DawaVani Health Advisor (Offline Safe Mode — add an AI Key in Settings for live AI replies). Ask me about any medicine salt, generic equivalence, or general wellness.";
  }

  /**
   * Send chat turn to Sarvam AI (/v1/chat/completions) if key is set,
   * otherwise return safe offline response.
   */
  async function chat(history, userText, langKey, activeMedicine, dataset) {
    const directKey = getDirectKey();
    const proxyUrl = getProxyUrl();
    if (!directKey && !proxyUrl) {
      return {
        reply: offlineSafeFallback(userText, langKey, activeMedicine, dataset),
        mode: "offline_no_key",
      };
    }

    const messages = [
      { role: "system", content: buildSystemPrompt(langKey, activeMedicine) },
      ...history.slice(-6),
      { role: "user", content: userText },
    ];

    const modelsToTry = ["sarvam-m", "sarvam-105b"];
    let lastErr = null;
    const chatUrl = directKey ? "https://api.sarvam.ai/v1/chat/completions" : `${proxyUrl}/api/sarvam/chat`;
    const headers = { "Content-Type": "application/json" };
    if (directKey) headers["api-subscription-key"] = directKey;

    for (const model of modelsToTry) {
      try {
        const resp = await fetch(chatUrl, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model,
            messages,
            temperature: 0.4,
            max_tokens: 260,
          }),
        });
        if (!resp.ok) {
          lastErr = `HTTP ${resp.status}`;
          continue;
        }
        const json = await resp.json();
        const content = json.choices?.[0]?.message?.content?.trim();
        if (content) {
          return { reply: content, mode: `sarvam (${model})` };
        }
      } catch (err) {
        lastErr = err.message || "network_error";
      }
    }

    // Graceful fallback if key invalid / CORS / network down
    return {
      reply: `${offlineSafeFallback(userText, langKey, activeMedicine, dataset)} (Sarvam fallback: ${lastErr || "unavailable"})`,
      mode: "fallback",
    };
  }

  /**
   * Optional Sarvam TTS (/text-to-speech) when key is present.
   * Returns an Audio object URL or null on error.
   */
  async function synthesizeSpeech(text, langCode, pace = 0.95) {
    const directKey = getDirectKey();
    const proxyUrl = getProxyUrl();
    if ((!directKey && !proxyUrl) || !text) return null;
    try {
      const ttsUrl = directKey ? "https://api.sarvam.ai/text-to-speech" : `${proxyUrl}/api/sarvam/tts`;
      const headers = { "Content-Type": "application/json" };
      if (directKey) headers["api-subscription-key"] = directKey;
      const resp = await fetch(ttsUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          inputs: [text.slice(0, 480)],
          target_language_code: langCode === "pa-Guru-IN" ? "pa-IN" : langCode,
          speaker: "priya",
          model: "bulbul:v3",
          pace,
        }),
      });
      if (!resp.ok) return null;
      const data = await resp.json();
      const b64 = data.audios?.[0];
      if (!b64) return null;
      return `data:audio/wav;base64,${b64}`;
    } catch {
      return null;
    }
  }

  global.DawaSarvam = {
    getApiKey,
    setApiKey,
    chat,
    synthesizeSpeech,
  };
})(window);
