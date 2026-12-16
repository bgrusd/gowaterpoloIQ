/**
 * Canonical Athlete XP, Leveling & Spendable Rewards Engine
 * Shared by Cloudflare Worker (worker/index.js) and Node Server (server/index.js)
 * so iPad, iPhone, Android, /app, and /mobile all share persistent lifetime XP & unlocks.
 */

export const LEVEL_TIERS = [
  { level: 1, name: "Rookie", minXp: 0 },
  { level: 2, name: "Club Starter", minXp: 150 },
  { level: 3, name: "Varsity Driver", minXp: 400 },
  { level: 4, name: "2m Tactician", minXp: 750 },
  { level: 5, name: "All-CIF Playmaker", minXp: 1200 },
  { level: 6, name: "NCAA Field General", minXp: 1800 },
  { level: 7, name: "Olympic IQ Mind", minXp: 2600 }
];

export const XP_REWARDS_CATALOG = [
  { id: "skin-classic", type: "skin", key: "classic", name: "Olympic Classic", cost: 0 },
  { id: "skin-stadium", type: "skin", key: "stadium", name: "Stadium Night", cost: 100 },
  { id: "skin-turquoise", type: "skin", key: "turquoise", name: "Turquoise Fast-Pool", cost: 200 },
  { id: "skin-gold", type: "skin", key: "gold", name: "Championship Gold", cost: 350 },
  { id: "skin-carbon", type: "skin", key: "carbon", name: "Stealth Carbon", cost: 500 },
  { id: "badge-rookie", type: "badge", key: "CLUB IQ", name: "Club Starter Tag", cost: 0 },
  { id: "badge-captain", type: "badge", key: "CAPTAIN", name: "Varsity Captain", cost: 120 },
  { id: "badge-trigger", type: "badge", key: "QUICK <1.5S", name: "Quick-Trigger", cost: 250 },
  { id: "badge-lockdown", type: "badge", key: "LOCKDOWN D", name: "Lockdown Defender", cost: 350 },
  { id: "badge-crown", type: "badge", key: "OLYMPIC IQ", name: "Olympic Crown", cost: 600 }
];

export function computeLevelInfo(totalXp) {
  const xp = Math.max(0, Math.round(Number(totalXp) || 0));
  let cur = LEVEL_TIERS[0];
  let next = LEVEL_TIERS[1] || null;
  for (let i = 0; i < LEVEL_TIERS.length; i++) {
    if (xp >= LEVEL_TIERS[i].minXp) {
      cur = LEVEL_TIERS[i];
      next = LEVEL_TIERS[i + 1] || null;
    }
  }
  const span = next ? Math.max(1, next.minXp - cur.minXp) : 1;
  return {
    level: cur.level,
    levelName: cur.name,
    nextLevelXp: next ? next.minXp : cur.minXp,
    toNextLevelXp: next ? Math.max(0, next.minXp - xp) : 0,
    progressPct: next ? Math.min(100, Math.round(((xp - cur.minXp) / span) * 100)) : 100
  };
}

export function normalizeProfileXp(profile = {}) {
  const totalXp = Math.max(0, Math.round(Number(profile.totalXp ?? profile.xp ?? 0)));
  const spendableXp = Math.max(0, Math.round(Number(profile.spendableXp ?? totalXp)));
  const unlockedIds = Array.isArray(profile.unlockedIds) && profile.unlockedIds.length
    ? [...new Set(["skin-classic", "badge-rookie", ...profile.unlockedIds])]
    : ["skin-classic", "badge-rookie"];
  const lvl = computeLevelInfo(totalXp);
  return {
    id: profile.id || "player-me",
    name: profile.name || "Player",
    capNum: profile.capNum || "7",
    position: profile.position || "Driver",
    handedness: profile.handedness || "right",
    avatarUrl: profile.avatarUrl || "",
    totalXp,
    xp: totalXp,
    spendableXp,
    level: lvl.level,
    levelName: lvl.levelName,
    nextLevelXp: lvl.nextLevelXp,
    toNextLevelXp: lvl.toNextLevelXp,
    progressPct: lvl.progressPct,
    streak: Math.max(0, Math.round(Number(profile.streak || 0))),
    bestStreak: Math.max(0, Math.round(Number(profile.bestStreak || 0))),
    iqRating: Math.max(800, Math.round(Number(profile.iqRating || 1240))),
    totalAttempts: Math.max(0, Math.round(Number(profile.totalAttempts || 0))),
    correctAttempts: Math.max(0, Math.round(Number(profile.correctAttempts || 0))),
    unlockedIds,
    equippedSkin: profile.equippedSkin || "classic",
    equippedBadge: profile.equippedBadge || "badge-rookie",
    tutorialDone: Boolean(profile.tutorialDone)
  };
}

export function awardAttemptXp(rawProfile, payload = {}) {
  const cur = normalizeProfileXp(rawProfile);
  const prevLevel = cur.level;
  const correct = Boolean(payload.correct);
  const rtMs = Math.max(150, Math.min(60000, Math.round(Number(payload.reactionMs) || 1800)));
  const diff = String(payload.difficulty || "club").toLowerCase();
  const mult = diff === "pro" ? 1.5 : diff === "varsity" ? 1.25 : 1.0;

  let xpGain = 0;
  if (Number.isFinite(Number(payload.xpEarned)) && Number(payload.xpEarned) >= 0) {
    xpGain = Math.min(150, Math.round(Number(payload.xpEarned)));
  } else if (correct) {
    const base = rtMs < 1800 ? 50 : rtMs < 3200 ? 38 : 28;
    xpGain = Math.round(base * mult);
  }

  const nextStreak = correct ? cur.streak + 1 : 0;
  const nextBest = Math.max(cur.bestStreak, nextStreak);
  const nextIq = correct
    ? cur.iqRating + (diff === "pro" ? 14 : 9)
    : Math.max(850, cur.iqRating - 6);

  const next = normalizeProfileXp({
    ...cur,
    totalXp: cur.totalXp + xpGain,
    spendableXp: cur.spendableXp + xpGain,
    streak: nextStreak,
    bestStreak: nextBest,
    iqRating: nextIq,
    totalAttempts: cur.totalAttempts + 1,
    correctAttempts: cur.correctAttempts + (correct ? 1 : 0)
  });

  return {
    profile: next,
    xpGain,
    leveledUp: next.level > prevLevel
  };
}

export function unlockOrEquipReward(rawProfile, rewardId) {
  const cur = normalizeProfileXp(rawProfile);
  const item = XP_REWARDS_CATALOG.find((r) => r.id === rewardId);
  if (!item) return { ok: false, status: 404, error: "Reward not found." };

  const alreadyOwned = cur.unlockedIds.includes(item.id);
  let nextSpendable = cur.spendableXp;
  const nextUnlocked = [...cur.unlockedIds];

  if (!alreadyOwned) {
    if (cur.spendableXp < item.cost) {
      return {
        ok: false,
        status: 400,
        error: `Need ${item.cost - cur.spendableXp} more XP to unlock ${item.name}.`
      };
    }
    nextSpendable -= item.cost;
    nextUnlocked.push(item.id);
  }

  const next = normalizeProfileXp({
    ...cur,
    spendableXp: nextSpendable,
    unlockedIds: nextUnlocked,
    equippedSkin: item.type === "skin" ? item.key : cur.equippedSkin,
    equippedBadge: item.type === "badge" ? item.id : cur.equippedBadge
  });

  return { ok: true, status: 200, unlockedNow: !alreadyOwned, reward: item, profile: next };
}
