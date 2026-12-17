/**
 * Shared Water Polo Division, Age Group & Small-Sided Format Utilities
 *
 * Standards modeled on USA Water Polo / FINA age-group progression:
 *   - 10U: 5v5 (4 field players O1..O4 + GK); man-up 4-on-3, man-down 3-on-4
 *   - 12U: 6v6 small-sided option (5 field players O1..O5 + GK); man-up 5-on-4, man-down 4-on-5
 *          (coaches may also toggle 12U to standard 7v7 = 6 field + GK)
 *   - 14U+: Standard 7v7 (6 field players O1..O6 + GK); man-up 6-on-5, man-down 5-on-6
 */

export const DIVISIONS = ["Girls", "Boys", "Women", "Men", "Co-Ed"];

export const AGE_GROUPS = ["10U", "12U", "14U", "16U", "18U", "Varsity", "College", "Masters"];

/**
 * Returns default total players in the water per team (including GK):
 * 5 = 4 field + GK (10U)
 * 6 = 5 field + GK (12U)
 * 7 = 6 field + GK (14U+)
 */
export function defaultPlayersPerSideForAgeGroup(ageGroup = "") {
  const s = String(ageGroup || "").trim();
  if (/\b10u\b|under[\s-]*10/i.test(s)) return 5;
  if (/\b12u\b|under[\s-]*12/i.test(s)) return 6;
  return 7;
}

export function normalizePlayersPerSide(raw, ageGroup = "") {
  const n = Number(raw);
  if (n === 5 || n === 6 || n === 7) return n;
  return defaultPlayersPerSideForAgeGroup(ageGroup);
}

export function normalizeDivision(raw = "") {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return "";
  if (s === "girls" || s === "girl") return "Girls";
  if (s === "boys" || s === "boy") return "Boys";
  if (s === "women" || s === "woman" || s === "female") return "Women";
  if (s === "men" || s === "man" || s === "male") return "Men";
  if (s === "co-ed" || s === "coed" || s === "mixed") return "Co-Ed";
  return "";
}

export function normalizeAgeGroup(raw = "") {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^10u$/i.test(s)) return "10U";
  if (/^12u$/i.test(s)) return "12U";
  if (/^14u$/i.test(s)) return "14U";
  if (/^16u$/i.test(s)) return "16U";
  if (/^18u$/i.test(s)) return "18U";
  if (/^varsity$/i.test(s)) return "Varsity";
  if (/^college$/i.test(s)) return "College";
  if (/^masters$/i.test(s)) return "Masters";
  return s.slice(0, 40);
}

export function parseLegacyTeamMetadata(raw = {}) {
  let ageGroup = normalizeAgeGroup(raw.ageGroup || "");
  let division = normalizeDivision(raw.division || raw.gender || "");
  const combined = `${raw.ageGroup || ""} ${raw.level || ""}`.trim();

  if (!ageGroup && combined) {
    const m = combined.match(/\b(10U|12U|14U|16U|18U|Varsity|College|Masters)\b/i);
    if (m) ageGroup = normalizeAgeGroup(m[1]);
  } else if (ageGroup && ageGroup.includes("·")) {
    const m = ageGroup.match(/\b(10U|12U|14U|16U|18U|Varsity|College|Masters)\b/i);
    if (m) ageGroup = normalizeAgeGroup(m[1]);
  }

  if (!division && combined) {
    const m = combined.match(/\b(Girls|Boys|Women|Men|Co-Ed|CoEd)\b/i);
    if (m) division = normalizeDivision(m[1]);
  }

  const playersPerSide = normalizePlayersPerSide(raw.playersPerSide, ageGroup);
  return { ageGroup, division, playersPerSide };
}

export function formatWaterPoloContextSummary({ ageGroup = "", division = "", playersPerSide } = {}) {
  const cleanAge = normalizeAgeGroup(ageGroup);
  const cleanDiv = normalizeDivision(division);
  const pps = normalizePlayersPerSide(playersPerSide, cleanAge);
  const formatLabel = pps === 5 ? "4+GK (5v5)" : pps === 6 ? "5+GK (6v6)" : "6+GK (7v7)";
  return [cleanAge, cleanDiv, formatLabel].filter(Boolean).join(" · ");
}

/**
 * Builds an explicit AI prompt instruction block so Gemini matches exact player counts,
 * cap numbers, man-up alignments, and age-appropriate coaching language.
 */
export function buildTacticalFormatPromptBlock(ctx = {}) {
  const ageGroup = normalizeAgeGroup(ctx.ageGroup || "");
  const division = normalizeDivision(ctx.division || "");
  const explicitPps = ctx.playersPerSide !== undefined && ctx.playersPerSide !== null;
  const playersPerSide = normalizePlayersPerSide(ctx.playersPerSide, ageGroup);

  // If neither small-sided format nor youth age/division was specified, return concise standard header
  if (!explicitPps && !ageGroup && !division) {
    return "";
  }

  const teamTag = [ageGroup, division].filter(Boolean).join(" ") || "Standard";

  if (playersPerSide === 5) {
    return [
      `SQUAD & WATER POLO FORMAT CONTEXT (${teamTag} — Small-Sided 5v5: 4 Field Players + GK):`,
      "- Field count: 4 offensive field players (O1, O2, O3, O4) vs 4 defenders (X1, X2, X3, X4) + GK.",
      "- Man-Up is 4-on-3 (2-2 box or diamond shell); Man-Down is 3-on-4 triangle zone.",
      "- STRICT CAP CONSTRAINT: ONLY use cap IDs from O1..O4 and X1..X4 (plus GK). NEVER invent or reference O5, O6, X5, or X6.",
      "- Coaching tone: Keep tactical reads, cues, and terminology clear, encouraging, and age-appropriate for 10U athletes (spacing, wet/dry passes, simple backdoor drives, 2m entry)."
    ].join("\n");
  }

  if (playersPerSide === 6) {
    return [
      `SQUAD & WATER POLO FORMAT CONTEXT (${teamTag} — Small-Sided 6v6: 5 Field Players + GK):`,
      "- Field count: 5 offensive field players (O1, O2, O3, O4, O5) vs 5 defenders (X1, X2, X3, X4, X5) + GK.",
      "- Man-Up is 5-on-4 (3-2 or 2-3 umbrella); Man-Down is 4-on-5 box defense.",
      "- STRICT CAP CONSTRAINT: ONLY use cap IDs from O1..O5 and X1..X5 (plus GK). NEVER invent or reference O6 or X6.",
      "- Coaching tone: Emphasize 5-player arc spacing, center entry & kickout reads, simple picks/drives, and clean 12U tactical communication."
    ].join("\n");
  }

  return [
    `SQUAD & WATER POLO FORMAT CONTEXT (${teamTag} — Standard 7v7: 6 Field Players + GK):`,
    "- Standard full-team count: 6 offensive field players (O1..O6) vs 6 defenders (X1..X6) + GK; Man-Up is 6-on-5 (4-2 or 3-3), Man-Down is 5-on-6.",
    ...(division ? [`- Division context: ${division} water polo.`] : [])
  ].join("\n");
}
