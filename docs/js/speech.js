/* DawaVani — Fluent SpeechRecognition + Pre-Recorded Audio + Session TTS Cache */
(function (global) {
  let activeAudio = null;
  let audioManifest = {};
  let activeRecognition = null;
  // In-memory session cache: avoids re-calling Sarvam/ElevenLabs for repeated words/phrases
  const sessionTtsCache = new Map();

  fetch("audio/index.json")
    .then((r) => (r.ok ? r.json() : {}))
    .then((m) => { audioManifest = m || {}; })
    .catch(() => { audioManifest = {}; });

  function stopSpeaking() {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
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

  function playUrlWithFallback(url, fallbackFn) {
    const audio = new Audio(url);
    activeAudio = audio;
    audio.onerror = () => {
      if (activeAudio === audio) activeAudio = null;
      fallbackFn();
    };
    audio.play().catch(() => {
      if (activeAudio === audio) activeAudio = null;
      fallbackFn();
    });
  }

  /**
   * Speak text with strict quota efficiency:
   * 1. Pre-recorded static clip in docs/audio/ (0 API calls, 0ms latency)
   * 2. In-memory session TTS cache (0 extra API calls on repeat within session)
   * 3. Live Sarvam AI TTS (saved into sessionTtsCache for instant replay)
   * 4. Browser speechSynthesis fallback (0 API calls)
   */
  async function speak(text, langCode = "hi-IN", audioKey = null) {
    stopSpeaking();
    const cleanText = (text || "").trim();
    if (!cleanText) return;
    const shortLang = langCode.split("-")[0];

    const playSynth = () => {
      if (!("speechSynthesis" in window)) return;
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.lang = langCode;
      utter.rate = 0.95;
      const voices = window.speechSynthesis.getVoices();
      const exact = voices.find((v) => v.lang.toLowerCase() === langCode.toLowerCase());
      const prefix = voices.find((v) => v.lang.toLowerCase().startsWith(shortLang));
      if (exact || prefix) utter.voice = exact || prefix;
      window.speechSynthesis.speak(utter);
    };

    // 1. Pre-recorded clip in docs/audio/
    const manifestKey = audioKey ? `${shortLang}/${audioKey}` : null;
    if (manifestKey && audioManifest[manifestKey]) {
      playUrlWithFallback(`audio/${audioManifest[manifestKey]}`, playSynth);
      return;
    }

    // 2. Session cache hit (Sarvam / ElevenLabs audio already generated in this session)
    const cacheKey = `${shortLang}::${cleanText.toLowerCase()}`;
    if (sessionTtsCache.has(cacheKey)) {
      playUrlWithFallback(sessionTtsCache.get(cacheKey), playSynth);
      return;
    }

    // 3. Live Sarvam TTS (cached in sessionTtsCache on success)
    if (global.DawaSarvam && global.DawaSarvam.getApiKey()) {
      const sarvamUri = await global.DawaSarvam.synthesizeSpeech(cleanText, langCode);
      if (sarvamUri) {
        sessionTtsCache.set(cacheKey, sarvamUri);
        playUrlWithFallback(sarvamUri, playSynth);
        return;
      }
    }

    // 4. Browser speechSynthesis fallback
    playSynth();
  }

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
