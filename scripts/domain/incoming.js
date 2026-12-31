// Saves asked of targeted creatures, worked out from the chat alone: who has to roll, what they rolled, and what damage
// they still have to take. Everyone reads the same messages, so everyone sees the same. Pure.
export const SAVE_TYPES = Object.freeze(["fortitude", "reflex", "will"]);
export const DEGREES = Object.freeze(["criticalFailure", "failure", "success", "criticalSuccess"]);

const BASIC = { criticalFailure: 2, failure: 1, success: 0.5, criticalSuccess: 0 };

/** How much of the damage a basic save leaves; `spared`: a legendary save that halves a failure. Null for no degree. */
export function basicShare(outcome, { spared = false } = {}) {
  if (spared && outcome === "failure") return 0.5;
  return BASIC[outcome] ?? null;
}

/** The lowest die that succeeds: a 1 never does by itself, and a 20 is the best there is. */
export const dieNeeded = (dc, mod) => (Number.isFinite(dc) && Number.isFinite(mod) ? Math.min(20, Math.max(2, dc - mod)) : null);

/**
 * The cards from the chat's facts, oldest first. A fact is one of:
 * - { kind: "card", id, item, saves: [{ type, dc, basic }], targets: [{ actor, … }], … }
 * - { kind: "save", id, actor, type, item, card, total, outcome, … }: `card` is known for rolls made from the dock,
 *   others belong to the latest card of the same item. `trait`: against something with a trait but no item, as the
 *   saves PF2e Afflictioner asks for; those cards have `affliction`, and `gone` once it is over
 * - { kind: "damage", id, item, applied: [actor], targets: [{ actor, save, … }] }: with what Toolbelt moved there from
 *   the card, whose targets may have been picked after it was used
 * - { kind: "taken", actor, item, damage }: `damage` is known when taken from the dock
 * Each card comes back with `rows` ({ …target, save, taken, takes }) and `damage`. `takes`: the messages that say so.
 */
export function incomingCards(facts) {
  const cards = new Map();
  const latest = new Map();
  const rowOf = (card, actor) => card?.rows.find((row) => row.actor === actor);
  for (const fact of facts) {
    const current = fact.item ? latest.get(fact.item) : null;
    if (fact.kind === "card") {
      // Also one used on nobody: what follows isn't about the one before.
      // Asked for again: the request before is no longer waiting.
      if (fact.affliction) for (const [id, old] of cards) if (old.affliction === fact.affliction && old.rows.every((row) => !row.save)) cards.delete(id);
      const card = { ...fact, damage: null, rows: fact.targets.map((target) => ({ save: null, ...target, taken: false })) };
      cards.set(card.id, card);
      if (fact.item) latest.set(fact.item, card);
    } else if (fact.kind === "save") {
      const asked = (c) => c.affliction && c.saves[0].type === fact.type && rowOf(c, fact.actor);
      const card = fact.card ? cards.get(fact.card) : current ?? (fact.trait && !fact.item ? [...cards.values()].findLast((c) => asked(c) && (!asked(c).save || fact.rerolled)) : null);
      const row = rowOf(card, fact.actor);
      if (row && card.saves.some((save) => save.type === fact.type)) row.save = fact;
    } else if (fact.kind === "damage" && current && !(current.area && fact.strike)) {
      // (A Strike with the weapon that fired at an area is another matter.)
      current.damage = fact;
      if (fact.targets?.length) current.rows = fact.targets.map((target) => ({ ...target, save: target.save ?? rowOf(current, target.actor)?.save ?? null, taken: false }));
      for (const actor of fact.applied ?? []) {
        const row = rowOf(current, actor);
        if (row) row.taken = true;
      }
    } else if (fact.kind === "taken") {
      const card = fact.damage ? [...cards.values()].find((c) => c.damage?.id === fact.damage) : current?.damage ? current : null;
      const row = rowOf(card, fact.actor);
      if (row) {
        row.taken = true;
        if (fact.message) row.takes = [...(row.takes ?? []), fact.message];
      }
    }
  }
  return [...cards.values()].filter((card) => card.saves.length && card.rows.length && !(card.gone && card.rows.every((row) => !row.save)));
}

/** The save on the card that a row rolled, or would roll. */
export const saveOf = (card, row) => card.saves.find((save) => save.type === row.save?.type) ?? card.saves[0];

/** What is left for a row: "roll", "wait" (for the damage), "take" or "done". */
export function stepOf(card, row) {
  if (!row.save) return "roll";
  if (row.taken) return "done";
  const basic = saveOf(card, row).basic;
  if (basic && basicShare(row.save.outcome, row.save) === 0) return "done";
  if (card.damage) return "take";
  return card.damaging || basic ? "wait" : "done";
}

const FAILED = new Set(["failure", "criticalFailure"]);

