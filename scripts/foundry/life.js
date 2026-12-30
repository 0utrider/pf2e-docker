// Dying, with the system: it changes hit points, but neither gives Dying at 0 nor wakes anyone who is healed. This does, for
// damage and healing applied from Docker: what is about to be applied is announced here, and the system's own message about it
// says when it is done. Undoing it, from a card or the chat, takes the conditions back too. PF2e Workbench can do the same; each
// part it does is left to it.
import { MODULE_ID } from "../constants.js";
import { lifeAfter } from "../domain/life.js";
import { setting } from "../settings.js";
import { WORKBENCH } from "./end-turn.js";
import { dropHeld, dropsOf, takeBack } from "./held-items.js";
import { become } from "./recovery.js";

const FLAG = "life";
const HP = "system.attributes.hp.value";
const SLUGS = ["dying", "wounded", "unconscious"];
/** Not a condition: what falls from its hands. */
const DROPS = "drops";
// Applying takes a moment, more so through another module's button.
const SOON = 10 * 1000;
// How long Workbench gets to give Wounded as Dying goes.
const OTHERS = 1500;
/** What is being applied right now, by actor: [{ at, …plan }]. */
const expected = new Map();
/** What the user left out, by damage message and actor: the conditions. */
const left = new Map();
const undoing = new Set();

const flagsOf = (message) => message.flags?.[game.system.id] ?? {};
const value = (actor, slug) => (slug === "unconscious" ? Number(Boolean(actor.hasCondition?.(slug))) : actor.getCondition?.(slug)?.value ?? 0);

/** Whether Workbench does something, by its setting: on, or a choice that isn't a "no". */
function workbench(key) {
  if (!game.modules.get(WORKBENCH)?.active) return false;
  try {
    const set = game.settings.get(WORKBENCH, key);
    return set === true || (typeof set === "string" && set !== "" && !set.startsWith("no"));
  } catch {
    return false;
  }
}

/** The conditions Docker sees to for a change of this kind. */
function ours(kind) {
  if (kind === "down") return workbench("autoGainDyingAtZeroHP") ? [] : ["dying", "unconscious"];
  if (kind === "worse") return workbench("autoGainDyingIfTakingDamageWhenAlreadyDying") ? [] : ["dying"];
  return [["dying", "autoRemoveDyingAtGreaterThanZeroHP"], ["wounded", "giveWoundedWhenDyingRemoved"], ["unconscious", "autoRemoveUnconsciousAtGreaterThanZeroHP"]].filter(([, key]) => !workbench(key)).map(([slug]) => slug);
}

const has = (options, option) => [...(options ?? [])].includes(option);
/** What a damage message says of how it hurts: { crit, nonlethal, deadly }. `save`: what was rolled against it; `index`: which of its rolls. */
export function howOf(message, { save = null, index = 0 } = {}) {
  const { context, origin } = flagsOf(message);
  const options = [...(context?.options ?? []), ...(origin?.rollOptions ?? []).map((option) => option.replace(/^origin:item:/, "item:"))];
  return {
    // The splash is no critical hit, whatever the attack was.
    crit: save ? save.outcome === "criticalFailure" : index === 0 && context?.outcome === "criticalSuccess",
    nonlethal: has(options, "item:trait:nonlethal"),
    deadly: has(options, "item:trait:death") || (has(options, "item:type:spell") && has(options, "item:slug:disintegrate")),
    deathEffect: has(options, "item:trait:death"),
  };
}

/** What `loss` does to a character: { kind, dead, why, marks: [{ slug, from, to }] }, or null. `hp`: { now, then, max }. What it drops is a mark too, with its `items`. */
export function foreseeLife(actor, { hp, loss, crit = false, nonlethal = false, deadly = false, deathEffect = false }) {
  if (actor?.type !== "character" || !hp?.max || !setting("damageDying")) return null;
  const { dying = {}, wounded = {} } = actor.system.attributes;
  const spared = deathEffect && actor.attributes?.immunities?.some(({ type }) => type === "death-effects");
  const kills = deadly && !spared;
  const now = Object.fromEntries(SLUGS.map((slug) => [slug, value(actor, slug)]));
  const life = { hp: hp.now, then: hp.then, max: hp.max + (actor.attributes?.hp?.sp?.max ?? 0), loss, dying: now.dying, dyingMax: dying.max ?? 4, wounded: now.wounded, woundedMax: wounded.max ?? 3, unconscious: Boolean(now.unconscious) };
  const next = lifeAfter(life, { crit, nonlethal, deadly: kills });
  if (!next) return null;
  const doing = ours(next.kind);
  const marks = SLUGS.filter((slug) => doing.includes(slug)).map((slug) => ({ slug, from: now[slug], to: Number(next[slug]) })).filter(({ from, to }) => from !== to)
    // Dying brings Unconscious along, and takes it away.
    .filter(({ slug }) => slug !== "unconscious" || now.dying === next.dying);
  const items = next.kind === "down" ? dropsOf(actor) : [];
  if (items.length) marks.push({ slug: DROPS, from: 0, to: 1, items });
  if (!marks.length) return null;
  const why = next.dead && kills ? "Death" : next.dead && loss >= life.max * 2 ? "Massive" : next.kind === "up" ? null : !next.dying ? "Nonlethal" : crit ? "Critical" : null;
  return { kind: next.kind, dead: next.dead, why, marks };
}

