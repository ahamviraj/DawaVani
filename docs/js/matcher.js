/* DawaVani — Offline Medicine Matcher (Indic Aliases + Transliteration + Fuzzy + Phonetic) */
(function (global) {
  const FILLER_WORDS = new Set([
    "mujhe", "ek", "do", "tablet", "tablets", "tab", "tabs", "capsule", "capsules", "cap",
    "goli", "dawai", "dawa", "medicine", "strip", "patta", "chahiye", "dena", "de", "do",
    "please", "give", "me", "for", "of", "the", "a", "an", "ki", "ka", "ke", "hai",
    "मुझे", "एक", "दवाई", "दवा", "गोली", "कैप्सूल", "चाहिए", "देना", "की", "का"
  ]);

  // Map Devanagari/Bengali/Gurmukhi/Telugu script characters into normalized Devanagari offsets first
  function toDevanagariCanonical(str) {
    let out = "";
    for (const ch of str) {
      const cp = ch.charCodeAt(0);
      if (cp >= 0x0980 && cp <= 0x09FF) out += String.fromCharCode(cp - 0x0080); // Bengali -> Deva
      else if (cp >= 0x0A00 && cp <= 0x0A7F) out += String.fromCharCode(cp - 0x0100); // Gurmukhi -> Deva
      else if (cp >= 0x0C00 && cp <= 0x0C7F) out += String.fromCharCode(cp - 0x0300); // Telugu -> Deva
      else out += ch;
    }
    return out;
  }

  const DEVA_TO_LATIN = {
    "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au",
    "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh",
    "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
    "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "व": "v",
    "श": "sh", "ष": "sh", "स": "s", "ह": "h", "ळ": "l", "ज़": "z", "फ़": "f", "क़": "k", "ग़": "g",
    "ा": "a", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
    "ॉ": "o", "ऑ": "o", "ं": "n", "ँ": "n", "्": "", "ृ": "ri", "ः": "h"
  };

  function indicToLatin(input) {
    if (!/[\u0900-\u0CFF]/.test(input)) return input.toLowerCase();
    const deva = toDevanagariCanonical(input);
    let out = "";
    for (const ch of deva) {
      if (DEVA_TO_LATIN[ch] !== undefined) out += DEVA_TO_LATIN[ch];
      else out += ch;
    }
    return out.toLowerCase();
  }

  function cleanQuery(raw) {
    const tokens = raw.trim().split(/\s+/).filter((t) => {
      const tl = t.toLowerCase().replace(/[.,!?]/g, "");
      return tl && !FILLER_WORDS.has(tl);
    });
    return tokens.join(" ");
  }

  function phoneticSkeleton(s) {
    return s
      .toLowerCase()
      .replace(/ph/g, "f")
      .replace(/ck/g, "k")
      .replace(/c([eiy])/g, "s$1")
      .replace(/c/g, "k")
      .replace(/z/g, "s")
      .replace(/w/g, "v")
      .replace(/[aeiouh]/g, "")
      .replace(/(.)\1+/g, "$1")
      .replace(/[^a-z0-9]/g, "");
  }

  function levenshtein(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[m][n];
  }

  function similarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (b.includes(a) || a.includes(b)) {
      return Math.max(0.82, Math.min(a.length, b.length) / Math.max(a.length, b.length));
    }
    const dist = levenshtein(a, b);
    const maxLen = Math.max(a.length, b.length);
    return Math.max(0, 1 - dist / maxLen);
  }

  function extractNumbers(s) {
    return (s.match(/\d+(?:\.\d+)?/g) || []);
  }

  // Famous Indian brand -> canonical salt bridge for noisy voice recognition
  const BRAND_TO_SALT_BRIDGE = {
    glycomet: "metformin",
    glikomet: "metformin",
    gluconorm: "metformin",
    dolo: "paracetamol",
    crocin: "paracetamol",
    calpol: "paracetamol",
    thyronorm: "levothyroxine",
    eltroxin: "levothyroxine",
    thyrox: "levothyroxine",
    augmentin: "amoxicillin clavulanic acid",
    moxikind: "amoxicillin clavulanic acid",
    ecosprin: "aspirin",
    telma: "telmisartan",
    stamlo: "amlodipine",
    atorva: "atorvastatin",
    rosuvas: "rosuvastatin",
    pan: "pantoprazole",
    pantocid: "pantoprazole",
    omez: "omeprazole",
    razo: "rabeprazole",
    azithral: "azithromycin",
    allegra: "fexofenadine",
    montair: "montelukast",
    cetzine: "cetirizine",
    shelcal: "calcium cholecalciferol",
    amaryl: "glimepiride",
    combiflam: "ibuprofen paracetamol",
  };

  function matchMedicine(rawQuery, dataset) {
    const cleaned = cleanQuery(rawQuery);
    if (!cleaned) return { status: "not_found", confidence: 0, best: null, candidates: [] };

    const rawLower = cleaned.toLowerCase();
    let latinQuery = indicToLatin(cleaned).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    const bridgedWords = latinQuery.split(" ").map((w) => BRAND_TO_SALT_BRIDGE[w] || w);
    latinQuery = bridgedWords.join(" ");
    const qNums = extractNumbers(latinQuery);
    const qWords = latinQuery.split(" ").filter((w) => w && !/^\d+$/.test(w));
    const qPrimary = qWords.join(" ");
    const qSkel = phoneticSkeleton(qPrimary);

    const scored = [];

    for (const rec of dataset) {
      let bestScore = 0;
      let matchedLabel = rec.brands[0] ? rec.brands[0].name : rec.salt_display;

      // 1. Direct Indic script alias check
      const allAliases = [
        ...(rec.aliases?.devanagari || []),
        ...(rec.aliases?.bengali || []),
        ...(rec.aliases?.gurmukhi || []),
        ...(rec.aliases?.telugu || []),
      ];
      for (const al of allAliases) {
        if (!al) continue;
        const sDirect = similarity(rawLower.replace(/\d+/g, "").trim(), al.toLowerCase());
        if (sDirect > bestScore) bestScore = sDirect;
      }

      // 2. Latin search_terms + brand names + salt names
      const latinTargets = [
        rec.salt_display.toLowerCase(),
        ...(rec.search_terms || []),
        ...rec.brands.map((b) => b.name.toLowerCase()),
      ];

      for (const tgt of latinTargets) {
        const tgtAlpha = tgt.replace(/\d+(?:\.\d+)?\s*(mg|mcg|g|iu)?/gi, "").replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
        if (!tgtAlpha || !qPrimary) continue;

        let s = similarity(qPrimary, tgtAlpha);
        // Also compare first word (e.g., "glycomet" vs "glycomet 500 tablet sr")
        const tgtFirst = tgtAlpha.split(" ")[0];
        const qFirst = qWords[0] || "";
        const sFirst = similarity(qFirst, tgtFirst);
        s = Math.max(s, sFirst * 0.96);

        // Phonetic boost
        if (qSkel.length >= 3) {
          const tSkel = phoneticSkeleton(tgtFirst);
          const sPh = similarity(qSkel, tSkel);
          if (sPh > 0.78) s = Math.max(s, sPh * 0.92);
        }

        if (s > bestScore) {
          bestScore = s;
          // Pick closest human-readable brand if matched on brand
          const matchingBrand = rec.brands.find((b) => b.name.toLowerCase() === tgt);
          if (matchingBrand) matchedLabel = matchingBrand.name;
        }
      }

      // 3. Strength number bonus / penalty
      if (qNums.length > 0 && bestScore > 0.4) {
        const recNums = rec.ingredients.map((i) => String(parseFloat(i.strength)));
        const hasNumMatch = qNums.some((n) => recNums.includes(n) || matchedLabel.includes(n));
        if (hasNumMatch) bestScore = Math.min(1.0, bestScore + 0.08);
        else bestScore = Math.max(0, bestScore - 0.12);
      }

      // 4. Prefer single-ingredient medicine when query only names 1 drug / 1 strength
      const looksLikeCombo = /[+/]| and | with /i.test(rawLower) || qNums.length >= 2 || qWords.length >= 3;
      if (!looksLikeCombo && rec.ingredients.length > 1) {
        bestScore = Math.max(0, bestScore - 0.06);
      }

      if (bestScore >= 0.42) {
        scored.push({
          record: rec,
          confidence: Number(bestScore.toFixed(3)),
          matchedLabel,
        });
      }
    }

    scored.sort((a, b) => b.confidence - a.confidence);
    if (scored.length === 0) {
      return { status: "not_found", confidence: 0, best: null, candidates: [] };
    }

    const top = scored[0];
    const top3 = scored.slice(0, 3);

    // Below 80% confidence -> always show top 3 guesses for confirmation
    if (top.confidence < 0.80) {
      return {
        status: "disambiguate",
        confidence: top.confidence,
        best: top,
        candidates: top3,
      };
    }
    return {
      status: "confirm",
      confidence: top.confidence,
      best: top,
      candidates: top3,
    };
  }

  global.DawaMatcher = {
    matchMedicine,
    indicToLatin,
    cleanQuery,
  };
})(window);
