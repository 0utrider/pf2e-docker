// The flat checks for a target that is hard to see, and for actions that being grabbed or stupefied can disrupt. Whoever
// rolls the attack notes on its message which check it takes, as that can change right after. The check is a roll of its
// own in the chat, tied to the attack by an option, so everyone's card says the same. The cards are in ui/attacks.js and
// ui/flat-check.js.
import { MODULE_ID } from "../constants.js";
import { disruption, sightCheck } from "../domain/flat-check.js";
import { setting } from "../settings.js";
import { untrackedInCombater } from "./combater.js";
import { turnFor } from "./economy-store.js";
import { holderOf, holdOn } from "./escape.js";
import { contextOf, targetOf } from "./roll-facts.js";
import { visibilityFrom } from "./visioner.js";

/** On an attack's message: { id, why, dc }. On a check's: what it would disrupt, and that the GM counts it anyway. */
const FLAG = "flat";
const DISRUPTS = "disrupts";
const COUNTS = "counts";
const FOR = "docker:flat-for:";
const ATTACKS = new Set(["attack-roll", "spell-attack-roll"]);
const GOOD = new Set(["success", "criticalSuccess"]);
const SIGHT = ["concealed", "hidden", "undetected", "unnoticed"];
const LOOK_BACK = 60;
const MAX_AGE = 3 * 60 * 1000;

const slugOf = (item) => item.slug ?? game.pf2e.system.sluggify(item.name);
const flagOf = (message, key) => message?.flags?.[MODULE_ID]?.[key] ?? null;

/** Whether Docker asks for these checks. PF2e Flatcheck Helper does so by itself. */
export const flatOn = () => Boolean(setting("incomingEnabled") && setting("incomingShow") && setting("flatChecks") && !game.modules.get("pf2e-flatcheck-helper")?.active);

/** By creature: the check its latest attack took, which a reroll of that attack keeps. */
const latest = new Map();

/** Before an attack roll is posted: notes the flat check it takes. */
export function keepFlat(message) {
  if (message.author?.id !== game.user.id) return;
  const id = [...(contextOf(message)?.options ?? [])].find((option) => option.startsWith(FOR))?.slice(FOR.length);
  if (id && disrupted.has(id)) return void message.updateSource({ [`flags.${MODULE_ID}.${DISRUPTS}`]: disrupted.get(id).about });
  if (!flatOn() || !ATTACKS.has(contextOf(message)?.type)) return;
  const { actor } = message;
  const target = targetOf(message);
  if (!actor || !target || target.actor === actor) return;
  const flat = contextOf(message).isReroll ? latest.get(actor.uuid) : flatFor(actor, message.token, target);
  if (flat) message.updateSource({ [`flags.${MODULE_ID}.${FLAG}`]: flat });
}

function flatFor(actor, token, target) {
  // Visioner's word goes over the conditions, the attacker's dazzled and blinded too: it has reckoned with them.
  const known = visibilityFrom(token, target.token);
  const check = sightCheck({
    ...(known ? { seen: [known] } : { seen: SIGHT.filter((slug) => target.actor.hasCondition?.(slug)), dazzled: actor.hasCondition?.("dazzled"), blinded: actor.hasCondition?.("blinded") }),
    blindFight: (actor.itemTypes?.feat ?? []).some((feat) => slugOf(feat) === "blind-fight"),
  });
  return check && { id: foundry.utils.randomID(), ...check };
}

/** The creatures using something from the dock right now: their flat checks are rolled along. */
const alongside = new Map();

/** Runs `use`, a click on the dock or a card: the flat check of an attack made meanwhile needs no click of its own. */
export async function withFlatCheck(actor, use) {
  const key = actor?.uuid;
  alongside.set(key, (alongside.get(key) ?? 0) + 1);
  try {
    return await use();
  } finally {
    alongside.set(key, alongside.get(key) - 1);
  }
}

/** An attack is in the chat: remembers its flat check, and rolls it when the attack came from the dock. */
export function noteFlat(message, userId) {
  if (!ATTACKS.has(contextOf(message)?.type) || !message.actor) return;
  const { uuid } = message.actor;
  latest.set(uuid, flagOf(message, FLAG));
  if (userId === game.user.id && alongside.get(uuid) && flatOf(message)?.state === "open") void rollFlat(message);
}

const checkFor = (id) => game.messages.contents.findLast((message) => contextOf(message)?.type === "flat-check" && contextOf(message).options?.includes(FOR + id)) ?? null;

