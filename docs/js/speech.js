/* DawaVani — Fluent SpeechRecognition (Zero Mic Contention) + Sarvam/Browser TTS */
(function (global) {
  let activeAudio = null;
  let audioManifest = {};
  let activeRecognition = null;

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

  /**
   * Speak text:
   * 1. Pre-recorded clip in docs/audio/ if listed in audio/index.json
   * 2. Sarvam AI TTS if SARVAM_API_KEY is set in Settings
   * 3. Browser speechSynthesis fallback
   */
  async function speak(text, langCode = "hi-IN", audioKey = null) {
    stopSpeaking();
    const shortLang = langCode.split("-")[0];

    const playSynth = () => {
      if (!("speechSynthesis" in window)) return;
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = langCode;
      utter.rate = 0.95;
      const voices = window.speechSynthesis.getVoices();
      const exact = voices.find((v) => v.lang.toLowerCase() === langCode.toLowerCase());
      const prefix = voices.find((v) => v.lang.toLowerCase().startsWith(shortLang));
      if (exact || prefix) utter.voice = exact || prefix;
      window.speechSynthesis.speak(utter);
    };

    const manifestKey = `${shortLang}/${audioKey}`;
    if (audioKey && audioManifest[manifestKey]) {
      const audio = new Audio(`audio/${audioManifest[manifestKey]}`);
      activeAudio = audio;
      audio.onerror = () => {
        if (activeAudio === audio) activeAudio = null;
        playSynth();
      };
      audio.play().catch(() => {
        if (activeAudio === audio) activeAudio = null;
        playSynth();
      });
      return;
    }

    if (global.DawaSarvam && global.DawaSarvam.getApiKey()) {
      const sarvamUri = await global.DawaSarvam.synthesizeSpeech(text, langCode);
      if (sarvamUri) {
        const audio = new Audio(sarvamUri);
        activeAudio = audio;
        audio.onerror = () => {
          if (activeAudio === audio) activeAudio = null;
          playSynth();
        };
        audio.play().catch(() => playSynth());
        return;
      }
    }

    playSynth();
  }

  /**
   * Fluent voice listener:
   * - Does NOT open a competing getUserMedia stream (eliminates audio lock/dropouts)
   * - Uses continuous=true + interimResults=true with a 1.7s post-speech auto-finalize timer
   * - Supports manual stop via returned controller or clicking Mic again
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
      // Give user up to 7 seconds to start speaking if they pause first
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

      // Once user stops talking for 1.6s after a phrase, finalize fluently
      resetSilenceTimer(finalTranscript ? 1200 : 1800);
    };

    rec.onerror = (event) => {
      if (settled) return;
      const err = event.error || "unknown";
      // If we already captured words, deliver them instead of throwing an error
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
    } catch (e) {
      activeRecognition = null;
      callbacks.onError?.("start_failed");
      callbacks.onEnd?.(false);
    }

    return {
      stop: finalize,
    };
  }

  global.DawaSpeech = {
    speak,
    stopSpeaking,
    stopListening,
    listen,
    isListening: () => Boolean(activeRecognition),
  };
})(window);
