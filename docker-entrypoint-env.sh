#!/bin/sh
set -e
cat <<EOF > /usr/share/nginx/html/js/env-config.js
window.__DAWAVANI_ENV__ = {
  API_PROXY_URL: "${API_PROXY_URL:-}",
  GEMINI_API_KEY: "${GEMINI_API_KEY:-}",
  SARVAM_API_KEY: "${SARVAM_API_KEY:-}",
  ELEVENLABS_API_KEY: "${ELEVENLABS_API_KEY:-}"
};
EOF
