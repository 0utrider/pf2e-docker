// What a character does as a fight starts: reading the trigger, what is offered, using it, taking it back, every fight.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const lang = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const localize = (key) => { const text = key.split(".").reduce((at, part) => at?.[part], lang); return typeof text === "string" ? text : key; };
globalThis.foundry ??= { applications: { api: { ApplicationV2: class {} } }, data: { operators: {} } };
globalThis.CONFIG ??= {};
CONFIG.PF2E = { ...CONFIG.PF2E, saves: {}, damageTypes: {} };
globalThis.ui = { notifications: { info() {}, warn() {} } };
globalThis.document ??= { createElement: () => ({ querySelector: () => null }) };
const on = new Set(), used = [], messages = new Map();
const settings = { incomingEnabled: true, openingCards: true, combaterEnabled: true };
messages.contents = [];
messages.map = (fn) => messages.contents.map(fn);
const combat = { id: "c", round: 0, started: false, combatants: [], turns: [], combatant: null };
globalThis.game = {
  ...globalThis.game, system: { id: "pf2e" }, user: { id: "me", isGM: false }, combat, messages,
  modules: { get: (id) => ({ active: on.has(id) }) },
  settings: { get: (scope, key) => (scope === "pf2e-docker" ? settings[key] : on.has(`${scope}.${key}`)) },
  i18n: { lang: "en", localize, format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, name) => data[name]) },
  pf2e: { rollItemMacro: async (uuid) => { used.push(uuid); const message = { id: `m${used.length}`, flags: { pf2e: { origin: { uuid } } }, canUserModify: () => true, delete: async () => messages.delete(message.id) }; messages.set(message.id, message); messages.contents.push(message); return message; } },
};
globalThis.fromUuid = async (uuid) => (uuid ? { slug: uuid.split(".").pop(), constructor: {}, toObject: () => ({ system: { traits: {} } }) } : null);
const { choiceUnasked, effectOf, isOpening, openingOf, requirementOf } = await import("../scripts/domain/opening.js");
const { openUnasked, openingsOf, setEveryFight, undoOpening, useOpening } = await import("../scripts/foundry/opening.js");
const { beforeRoll, openingEntries } = await import("../scripts/ui/opening.js");

const trigger = (text, rest = "") => `<p><strong>Trigger</strong> ${text}</p><hr /><p>${rest}</p>`;
const read = (text, rest, cost = "free") => openingOf({ slug: "x", cost, description: trigger(text, rest) });

test("tells what is used as initiative is rolled, and what before it", () => {
  assert.deepEqual(read("You roll initiative."), { when: "after", does: "use", skills: [] });
  assert.deepEqual(read("You roll initiative or a hazard attacks you.").when, "after");
  assert.deepEqual(read("You roll Diplomacy or Intimidation for initiative.").skills, ["diplomacy", "intimidation"]);
  assert.deepEqual(read("You roll Stealth for initiative.").skills, ["stealth"]);
  assert.equal(read("You're about to roll initiative.").when, "before");
  assert.equal(read("You are about to roll a Perception, Stealth, or Survival check for initiative.").when, "before");
  assert.equal(read("You roll initiative.", "You gain a +2 circumstance bonus to your initiative roll.").when, "before", "too late after the roll");
  for (const none of ["Your turn begins.", "You and your bonded partner roll the same skill for initiative, but get different results.", "An enemy rolls initiative.", ""]) assert.equal(read(none), null, none);
  assert.equal(read("You roll initiative.", "", "passive"), null);
  assert.equal(openingOf({ slug: "delay", cost: "free", description: trigger("Your turn begins.", "You're removed from the initiative order.") }), null);
  assert.deepEqual(openingOf({ slug: "attune", cost: "action", description: "" }), { when: "after", does: "attune", skills: [] });
});

test("reads a stance's effect and needs, and how long the card has a place", () => {
  assert.equal(effectOf({ selfEffect: "a" }), "a");
  assert.equal(effectOf({ description: "@UUID[Compendium.pf2e.feat-effects.Item.q]{Stance: Dread Marshal Stance}" }), "Compendium.pf2e.feat-effects.Item.q");
  assert.equal(effectOf({ description: "@UUID[Compendium.pf2e.feat-effects.Item.q]{Effect: Other}" }), null);
  assert.equal(requirementOf("<p><strong>Requirements</strong> You are unarmored</p><hr /><p>x</p>"), "You are unarmored");
  assert.deepEqual([{ initiative: null }, { initiative: 12 }, { initiative: 0, lastTurnEnd: null }, { initiative: 12, lastTurnEnd: 1 }, { initiative: 12, defeated: true }].map(isOpening), [false, true, true, false, false]);
  const choices = [{ value: "a" }];
  assert.equal(choiceUnasked({ choices, habit: { last: "a", always: true }, record: null }), "a");
  for (const no of [{ habit: { last: "a" } }, { habit: { last: "gone", always: true } }, { habit: { last: "a", always: true }, record: { undone: true } }]) assert.equal(choiceUnasked({ choices, record: null, ...no }), null);
});

