// What a skill action's result does to the creature it was used on, or to whoever used it: Demoralize frightens, a Trip
// gone wrong puts you on the ground. By the rules' own words; what only moves someone, or is hidden from them, isn't
// here. Pure.

const FEAT_EFFECTS = "Compendium.pf2e.feat-effects.Item.";
const OTHER_EFFECTS = "Compendium.pf2e.other-effects.Item.";

/** Until the end, or start, of the next turn of whoever did it; or the end of the turn it was done in. */
export const LASTS = {
  nextEnd: { next: true, expiry: "turn-end" },
  nextStart: { next: true, expiry: "turn-start" },
  thisEnd: { next: false, expiry: "turn-end" },
};

export const condition = (on, slug, more = {}) => ({ on, kind: "condition", slug, value: null, lasts: null, ...more });
const effect = (on, id, more = {}) => ({ on, kind: "effect", slug: id, uuid: id, pick: null, choice: null, ...more });
/** The flat check to end persistent damage, once someone helped. */
export const HELPED_DC = 10;
const prone = (on, more) => condition(on, "prone", more);
const damage = (on, formula) => ({ on, kind: "damage", slug: "damage", formula });
const release = { on: "target", kind: "release", slug: "release" };
/** Off-Guard to one creature's melee attacks only. `once`: to the next of them. */
const guard = (on, lasts, once = false) => ({ on, kind: "guard", slug: "off-guard", lasts, once });
const immunity = { on: "target", kind: "immunity", slug: "immunity" };

// The kinds of things these do nothing against.
const MENTAL = ["mental", "emotion"];

const treat = (id) => {
  const by = (value) => [effect("target", `${OTHER_EFFECTS}${id}`, { choice: value })];
  return { results: { criticalSuccess: by(4), success: by(2), criticalFailure: by(-2) } };
};
const falls = { results: { criticalFailure: [prone("self")] } };
const tampered = (armor, weapon, on = "target") => [
  effect(on, `${FEAT_EFFECTS}${armor}`, { pick: "gear", label: "Armor" }),
  effect(on, `${FEAT_EFFECTS}${weapon}`, { pick: "gear", label: "Weapon", weapon: true }),
];
const BON_MOT = `${FEAT_EFFECTS}GoSls6SKCFmSoDxT`;

// `weapon`: to one of the weapons its creature holds.
/**
 * Each action: `immune`, what a creature is immune to when it does nothing to it; `always`, what it does whatever the
 * result; `results`, by degree: a list, or what gives one from { str, level, scoundrel }.
 */
