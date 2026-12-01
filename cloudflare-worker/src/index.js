/* DawaVani — Cloudflare Worker API Proxy (keeps Gemini, Sarvam & ElevenLabs keys encrypted on Cloudflare) */

const ALLOWED_ORIGINS = [
  "https://zyron-astra.github.io",
  "https://ahamviraj.github.io",
];

function corsHeaders(origin) {
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin || "");
  const allowed = ALLOWED_ORIGINS.includes(origin) || isLocal ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

function jsonResp(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(origin) },
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return jsonResp(
        {
          ok: true,
          gemini: Boolean(env.GEMINI_API_KEY),
          sarvam: Boolean(env.SARVAM_API_KEY),
          elevenlabs: Boolean(env.ELEVENLABS_API_KEY),
        },
        200,
        origin
      );
    }

    if (request.method !== "POST") {
      return jsonResp({ error: "Method not allowed" }, 405, origin);
    }

    // 1. Gemini Interactions API v1
    if (url.pathname === "/api/gemini") {
      if (!env.GEMINI_API_KEY) return jsonResp({ error: "GEMINI_API_KEY not configured" }, 503, origin);
      const bodyText = await request.text();
      const upstream = await fetch("https://generativelanguage.googleapis.com/v1/interactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY,
        },
        body: bodyText,
      });
      const respBody = await upstream.text();
      return new Response(respBody, {
        status: upstream.status,
        headers: { "Content-Type": "application/json", ...corsHeaders(origin) },
      });
    }

    // 2. Sarvam AI Chat
    if (url.pathname === "/api/sarvam/chat") {
      if (!env.SARVAM_API_KEY) return jsonResp({ error: "SARVAM_API_KEY not configured" }, 503, origin);
      const bodyText = await request.text();
      const upstream = await fetch("https://api.sarvam.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": env.SARVAM_API_KEY,
        },
        body: bodyText,
      });
      const respBody = await upstream.text();
      return new Response(respBody, {
        status: upstream.status,
        headers: { "Content-Type": "application/json", ...corsHeaders(origin) },
      });
    }

    // 3. Sarvam AI TTS
    if (url.pathname === "/api/sarvam/tts") {
      if (!env.SARVAM_API_KEY) return jsonResp({ error: "SARVAM_API_KEY not configured" }, 503, origin);
      const bodyText = await request.text();
      const upstream = await fetch("https://api.sarvam.ai/text-to-speech", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": env.SARVAM_API_KEY,
        },
        body: bodyText,
      });
      const respBody = await upstream.text();
      return new Response(respBody, {
        status: upstream.status,
        headers: { "Content-Type": "application/json", ...corsHeaders(origin) },
      });
    }

    // 4. ElevenLabs TTS
    if (url.pathname === "/api/elevenlabs/tts") {
      if (!env.ELEVENLABS_API_KEY) return jsonResp({ error: "ELEVENLABS_API_KEY not configured" }, 503, origin);
      const payload = await request.json().catch(() => ({}));
      const allowedVoices = ["Xb7hH8MSUJpSbSDYk0k2", "EXAVITQu4vr4xnSDxMaL"];
      const voiceId = allowedVoices.includes(payload.voiceId) ? payload.voiceId : "EXAVITQu4vr4xnSDxMaL";

      const upstream = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "xi-api-key": env.ELEVENLABS_API_KEY,
          },
          body: JSON.stringify({
            text: (payload.text || "").slice(0, 500),
            model_id: payload.model_id || "eleven_v3",
            voice_settings: payload.voice_settings || { stability: 0.55, similarity_boost: 0.75 },
          }),
        }
      );
      if (!upstream.ok) {
        return new Response(await upstream.text(), {
          status: upstream.status,
          headers: { "Content-Type": "application/json", ...corsHeaders(origin) },
        });
      }
      const audioBuf = await upstream.arrayBuffer();
      return new Response(audioBuf, {
        status: 200,
        headers: { "Content-Type": "audio/mpeg", ...corsHeaders(origin) },
      });
    }

    return jsonResp({ error: "Not found" }, 404, origin);
  },
};
