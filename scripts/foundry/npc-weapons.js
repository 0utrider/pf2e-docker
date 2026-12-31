// A monster's weapons. PF2e calls every NPC attack ready and gives it no ammunition, but links it to the weapon behind
// it. That weapon knows whether it is in hand; whether it is loaded is counted here, or by PF2e Combater when it is on.
// What comes out has the shape the system gives a character's Strike, so the dock treats both alike.
import { MODULE_ID } from "../constants.js";
import { setting } from "../settings.js";
import { combaterRuns } from "./combater.js";
import { systemFlags, systemId } from "./system.js";

const loc = (key) => globalThis.game.i18n.localize(key);
const list = (items) => [...(items?.values?.() ?? items ?? [])];
const carriedAs = (item) => item?.system?.equipped?.carryType ?? "worn";
const isHeld = (item) => carriedAs(item) === "held";
const isNpc = (actor) => actor?.type === "npc" && systemId() === "pf2e";
const actorOf = (strike) => strike?.item?.actor ?? null;

/* In hand */

/** The weapon an NPC's attack is made with, when it takes a hand. Claws, jaws and gauntlets need none. */
export function weaponBehind(item) {
  const weapon = item?.type === "melee" ? item.linkedWeapon : null;
  return weapon?.system?.usage?.type === "held" ? weapon : null;
}

const weaponsOf = (actor) => [...new Set(list(actor.itemTypes?.melee).map(weaponBehind).filter(Boolean))];

/**
 * Whether it is known what the creature holds. Most monsters list every weapon as worn: until one is held or dropped,
 * any attack can come first, and that puts its weapon in hand.
 */
const handsAreSet = (actor) => weaponsOf(actor).some((weapon) => ["held", "dropped"].includes(carriedAs(weapon)));

/** The weapon that limits this Strike to when it is held; null when nothing does. */
const limitedBy = (strike) => (isNpc(actorOf(strike)) && setting("npcHands") ? weaponBehind(strike.item) : null);

function inHand(strike) {
  const weapon = limitedBy(strike);
  return !weapon || isHeld(weapon) || !handsAreSet(actorOf(strike));
}

/** Whether a Strike can be made now: the system's word for characters, a weapon in hand and loaded for NPCs. */
export const strikeReady = (strike) => strike?.ready !== false && inHand(strike) && npcReload(strike)?.loaded !== false;

const usageHands = (weapon) => Number(weapon.system?.usage?.hands) || 1;
/** Hands a weapon takes to fight with: a bow is held in one and drawn with the other. */
const handsFor = (weapon) => (/one-plus/.test(weapon.system?.usage?.value ?? "") ? 2 : usageHands(weapon));
const handsTaken = (item) => (item.type === "weapon" ? handsFor(item) : Number(item.system?.equipped?.handsHeld) || 1);

/** What has to go to make room for a weapon, weapons first. A creature that holds more than two hands' worth has them. */
function inTheWay(actor, weapon) {
  const held = list(actor.items).filter((item) => isHeld(item) && item !== weapon).sort((a, b) => Number(b.type === "weapon") - Number(a.type === "weapon"));
  const taken = held.reduce((sum, item) => sum + handsTaken(item), 0);
  let over = taken + handsFor(weapon) - Math.max(2, taken);
  return held.filter((item) => {
    if (over <= 0) return false;
    over -= handsTaken(item);
    return true;
  });
}

/** Draw, Sheathe and Drop for an NPC's weapon. Drawing with full hands swaps: one Interact for each thing put away. */
function carryActions(actor, weapon) {
  const move = (item, carryType, handsHeld = 0) => actor.changeCarryType(item, { carryType, handsHeld, inSlot: false });
  if (isHeld(weapon)) {
    return [
      { label: loc("PF2E.Actions.Interact.Sheathe.Title"), annotation: "sheathe", hands: 0, actions: 1, glyph: "1", execute: () => move(weapon, "worn") },
      { label: loc("PF2E.Actions.Release.Drop.Title"), annotation: "drop", hands: 0, actions: 0, glyph: "F", execute: () => move(weapon, "dropped") },
    ];
  }
  const dropped = carriedAs(weapon) === "dropped";
  const away = inTheWay(actor, weapon);
  const actions = Math.max(1, away.length);
  const label = away.length ? globalThis.game.i18n.format("PF2E_DOCKER.Dock.SwapFor", { name: away.map(({ name }) => name).join(", ") })
    : loc(dropped ? `PF2E.Actions.Interact.PickUp${usageHands(weapon)}H.Title` : "PF2E.Actions.Interact.Draw.Title");
  return [{
    label, annotation: dropped ? "pick-up" : "draw", hands: usageHands(weapon), actions, glyph: String(actions),
    execute: async () => {
      for (const item of away) await move(item, "worn");
      await move(weapon, "held", usageHands(weapon));
    },
  }];
}