const placeOf = (message, actor) => `${message}|${actor}`;
/** What the user left out of what a message's damage does to a creature. */
export const leftOut = (message, actor) => left.get(placeOf(message, actor)) ?? new Set();
/** What damage does to a creature, with what the user left out marked `out`. Whoever stays up drops nothing. */
export function chosen(life, message, actor) {
  if (!life) return life;
  const out = leftOut(message, actor);
  const marks = life.marks.map((mark) => ({ ...mark, out: out.has(mark.slug) }));
  const falls = marks.filter(({ slug }) => slug !== DROPS);
  const staysUp = falls.length > 0 && falls.every((mark) => mark.out);
  return { ...life, marks: marks.filter(({ slug }) => slug !== DROPS || !staysUp) };
}
/** Leaves a condition out, or puts it back in. */
export function leaveOut(message, actor, slug) {
  const out = new Set(leftOut(message, actor));
  if (!out.delete(slug)) out.add(slug);
  left.set(placeOf(message, actor), out);
}

/** Says that damage or healing is about to be applied: { loss, crit, nonlethal, deadly, message }, `message` being the id of the roll. */
export function expectLife(actor, plan) {
  if (actor?.type !== "character" || !setting("damageDying")) return;
  const waiting = (expected.get(actor.uuid) ?? []).filter(({ at }) => Date.now() - at < SOON);
  expected.set(actor.uuid, [...waiting, { at: Date.now(), ...plan }]);
}

/** Applies damage or healing (less than 0) that no card is about. */
export function applyWithLife(actor, { damage, token }) {
  expectLife(actor, { loss: typeof damage === "number" ? damage : damage.total });
  return actor.applyDamage({ damage, token });
}

/** The system says damage or healing was applied: what was announced comes with it. */
export async function noteLife(message, userId) {
  const { context, appliedDamage: applied } = flagsOf(message);
  if (userId !== game.user.id || context?.type !== "damage-taken") return;
  const uuid = applied?.uuid ?? message.token?.actor?.uuid ?? message.actor?.uuid;
  const plan = expected.get(uuid)?.shift();
  if (!plan || !applied || Date.now() - plan.at >= SOON) return;
  const actor = fromUuidSync(uuid, { strict: false });
  if (!actor?.isOwner) return;
  const lost = applied.updates.find(({ path }) => path === HP)?.value ?? 0;
  const { value: then, max } = actor.hitPoints;
  // At 0 hit points there is nothing to lose: whether it hurt is what was foreseen.
  const loss = applied.shield ? applied.updates.reduce((sum, { value: n }) => sum + n, 0) : plan.loss;
  const life = chosen(foreseeLife(actor, { ...plan, hp: { now: then + lost, then, max }, loss }), plan.message, uuid);
  const marks = life?.marks.filter(({ out }) => !out).map(({ out: _out, ...mark }) => mark) ?? [];
  if (!marks.length) return;
  const was = Object.fromEntries(SLUGS.map((slug) => [slug, value(actor, slug)]));
  for (const { slug, to } of marks.filter(({ slug }) => slug !== DROPS)) await turn(actor, slug, to);
  const drops = marks.find(({ slug }) => slug === DROPS);
  if (drops) was.held = await dropHeld(actor, drops.items);
  // Knocked out before it was dying, or in some other way than by it.
  if (life.kind === "up" && marks.some(({ slug }) => slug === "dying") && ours("up").includes("unconscious")) await turn(actor, "unconscious", 0);
  await message.update({ [`flags.${MODULE_ID}.${FLAG}`]: { was, marks, dead: life.dead, loss } });
}

async function turn(actor, slug, to) {
  if (slug !== "unconscious") return become(actor, slug, to);
  if (Boolean(to) === Boolean(actor.hasCondition(slug))) return undefined;
  return to ? actor.increaseCondition(slug) : actor.decreaseCondition(slug, { forceRemove: true });
}

/** What came with damage or healing that was applied, and wasn't undone: { marks, dead, loss }, `loss` being what the damage came to where there were no hit points left. `taken`: the messages that say so. */
export function becameOf(taken) {
  const notes = taken.filter((message) => !flagsOf(message).appliedDamage?.isReverted).map((message) => message.flags?.[MODULE_ID]?.[FLAG]).filter(Boolean);
  return { done: true, marks: notes.flatMap(({ marks }) => marks), dead: notes.some(({ dead }) => dead), loss: notes.reduce((sum, { loss = 0 }) => sum + loss, 0) };
}

/** Undone: the conditions are what they were before. */
export async function restoreLife(message) {
  const kept = message.flags?.[MODULE_ID]?.[FLAG];
  const actor = kept && fromUuidSync(flagsOf(message).appliedDamage?.uuid, { strict: false });
  if (!actor?.isOwner || kept.back || undoing.has(message)) return;
  undoing.add(message);
  try {
    const wounded = value(actor, "wounded");
    await become(actor, "dying", kept.was.dying);
    if (kept.marks.some(({ slug, to }) => slug === "dying" && to) && !kept.was.dying && workbench("giveWoundedWhenDyingRemoved")) {
      for (const until = Date.now() + OTHERS; value(actor, "wounded") === wounded && Date.now() < until;) await new Promise((done) => setTimeout(done, 100));
    }
    await become(actor, "wounded", kept.was.wounded);
    await turn(actor, "unconscious", kept.was.unconscious);
    await takeBack(actor, kept.was.held ?? []);
    await message.update({ [`flags.${MODULE_ID}.${FLAG}.back`]: true });
  } finally {
    undoing.delete(message);
  }
}

export function registerLife() {
  Hooks.on("createChatMessage", (message, _options, userId) => void noteLife(message, userId));
  Hooks.on("updateChatMessage", (message, change, _options, userId) => {
    if (userId === game.user.id && change.flags?.[game.system.id]?.appliedDamage?.isReverted) void restoreLife(message);
  });
}
