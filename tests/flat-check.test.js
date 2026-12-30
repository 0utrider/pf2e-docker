// Flat checks: which one an attack or an action takes, what the attack's card says of it, and who a card is about on the map.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { attackOffer } from "../scripts/domain/attacks.js";
import { disruption, sightCheck } from "../scripts/domain/flat-check.js";

const lang = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const localize = (key) => { const text = key.split(".").reduce((at, part) => at?.[part], lang); return typeof text === "string" ? text : key; };
const settings = { incomingEnabled: true, incomingShow: true, flatChecks: true, cardOutlines: true };
const modules = new Map();
const auto = {};
globalThis.canvas = { tokens: { get: (id) => (id ? { id } : undefined) } };
const messages = [];
const rolled = [];
let outcome = "success";
globalThis.foundry = { ...globalThis.foundry, applications: { api: { ApplicationV2: class {} } }, utils: { escapeHTML: (text) => text, randomID: () => `id${messages.length}` } };
globalThis.Hooks ??= { callAll() {}, on() {} };
globalThis.fromUuidSync = (uuid) => tokens[uuid] ?? null;
globalThis.CONFIG = { PF2E: { conditionTypes: { concealed: "Concealed", hidden: "Hidden", grabbed: "Grabbed", stupefied: "Stupefied" } } };
globalThis.game = {
  ...globalThis.game, user: { id: "me", isGM: false }, modules, system: { id: "pf2e" }, combat: null, combats: [], users: [],
  messages: { contents: messages, get: (id) => messages.find((message) => message.id === id) },
  settings: { get: (id, key) => (id === "pf2e-visioner" ? auto[key] : settings[key]) },
  i18n: { localize, format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (_all, name) => data[name]) },
  pf2e: {
    system: { sluggify: (name) => name.toLowerCase().replaceAll(" ", "-") },
    CheckModifier: class {},
    Check: { roll: async (_modifier, context) => { rolled.push(context); post({ actor: context.actor, type: "flat-check", options: [...context.options], outcome, total: 9 }); return {}; } },
  },
};
const { doAnyway, disruptions, flatOf, isDisrupted, keepFlat, noteDisruption, noteFlat, reaches, withFlatCheck } = await import("../scripts/foundry/flat-check.js");
const { disruptedCard, flatLine } = await import("../scripts/ui/flat-check.js");
const { attackCard } = await import("../scripts/ui/attacks.js");
const { marksFor } = await import("../scripts/ui/pointing.js");

const creature = (name, conditions = {}) => ({ uuid: name, name, img: "", hasCondition: (slug) => slug in conditions, getCondition: (slug) => (slug in conditions ? { slug, value: conditions[slug] } : null), itemTypes: { feat: [] }, flags: {}, getActiveTokens: () => [] });
const tokens = { goblin: { id: "g", name: "Goblin", actor: creature("Goblin", { concealed: 1 }) }, rat: { id: "r", name: "Rat", actor: creature("Rat") } };
const hero = creature("Valeros");

/** Posts a message the way Foundry does: noted before it is made, and again once it is there. */
function post({ actor = hero, type = "attack-roll", target = null, isReroll = false, options = [], outcome: result = "success", total = 20 }) {
  const message = {
    id: `m${messages.length}`, actor, token: { id: "v", name: actor.name }, author: { id: "me" }, rolls: [{ total }],
    flags: { pf2e: { context: { type, options, outcome: result, isReroll, target: target && { token: target } } } },
    updateSource: (data) => { for (const [key, value] of Object.entries(data)) (message.flags["pf2e-docker"] ??= {})[key.split(".").at(-1)] = value; },
    setFlag: async (_scope, key, value) => { (message.flags["pf2e-docker"] ??= {})[key] = value; },
  };
  keepFlat(message);
  messages.push(message);
  noteDisruption(message);
  noteFlat(message, "me");
  return message;
}

test("the hardest check counts, and nobody is called undetected", () => {
  assert.equal(sightCheck({ seen: [null, "observed"] }), null);
  assert.deepEqual(sightCheck({ seen: ["concealed"] }), { why: "concealed", dc: 5 });
  assert.deepEqual(sightCheck({ seen: ["concealed", "undetected"] }), { why: "hidden", dc: 11 });
  assert.deepEqual(sightCheck({ dazzled: true }), { why: "dazzled", dc: 5 });
  assert.deepEqual(sightCheck({ seen: ["concealed"], blinded: true }), { why: "blinded", dc: 11 });
});

test("Blind-Fight needs no check for concealed, and DC 5 for hidden", () => {
  assert.equal(sightCheck({ seen: ["concealed"], blindFight: true }), null);
  assert.deepEqual(sightCheck({ seen: ["hidden"], blindFight: true }), { why: "hidden", dc: 5 });
});

test("grabbed stops manipulate actions, stupefied stops spells", () => {
  assert.equal(disruption({ manipulate: false, grabbed: true }), null);
  assert.deepEqual(disruption({ manipulate: true, grabbed: true }), { why: "grabbed", dc: 5 });
  assert.equal(disruption({ manipulate: true, stupefied: 2 }), null);
  assert.deepEqual(disruption({ manipulate: true, spell: true, grabbed: true, stupefied: 2 }), { why: "stupefied", dc: 7 });
});

