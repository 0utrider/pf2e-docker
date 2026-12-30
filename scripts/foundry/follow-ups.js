// After a monster's Strike that lists Grab, Knockdown or Push hits, and on its turn while it holds someone: read from the
// chat and the fight, and done with the system's own Grapple, Trip and Shove. The cards are in ui/skill-results.js.
import { MODULE_ID } from "../constants.js";
import { followUps, holds } from "../domain/follow-ups.js";
import { holderOf, holdOn } from "./escape.js";
import { reaches } from "./flat-check.js";
import { contextOf, rollerOf, targetOf } from "./roll-facts.js";
import { untrackedInCombater } from "./combater.js";
import { turnFor } from "./economy-store.js";
import { pay } from "./use.js";

const HIT = new Set(["success", "criticalSuccess"]);
const CHECKS = new Set(["attack-roll", "skill-check"]);
/** On a hold that was kept this turn: { turn, duration, start }, as it was before. */
const KEPT = "keptHold";

const turnNow = () => (game.combat?.started && game.combat.combatant ? `${game.combat.combatant.id}-${game.combat.round}` : null);
/** The turn each Strike was first seen in: its card goes with it. */
const seenIn = new Map();

const lists = (item) => item?.system?.attackEffects?.value ?? [];
const nameOf = (slug) => game.i18n.localize(CONFIG.PF2E.attackEffects?.[slug] ?? slug);

/** A hit that lets the monster do more, as a card, or null. Only while the Strike is the last thing it rolled. */
export function readFollowUp(message) {
  const context = contextOf(message);
  if (context?.type !== "attack-roll" || !HIT.has(context.outcome) || message.item?.type !== "melee" || !reaches(message)) return null;
  const found = followUps(lists(message.item));
  const self = found.length ? rollerOf(message) : null;
  const target = self && targetOf(message);
  if (!target || self.actor.isDead || target.actor.isDead) return null;
  if (game.messages.contents.findLast((entry) => entry.actor === self.actor && CHECKS.has(contextOf(entry)?.type)) !== message) return null;
  if (!seenIn.has(message.id)) seenIn.set(message.id, turnNow());
  if (seenIn.get(message.id) !== turnNow()) return null;
  // An action it only has on its own turn; the free ones follow a Reactive Strike too.
  const acting = !game.combat?.started || game.combat.combatant?.actor === self.actor;
  const parts = found.filter(({ cost }) => acting || !cost).map(({ slug, action, cost }) => ({ on: "target", kind: "follow", key: `follow:${slug}`, slug, action, cost, name: nameOf(slug), mod: self.actor.getStatistic?.("athletics")?.check.mod ?? null }));
  if (!parts.length) return null;
  return { kind: "follow", id: message.id, message, action: null, sides: { target, self }, parts, outcome: context.outcome, name: parts.map(({ name }) => name).join(" · "), what: message.item.name, img: message.item.img ?? self.actor.img };
}

/** The attempt itself: without the multiple attack penalty, and not counted for it. */
export function followUp(card, part, event) {
  const { self, target } = card.sides;
  const action = game.pf2e.actions.get(part.action);
  return pay(self.actor, part.cost ? { type: "action", value: part.cost } : { type: "free" }, { label: part.name }, async () => {
    const roll = () => action.use({ actors: [self.actor], target: target.token.object ?? target.actor, event });
    // PF2e Combater would count an action and an attack from the roll. What it costs is paid here.
    const combatant = turnFor(self.actor)?.combatant;
    const results = await (combatant ? untrackedInCombater(combatant, roll) : roll());
    return Array.isArray(results) && !results.length ? null : results;
  });
}

/** The effect behind a hold that is over with this turn, or was kept in it. */
function heldBy(actor, monster) {
  const hold = holdOn(actor);
  if (!hold || holderOf(actor, hold)?.actor?.uuid !== monster.uuid) return null;
  const effect = hold.condition.appliedBy;
  if (effect?.type !== "effect" || effect.system.duration?.unit !== "rounds") return null;
  const kept = effect.flags?.[MODULE_ID]?.[KEPT]?.turn === turnNow();
  return kept || effect.remainingDuration?.remaining <= 0 ? { effect, kept } : null;
}

/** Whoever acts and holds someone with a Strike that has Grab, as a card, or null. */
export function holdCard() {
  const { actor, token } = game.combat?.started ? game.combat.combatant ?? {} : {};
  if (!token || actor?.type !== "npc" || actor.isDead) return null;
  const strike = (actor.system.actions ?? []).find(({ item }) => holds(lists(item)));
  if (!strike) return null;
  const held = game.combat.turns.filter(({ actor: other, token: at }) => at && other && other !== actor).map((combatant) => ({ actor: combatant.actor, token: combatant.token, hold: heldBy(combatant.actor, actor) })).filter(({ hold }) => hold);
  if (!held.length) return null;
  const sides = Object.fromEntries(held.map((side, at) => [`held${at}`, side]));
  return {
    kind: "hold", id: `hold-${turnNow()}`, message: null, action: null, sides: { ...sides, self: { actor, token } }, outcome: null, name: nameOf("grab"), img: strike.item.img ?? actor.img,
    parts: Object.keys(sides).map((on) => ({ on, kind: "keep", key: `${on}:keep`, slug: "keep", cost: 1 })),
  };
}

/** One more turn, for an action: until the end of the monster's next. */
export function keepHold(card, side) {
  const { self } = card.sides, { effect } = side.hold;
  const { duration, start } = effect.toObject().system;
  return pay(self.actor, { type: "action", value: 1 }, { label: card.name }, () => effect.update({
    "system.duration": { ...duration, value: 1, unit: "rounds", expiry: "turn-end" }, "system.start": { value: game.time.worldTime, initiative: game.combat.combatant.initiative },
    [`flags.${MODULE_ID}.${KEPT}`]: { turn: turnNow(), duration, start },
  }));
}

/** As long as it was before. */
export function unkeepHold({ hold: { effect } }) {
  const { duration, start } = effect.flags[MODULE_ID][KEPT];
  return effect.update({ "system.duration": duration, "system.start": start, [`flags.${MODULE_ID}.${KEPT}.turn`]: "" });
}