/**
 * Whether a row that has nothing left to do still waits for its player: to reroll a failed save, or keep it.
 * `known`: whether they may know the degree. If not, every save waits, or the waiting would tell.
 */
export const undecided = (card, row, { rerolls, known }) => Boolean(rerolls && row.save && !row.taken && stepOf(card, row) === "done" && (!known || FAILED.has(row.save.outcome)));

export const cardDone = (card, rows = card.rows) => rows.every((row) => stepOf(card, row) === "done");

/**
 * The hits from attacks, oldest first: [{ …hit, taken, takes }]. A damage fact with a `hit` ({ actor, … }) is one. Damage taken
 * from the chat doesn't say which roll it was: it goes to the latest hit of that item not taken yet.
 */
export function hitsOf(facts) {
  const hits = [];
  for (const fact of facts) {
    if (fact.kind === "damage" && fact.hit) hits.push({ ...fact.hit, id: fact.id, item: fact.item, taken: (fact.applied ?? []).includes(fact.hit.actor), takes: [] });
    else if (fact.kind === "taken") {
      const hit = fact.damage ? hits.find((h) => h.id === fact.damage && h.actor === fact.actor) : hits.findLast((h) => !h.taken && h.actor === fact.actor && h.item === fact.item);
      if (hit) {
        hit.taken = true;
        if (fact.message) hit.takes.push(fact.message);
      }
    }
  }
  return hits;
}

// What one turn's start rolls comes at once.
const SAME_TURN = 5 * 1000;

/**
 * An attack's damage and whom it is about, oldest first: [{ id, item, …, rows: [{ actor, …, taken }] }]. A damage fact with
 * `dealt` ({ rows, … }) is one, and so is fast healing. `taken` is null, or the messages that say the creature took it: the splash can be several.
 */
export function dealtOf(facts) {
  let cards = [];
  for (const fact of facts) {
    // A new turn's fast healing: the last one, if nobody took it, is only in the chat now.
    if (fact.kind === "healing") cards = cards.filter((card) => !card.own || card.time > fact.time - SAME_TURN || card.rows.some((row) => row.taken || row.actor !== fact.actor));
    if ((fact.kind === "damage" || fact.kind === "healing") && fact.dealt) cards.push({ ...fact.dealt, id: fact.id, item: fact.item, rows: fact.dealt.rows.map((row) => ({ ...row, taken: row.applied ? [] : null })) });
    else if (fact.kind === "taken") {
      const rowIn = (card) => card.rows.find((row) => row.actor === fact.actor);
      const said = fact.message ? [fact.message] : [];
      // Fast healing has no item to go by, and neither has much of the damage taken meanwhile.
      const from = (c) => c.item === fact.item && (!(c.own || c.remedy) || fact.heals);
      // A potion that is used up is no longer named either: the newest one it can be, also where Toolbelt has marked it.
      const unnamed = !fact.item && fact.heals && cards.findLast((c) => (c.own || c.remedy) && rowIn(c) && !rowIn(c).taken?.length);
      const card = fact.damage ? cards.find((c) => c.id === fact.damage) : unnamed ? unnamed : cards.findLast((c) => from(c) && rowIn(c) && !rowIn(c).taken) ?? cards.findLast((c) => from(c) && rowIn(c)?.taken?.length < rowIn(c)?.rolls.length);
      const row = card && rowIn(card);
      if (row) row.taken = [...(row.taken ?? []), ...said];
    }
  }
  return cards;
}

/**
 * Whether a card that is done is still up: `linger` ms from `at`, or as `keep` says when it isn't null. One done before we
 * looked (`at` 0), or with nothing to look back on (`linger` 0), is gone either way.
 */
export const stillUp = ({ at, now, linger, keep = null }) => at > 0 && linger > 0 && (keep ?? now - at < linger);

/** The `keep` of a card done in `turn`, now that it is `current` (null outside encounters): "soon", "turn" or "closed". */
export const keeps = (when, turn, current) => (when === "closed" ? true : when === "turn" && turn ? turn === current : null);

/** Nobody is left to take it: everyone has, or is past being hurt. */
export const dealtDone = (card) => card.rows.every((row) => row.taken || row.token?.actor?.isDead);

/**
 * What a Shield Block does to `damage`: the shield's hardness comes off, and creature and shield both take the rest.
 * { left, shieldHp, fate }: `fate` is "Destroyed" or "Broken" when the shield ends up so.
 */
export function blockedDamage(damage, { hardness = 0, hp = 0, bt = 0 }) {
  const left = Math.max(0, damage - hardness);
  const shieldHp = Math.max(0, hp - left);
  return { left, shieldHp, fate: left === 0 ? null : shieldHp === 0 ? "Destroyed" : shieldHp <= bt ? "Broken" : null };
}
