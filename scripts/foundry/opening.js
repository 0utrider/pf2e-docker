// What a character does as a fight starts, for free: a stance, Rage, an attunement, a divine spark, and whatever else has
// rolling initiative as its trigger. What was used is kept on the combatant, so it can be taken back; the last choice and
// "every fight" on the actor. Quick-Tempered is left to PF2e Combater and Avoid Notice where they see to it.
import { MODULE_ID } from "../constants.js";
import { choiceUnasked, effectOf, isOpening, isUsed, openingOf, requirementOf } from "../domain/opening.js";
import { itemCost } from "../domain/glyphs.js";
import { setting } from "../settings.js";
import { useActionable } from "./actionable.js";
import { combaterRuns } from "./combater.js";
import { moduleDoes } from "./end-turn.js";
import { cardsNow, cardSince, putOnSelf } from "./self-effect.js";
import { runUntracked } from "./untracked.js";

const [USED, HABITS] = ["opening", "openings"];
const TOGGLES = { attune: "stellar-attunement", spark: "divine-spark" };
const RAGE = "quick-tempered";
const label = (text) => game.i18n.localize(text ?? "");
const textOf = (item) => item.system?.description?.value;
const has = (item, trait) => (item.system?.traits?.value ?? []).includes(trait);
const abilities = (actor) => [...(actor.itemTypes?.action ?? []), ...(actor.itemTypes?.feat ?? [])];
const isOn = (actor, slug) => (actor.itemTypes?.effect ?? []).some((effect) => effect.slug === slug && !effect.isExpired);

export const opens = () => setting("incomingEnabled") && setting("openingCards");

/** Combater has no eye for the Invulnerable Rager, who may rage in heavy armor. */
function rageIsTheirs(actor) {
  if (moduleDoes("pf2e-avoid-notice", "rage")) return true;
  return moduleDoes("pf2e-combater", "enrageBarbariansAtCombatStart") && actor.wornArmor?.category !== "heavy";
}

function mayRage(actor) {
  if (rageIsTheirs(actor) || isOn(actor, "effect-rage") || ["encumbered", "fatigued"].some((slug) => actor.hasCondition?.(slug))) return false;
  return actor.wornArmor?.category !== "heavy" || actor.itemTypes.feat.some(({ slug }) => slug === "invulnerable-rager");
}

/** The stances to choose from: { value, label, hint }. */
const stancesOf = (actor) => abilities(actor).filter((item) => has(item, "stance") && ["action", "free"].includes(itemCost(item)?.type))
  .map((item) => ({ value: item.id, label: item.name, hint: requirementOf(textOf(item)) }));

/** A roll-option toggle with choices, as the sheet shows it. Attuning is always on, so the dock's own list leaves it out. */
function togglesOf(actor, option) {
  return Object.entries(actor.synthetics?.toggles ?? {}).flatMap(([domain, byOption]) => Object.values(byOption ?? {}).filter((one) => one?.option === option).map((one) => ({ ...one, domain: one.domain ?? domain })));
}

function choicesOf(actor, item, does) {
  if (does === "stance") return stancesOf(actor);
  const [toggle] = TOGGLES[does] ? togglesOf(actor, TOGGLES[does]) : [];
  const choices = Object.values(toggle?.suboptions ?? {}).filter(({ value }) => value !== "unattuned").map((one) => ({ value: String(one.value), label: label(one.label ?? one.value), hint: "" }));
  return choices.length ? choices : [{ value: "use", label: item.slug === RAGE ? actor.itemTypes.action.find(({ slug }) => slug === "rage")?.name ?? item.name : item.name, hint: requirementOf(textOf(item)) }];
}

/** The archetype attunes too, but not for free. */
const mayUse = (actor, item) => {
  if (item.slug === RAGE) return mayRage(actor);
  if (item.slug === "attune") return actor.class?.slug === "solarian";
  return item.system?.frequency?.value !== 0;
};

/**
 * What this character can do as it rolls initiative: [{ id, item, name, does, choices, habit, record }]. `when`: "before"
 * the roll or "after" it. `entry`: its combatant.
 */
