/* DawaVani — ElevenLabs TTS Integration (Find Medicine Tab: Pooja EN, Zara HI/MR) */
(function (global) {
  const KEY_STORAGE = "dawavani_elevenlabs_key";

  const VOICE_IDS = {
    en: "KGuVuryRKbUSV69EZBkB", // Pooja - Calm & Friendly
    hi: "2RdKCZERvGDXJxxfTJ8B", // Zara - Fast Paced Customer Care Agent
    mr: "2RdKCZERvGDXJxxfTJ8B", // Zara - Fast Paced Customer Care Agent
  };

  function getApiKey() {
    try {
      const local = (localStorage.getItem(KEY_STORAGE) || "").trim();
      if (local) return local;
    } catch {}
    return ((global.__DAWAVANI_ENV__ && global.__DAWAVANI_ENV__.ELEVENLABS_API_KEY) || "").trim();
  }

  function setApiKey(key) {
    try {
      const k = (key || "").trim();
      if (k) localStorage.setItem(KEY_STORAGE, k);
      else localStorage.removeItem(KEY_STORAGE);
    } catch { /* ignore */ }
  }

  function getVoiceId(langCode) {
    const shortLang = (langCode || "hi-IN").split("-")[0].toLowerCase();
    return VOICE_IDS[shortLang] || VOICE_IDS.hi;
  }

  /**
   * Synthesize speech via ElevenLabs TTS API for Find Medicine tab.
   * Returns a Blob URL (audio/mpeg) or null on error.
   */
  async function synthesizeSpeech(text, langCode) {
    const apiKey = getApiKey();
    if (!apiKey || !text) return null;

    const voiceId = getVoiceId(langCode);
    const shortLang = (langCode || "hi-IN").split("-")[0].toLowerCase();
    const models = shortLang === "mr" ? ["eleven_v3"] : ["eleven_v3", "eleven_multilingual_v2"];

    for (const modelId of models) {
      try {
        const resp = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "xi-api-key": apiKey,
            },
            body: JSON.stringify({
              text: text.slice(0, 500),
              model_id: modelId,
              voice_settings: {
                stability: 0.55,
                similarity_boost: 0.75,
              },
            }),
          }
        );
        if (!resp.ok) continue;
        const blob = await resp.blob();
        if (blob && blob.size > 0) {
          return URL.createObjectURL(blob);
        }
      } catch {
        // try next model or return null
      }
    }
    return null;
  }

  global.DawaElevenLabs = {
    getApiKey,
    setApiKey,
    getVoiceId,
    synthesizeSpeech,
  };
})(window);
