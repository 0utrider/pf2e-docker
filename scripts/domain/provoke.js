// What a Reactive Strike answers, without PF2e Combater: a creature leaving a square within reach, or making a ranged
// attack or using a manipulate action there. Pure: tokens are { x, y, width, height, elevation }, the size in squares.

const list = (value) => [...(value?.values?.() ?? value ?? [])];

/** Feet between two tokens as reach counts them: next to each other is 5, on each other 0. `grid`: { size, distance }. */
export function reachBetween(a, b, { size, distance }) {
  const gap = (from, long, to, other) => Math.max(to - (from + long * size), from - (to + other * size));
  const apart = Math.max(gap(a.x, a.width, b.x, b.width), gap(a.y, a.height, b.y, b.height));
  const flat = apart < 0 ? 0 : Math.round(apart / size + 1) * distance;
  return Math.max(flat, Math.abs((a.elevation ?? 0) - (b.elevation ?? 0)));
}

/** Every square along the way, so a long straight drag counts each of them. */
export function squaresOf(path, size) {
  return path.flatMap((point, at) => {
    const from = path[at - 1];
    if (!from) return [point];
    const steps = Math.max(1, Math.round(Math.max(Math.abs(point.x - from.x), Math.abs(point.y - from.y)) / size));
    return Array.from({ length: steps }, (_, i) => ({ x: from.x + ((point.x - from.x) * (i + 1)) / steps, y: from.y + ((point.y - from.y) * (i + 1)) / steps }));
  });
}

/** Whether a move leaves a square within `reach` feet of `reactor`. Only walking up to it doesn't. */
export const leavesReach = (mover, path, reactor, reach, grid) => squaresOf(path, grid.size).slice(0, -1).some((at) => reachBetween({ ...mover, ...at }, reactor, grid) <= reach);

/** One square: a Step looks the same, and provokes nothing. */
export const maybeStep = (path, size) => squaresOf(path, size).length <= 2;

/**
 * What a message is to those next to whoever it is about: "ranged" (attack), "spell", "action", or null.
 * `about`: { type, options, traits, item, reroll }: the roll's context, and the type of the item it came from.
 */
export function provokes({ type = null, options = [], traits = [], item = null, reroll = false }) {
  if (reroll) return null;
  if (type === "attack-roll" || type === "spell-attack-roll") return list(options).some((option) => option === "item:ranged" || option === "ranged") ? "ranged" : null;
  if (type && !["self-effect", "spell-cast"].includes(type)) return null;
  if (!list(traits).includes("manipulate")) return null;
  return item === "spell" ? "spell" : item ? "action" : null;
}
