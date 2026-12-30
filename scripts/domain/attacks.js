// What the card of an attack roll is for: a reroll while it can still be had, and the damage of a hit. Pure.
const HIT = new Set(["success", "criticalSuccess"]);

export const isHit = (outcome) => HIT.has(outcome);

/**
 * What a roll's card offers: { reroll, damage }, or null for no card. `known`: whether this user may see results. If not,
 * a card after a miss alone would tell: it comes after every Strike with `always`, or not at all. `everyHit`: whether a hit
 * has one; if not, only one that was a reaction or a reroll does. `flat`: where its flat check stands, or null; with
 * `counts`, the GM let it hit. Then also { flat: "roll" } with the check to roll, or { flat: "failed" }.
 */
export function attackOffer({ outcome, rerolled = false, reaction = false, damaged = false, strike = true, flat = null, counts = false }, { known, rerolls = 0, always = false, everyHit = false }) {
  if (damaged || !outcome) return null;
  const open = flat === "open" && (!known || isHit(outcome));
  if (flat === "failed") return !known || isHit(outcome) ? { reroll: false, damage: false, flat: "failed" } : null;
  const reroll = rerolls > 0 && !rerolled && (known ? !isHit(outcome) : always);
  if (open) return { reroll, damage: false, flat: "roll" };
  const damage = known && strike && isHit(outcome) && (everyHit || reaction || rerolled || counts);
  return reroll || damage || rerolled || (reaction && known) ? { reroll, damage } : null;
}

/** By how much it missed, or null when it didn't or that can't be told. */
export const missedBy = ({ outcome, total, dc }) => (!isHit(outcome) && Number.isFinite(dc) && dc > total ? dc - total : null);
