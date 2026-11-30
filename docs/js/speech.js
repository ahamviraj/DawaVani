/* DawaVani — Fluent SpeechRecognition + Pre-Recorded Audio + Session TTS Cache
   Provider routing:
     Find Medicine tab  → ElevenLabs pre-recorded clips (Pooja/en, Zara/hi+mr)
     Health Advisor tab → Sarvam AI live TTS (bulbul:v3)
     Fallback chain     → session TTS cache → Sarvam → browser speechSynthesis
*/
(function (global) {
  let activeAudio = null;
  let activeRecognition = null;
  let audioManifest = {};
  // In-memory session cache: avoids re-calling Sarvam/ElevenLabs for repeated phrases
  const sessionTtsCache = new Map();

  fetch("audio/index.json")
    .then((r) => (r.ok ? r.json() : {}))
    .then((m) => {
      audioManifest = m || {};
      // Pre-cache offline clips for all 3 languages immediately
      ["hi", "en", "mr"].forEach((lang) => {
        const key = `${lang}/offline`;
        if (audioManifest[key]) {
          const a = new Audio(`audio/${audioManifest[key]}`);
          a.load(); // prime browser cache
        }
      });
    })
    .catch(() => { audioManifest = {}; });

  /* ─── Core audio helpers ─── */

  function stopSpeaking() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if (activeAudio) {
      activeAudio.pause();
      activeAudio = null;
    }
  }

  function stopListening() {
    if (activeRecognition) {
      try { activeRecognition.stop(); } catch {}
      activeRecognition = null;
    }
  }

  /**
   * Play an audio URL; call fallbackFn if the Audio element errors.
   * Returns the Audio element so callers can chain .onended.
   */
  function playUrl(url, fallbackFn, onEnded) {
    const audio = new Audio(url);
    activeAudio = audio;
    audio.onended = () => {
      if (activeAudio === audio) activeAudio = null;
      if (onEnded) onEnded();
    };
    audio.onerror = () => {
      if (activeAudio === audio) activeAudio = null;
      if (fallbackFn) fallbackFn();
      else if (onEnded) onEnded();
    };
    audio.play().catch(() => {
      if (activeAudio === audio) activeAudio = null;
      if (fallbackFn) fallbackFn();
      else if (onEnded) onEnded();
    });
    return audio;
  }

  /**
   * Play a named pre-recorded clip from the manifest (e.g. "safety", "error").
   * Returns the Audio element (or null if clip not found).
   */
  function playClip(lang, clipKey) {
    const manifestKey = `${lang}/${clipKey}`;
    if (audioManifest[manifestKey]) {
      return playUrl(`audio/${audioManifest[manifestKey]}`, null);
    }
    return null;
  }

  /* ─── Provider-aware speak ─── */

  /**
   * speak(text, langCode, audioKey, tab)
   *   tab: "medicine" (default) | "advisor"
   *
   * Find Medicine tab (tab="medicine"):
   *   1. Pre-recorded ElevenLabs clip in docs/audio/  (0 API, 0ms latency)
   *   2. Session TTS cache
   *   3. Sarvam AI live TTS (cached for replay)
   *   4. Browser speechSynthesis fallback
   *
   * Health Advisor tab (tab="advisor"):
   *   1. Session TTS cache (Sarvam audio already generated this session)
   *   2. Sarvam AI live TTS (bulbul:v3)
   *   3. Browser speechSynthesis fallback
   */
  async function speak(text, langCode, audioKey, tab, onEnded) {
    stopSpeaking();
    const cleanText = (text || "").trim();
    if (!cleanText) return;
    const shortLang = (langCode || "hi-IN").split("-")[0];
    const isAdvisorTab = tab === "advisor";

    const playSynth = () => {
      if (!("speechSynthesis" in window)) {
        if (onEnded) onEnded();
        return;
      }
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.lang = langCode;
      utter.rate = 0.95;
      if (onEnded) utter.onend = onEnded;
      const voices = window.speechSynthesis.getVoices();
      const exact = voices.find((v) => v.lang.toLowerCase() === (langCode || "").toLowerCase());
      const prefix = voices.find((v) => v.lang.toLowerCase().startsWith(shortLang));
      if (exact || prefix) utter.voice = exact || prefix;
      window.speechSynthesis.speak(utter);
    };

    // Health Advisor tab → always Sarvam live TTS (skip ElevenLabs clips)
    if (isAdvisorTab) {
      const cacheKey = `${shortLang}::${cleanText.toLowerCase()}`;
      if (sessionTtsCache.has(cacheKey)) {
        playUrl(sessionTtsCache.get(cacheKey), playSynth, onEnded);
        return;
      }
      if (global.DawaSarvam && global.DawaSarvam.getApiKey()) {
        const uri = await global.DawaSarvam.synthesizeSpeech(cleanText, langCode);
        if (uri) {
          sessionTtsCache.set(cacheKey, uri);
          playUrl(uri, playSynth, onEnded);
          return;
        }
      }
      playSynth();
      return;
    }

    // Find Medicine tab (default):
    // 1. Pre-recorded clip in docs/audio/ (ElevenLabs voices)
    const manifestKey = audioKey ? `${shortLang}/${audioKey}` : null;
    if (manifestKey && audioManifest[manifestKey]) {
      playUrl(`audio/${audioManifest[manifestKey]}`, playSynth, onEnded);
      return;
    }

    // 2. Session TTS cache
    const cacheKey = `${shortLang}::${cleanText.toLowerCase()}`;
    if (sessionTtsCache.has(cacheKey)) {
      playUrl(sessionTtsCache.get(cacheKey), playSynth, onEnded);
      return;
    }

    // 3. Sarvam live TTS (fallback for Find Medicine if no clip)
    if (global.DawaSarvam && global.DawaSarvam.getApiKey()) {
      const uri = await global.DawaSarvam.synthesizeSpeech(cleanText, langCode);
      if (uri) {
        sessionTtsCache.set(cacheKey, uri);
        playUrl(uri, playSynth, onEnded);
        return;
      }
    }

    // 4. Browser speechSynthesis
    playSynth();
  }

  /**
   * Play safety.mp3 after a medicine result clip ends.
   * Pass the Audio element returned by speak() result chain.
   * If audioEl is null (no pre-recorded clip), schedule after a short delay.
   */
  function playSafetyAfter(audioEl, lang) {
    if (audioEl && audioEl.duration > 0) {
      audioEl.onended = () => playClip(lang, "safety");
    } else if (audioEl) {
      // duration not known yet — wait for loadedmetadata
      audioEl.addEventListener("loadedmetadata", () => {
        audioEl.onended = () => playClip(lang, "safety");
      }, { once: true });
      // also cover the case duration is never known (short clip)
      setTimeout(() => {
        if (!audioEl.paused) return; // still playing, onended will fire
        playClip(lang, "safety");
      }, 4000);
    } else {
      // No audio element (synth path) — just play after a fixed delay
      setTimeout(() => playClip(lang, "safety"), 4500);
    }
  }

  /* ─── SpeechRecognition listener ─── */

  /**
   * Fluent voice listener:
   * - Zero competing getUserMedia stream (eliminates audio lockouts)
   * - continuous=true + interimResults=true with 1.2s-1.8s post-speech auto-finalize timer
   */
  function listen(langCode, callbacks = {}) {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      callbacks.onError?.("unsupported");
      return null;
    }

    stopSpeaking();
    stopListening();

    const rec = new SpeechRec();
    activeRecognition = rec;
    rec.lang = langCode;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    rec.continuous = true;

    let finalTranscript = "";
    let latestInterim = "";
    let bestConfidence = 0.85;
    let silenceTimer = null;
    let maxWaitTimer = null;
    let settled = false;

    const finalize = () => {
      if (settled) return;
      settled = true;
      clearTimeout(silenceTimer);
      clearTimeout(maxWaitTimer);
      try { rec.stop(); } catch {}
      activeRecognition = null;

      const combined = (finalTranscript || latestInterim).trim();
      if (!combined) {
        callbacks.onError?.("silence");
        callbacks.onEnd?.(false);
        return;
      }
      if (bestConfidence < 0.55 && combined.length < 3) {
        callbacks.onLowConfidence?.(combined, bestConfidence);
      } else {
        callbacks.onResult?.(combined, bestConfidence);
      }
      callbacks.onEnd?.(true);
    };

    const resetSilenceTimer = (ms) => {
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(finalize, ms);
    };

    rec.onstart = () => {
      callbacks.onStart?.();
      maxWaitTimer = setTimeout(() => {
        if (!finalTranscript && !latestInterim) finalize();
      }, 7000);
    };

    rec.onresult = (event) => {
      clearTimeout(maxWaitTimer);
      let interimChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const alt = res[0];
        const txt = (alt.transcript || "").trim();
        if (typeof alt.confidence === "number" && alt.confidence > 0) {
          bestConfidence = alt.confidence;
        }
        if (res.isFinal) {
          finalTranscript = `${finalTranscript} ${txt}`.trim();
        } else {
          interimChunk = `${interimChunk} ${txt}`.trim();
        }
      }

      latestInterim = interimChunk;
      const preview = `${finalTranscript} ${latestInterim}`.trim();
      if (preview) callbacks.onInterim?.(preview);
      resetSilenceTimer(finalTranscript ? 1200 : 1800);
    };

    rec.onerror = (event) => {
      if (settled) return;
      const err = event.error || "unknown";
      if ((finalTranscript || latestInterim).trim()) {
        finalize();
        return;
      }
      settled = true;
      clearTimeout(silenceTimer);
      clearTimeout(maxWaitTimer);
      activeRecognition = null;
      if (err === "not-allowed" || err === "service-not-allowed") {
        callbacks.onError?.("denied");
      } else if (err === "no-speech" || err === "aborted") {
        callbacks.onError?.("silence");
      } else {
        callbacks.onError?.(err);
      }
      callbacks.onEnd?.(false);
    };

    rec.onend = () => {
      if (!settled) finalize();
    };

    try {
      rec.start();
    } catch {
      activeRecognition = null;
      callbacks.onError?.("start_failed");
      callbacks.onEnd?.(false);
    }

    return { stop: finalize };
  }

  global.DawaSpeech = {
    speak,
    playClip,
    playSafetyAfter,
    stopSpeaking,
    stopListening,
    listen,
    isListening: () => Boolean(activeRecognition),
    getCacheSize: () => sessionTtsCache.size,
    hasPreRecordedClip: (langCode, audioKey) => {
      if (!audioKey) return false;
      const shortLang = (langCode || "hi-IN").split("-")[0];
      return Boolean(audioManifest[`${shortLang}/${audioKey}`]);
    },
  };
})(window);
