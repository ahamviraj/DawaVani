/* DawaVani — Google AI Studio (Gemini Interactions API v1) Workflow */
(function (global) {
  const KEY_STORAGE = "dawavani_gemini_key";
  const ENDPOINT = "https://generativelanguage.googleapis.com/v1/interactions";
  const MODEL_FAST = "gemini-3.5-flash-lite";
  const MODEL_MAIN = "gemini-3.5-flash-lite";
  const FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-4-argon", "gemini-4-hydrogen"];
  const sessionCache = new Map();

  function getProxyUrl() {
    return ((global.__DAWAVANI_ENV__ && global.__DAWAVANI_ENV__.API_PROXY_URL) || "").trim().replace(/\/+$/, "");
  }

  function getDirectKey() {
    try {
      const local = (localStorage.getItem(KEY_STORAGE) || "").trim();
      if (local) return local;
    } catch {}
    return ((global.__DAWAVANI_ENV__ && global.__DAWAVANI_ENV__.GEMINI_API_KEY) || "").trim();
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

  function extractTextFromInteraction(data) {
    if (!data) return "";
    // v1 Interactions schema returns steps[] with type === 'model_output' and content[]
    if (Array.isArray(data.steps)) {
      for (let i = data.steps.length - 1; i >= 0; i--) {
        const step = data.steps[i];
        if (step.type && step.type !== "model_output") continue;
        if (Array.isArray(step.content)) {
          const txt = step.content
            .filter((c) => typeof c.text === "string")
            .map((c) => c.text)
            .join("\n")
            .trim();
          if (txt) return txt;
        }
      }
    }
    if (typeof data.output_text === "string") return data.output_text.trim();
    return "";
  }

  async function createInteraction({ model = MODEL_FAST, systemInstruction, input, responseFormat, tools }) {
    const directKey = getDirectKey();
    const proxyUrl = getProxyUrl();
    if (!directKey && !proxyUrl) throw new Error("NO_GEMINI_KEY");

    const candidates = [model, ...FALLBACK_MODELS.filter((m) => m !== model)];
    let lastErr = null;

    for (const candidateModel of candidates) {
      const body = {
        model: candidateModel,
        input,
        store: false, // Privacy: do not retain patient health/prescription inputs
      };
      if (systemInstruction) body.system_instruction = systemInstruction;
      if (responseFormat) body.response_format = responseFormat;
      if (tools) body.tools = tools;

      const targetUrl = directKey ? ENDPOINT : `${proxyUrl}/api/gemini`;
      const headers = { "Content-Type": "application/json" };
      if (directKey) headers["x-goog-api-key"] = directKey;

      const resp = await fetch(targetUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });

      if (resp.ok) {
        const json = await resp.json();
        return extractTextFromInteraction(json);
      }

      const errTxt = await resp.text().catch(() => "");
      lastErr = new Error(`Gemini HTTP ${resp.status}: ${errTxt.slice(0, 120)}`);
      // Retry on transient capacity / rate-limit errors
      if (resp.status !== 503 && resp.status !== 429) break;
    }

    throw lastErr || new Error("Gemini request failed");
  }

  /**
   * 1. Voice NLU: Clean messy multilingual/Hinglish speech & classify user intent.
   * Returns null if no key or on error (falls back seamlessly to deterministic matcher).
   */
  async function extractMedicineIntent(transcript, langKey) {
    if (!getApiKey() || !transcript || transcript.trim().length < 2) return null;
    const cacheKey = `nlu::${langKey}::${transcript.trim().toLowerCase()}`;
    if (sessionCache.has(cacheKey)) return sessionCache.get(cacheKey);
    try {
      const txt = await createInteraction({
        model: MODEL_FAST,
        systemInstruction:
          "You are a fast NLU parser for DawaVani, an Indian voice medicine & health app. " +
          "Given a speech transcript (Hindi, Hinglish, Marathi, or English), " +
          "classify intent as: 'find_medicine', 'health_question', 'set_reminder', or 'add_allergy'. " +
          "If 'find_medicine', normalize the medicine/salt name into clean Latin/English spelling + numeric strength (e.g. 'metformin 500').",
        input: `User language: ${langKey}. Transcript: "${transcript}"`,
        responseFormat: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              intent: { type: "string", enum: ["find_medicine", "health_question", "set_reminder", "add_allergy"] },
              medicine_query: { type: "string" },
              allergy: { type: "string" },
              reminder_time: { type: "string" },
            },
            required: ["intent"],
          },
        },
      });
      const parsed = JSON.parse(txt);
      sessionCache.set(cacheKey, parsed);
      return parsed;
    } catch {
      return null;
    }
  }

  /**
   * 2. Multimodal Prescription / Medicine Strip Photo OCR via Gemini Vision.
   */
  async function ocrPrescriptionImage(base64Data, mimeType) {
    const txt = await createInteraction({
      model: MODEL_MAIN,
      systemInstruction:
        "You read Indian medicine strips and doctor prescriptions accurately. " +
        "Extract oral tablet/capsule brand or salt names and strengths. Never guess unreadable digits.",
      input: [
        {
          type: "text",
          text: "Read the medicine name(s) and strength(s) in this image. Return JSON with primary_query (best single search string like 'Metformin 500') and summary.",
        },
        {
          type: "image",
          data: base64Data,
          mime_type: mimeType || "image/jpeg",
        },
      ],
      responseFormat: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            primary_query: { type: "string" },
            all_detected: { type: "array", items: { type: "string" } },
            summary: { type: "string" },
          },
          required: ["primary_query"],
        },
      },
    });
    return JSON.parse(txt);
  }

  /**
   * 3. Live Health & Medicine Advisor Chat (Gemini 4 Hydrogen).
   */
  async function chatHealthAdvisor(history, userText, langKey, activeMedicine, userProfile = null) {
    const langNames = {
      hi: "Hindi (simple everyday Hindi, warm tone)",
      en: "simple Indian English",
      mr: "Marathi (simple everyday Marathi, warm tone)",
    };
    const medCtx = activeMedicine
      ? `Active verified medicine: ${activeMedicine.salt_display} (${activeMedicine.ingredients.map((i) => `${i.name} ${i.strength}`).join(" + ")}), ${activeMedicine.form}, category: ${activeMedicine.category}, Jan Aushadhi MRP ₹${activeMedicine.jan_aushadhi.price_pack} vs Reference Brand ₹${activeMedicine.reference_brand.price_pack}.`
      : "No active medicine selected.";
    const userCtx = userProfile && (userProfile.name || userProfile.age || userProfile.city || userProfile.note)
      ? `User profile: ${[
          userProfile.name ? `Name: ${userProfile.name}` : "",
          userProfile.age ? `Age: ${userProfile.age}` : "",
          userProfile.city || userProfile.state ? `Location: ${[userProfile.city, userProfile.state].filter(Boolean).join(", ")}` : "",
          userProfile.note ? `Health Note: ${userProfile.note}` : "",
        ].filter(Boolean).join(" | ")}.`
      : "";

    const systemInstruction = [
      `You are DawaVani Health & Medicine Advisor, a voice-first health companion for Indian families.`,
      `Reply in ${langNames[langKey] || "simple Indian English"} in 2-4 short, clear sentences suitable for listening aloud.`,
      medCtx,
      userCtx,
      `STRICT SAFETY RULES:`,
      `- Explain general wellness, hydration, generic salt equivalence, and common side-effect awareness.`,
      `- NEVER diagnose diseases, NEVER prescribe medicines, and NEVER recommend changing or stopping a prescribed dose.`,
      `- For urgent symptoms (chest pain, breathing difficulty, fainting, severe allergy), urge immediate emergency care (108/112).`,
      `- Always remind users to confirm medicine switches with their doctor or pharmacist.`,
    ].filter(Boolean).join("\n");

    const historyText = history
      .slice(-6)
      .map((m) => `${m.role === "user" ? "Patient" : "Advisor"}: ${m.content}`)
      .join("\n");

    const fullPrompt = historyText ? `${historyText}\nPatient: ${userText}` : `Patient: ${userText}`;
    return createInteraction({
      model: MODEL_MAIN,
      systemInstruction,
      input: fullPrompt,
    });
  }

  /**
   * 4. Natural Voice Result Explanation using ONLY verified numbers from medicines.json.
   */
  async function explainResultNatural(med, samePackJaPrice, langKey) {
    if (!getApiKey()) return null;
    const cacheKey = `exp::${langKey}::${med.id}`;
    if (sessionCache.has(cacheKey)) return sessionCache.get(cacheKey);
    try {
      const monthSave = med.saving.per_month_estimate ? Math.round(med.saving.per_month_estimate) : null;
      const facts = {
        salt: med.salt_display,
        strength: med.ingredients.map((i) => i.strength).join(" + "),
        form: med.form,
        reference_brand: med.reference_brand.name,
        reference_pack_price_inr: Math.round(med.reference_brand.price_pack),
        jan_aushadhi_same_count_inr: samePackJaPrice,
        monthly_saving_inr: monthSave,
        needs_extra_care: med.needs_extra_care,
      };
      const out = await createInteraction({
        model: MODEL_FAST,
        systemInstruction:
          `Summarize these verified medicine price facts in 2 warm, simple spoken sentences in ${langKey}. ` +
          `Use ONLY the numbers provided. End by advising to ask a doctor or pharmacist before switching.`,
        input: JSON.stringify(facts),
      });
      if (out) sessionCache.set(cacheKey, out);
      return out;
    } catch {
      return null;
    }
  }

  /**
   * 5. Google Search Grounded lookup for online medicine availability & nearby Jan Aushadhi Kendras.
   */
  async function searchAvailabilityAndKendras(med, city, stateName, langKey) {
    if (!getApiKey() || !med) return null;
    const loc = [city, stateName].filter(Boolean).join(", ") || "India";
    const cacheKey = `kendra::${med.id}::${loc.toLowerCase()}::${langKey}`;
    if (sessionCache.has(cacheKey)) return sessionCache.get(cacheKey);

    try {
      const prompt = [
        `Search Google for:`,
        `1) Online availability and approximate price in India for "${med.salt_display}" (${med.reference_brand.name}) on major Indian pharmacies (1mg, PharmEasy, Apollo, Netmeds).`,
        `2) Nearby Pradhan Mantri Bhartiya Janaushadhi Kendra (Jan Aushadhi Kendra) locations in ${loc}.`,
        `Keep it concise in 3-5 short bullet points in ${langKey === "hi" ? "Hindi" : langKey === "mr" ? "Marathi" : "simple English"}.`,
      ].join("\n");

      const out = await createInteraction({
        model: MODEL_FAST,
        tools: [{ type: "google_search" }],
        input: prompt,
      });
      if (out) sessionCache.set(cacheKey, out);
      return out;
    } catch {
      return null;
    }
  }

  global.DawaGemini = {
    getApiKey,
    setApiKey,
    extractMedicineIntent,
    ocrPrescriptionImage,
    chatHealthAdvisor,
    explainResultNatural,
    searchAvailabilityAndKendras,
  };
})(window);
