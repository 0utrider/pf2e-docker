// The attack roll a creature just made, from the chat, for its card above the dock (ui/attacks.js): rerolling it with a
// Hero Point, and rolling the damage it deals.
import { WORKBENCH } from "./end-turn.js";
import { REROLLED, after } from "./incoming.js";
import { contextOf, rollerOf, targetOf } from "./roll-facts.js";

const ATTACKS = new Set(["attack-roll", "spell-attack-roll"]);
const LOOK_BACK = 60;
/** Outside encounters no turn ends it. */
export const MAX_AGE = 3 * 60 * 1000;

const turnNow = () => (game.combat?.started ? `${game.combat.id}:${game.combat.round}:${game.combat.combatant?.id}` : null);
/** The turn each roll was made in, seen as it came: those from before this page was loaded are over. */
const madeIn = new Map();

/** Notes an attack roll as it comes. True when it is one. */
export function noteAttack(message) {
  if (!ATTACKS.has(contextOf(message)?.type)) return false;
  madeIn.set(message.id, { turn: turnNow(), at: Date.now() });
  return true;
}

/** The item a roll was made with. */
const originOf = (message) => message.flags?.[game.system.id]?.origin?.uuid ?? null;

/** Each creature's latest attack of the turn under way: [{ id, message, actor, token, target, name, img, outcome, total, dc, rerolled, rerolledWith, reaction, damaged, strike }]. */
export function attacks(now = Date.now()) {
  const latest = new Map();
  for (const message of game.messages.contents.slice(-LOOK_BACK)) {
    const context = contextOf(message);
    if (context?.type === "damage-roll") {
      const one = latest.get(message.actor?.uuid);
      if (one && originOf(message) === originOf(one.message)) one.damaged = true;
      continue;
    }
    if (!ATTACKS.has(context?.type) || message.isContentVisible === false) continue;
    const made = madeIn.get(message.id);
    const roller = rollerOf(message);
    if (!made || !roller || made.turn !== turnNow() || (!made.turn && now - made.at > MAX_AGE)) continue;
    let item = null;
    try {
      ({ item } = message);
    } catch {
      // It has been deleted since.
    }
    const acting = game.combat?.started ? game.combat.combatant?.actor : null;
    latest.set(roller.actor.uuid, {
      id: message.id, message, ...roller, target: targetOf(message), name: item?.name ?? "", img: item?.img ?? roller.actor.img,
      outcome: context.outcome ?? null, total: message.rolls[0]?.total ?? null, dc: context.dc?.value ?? null,
      rerolled: Boolean(context.isReroll), rerolledWith: after(context.options, REROLLED),
      reaction: Boolean(acting && acting !== roller.actor), damaged: false, strike: Boolean(message._strike),
    });
  }
  return [...latest.values()];
}

/** Whether PF2e Workbench rolls the damage of this user's hits by itself. */
export function rollsDamageItself() {
  if (!game.modules.get(WORKBENCH)?.active) return false;
  try {
    const allowed = game.settings.get(WORKBENCH, "autoRollDamageAllow");
    return game.settings.get(WORKBENCH, "autoRollDamageForStrike") === true && (allowed === "all" || allowed === (game.user.isGM ? "gm" : "players"));
  } catch {
    return false;
  }
}

/** Rolls the damage of a hit, as the button on its message does. */
export function rollAttackDamage({ message, outcome }, event = null) {
  const strike = message._strike;
  const context = contextOf(message);
  const roll = outcome === "criticalSuccess" ? strike?.critical : strike?.damage;
  return roll?.call(strike, { event, altUsage: context.altUsage ?? null, mapIncreases: context.mapIncreases ?? null, checkContext: context, target: message.target?.token?.object ?? null });
}
