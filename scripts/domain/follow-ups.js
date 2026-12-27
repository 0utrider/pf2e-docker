// What a monster may do right after a Strike that says so: Grab, Knockdown and Push, each an attempt at a Grapple, Trip or
// Shove that ignores the multiple attack penalty. Pure.

const FOLLOW_UPS = {
  grab: { action: "grapple", cost: 1 },
  "improved-grab": { action: "grapple", cost: 0 },
  knockdown: { action: "trip", cost: 1 },
  "improved-knockdown": { action: "trip", cost: 0 },
  push: { action: "shove", cost: 1 },
  "improved-push": { action: "shove", cost: 0 },
};

/** What a Strike lists, as [{ slug, action, cost }]. The improved one stands for both. */
export function followUps(effects = []) {
  const found = effects.filter((slug) => Object.hasOwn(FOLLOW_UPS, slug)).map((slug) => ({ slug, ...FOLLOW_UPS[slug] }));
  return found.filter(({ action, cost }) => !cost || !found.some((other) => other.action === action && !other.cost));
}

/** Whether a Strike lets its creature hold on to what it holds. */
export const holds = (effects = []) => followUps(effects).some(({ action }) => action === "grapple");