test("a hit waits for its flat check, and is nothing once that fails", () => {
  const hit = { outcome: "success" }, seen = { known: true, rerolls: 1, everyHit: true };
  assert.deepEqual(attackOffer({ ...hit, flat: "open" }, seen), { reroll: false, damage: false, flat: "roll" });
  assert.deepEqual(attackOffer({ ...hit, flat: "passed" }, seen), { reroll: false, damage: true });
  assert.deepEqual(attackOffer({ ...hit, flat: "failed" }, seen), { reroll: false, damage: false, flat: "failed" });
  // The GM's word brings the damage back, even where hits have no card.
  assert.deepEqual(attackOffer({ ...hit, flat: "passed", counts: true }, { known: true }), { reroll: false, damage: true });
  // A miss needs no check, unless the player may not know it is one.
  assert.deepEqual(attackOffer({ outcome: "failure", flat: "open" }, seen), { reroll: true, damage: false });
  assert.equal(attackOffer({ outcome: "failure", flat: "failed" }, seen), null);
  assert.equal(attackOffer({ outcome: "failure", flat: "open" }, { known: false }).flat, "roll");
});

test("an attack notes its check; from the dock it is rolled along", async () => {
  const sheet = post({ target: "goblin" });
  assert.equal(flatOf(sheet).state, "open");
  assert.equal(reaches(sheet), false);
  assert.equal(rolled.length, 0);
  assert.equal(flatOf(post({ target: "rat" })), null);
  const dock = await withFlatCheck(hero, async () => post({ target: "goblin" }));
  assert.equal(rolled.length, 1);
  assert.equal(rolled[0].dc.value, 5);
  assert.equal(flatOf(dock).state, "passed");
  // Its reroll takes no new one.
  const again = post({ target: "goblin", isReroll: true });
  assert.equal(flatOf(again).state, "passed");
  assert.equal(rolled.length, 1);
});

test("Docker leaves the checks to PF2e Flatcheck Helper", () => {
  modules.set("pf2e-flatcheck-helper", { active: true });
  assert.equal(flatOf(post({ target: "goblin" })), null);
  modules.clear();
});

test("Visioner's word goes over the conditions, unless it only says observed because it isn't looking", () => {
  let seen = "observed";
  modules.set("pf2e-visioner", { active: true, api: { getVisibility: (from, to) => (assert.deepEqual([from, to].includes("v"), true), seen) } });
  auto.autoVisibilityEnabled = true;
  assert.equal(flatOf(post({ target: "goblin" })), null);
  auto.avsOnlyInCombat = true;
  assert.equal(flatOf(post({ target: "goblin" })).why, "concealed");
  auto.avsOnlyInCombat = false;
  seen = "undetected";
  assert.deepEqual([flatOf(post({ target: "rat" })).why, flatOf(post({ target: "rat" })).dc], ["hidden", 11]);
  canvas.scene = { tokenVision: false };
  seen = "observed";
  assert.equal(flatOf(post({ target: "goblin" })).why, "concealed");
  delete canvas.scene;
  // Set by hand with its automatic part off.
  auto.autoVisibilityEnabled = false;
  seen = "hidden";
  assert.equal(flatOf(post({ target: "goblin" })).dc, 11);
  seen = "observed";
  assert.equal(flatOf(post({ target: "goblin" })).dc, 5);
  modules.clear();
});

test("a spell lost while grabbed can still be cast when the GM counts it", async () => {
  const wizard = creature("Seoni", { grabbed: 1 });
  let cast = 0;
  const item = { name: "Haste", img: "haste.webp" };
  outcome = "success";
  assert.equal(await isDisrupted(wizard, { item, manipulate: true, spell: true }, () => { cast += 1; }), false);
  assert.equal(disruptions().length, 0);
  outcome = "failure";
  assert.equal(await isDisrupted(wizard, { item, manipulate: true, spell: true }, () => { cast += 1; }), true);
  const [lost] = disruptions();
  assert.equal(lost.about.name, "Haste");
  assert.equal(lost.run, true);
  assert.match(disruptedCard({ id: "x", actor: "a" }, lost, { gm: true, mine: false, name: "Seoni" }), /The spell is lost[\s\S]*countAnyway/);
  assert.doesNotMatch(disruptedCard({ id: "x", actor: "a" }, lost, { gm: false, mine: true, name: "Seoni" }), /countAnyway/);
  assert.equal(cast, 0);
  await doAnyway(lost);
  await doAnyway(lost);
  assert.equal(cast, 1);
});

test("the attack's card shows the check, and crosses a lost hit out", () => {
  const view = { known: true, by: null, from: "Valeros", to: "Goblin", rerolls: [], mine: true };
  const attack = { outcome: "success", total: 24, name: "Longsword", img: "" };
  const failed = attackCard({ id: "x", actor: "a" }, attack, { ...view, gm: true, offer: { flat: "failed" }, flat: { why: "hidden", dc: 11, state: "failed", total: 7 } });
  assert.match(failed, /Hidden: flat check DC 11/);
  assert.match(failed, /docker-in-void[\s\S]*countAnyway/);
  assert.doesNotMatch(failed, /rollDamage/);
  const passed = attackCard({ id: "x", actor: "a" }, attack, { ...view, offer: { damage: true }, flat: { why: "concealed", dc: 5, state: "passed", total: 12 } });
  assert.match(passed, /12 success[\s\S]*rollDamage/);
  assert.match(flatLine({ why: "concealed", dc: 5, state: "open" }), /data-in="rollFlat"/);
});

test("only tokens this user sees are outlined, each once, and the pointed one stands out", () => {
  const seen = { visible: true }, unseen = { visible: false };
  const entry = { rows: [{ actor: "a", token: { object: seen } }, { actor: "b", token: { object: unseen } }, { actor: "c", token: { name: "elsewhere" } }], also: [{ actor: "a", token: { object: seen } }] };
  assert.deepEqual(marksFor(entry, "a"), [{ token: seen, one: true }]);
  assert.deepEqual(marksFor(entry), [{ token: seen, one: false }]);
  assert.deepEqual(marksFor(undefined), []);
});
