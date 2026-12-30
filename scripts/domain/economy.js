// The action economy for one creature's turn, as plain data.
// A turn record: { round, spent, attacks, reactionUsed }. `round` is the round of the creature's own turn it belongs to.

/** Actions available at the start of a turn. Stunned and slowed do not stack; the larger one applies. */
export function turnBudget({ base = 3, slowed = 0, stunned = 0, quickened = false } = {}) {
  const lost = Math.max(Number(slowed) || 0, Number(stunned) || 0);
  return Math.max(0, base + (quickened ? 1 : 0) - lost);
}

/** What Stunned takes from a turn, and what is left of it for the next: { lost, left, most }, `most` being the actions the turn can still have. */
export function stunnedToll(value, { base = 3, quickened = false } = {}) {
  const all = base + (quickened ? 1 : 0);
  const lost = Math.min(value, all);
  return { lost, left: value - lost, most: all - lost };
}

/** The Stunned that counts for a turn: what it took as the turn started (`toll`), and what came on top since. */
export const stunnedFor = (value, toll) => (toll ? toll.lost + Math.max(0, value - toll.left) : value);

/**
 * The condition that takes actions from a turn, from a list of { slug, value }; null when none does. `paid`: { label, lost }
 * of a Stunned that was lowered by what it took.
 */
export function lostActions(conditions = [], paid = null) {
  if (paid && paid.lost >= (conditions.find((c) => c.slug === "slowed")?.value ?? 0)) return { slug: "stunned", label: paid.label, value: paid.lost, paid: true };
  const value = (slug) => conditions.find((c) => c.slug === slug && c.value > 0) ?? null;
  const [stunned, slowed] = [value("stunned"), value("slowed")];
  const most = stunned && stunned.value >= (slowed?.value ?? 0) ? stunned : slowed;
  return most && { slug: most.slug, label: most.label, value: most.value };
}

export function freshRecord({ round = null } = {}) {
  return { round, spent: 0, attacks: 0, reactionUsed: false };
}

/** The round a creature last started a turn in: this one if it is acting or has acted, else the one before. */
export function lastTurnRound({ round, turn, index }) {
  return index <= (turn ?? -1) ? round : round - 1;
}

/**
 * The record to show for a creature. Inside combat, actions and the reaction reset when its own turn starts
 * (`lastTurn` is the round of that turn), so a reaction used on someone else's turn stays spent until then.
 * Turns are told apart by round, not by place in the order, which shifts when combatants come and go.
 * Off its own turn there is no multiple attack penalty.
 */
export function resolveRecord(record, { inCombat, ownTurn, lastTurn }) {
  if (!inCombat) return record ?? freshRecord();
  const current = record && (ownTurn ? record.round === lastTurn : (record.round ?? 0) >= lastTurn);
  const shown = current ? record : freshRecord({ round: lastTurn });
  return ownTurn ? shown : { ...shown, attacks: 0 };
}

/**
 * What a use takes from the turn. Off its own turn a creature has only its reaction, so a Strike or a readied
 * action takes that. If the reaction is already used, the use is most likely what it was spent on (the Strike
 * of a Reactive Strike), so nothing more is taken.
 */
export function turnCharge({ actions = 0, reaction = false, attack = false }, { ownTurn, record }) {
  if (ownTurn) return { actions, reaction, attack };
  return { actions: 0, reaction: reaction || (actions > 0 && !record?.reactionUsed), attack: false };
}

/**
 * Spend a cost. Returns { record, over } and never changes the record passed in. `over` names what ran out
 * ("actions" or "reaction"), or is null; the cost is recorded either way.
 */
export function spend(record, { actions = 0, reaction = false, attack = false } = {}, budget = 3) {
  const next = { ...record, spent: record.spent + actions };
  let over = actions > 0 && next.spent > budget ? "actions" : null;
  if (reaction) {
    if (record.reactionUsed) over = "reaction";
    next.reactionUsed = true;
  }
  if (attack) next.attacks = (record.attacks ?? 0) + 1;
  return { record: next, over };
}

/** Set the number of actions spent directly (clicking a glyph). Stops at the budget, or where it already is past it. */
export function setSpent(record, spent, budget = 3) {
  return { ...record, spent: Math.max(0, Math.min(Math.max(budget, record.spent), spent)) };
}

/** Which multiple attack penalty applies to the next attack: 0, 1 (second) or 2 (third and later). */
export function mapIndex(record) {
  return Math.min(2, Math.max(0, record?.attacks ?? 0));
}

// An action's Strides may be flown, swum, climbed or burrowed by a creature that can.
const AS_STRIDE = new Set(["fly", "swim", "climb", "burrow"]);

/** Which of the uses still paid for (`covered`, by kind) a use of `kind` takes, or null. */
export function coverOf(covered, kind) {
  if (covered?.[kind] > 0) return kind;
  return AS_STRIDE.has(kind) && covered?.stride > 0 ? "stride" : null;
}

/** What a use inside an action worth `worth` still costs: nothing, or what it takes more than the action itself. */
export const costInside = (actions, worth = 1) => Math.max(0, actions - Math.max(1, worth));

/**
 * A use of `kind` ("strike", "trip", "battle-medicine"…, or null) after an action that paid for it: `record.covered`
 * says how many of each are left, `record.worth` what that action cost. One that is paid for takes no action (a Strike
 * still counts as an attack); another action ends what was left, a free one doesn't. Returns the charge to spend and
 * the record after it.
 */
export function coverUse(record, kind, charge) {
  const covered = record?.covered ?? {};
  const use = coverOf(covered, kind);
  if (use) return { charge: { ...charge, actions: costInside(charge.actions, record.worth) }, record: { ...record, covered: { ...covered, [use]: covered[use] - 1 } }, inside: true };
  if (!charge.actions && !charge.attack) return { charge, record: { ...record, covered }, inside: true };
  return { charge, record: { ...record, covered: {} }, inside: false };
}
