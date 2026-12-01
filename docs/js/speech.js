/* DawaVani — Fluent SpeechRecognition + Pre-Recorded Audio + Session TTS Cache
   Provider routing:
     Find Medicine tab  → ElevenLabs pre-recorded clips (Pooja/en, Zara/hi+mr)
     Health Advisor tab → Sarvam AI live TTS (bulbul:v3)
     Fallback chain     → session TTS cache → Sarvam → browser speechSynthesis
*/
(function (global) {
  let activeAudio = null;
  let activeUtterance = null;
  let activeRecognition = null;
  let pendingPlayResolve = null;
  let audioManifest = {};
  let manifestLoaded = false;
  let speakSeq = 0; // monotonic token to cancel stale async speaks
  // In-memory session cache: avoids re-calling Sarvam/ElevenLabs for repeated phrases
  const sessionTtsCache = new Map();

  const manifestReady = fetch("audio/index.json")
    .then((r) => (r.ok ? r.json() : {}))
    .then((m) => {
      audioManifest = m || {};
      manifestLoaded = true;
      // Pre-cache offline clips for all 3 languages immediately
      ["hi", "en", "mr"].forEach((lang) => {
        const key = `${lang}/offline`;
        if (audioManifest[key]) {
          const a = new Audio(`audio/${audioManifest[key]}`);
          a.preload = "auto";
          a.load();
        }
      });
    })
    .catch(() => {
      audioManifest = {};
      manifestLoaded = true;
    });

  /* ─── Core audio helpers ─── */

  function stopSpeaking() {
    speakSeq += 1;
    activeUtterance = null;
    if (pendingPlayResolve) {
      const r = pendingPlayResolve;
      pendingPlayResolve = null;
      r();
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (activeAudio) {
      activeAudio.onended = null;
      activeAudio.onerror = null;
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
  function playUrl(url, fallbackFn, onEnded, mySeq) {
    if (mySeq !== undefined && mySeq !== speakSeq) return null;
    const audio = new Audio(url);
    activeAudio = audio;
    let settled = false;
    const done = (fn) => {
      if (settled) return;
      settled = true;
      if (activeAudio === audio) activeAudio = null;
      if (mySeq !== undefined && mySeq !== speakSeq) return;
      if (fn) fn();
    };
    audio.onended = () => done(onEnded);
    audio.onerror = () => done(fallbackFn || onEnded);
    audio.play().catch(() => done(fallbackFn || onEnded));
    return audio;
  }

  /**
   * Play a named pre-recorded clip from the manifest (e.g. "safety", "error", "offline").
   * Stops any current speech first to prevent overlap.
   */
  async function playClip(lang, clipKey, onEnded) {
    stopSpeaking();
    const mySeq = speakSeq;
    if (!manifestLoaded) await manifestReady;
    if (mySeq !== speakSeq) return null;

    const shortLang = (lang || "hi").split("-")[0];
    const manifestKey = `${shortLang}/${clipKey}`;
    if (audioManifest[manifestKey]) {
      return playUrl(`audio/${audioManifest[manifestKey]}`, null, onEnded, mySeq);
    }
    if (onEnded) onEnded();
    return null;
  }

  /* ─── Provider-aware speak ─── */

  function cleanForSpeech(text) {
    return (text || "")
      .replace(/[*_`#]+/g, "")
      .replace(/^\s*[-•]\s+/gm, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  /**
   * Split text into sentence chunks on full stops (।, ., ?, !) for pipelined TTS,
   * also wrapping any chunk > 400 chars so Sarvam's 480-char limit never truncates.
   */
  function splitSentences(text) {
    const cleaned = cleanForSpeech(text);
    const rawParts = cleaned
      .replace(/([।.!?]+)\s+/g, "$1\n")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const out = [];
    for (const part of rawParts) {
      if (part.length <= 400) {
        out.push(part);
      } else {
        let rest = part;
        while (rest.length > 400) {
          let cut = rest.lastIndexOf(",", 400);
          if (cut < 120) cut = rest.lastIndexOf(" ", 400);
          if (cut < 120) cut = 400;
          out.push(rest.slice(0, cut + 1).trim());
          rest = rest.slice(cut + 1).trim();
        }
        if (rest) out.push(rest);
      }
    }
    return out.length ? out : [cleaned].filter(Boolean);
  }

  /**
   * speak(text, langCode, audioKey, tab, onEnded, hooks)
   *   tab: "medicine" (default) | "advisor"
   *   hooks: { onLoadingStart?: fn, onPlaybackStart?: fn }
   */
  async function speak(text, langCode, audioKey, tab, onEnded, hooks = {}) {
    stopSpeaking();
    const mySeq = speakSeq;
    const cleanText = cleanForSpeech(text);
    if (!cleanText && !audioKey) {
      if (onEnded) onEnded();
      return;
    }

    if (!manifestLoaded) await manifestReady;
    if (mySeq !== speakSeq) return;

    const shortLang = (langCode || "hi-IN").split("-")[0];
    const isAdvisorTab = tab === "advisor";

    const playSynth = (synthText = cleanText) => {
      if (mySeq !== speakSeq) return;
      if (!synthText || !("speechSynthesis" in window)) {
        if (onEnded) onEnded();
        return;
      }
      hooks.onPlaybackStart?.();
      const utter = new SpeechSynthesisUtterance(synthText);
      activeUtterance = utter;
      utter.lang = langCode;
      utter.rate = isAdvisorTab ? 1.12 : 0.95;
      utter.onend = () => {
        if (activeUtterance === utter) activeUtterance = null;
        if (mySeq === speakSeq && onEnded) onEnded();
      };
      utter.onerror = () => {
        if (activeUtterance === utter) activeUtterance = null;
        if (mySeq === speakSeq && onEnded) onEnded();
      };
      const voices = window.speechSynthesis.getVoices();
      const exact = voices.find((v) => v.lang.toLowerCase() === (langCode || "").toLowerCase());
      const prefix = voices.find((v) => v.lang.toLowerCase().startsWith(shortLang));
      if (exact || prefix) utter.voice = exact || prefix;
      window.speechSynthesis.speak(utter);
    };

    // Health Advisor tab → strictly Sarvam AI female voice (bulbul:v3 / priya), fast pace + chunked pipeline
    if (isAdvisorTab) {
      if (global.DawaSarvam && global.DawaSarvam.getApiKey()) {
        const chunks = splitSentences(cleanText);
        const fetchChunk = async (chunk) => {
          const ck = `sarvam::fast::${shortLang}::${chunk.toLowerCase()}`;
          if (sessionTtsCache.has(ck)) return sessionTtsCache.get(ck);
          const uri = await global.DawaSarvam.synthesizeSpeech(chunk, langCode, 1.15);
          if (uri) sessionTtsCache.set(ck, uri);
          return uri;
        };

        hooks.onLoadingStart?.();
        let currentPromise = fetchChunk(chunks[0]);

        for (let i = 0; i < chunks.length; i++) {
          const uri = await currentPromise;
          if (mySeq !== speakSeq) return;

          // Immediately prefetch the next sentence while playing this one
          const nextPromise = i + 1 < chunks.length ? fetchChunk(chunks[i + 1]) : null;

          if (!uri) {
            // Fall back to synth for remaining text if Sarvam fails
            playSynth(chunks.slice(i).join(" "));
            return;
          }

          if (i === 0) hooks.onPlaybackStart?.();
          await new Promise((resolve) => {
            pendingPlayResolve = resolve;
            const done = () => {
              if (pendingPlayResolve === resolve) pendingPlayResolve = null;
              resolve();
            };
            playUrl(uri, done, done, mySeq);
          });
          if (mySeq !== speakSeq) return;
          currentPromise = nextPromise;
        }
        if (mySeq === speakSeq && onEnded) onEnded();
        return;
      }
      playSynth();
      return;
    }

    // Find Medicine tab (default) → strictly ElevenLabs (Pooja EN, Zara HI/MR):
    // 1. Pre-recorded ElevenLabs clip in docs/audio/ (0 API calls, 0ms latency)
    const manifestKey = audioKey ? `${shortLang}/${audioKey}` : null;
    if (manifestKey && audioManifest[manifestKey]) {
      playUrl(`audio/${audioManifest[manifestKey]}`, playSynth, onEnded, mySeq);
      return;
    }

    // 2. Session TTS cache (ElevenLabs audio already generated in this session)
    const cacheKey = `eleven::${shortLang}::${cleanText.toLowerCase()}`;
    if (sessionTtsCache.has(cacheKey)) {
      playUrl(sessionTtsCache.get(cacheKey), playSynth, onEnded, mySeq);
      return;
    }

    // 3. Live ElevenLabs TTS (premade female voices on free-tier API)
    if (global.DawaElevenLabs && global.DawaElevenLabs.getApiKey()) {
      const uri = await global.DawaElevenLabs.synthesizeSpeech(cleanText, langCode);
      if (mySeq !== speakSeq) return;
      if (uri) {
        sessionTtsCache.set(cacheKey, uri);
        playUrl(uri, playSynth, onEnded, mySeq);
        return;
      }
    }

    // 4. Sarvam AI female voice backup if ElevenLabs quota/plan is unavailable
    if (global.DawaSarvam && global.DawaSarvam.getApiKey()) {
      const uri = await global.DawaSarvam.synthesizeSpeech(cleanText, langCode);
      if (mySeq !== speakSeq) return;
      if (uri) {
        sessionTtsCache.set(cacheKey, uri);
        playUrl(uri, playSynth, onEnded, mySeq);
        return;
      }
    }

    // 5. Browser speechSynthesis fallback
    playSynth();
  }

  /* ─── SpeechRecognition listener ─── */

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
    splitSentences,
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