/** What an attack's flat check came to: { id, why, dc, state, total, counts, check }, or null when it takes none. `state`: "open", "passed" or "failed"; `counts`: failed, but the GM counts it. */
export function flatOf(message) {
  const flat = flagOf(message, FLAG);
  if (!flat) return null;
  const check = checkFor(flat.id);
  const counts = Boolean(flagOf(check, COUNTS));
  const state = !check ? "open" : counts || GOOD.has(contextOf(check).outcome) ? "passed" : "failed";
  return { ...flat, state, counts, check, total: check?.rolls[0]?.total ?? null };
}

/** Whether an attack gets to its target as far as its flat check goes. */
export const reaches = (message) => (flatOf(message)?.state ?? "passed") === "passed";

const modeOf = (message) => (message?.blind ? "blind" : message?.whisper?.length ? "gm" : "public");

async function roll(actor, token, { id, dc }, mode = "public") {
  const { Check, CheckModifier } = game.pf2e;
  const title = game.i18n.localize("PF2E.FlatCheck");
  return Check.roll(new CheckModifier("flat", { modifiers: [] }), {
    actor, token, type: "flat-check", title, dc: { value: dc, visible: true }, options: new Set([FOR + id]), skipDialog: true, messageMode: mode,
  });
}

/** Rolls an attack's flat check, seen by whoever sees the attack. */
export const rollFlat = (message) => roll(message.actor, message.token, flagOf(message, FLAG), modeOf(message));

/** The GM's word over a failed check. */
export const countAnyway = (check) => check.setFlag(MODULE_ID, COUNTS, true);

/** By the check's id, on the computer that rolled it: { about, run }, `run` being what the check stopped. */
const disrupted = new Map();

/**
 * Rolls the flat check an action takes while its creature is grabbed or stupefied. True when that disrupts it: `run`,
 * which would do it, is kept for when the GM counts it anyway. `spell`: whether it is one being cast.
 */
export async function isDisrupted(actor, { item, manipulate, spell = false }, run) {
  const check = disruption({ manipulate, spell, grabbed: actor.hasCondition?.("grabbed"), stupefied: actor.getCondition?.("stupefied")?.value ?? 0 });
  if (!check || !flatOn()) return false;
  const id = foundry.utils.randomID();
  const hold = check.why === "grabbed" ? holdOn(actor) : null;
  const holder = hold && holderOf(actor, hold);
  disrupted.set(id, { about: { id, ...check, name: item.name, img: item.img, kind: spell ? "spell" : "action", by: holder && !holder.hidden ? holder.name : "" }, run });
  const rolled = await roll(actor, actor.token ?? actor.getActiveTokens(true, true)[0] ?? null, { id, dc: check.dc });
  const failed = Boolean(rolled) && !GOOD.has(contextOf(checkFor(id))?.outcome);
  if (!failed) disrupted.delete(id);
  return failed;
}

const turnNow = () => (game.combat?.started ? `${game.combat.id}:${game.combat.round}:${game.combat.combatant?.id}` : null);
/** The turn each disrupting check was made in, seen as it came. */
const madeIn = new Map();

/** Notes a check that can disrupt something, as it comes. */
export function noteDisruption(message) {
  if (flagOf(message, DISRUPTS)) madeIn.set(message.id, { turn: turnNow(), at: Date.now() });
}

/** What was disrupted this turn: [{ message, actor, token, about, total, counts, run }]. `run` only where it can still be done. */
export function disruptions(now = Date.now()) {
  return game.messages.contents.slice(-LOOK_BACK).flatMap((message) => {
    const about = flagOf(message, DISRUPTS);
    const made = madeIn.get(message.id);
    if (!about || !message.actor || GOOD.has(contextOf(message)?.outcome) || !made || made.turn !== turnNow() || (!made.turn && now - made.at > MAX_AGE)) return [];
    const token = message.token ?? { name: message.actor.name, texture: { src: message.actor.img } };
    return [{ message, actor: message.actor, token, about, total: message.rolls[0]?.total ?? null, counts: Boolean(flagOf(message, COUNTS)), run: disrupted.has(about.id) }];
  });
}

/** Does what was disrupted after all. It is paid for already. */
export async function doAnyway({ actor, about }) {
  const kept = disrupted.get(about.id);
  if (!kept) return;
  disrupted.delete(about.id);
  const combatant = turnFor(actor)?.combatant;
  await (combatant ? untrackedInCombater(combatant, kept.run) : kept.run());
}
