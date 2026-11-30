/* DawaVani — SpeechRecognition + speechSynthesis + Audio Hook + Noise Meter */
(function (global) {
  let activeAudio = null;
  let audioCtx = null;
  let mediaStream = null;
  let rafId = null;
  let audioManifest = {};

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

  /**
   * Speak text in the target language.
   * Checks optional pre-recorded MP3 in docs/audio/<shortLang>/<audioKey>.mp3 first;
   * falls back cleanly to browser speechSynthesis.
   */
  function speak(text, langCode = "hi-IN", audioKey = null) {
    stopSpeaking();
    const shortLang = langCode.split("-")[0];

    const playSynth = () => {
      if (!("speechSynthesis" in window)) return;
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = langCode;
      utter.rate = 0.94;
      const voices = window.speechSynthesis.getVoices();
      const exact = voices.find((v) => v.lang.toLowerCase() === langCode.toLowerCase());
      const prefix = voices.find((v) => v.lang.toLowerCase().startsWith(shortLang));
      if (exact || prefix) utter.voice = exact || prefix;
      window.speechSynthesis.speak(utter);
    };

    const manifestKey = `${shortLang}/${audioKey}`;
    if (audioKey && audioManifest[manifestKey]) {
      const clipPath = `audio/${audioManifest[manifestKey]}`;
      const audio = new Audio(clipPath);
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
    playSynth();
  }

  function startNoiseMonitor(onNoiseLevel) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    navigator.mediaDevices.getUserMedia({ audio: true })
      .then((stream) => {
        mediaStream = stream;
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx = new Ctx();
        const src = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length;
          onNoiseLevel(avg);
          rafId = requestAnimationFrame(tick);
        };
        tick();
      })
      .catch(() => { /* Handled gracefully by SpeechRecognition error */ });
  }

  function stopNoiseMonitor() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  }

  /**
   * Listen once using Web Speech API.
   * Callbacks: onStart, onResult(transcript, confidence), onLowConfidence(transcript),
   *            onNoise(level), onError(type), onEnd
   */
  function listen(langCode, callbacks = {}) {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      callbacks.onError?.("unsupported");
      return null;
    }

    stopSpeaking();
    const rec = new SpeechRec();
    rec.lang = langCode;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    rec.continuous = false;

    let gotFinal = false;

    rec.onstart = () => {
      callbacks.onStart?.();
      if (callbacks.onNoise) startNoiseMonitor(callbacks.onNoise);
    };

    rec.onresult = (event) => {
      const res = event.results[event.results.length - 1];
      const alt = res[0];
      const transcript = (alt.transcript || "").trim();
      const conf = typeof alt.confidence === "number" && alt.confidence > 0 ? alt.confidence : 0.85;

      if (!res.isFinal) {
        callbacks.onInterim?.(transcript);
        return;
      }

      gotFinal = true;
      if (conf < 0.60) {
        callbacks.onLowConfidence?.(transcript, conf);
      } else {
        callbacks.onResult?.(transcript, conf);
      }
    };

    rec.onerror = (event) => {
      stopNoiseMonitor();
      const err = event.error || "unknown";
      if (err === "not-allowed" || err === "service-not-allowed") {
        callbacks.onError?.("denied");
      } else if (err === "no-speech") {
        callbacks.onError?.("silence");
      } else {
        callbacks.onError?.(err);
      }
    };

    rec.onend = () => {
      stopNoiseMonitor();
      if (!gotFinal) {
        callbacks.onEnd?.(false);
      } else {
        callbacks.onEnd?.(true);
      }
    };

    try {
      rec.start();
    } catch (e) {
      stopNoiseMonitor();
      callbacks.onError?.("start_failed");
    }
    return rec;
  }

  global.DawaSpeech = {
    speak,
    stopSpeaking,
    listen,
  };
})(window);