const put = (box, path, value) => { const keys = path.split("."), last = keys.pop(); keys.reduce((at, key) => (at[key] ??= {}), box)[last] = value; };
function character(...items) {
  const actor = { uuid: "Actor.a", id: "a", type: "character", name: "Amiri", img: "a.webp", isOwner: true, flags: {}, conditions: new Set(), synthetics: { toggles: {} }, items: new Map(), itemTypes: { action: [], feat: [], effect: [] }, getActiveTokens: () => [], toggled: [] };
  actor.setFlag = async (scope, key, value) => put(actor.flags, `${scope}.${key}`, value);
  actor.hasCondition = (slug) => actor.conditions.has(slug);
  actor.toggleRollOption = async (...args) => actor.toggled.push(args);
  actor.createEmbeddedDocuments = async (_type, [data]) => {
    const effect = { id: `e${actor.itemTypes.effect.length}`, slug: data.slug ?? "made", isExpired: false, delete: async () => { actor.itemTypes.effect = actor.itemTypes.effect.filter((one) => one !== effect); } };
    actor.itemTypes.effect.push(effect);
    actor.items.set(effect.id, effect);
    return [effect];
  };
  for (const { slug, cost = "free", traits = [], description = trigger("You roll initiative."), self = null, type = "feat", name = slug } of items) {
    const item = { id: slug, uuid: `Actor.a.Item.${slug}`, slug, name, type, actor, actionCost: cost === "passive" ? null : { type: cost, value: cost === "action" ? 1 : null }, getOriginData: () => ({ rollOptions: [] }), system: { actionType: { value: cost }, actions: { value: cost === "action" ? 1 : null }, traits: { value: traits }, description: { value: description }, selfEffect: self ? { uuid: self } : null } };
    actor.items.set(slug, item);
    actor.itemTypes[type].push(item);
  }
  const entry = { id: "e", name: "Amiri", actor, initiative: 15, flags: {}, token: null };
  entry.setFlag = async (scope, key, value) => put(entry.flags, `${scope}.${key}`, value);
  combat.combatants = [entry];
  return { actor, entry };
}
const RAGE = { slug: "quick-tempered", type: "action", self: "x.effect-rage" };
const STANCES = [{ slug: "crane-stance", name: "Crane Stance", cost: "action", traits: ["stance"], self: "x.stance-crane", description: "<strong>Requirements</strong> You are unarmored<hr>" }, { slug: "tiger-stance", name: "Tiger Stance", cost: "action", traits: ["stance"] }];
const cards = (acts = () => true) => openingEntries(() => true, acts, 1, combat);
const click = (entry, action, data) => entry.does(action, null, { dataset: data });

test("a stance: chosen, on, kept every fight, and taken back", async () => {
  const { actor, entry } = character({ slug: "reflexive-stance", name: "Reflexive Stance" }, { slug: "opening-stance", name: "Opening Stance" }, ...STANCES);
  const [card] = cards();
  assert.match(card.html, /Enter a stance/);
  assert.match(card.html, /Crane Stance.*Tiger Stance/s);
  assert.match(card.html, /needs: You are unarmored/);
  assert.doesNotMatch(card.html, /docker-in-go/, "nothing stands out before a first choice");
  assert.equal(openingsOf(actor, entry).length, 1, "one stance, though two feats allow it");
  await click(card, "opening", { opening: "reflexive-stance", value: "crane-stance" });
  assert.equal(used.at(-1), "Actor.a.Item.crane-stance");
  assert.equal(actor.itemTypes.effect.length, 1);
  const [done] = cards();
  assert.ok(done.settled);
  assert.match(done.html, /In Crane Stance/);
  await click(done, "everyFight", { opening: "reflexive-stance" });
  assert.deepEqual(actor.flags["pf2e-docker"].openings["reflexive-stance"], { last: "crane-stance", always: true });
  await click(done, "undoOpening", { opening: "reflexive-stance" });
  assert.equal(actor.itemTypes.effect.length, 0);
  assert.match(cards()[0].html, /docker-in-go[^>]*data-value="crane-stance"/, "the last choice stands out");
  // Moved in the order: it isn't done again.
  const before = used.length;
  await openUnasked(entry, { initiative: 3 }, "me");
  assert.equal(used.length, before);
  // The next fight.
  entry.flags = {};
  await openUnasked(entry, { initiative: 20 }, "someone");
  assert.equal(used.length, before, "on the computer that rolled, only");
  await openUnasked(entry, { initiative: 20 }, "me");
  assert.equal(used.length, before + 1);
  assert.match(cards()[0].html, /In Crane Stance.*docker-on/s);
});