export const SKILL_RESULTS = {
  demoralize: {
    immune: [...MENTAL, "fear-effects"], always: [immunity],
    results: { criticalSuccess: [condition("target", "frightened", { value: 2 })], success: [condition("target", "frightened", { value: 1 })] },
  },
  "bon-mot": {
    immune: MENTAL,
    results: { criticalSuccess: [effect("target", BON_MOT, { choice: -3 })], success: [effect("target", BON_MOT, { choice: -2 })], criticalFailure: [effect("self", BON_MOT, { choice: -2 })] },
  },
  feint: {
    immune: ["mental"],
    results: {
      criticalSuccess: [guard("target", LASTS.nextEnd)],
      success: ({ scoundrel }) => [scoundrel ? guard("target", LASTS.nextEnd) : guard("target", LASTS.thisEnd, true)],
      criticalFailure: [guard("self", LASTS.nextEnd)],
    },
  },
  trip: { results: { criticalSuccess: [prone("target"), damage("target", "1d6[bludgeoning]")], success: [prone("target")], criticalFailure: [prone("self")] } },
  grapple: {
    results: {
      criticalSuccess: [condition("target", "restrained", { lasts: LASTS.nextEnd })],
      success: [condition("target", "grabbed", { lasts: LASTS.nextEnd })],
      failure: [release],
      criticalFailure: [release, condition("self", "grabbed", { lasts: LASTS.nextEnd, pick: "answer" }), prone("self", { pick: "answer" })],
    },
  },
  shove: falls,
  disarm: {
    results: {
      criticalSuccess: [{ on: "target", kind: "drop", slug: "drop", pick: "drop" }],
      success: [effect("target", `${OTHER_EFFECTS}PuDS0DEq0CnaSIFV`, { pick: "weapon", weapon: true })],
      criticalFailure: [condition("self", "off-guard", { lasts: LASTS.nextStart })],
    },
  },
  climb: falls,
  "high-jump": falls,
  "long-jump": falls,
  "arcane-slam": { results: { success: ({ str }) => [prone("target"), ...(str > 0 ? [damage("target", `${str}`)] : []), release], criticalFailure: [release] } },
  "whirling-throw": {
    results: {
      criticalSuccess: (who) => [prone("target"), ...thrown(who), release],
      success: (who) => [...thrown(who), release],
      criticalFailure: [release],
    },
  },
  tamper: {
    results: {
      criticalSuccess: tampered("rzcpTJU9MvW1x1gz", "o7qm13OmaYOMwgib"),
      success: tampered("IfRkgjyh0JzGalIy", "4QWayYR3JSL9bk2T"),
      criticalFailure: ({ level }) => (level > 0 ? [damage("self", `${level}[fire]`)] : []),
    },
  },
  "treat-poison": treat("1FrAlPeNseApVrX3"),
  "treat-disease": treat("TGGdM7XnjQkkijK7"),
  "administer-first-aid:stabilize": {
    results: { success: [{ on: "target", kind: "stable", slug: "stable" }], criticalFailure: [{ on: "target", kind: "worse", slug: "worse" }] },
  },
  // The flat check against the easier DC. Gone wrong, it bleeds at once.
  "administer-first-aid:stop-bleeding": {
    results: { success: [{ on: "target", kind: "flat", slug: "bleed", dcs: [HELPED_DC] }], criticalFailure: [{ ...damage("target", ""), bleeds: true }] },
  },
  subsist: { results: { failure: [condition("self", "fatigued")], criticalFailure: [effect("self", `${OTHER_EFFECTS}wHWWHkjDXmJl4Ia6`)] } },
};

// 1d6 for each 10 feet, and Strength. Too weak to throw it 10 feet: no dice, and Strength adds nothing.
function thrown({ str }) {
  const dice = Math.floor((10 + 5 * str) / 10);
  return dice > 0 ? [damage("target", `(${dice}d6${str > 0 ? ` + ${str}` : ""})[bludgeoning]`)] : [];
}

// A critical success does what a success does where the rules name only one.
const LIKE = { criticalSuccess: "success" };

/** Which of these a roll is, by its options; null for any other. */
export function skillActionOf(options) {
  const found = [...(options ?? [])].filter((option) => option.startsWith("action:")).map((option) => option.slice("action:".length)).filter((slug) => Object.hasOwn(SKILL_RESULTS, slug));
  return found[0] ?? null;
}

export const keyed = (part) => ({ ...part, key: [part.on, part.kind, part.slug.split(".").at(-1)].join(":") });

/** What a result does: [{ key, on, kind, slug, … }]. `who`: { str, level, scoundrel } of the one who rolled. */
export function partsOf(action, outcome, who = {}) {
  const { results, always = [] } = SKILL_RESULTS[action] ?? {};
  const found = results?.[outcome] ?? results?.[LIKE[outcome]] ?? [];
  return [...(typeof found === "function" ? found({ str: 0, level: 0, ...who }) : found), ...(results ? always : [])].map(keyed);
}

/** Conditions a feat's own text gives its target (domain/save-effects.js), as parts. */
export const textParts = (conditions) => conditions.map(({ slug, value, lasts }) => keyed({ ...condition("target", slug), value, time: lasts }));

/**
 * How long something lasts, as the system counts it: { value, expiry }, from the turn of whoever it goes by.
 * `acting`: it is their turn; `acted`: it was, this round.
 */
export function lastingTurns({ next, expiry }, { acting, acted }) {
  return { value: next && (acting || acted) ? 1 : 0, unit: "rounds", expiry };
}