/** What can be done with the weapon of a Strike: the system's own list for characters. */
export function strikeAuxiliaries(strike) {
  const weapon = limitedBy(strike);
  const carry = weapon && (isHeld(weapon) || !inHand(strike)) ? carryActions(actorOf(strike), weapon) : list(strike?.auxiliaryActions);
  const reload = inHand(strike) ? npcReload(strike) : null;
  if (!reload || reload.loaded) return carry;
  return [{ label: loc("PF2E.Actions.Interact.Reload.Title"), annotation: "reload", hands: 1, actions: reload.cost, glyph: String(reload.cost), execute: () => setLoaded(strike, true) }, ...carry];
}

/* Loaded */

// Per weapon id, `false` once it is empty. Combater's own flag has the same form.
const store = () => (combaterRuns() ? ["pf2e-combater", "npcReloadState"] : [MODULE_ID, "npcReload"]);
const SHOTS = "npcShots";
const keyOf = (item) => systemFlags(item).linkedWeapon ?? item.id;
const kept = (actor, [scope, key] = store()) => actor.flags?.[scope]?.[key] ?? {};
/** The reload an attack names; a few ranged ones leave it to their weapon. */
const reloadOf = (item) => Number(item?.system?.traits?.value?.map((trait) => /^reload-(\d+)$/.exec(trait)?.[1]).find(Boolean)
  ?? (item?.system?.range ? item.linkedWeapon?.system?.reload?.value : 0)) || 0;

/** An NPC's weapon that has to be reloaded: { cost, loaded }; null for any other Strike. */
export function npcReload(strike) {
  const actor = actorOf(strike);
  const cost = isNpc(actor) ? reloadOf(strike.item) : 0;
  return cost ? { cost, loaded: kept(actor)[keyOf(strike.item)] !== false } : null;
}

export const setLoaded = (strike, loaded) => actorOf(strike).setFlag(...store(), { [keyOf(strike.item)]: loaded });

/* Shots, however they were rolled: the dock, the sheet, another module */

/** The attack this user just rolled for a monster in a fight, from its card. */
function shotOf(message, userId) {
  if (userId !== globalThis.game.user.id || systemFlags(message).context?.type !== "attack-roll") return null;
  const { actor, item } = message;
  return isNpc(actor) && item?.type === "melee" ? { actor, item } : null;
}

export async function noteShot(message, userId) {
  const { actor, item } = shotOf(message, userId) ?? {};
  if (actor?.combatant?.parent?.started !== true) return;
  const weapon = setting("npcHands") ? weaponBehind(item) : null;
  if (weapon && !handsAreSet(actor)) await actor.changeCarryType(weapon, { carryType: "held", handsHeld: usageHands(weapon) });
  if (!reloadOf(item) || combaterRuns() || kept(actor)[keyOf(item)] === false) return;
  await actor.setFlag(...store(), { [keyOf(item)]: false });
  await actor.setFlag(MODULE_ID, SHOTS, { [keyOf(item)]: message.id });
}

/** Its card was deleted: it wasn't fired. Clearing the whole chat takes nothing back. */
export async function forgetShot(message, options, userId) {
  const { actor, item } = shotOf(message, userId) ?? {};
  if (!actor || options?.deleteAll || combaterRuns() || kept(actor, [MODULE_ID, SHOTS])[keyOf(item)] !== message.id) return;
  await actor.setFlag(...store(), { [keyOf(item)]: true });
}

/** Joining a fight, it had time to load. */
export async function freshFight(combatant, userId) {
  const { actor } = combatant;
  if (userId !== globalThis.game.user.id || !isNpc(actor) || combaterRuns()) return;
  const empty = Object.entries(kept(actor)).filter(([, loaded]) => loaded === false);
  if (empty.length) await actor.setFlag(...store(), Object.fromEntries(empty.map(([key]) => [key, true])));
}

export function registerNpcWeapons() {
  // One after another: a reroll deletes the card and posts a new one straight after.
  let last = Promise.resolve();
  const queue = (run) => { last = last.then(run).catch((error) => console.warn(`${MODULE_ID} | Following an NPC's weapon failed`, error)); };
  Hooks.on("createChatMessage", (message, _options, userId) => queue(() => noteShot(message, userId)));
  Hooks.on("deleteChatMessage", (message, options, userId) => queue(() => forgetShot(message, options, userId)));
  Hooks.on("createCombatant", (combatant, _options, userId) => queue(() => freshFight(combatant, userId)));
}
