// What damage or healing does to a character at 0 Hit Points: dying, wounded and unconscious. Pure.

// Damage of twice the maximum Hit Points at once kills outright.
const MASSIVE = 2;

/**
 * What a character becomes, or null when nothing changes: { kind, dying, wounded, unconscious, dead }. `kind`: "down" (reduced
 * to 0 Hit Points), "worse" (hurt while dying) or "up" (awake again).
 * `life`: { hp, then, max, loss, dying, dyingMax, wounded, woundedMax, unconscious }, a `loss` below 0 being healing.
 * `how`: { crit, nonlethal, deadly }: a critical hit or critically failed save, and what kills at 0 Hit Points.
 */
export function lifeAfter({ hp, then, max, loss, dying, dyingMax, wounded, woundedMax, unconscious }, { crit = false, nonlethal = false, deadly = false } = {}) {
  if (loss < 0) {
    if (hp > 0 || then <= 0 || !(dying || unconscious)) return null;
    return { kind: "up", dying: 0, wounded: dying ? Math.min(woundedMax, wounded + 1) : wounded, unconscious: false, dead: false };
  }
  if (!(loss > 0) || (!dying && then > 0)) return null;
  const killed = then <= 0 && (deadly || loss >= max * MASSIVE);
  if (!dying && nonlethal && !killed) return unconscious ? null : { kind: "down", dying: 0, wounded, unconscious: true, dead: false };
  const to = killed ? dyingMax : Math.min(dyingMax, dying ? dying + (crit ? 2 : 1) : 1 + (crit ? 1 : 0) + wounded);
  return { kind: dying ? "worse" : "down", dying: to, wounded, unconscious: true, dead: to >= dyingMax };
}
