/* DawaVani — ElevenLabs TTS Integration (Find Medicine Tab)
   Pre-recorded clips in docs/audio/ use Pooja (EN) & Zara (HI/MR).
   Live API fallback uses ElevenLabs premade female voices (Sarah / Alice)
   because ElevenLabs Free Tier API returns 402/400 for library voices.
*/
(function (global) {
  const KEY_STORAGE = "dawavani_elevenlabs_key";

  const VOICE_IDS = {
    en: "Xb7hH8MSUJpSbSDYk0k2", // Alice - Clear, Engaging Educator (premade female, free-tier API compatible)
    hi: "EXAVITQu4vr4xnSDxMaL", // Sarah - Mature, Reassuring, Confident (premade female, free-tier API compatible)
    mr: "EXAVITQu4vr4xnSDxMaL", // Sarah - Mature, Reassuring, Confident (premade female, free-tier API compatible)
  };

  let apiBlocked = false;

  function getProxyUrl() {
    return ((global.__DAWAVANI_ENV__ && global.__DAWAVANI_ENV__.API_PROXY_URL) || "").trim().replace(/\/+$/, "");
  }

  function getDirectKey() {
    try {
      const local = (localStorage.getItem(KEY_STORAGE) || "").trim();
      if (local) return local;
    } catch {}
    return ((global.__DAWAVANI_ENV__ && global.__DAWAVANI_ENV__.ELEVENLABS_API_KEY) || "").trim();
  }

  function getApiKey() {
    const direct = getDirectKey();
    if (direct) return direct;
    return getProxyUrl() ? "__PROXY__" : "";
  }

  function setApiKey(key) {
    apiBlocked = false;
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
    const directKey = getDirectKey();
    const proxyUrl = getProxyUrl();
    if ((!directKey && !proxyUrl) || !text || apiBlocked) return null;

    const voiceId = getVoiceId(langCode);
    const shortLang = (langCode || "hi-IN").split("-")[0].toLowerCase();
    const models = shortLang === "mr" ? ["eleven_v3"] : ["eleven_v3", "eleven_multilingual_v2"];

    for (const modelId of models) {
      try {
        const resp = directKey
          ? await fetch(
              `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "xi-api-key": directKey,
                },
                body: JSON.stringify({
                  text: text.slice(0, 500),
                  model_id: modelId,
                  voice_settings: { stability: 0.55, similarity_boost: 0.75 },
                }),
              }
            )
          : await fetch(`${proxyUrl}/api/elevenlabs/tts`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                voiceId,
                text: text.slice(0, 500),
                model_id: modelId,
                voice_settings: { stability: 0.55, similarity_boost: 0.75 },
              }),
            });
        if (resp.status === 401 || resp.status === 402 || resp.status === 429) {
          // Quota/plan limit reached — disable live ElevenLabs for this session to avoid repeated console errors
          apiBlocked = true;
          return null;
        }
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
