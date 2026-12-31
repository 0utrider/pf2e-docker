// An attack's damage on its way to creatures, for its card: whom it is about, what it would do to them, and taking
// it back. The card is in ui/dealt.js; the damage itself is applied as every other card does it, in foundry/incoming.js.
import { expectedLoss, hpAfter } from "./iwr.js";
import { scaled } from "./scaled.js";

const TOOLBELT = "pf2e-toolbelt";
// Splash reaches the creatures next to the target.
const SPLASH = 5;

/** Next to `token`, on the same scene. `token` and what comes back are documents. */
export function beside(token) {
  const placed = token.object;
  if (!placed?.distanceTo) return [];
  return token.parent.tokens.filter((other) => other !== token && other.actor?.hitPoints?.max && !other.actor.isDead && other.object && placed.distanceTo(other.object) <= SPLASH);
}

/**
 * Whom an attack's damage is about: [{ actor, token, rolls, applied }]: `rolls` are the places of theirs in the message.
 * `targets`, `splashed` and `applied` ({ token id: { place: true } }) are as Toolbelt has them. `near`: who stood next to
 * the target when it was rolled.
 */
export function struck(message, { target, targets = [], splashed = [], applied = {}, near = null }) {
  const splash = message.rolls.flatMap((roll, index) => (roll.options?.splashOnly ? [index] : []));
  // What splashes hits one creature; others targeted with it are only splashed.
  const main = target && (splash.length || !targets.length) ? [target] : targets;
  const seen = new Set();
  const rows = (tokens, rolls) => tokens.filter((token) => token.actor?.hitPoints && !seen.has(token.actor.uuid) && seen.add(token.actor.uuid))
    .map((token) => ({ actor: token.actor.uuid, token, rolls, applied: rolls.every((index) => applied?.[token.id]?.[index]) }));
  const hit = rows(main, [0]);
  // The first roll has the target's own share of the splash in it.
  return [...hit, ...(splash.length ? rows([...targets, ...(splashed.length ? splashed : near ?? main.flatMap(beside))], splash) : [])];
}

/** Whether a creature is healed by a kind of healing: vitality heals the living, void the undead. */
function mends(actor, type) {
  if (!actor.hitPoints?.max) return false;
  if (type === "vitality") return actor.modeOfBeing === "living" && !actor.isAffectedBy("vitality");
  return type !== "void" || (!actor.isAffectedBy("void") && ["living", "undead"].includes(actor.modeOfBeing));
}

/**
 * Whom a spell's damage or healing is about when nobody rolls for it, neither an attack nor a save: { heals, rows }, or null.
 * What both heals and harms, as Heal does, is here for the caster's side; its enemies save.
 */
export function unrolled(message, spell, targets) {
  const [roll] = message.rolls;
  if (spell?.type !== "spell" || !(roll?.total > 0)) return null;
  const heals = Boolean(roll.kinds?.has("healing"));
  const both = heals && roll.kinds.has("damage");
  if (!heals && spell.system.defense?.save) return null;
  const type = roll.instances?.[0]?.type;
  const caster = message.actor;
  const seen = new Set();
  const rows = targets.filter(({ actor }) => actor?.hitPoints && !seen.has(actor.uuid) && seen.add(actor.uuid)
    && (!heals || mends(actor, type)) && (!both || !caster || actor.alliance === caster.alliance));
  return rows.length ? { heals, rows: rows.map((token) => ({ actor: token.actor.uuid, token, rolls: [0], applied: false })) } : null;
}

/**
 * Whom a potion or the like heals: { heals, rows }, or null. The allies targeted, or else whoever used it: a foe is often
 * still targeted from the attack before.
 */
