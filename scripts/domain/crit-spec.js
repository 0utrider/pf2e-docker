// Critical specialization: what a critical hit with each weapon group does to its target. By the rules' own words; groups
// that only move someone, or whose damage the system adds to the roll, are not here. Pure.
import { LASTS, condition, keyed } from "./skill-results.js";

const { nextStart, nextEnd } = LASTS;
const minute = { value: 1, unit: "minutes", expiry: "turn-start" };
const persistent = (type) => [{ on: "target", kind: "persistent", slug: type }];
const save = (type) => ({ save: { type } });

const GROUPS = {
  axe: [{ on: "target", kind: "cleave", slug: "cleave" }],
  // Stuck to a surface: only the table knows whether there is one.
  bow: [condition("target", "immobilized", { ask: "Surface" })],
  brawling: [condition("target", "slowed", { value: 1, lasts: nextEnd, ...save("fortitude") })],
  corrosive: persistent("acid"),
  cryo: [condition("target", "clumsy", { value: 1, lasts: nextStart })],
  firearm: [condition("target", "stunned", { value: 1, ...save("fortitude") })],
  flail: [condition("target", "prone", save("reflex"))],
  flame: persistent("fire"),
  hammer: [condition("target", "prone", save("fortitude"))],
  laser: [condition("target", "dazzled", { lasts: nextStart, ...save("fortitude") })],
  mental: [condition("target", "stupefied", { value: 1, lasts: nextStart, ...save("will") })],
  plasma: persistent("electricity"),
  poison: [condition("target", "sickened", { value: 1, lasts: nextStart, ...save("fortitude") })],
  projectile: [condition("target", "slowed", { value: 1, lasts: nextStart, ...save("fortitude") })],
  shock: [condition("target", "stunned", { value: 1, lasts: nextStart, ...save("fortitude") })],
  sling: [condition("target", "stunned", { value: 1, ...save("fortitude") })],
  sonic: [condition("target", "deafened", { time: minute, ...save("fortitude") })],
  spear: [condition("target", "clumsy", { value: 1, lasts: nextStart })],
  sword: [condition("target", "off-guard", { lasts: nextStart })],
};

export const SPEC_GROUPS = Object.keys(GROUPS);

/** What a group's critical hit does, as a card's parts. `dc`: the class DC its saves are against. `potency`: the weapon's rune. */
export function specParts(group, { dc = null, potency = 0 } = {}) {
  return (Object.hasOwn(GROUPS, group) ? GROUPS[group] : []).map((part) => keyed({
    ...part,
    ...(part.save ? { save: Number.isFinite(dc) ? { ...part.save, dc } : null } : {}),
    ...(part.kind === "persistent" ? { formula: potency > 0 ? `1d6+${potency}` : "1d6" } : {}),
  }));
}

/** What the weapon's own dice came to, once: `results` of the roll's first dice, `number` of them the weapon's. */
export const weaponDice = (results, number) => results.slice(0, number || results.length).reduce((sum, n) => sum + n, 0);