export function openingsOf(actor, entry, when = "after") {
  if (actor?.type !== "character" || !entry) return [];
  const rolled = entry.flags?.[game.system.id]?.initiativeStatistic;
  const found = abilities(actor).flatMap((item) => {
    const cost = itemCost(item)?.type ?? "passive";
    const opening = openingOf({ slug: item.slug, cost, description: textOf(item) });
    if (opening?.when !== when) return [];
    const record = entry.flags?.[MODULE_ID]?.[USED]?.[item.id] ?? null;
    if (!isUsed(record)) {
      if (!mayUse(actor, item)) return [];
      // Combater asks about reactions itself.
      if (cost === "reaction" && combaterRuns()) return [];
      if (rolled && opening.skills.length && !opening.skills.includes(rolled)) return [];
      // Already counted in the roll.
      if (when === "before" && rollToggle(actor, item)?.checked) return [];
    }
    const choices = choicesOf(actor, item, opening.does);
    return choices.length ? [{ id: item.id, item, name: item.name, does: opening.does, choices, habit: actor.flags?.[MODULE_ID]?.[HABITS]?.[item.id] ?? null, record }] : [];
  });
  // One stance at a time, however many feats let you enter it.
  const stance = found.find(({ does, record }) => does === "stance" && isUsed(record)) ?? found.find(({ does }) => does === "stance");
  return found.filter((one) => one.does !== "stance" || one === stance);
}

/** The checkbox on the sheet that adds an ability to the initiative roll. */
const rollToggle = (actor, item) => Object.values(actor.synthetics?.toggles?.initiative ?? {}).find((one) => one?.itemId === item.id) ?? null;

export const inOpening = (entry) => isOpening({ initiative: entry.initiative, lastTurnEnd: entry.flags?.[game.system.id]?.roundOfLastTurnEnd, defeated: entry.isDefeated ?? entry.defeated });

const keep = (entry, id, record) => entry.setFlag(MODULE_ID, `${USED}.${id}`, record);
const keepHabit = (actor, id, habit) => actor.setFlag(MODULE_ID, `${HABITS}.${id}`, habit);

/** Flips the toggle an ability stands for; returns how it was. */
async function flip(actor, toggle, value = null) {
  const was = { domain: toggle.domain ?? "initiative", option: toggle.option, item: toggle.itemId ?? null, checked: Boolean(toggle.checked), value: Object.values(toggle.suboptions ?? {}).find(({ selected }) => selected)?.value ?? null };
  await actor.toggleRollOption(was.domain, was.option, was.item, true, value);
  return was;
}

/** Uses one. Free whatever the item costs otherwise, and not counted toward a turn. Null when nothing came of it. */
export async function useOpening(actor, entry, opening, value) {
  const { item, does, id } = opening;
  const used = does === "stance" ? actor.items.get(value) : item;
  const choice = opening.choices.find((one) => one.value === value);
  if (!used || !choice) return null;
  const uses = used.system?.frequency?.value ?? null;
  const known = cardsNow();
  const result = await runUntracked(actor, () => useActionable(used, () => game.pf2e.rollItemMacro(used.uuid)));
  if (result === null) return null;
  const card = cardSince(known, used);
  const effect = await putOnSelf(actor, used, effectOf({ selfEffect: used.system?.selfEffect?.uuid, description: textOf(used) }), card);
  const toggle = TOGGLES[does] ? togglesOf(actor, TOGGLES[does]).find((one) => Object.values(one.suboptions ?? {}).some((sub) => String(sub.value) === value)) : rollToggle(actor, item);
  const was = toggle ? await flip(actor, toggle, TOGGLES[does] ? value : null) : null;
  await keep(entry, id, { value, name: choice.label, undone: false, message: card?.id ?? null, effect: effect?.id ?? null, was, uses: uses === null ? null : { item: used.id, value: uses } });
  await keepHabit(actor, id, { ...opening.habit, last: value });
  return true;
}

/** Takes it back: the effect, the choice, the use and its card. */
export async function undoOpening(actor, entry, { id, record }) {
  const { message, effect, was, uses } = record;
  await actor.items.get(effect)?.delete();
  if (was) await actor.toggleRollOption(was.domain, was.option, was.item, was.checked, was.value);
  if (uses) await actor.items.get(uses.item)?.update({ "system.frequency.value": uses.value });
  const card = game.messages.get(message);
  if (card?.canUserModify?.(game.user, "delete")) await card.delete();
  await keep(entry, id, { ...record, undone: true });
}

export const setEveryFight = (actor, { id, habit, record }, always) => keepHabit(actor, id, { ...habit, last: record.value, always });

const under = new Set();
/** Whether it is being done unasked right now, on this computer. */
export const isUnderWay = (entry) => under.has(entry.id);

/** Initiative was rolled on this computer: what the player wants every fight. */
export async function openUnasked(entry, changes, userId) {
  if (userId !== game.user.id || typeof changes.initiative !== "number" || !opens()) return;
  const { actor } = entry;
  if (!actor?.isOwner || !inOpening(entry) || under.has(entry.id)) return;
  const wanted = openingsOf(actor, entry).map((opening) => ({ opening, value: choiceUnasked(opening) })).filter(({ value }) => value !== null);
  if (!wanted.length) return;
  under.add(entry.id);
  try {
    for (const { opening, value } of wanted) await useOpening(actor, entry, opening, value);
  } finally {
    under.delete(entry.id);
  }
}