export function remedied(message, targets, user) {
  const [roll] = message.rolls;
  if (!(roll?.total > 0) || !roll.kinds?.has("healing")) return null;
  const allies = targets.filter(({ actor }) => actor && user?.actor && actor.alliance === user.actor.alliance);
  const type = roll.instances?.[0]?.type;
  const seen = new Set();
  const rows = (allies.length ? allies : [user]).filter((token) => token?.actor && !seen.has(token.actor.uuid) && seen.add(token.actor.uuid) && mends(token.actor, type));
  return rows.length ? { heals: true, rows: rows.map((token) => ({ actor: token.actor.uuid, token, rolls: [0], applied: false })) } : null;
}

/** What `message` heals a row's creature for, as outcomeOf() has it. */
export function healedOf(message, { token: { actor } }) {
  const { total } = message.rolls[0];
  const hp = actor.hitPoints;
  const received = [actor.synthetics?.modifiers, actor.synthetics?.damageDice].some((map) => map?.["healing-received"]?.length);
  return { total, why: [], sure: !received, hp: { now: hp.value, then: Math.min(hp.max, hp.value + total), max: hp.max } };
}

const damageRolls = (message, row) => row.rolls.map((index) => message.rolls[index]).filter((roll) => typeof roll?.alter === "function");

/** What `share` of the damage would do to a row's creature: { total, why: [{ kind, label }], sure, hp }. `options`: what it is applied with. */
export function outcomeOf(message, row, share, options) {
  const parts = damageRolls(message, row).map((roll) => expectedLoss(row.token.actor, scaled(roll, share), options));
  const total = parts.reduce((sum, part) => sum + part.total, 0);
  return { total, why: parts.flatMap((part) => part.why).filter((entry, at, all) => all.findIndex(({ kind, label }) => kind === entry.kind && label === entry.label) === at), sure: parts.every((part) => part.sure), hp: hpAfter(row.token.actor, total) };
}

/** What was rolled, by kind: "14 piercing + 1d6 persistent fire". */
export function rolledText(message, rolls, typeName) {
  return rolls.flatMap((index) => message.rolls[index]?.instances ?? []).filter((instance) => instance.persistent || instance.total > 0)
    .map((instance) => (instance.persistent ? instance.formula : `${instance.total} ${typeName(instance.type)}`)).join(" + ");
}

const appliedOf = (taken) => taken?.flags?.[game.system.id]?.appliedDamage ?? null;

/** What a creature lost, from the messages that say so. Healing counts as less than nothing. */
export const lost = (taken) => taken.reduce((sum, message) => sum + (appliedOf(message)?.updates ?? []).reduce((n, { value }) => n + value, 0), 0);

export const canUndo = (taken) => taken.some((message) => appliedOf(message) && !appliedOf(message).isReverted);

/** Toolbelt's own marks for a creature's damage. */
const marksOf = (message, token) => message.flags?.[TOOLBELT]?.targetHelper?.applied?.[token.id] ?? null;

/** Whether this user can take a row's damage back: a player can't change what the GM applied, or a mark on another's roll. */
export const mayUndo = (damageMessage, { token, taken }) => canUndo(taken) && taken.every((message) => message.canUserModify(game.user, "update"))
  && (!marksOf(damageMessage, token) || damageMessage.canUserModify(game.user, "update"));

/** Takes the damage back, as the chat's own button does. The system stands a creature it felled up again. */
export async function undoDamage(damageMessage, row) {
  const { token } = row;
  const { actor } = token;
  if (!actor?.isOwner) return;
  for (const message of row.taken.filter((m) => appliedOf(m) && !appliedOf(m).isReverted).reverse()) {
    await actor.undoDamage(appliedOf(message));
    const box = document.createElement("template");
    box.innerHTML = message.content;
    box.content.querySelector("span.statements")?.classList.add("reverted");
    box.content.querySelector("[data-action=revertDamage]")?.remove();
    await message.update({ [`flags.${game.system.id}.appliedDamage.isReverted`]: true, content: box.innerHTML });
  }
  // Toolbelt marks its own rows as done.
  const done = marksOf(damageMessage, token);
  if (done) await damageMessage.update({ [`flags.${TOOLBELT}.targetHelper.applied.${token.id}`]: Object.fromEntries(Object.keys(done).map((index) => [index, false])) });
}