test("Rage is left to Combater, and to who can't", () => {
  const { actor, entry } = character(RAGE, { slug: "rage", name: "Rage", type: "action", cost: "action", description: "" });
  const names = () => openingsOf(actor, entry).flatMap(({ choices }) => choices.map(({ label }) => label));
  assert.deepEqual(names(), ["Rage"]);
  for (const slug of ["encumbered", "fatigued"]) { actor.conditions.add(slug); assert.deepEqual(names(), []); actor.conditions.clear(); }
  actor.wornArmor = { category: "heavy" };
  assert.deepEqual(names(), []);
  actor.itemTypes.feat.push({ slug: "invulnerable-rager", system: {} });
  assert.deepEqual(names(), ["Rage"]);
  actor.wornArmor = null;
  on.add("pf2e-combater").add("pf2e-combater.enrageBarbariansAtCombatStart");
  assert.deepEqual(names(), []);
  on.clear();
});

test("several at once share a card; reactions are Combater's; a skill in the trigger counts", async () => {
  const { actor, entry } = character(RAGE, { slug: "recognize-ambush", name: "Recognize Ambush" }, { slug: "rush", cost: "reaction", name: "Rush" }, { slug: "kill", name: "One Kill", description: trigger("You roll Stealth for initiative.") });
  entry.flags.pf2e = { initiativeStatistic: "perception" };
  const [card] = cards();
  assert.match(card.html, /The fight begins/);
  assert.match(card.html, /Recognize Ambush.*Rush/s);
  assert.doesNotMatch(card.html, /One Kill/);
  entry.flags.pf2e.initiativeStatistic = "stealth";
  assert.match(cards()[0].html, /One Kill/);
  on.add("pf2e-combater");
  assert.doesNotMatch(cards()[0].html, /Rush/);
  on.clear();
  await useOpening(actor, entry, openingsOf(actor, entry)[0], "use");
  assert.ok(!cards()[0].settled);
  entry.flags.pf2e.roundOfLastTurnEnd = 1;
  assert.deepEqual(cards(), [], "gone with the first turn");
  entry.flags.pf2e = {};
  assert.deepEqual(cards(() => false), []);
  settings.openingCards = false;
  assert.deepEqual(cards(), []);
  settings.openingCards = true;
});

test("attuning picks photon or graviton, and goes back to what it was", async () => {
  const { actor, entry } = character({ slug: "attune", name: "Attune", type: "action", cost: "action", description: "" });
  actor.synthetics.toggles.all = { "stellar-attunement": { option: "stellar-attunement", domain: "all", itemId: "sa", checked: true, alwaysActive: true, suboptions: [{ value: "graviton", label: "Graviton" }, { value: "photon", label: "Photon" }, { value: "unattuned", label: "Unattuned", selected: true }] } };
  assert.deepEqual(openingsOf(actor, entry), [], "not for the archetype");
  actor.class = { slug: "solarian" };
  const [one] = openingsOf(actor, entry);
  assert.deepEqual(one.choices.map(({ value }) => value), ["graviton", "photon"]);
  await useOpening(actor, entry, one, "photon");
  assert.deepEqual(actor.toggled.at(-1), ["all", "stellar-attunement", "sa", true, "photon"]);
  await undoOpening(actor, entry, openingsOf(actor, entry)[0]);
  assert.deepEqual(actor.toggled.at(-1), ["all", "stellar-attunement", "sa", true, "unattuned"]);
  await setEveryFight(actor, openingsOf(actor, entry)[0], true);
  assert.equal(actor.flags["pf2e-docker"].openings.attune.always, true);
});

test("before the roll: ticks the sheet's checkbox, and is not offered once ticked", async () => {
  const { actor, entry } = character({ slug: "swaggering-initiative", name: "Swaggering Initiative", description: trigger("You are about to roll initiative.") });
  entry.initiative = null;
  assert.deepEqual(cards(), []);
  assert.match(beforeRoll(actor, entry), /Before you roll.*Swaggering Initiative/s);
  const toggle = { option: "swaggering-initiative", domain: "initiative", itemId: "swaggering-initiative", checked: false };
  actor.synthetics.toggles.initiative = { "swaggering-initiative": toggle };
  await useOpening(actor, entry, openingsOf(actor, entry, "before")[0], "use");
  assert.deepEqual(actor.toggled.at(-1), ["initiative", "swaggering-initiative", "swaggering-initiative", true, null]);
  assert.match(beforeRoll(actor, entry), /fa-check/);
  entry.flags = {};
  toggle.checked = true;
  assert.equal(beforeRoll(actor, entry), "");
});
