// What the card of an attack roll is for: a reroll while it can still be had, and the damage of a hit. Pure.
const HIT = new Set(["success", "criticalSuccess"]);

export const isHit = (outcome) => HIT.has(outcome);

/**
 * What a roll's card offers: { reroll, damage }, or null for no card. `known`: whether this user may see results. If not,
 * a card after a miss alone would tell: it comes after every Strike with `always`, or not at all. `everyHit`: whether a hit
 * has one; if not, only one that was a reaction or a reroll does.
 */
export function attackOffer({ outcome, rerolled = false, reaction = false, damaged = false, strike = true }, { known, rerolls = 0, always = false, everyHit = false }) {
  if (damaged || !outcome) return null;
  const reroll = rerolls > 0 && !rerolled && (known ? !isHit(outcome) : always);
  const damage = known && strike && isHit(outcome) && (everyHit || reaction || rerolled);
  return reroll || damage || rerolled || (reaction && known) ? { reroll, damage } : null;
}

/** By how much it missed, or null when it didn't or that can't be told. */
export const missedBy = ({ outcome, total, dc }) => (!isHit(outcome) && Number.isFinite(dc) && dc > total ? dc - total : null);
