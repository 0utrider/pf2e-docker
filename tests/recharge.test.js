// Abilities that recharge: reading the text, whose count goes, the GM's changes, and the card as one is back.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const lang = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const localize = (key) => { const text = key.split(".").reduce((at, part) => at?.[part], lang); return typeof text === "string" ? text : key; };
globalThis.foundry ??= { applications: { api: { ApplicationV2: class {} } }, data: { operators: {} } };
globalThis.CONFIG ??= {};
CONFIG.PF2E = { ...CONFIG.PF2E, saves: {}, damageTypes: {} };
const on = new Set();
const settings = { recharges: true };
let rolled = 2;
const posted = [];
globalThis.Roll = class { async evaluate() { return { total: rolled }; } };
globalThis.ChatMessage = { create: async (data) => { posted.push(data); return { id: `n${posted.length}` }; }, getWhisperRecipients: () => [{ id: "gm" }], getSpeaker: () => ({}) };
const combat = { id: "c", round: 1, started: true, combatant: null };
globalThis.game = {
  ...globalThis.game, system: { id: "pf2e" }, user: { id: "gm", isGM: true }, combat, messages: new Map(),
  modules: { get: (id) => ({ active: on.has(id) }) },
  settings: { get: (scope, key) => (scope === "pf2e-docker" ? settings[key] : on.has(`${scope}.${key}`)) },
  i18n: { lang: "en", localize, format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, name) => data[name]) },
};
const { combaterReads, mostRounds, rechargeFormula, standing } = await import("../scripts/domain/recharge.js");
const { forgetUse, noteUse, rechargeOf, setRecharge } = await import("../scripts/foundry/recharge.js");
const { rechargeEntries, rechargeMenu } = await import("../scripts/ui/recharge.js");
const { slotFace } = await import("../scripts/domain/bar.js");

const AGAIN = "<p>The dragon can't use Breath again for [[/gmr 1d4 #Recharge Breath]]{1d4 rounds}.</p>";
const PLAIN = "<p>The dragon can't use Castigating Breath for [[/gmr 1d4 #Recharge Castigating Breath]]{1d4 rounds}.</p>";
function creature(description, type = "npc") {
  const actor = { uuid: `Actor.${Math.random()}`, id: "a", type, isOwner: true, name: "Dragon", img: "d.webp", flags: {}, items: new Map(), itemTypes: { effect: [] } };
  const change = (scope, key, value) => {
    const path = key.split("."), last = path.pop();
    const at = path.reduce((box, part) => (box[part] ??= {}), (actor.flags[scope] ??= {}));
    if (value === undefined) delete at[last];
    else at[last] = value;
  };
  actor.setFlag = async (scope, key, value) => change(scope, key, value);
  actor.unsetFlag = async (scope, key) => change(scope, key);
  const item = { id: "i", name: "Breath", type: type === "npc" ? "action" : "feat", actor, system: { description: { value: description } } };
  actor.items.set("i", item);
  return { actor, item, message: { id: "m", item, actor, isRoll: false, flags: { pf2e: { origin: {} } } } };
}
const reset = () => { on.clear(); posted.length = 0; rolled = 2; Object.assign(combat, { id: "c", round: 1 }); settings.recharges = true; };

test("reads how long an ability is away, in the ways the system writes it", () => {
  assert.equal(rechargeFormula(AGAIN), "1d4");
  assert.equal(rechargeFormula(PLAIN), "1d4");
  assert.equal(rechargeFormula("The con rit cannot use Spit Venom again for [[/gmr 1d6 #Recharge Spit Venom]]{1d6 rounds}."), "1d6");
  assert.equal(rechargeFormula("can use this ability once every [[/gmr 1d4 #Recharge Devastating Blast]] rounds"), "1d4");
  assert.equal(rechargeFormula("You can’t use Unleash Psyche again for 2 rounds"), "2");
  assert.equal(rechargeFormula("Your eidolon then can't use Dragon Breath again for the next [[/r 1d4 #rounds]]{1d4 rounds}"), "1d4");
  for (const none of ["The target can't use reactions for 1 round.", "can't use this ability against the same creature more than once per round", "they also can't Fly again for 1 minute", "Stunned for [[/gmr 1d4 #rounds]]{1d4 rounds}", null]) assert.equal(rechargeFormula(none), null, none);
  assert.deepEqual([combaterReads(AGAIN), combaterReads(PLAIN)], [true, false]);
  assert.deepEqual(["1d4", "2d6", "1d4+1", "2", null].map(mostRounds), [4, 12, 5, 2, 1]);
});

test("a count is over on its round, and says nothing in another fight", () => {
  const kept = { combatId: "c", readyRound: 3 };
  assert.deepEqual(standing(kept, { id: "c", round: 1 }), { left: 2, ready: 3 });
  assert.equal(standing(kept, { id: "c", round: 3 }), null);
  assert.equal(standing(kept, { id: "d", round: 1 }), null);
  assert.equal(standing(undefined, combat), null);
});

test("using an ability counts it once, by whoever used it, and deleting its card takes that back", async () => {
  reset();
  const { actor, item, message } = creature(AGAIN);
  await noteUse(message, "somebody");
  await noteUse({ ...message, isRoll: true }, "gm");
  await noteUse({ ...message, flags: { pf2e: { context: { type: "damage-taken" } } } }, "gm");
  await noteUse({ ...message, actor: { uuid: "Actor.victim" } }, "gm");
  assert.equal(rechargeOf(actor, item), null, "a roll, damage taken, or somebody else's");
  await noteUse(message, "gm");
  assert.deepEqual(rechargeOf(actor, item), { left: 2, ready: 3 });
  assert.match(posted[0].content, /Breath recharges in 2 rounds \(ready on round 3\)/);
  assert.deepEqual(posted[0].whisper, ["gm"]);
  await forgetUse({ ...message, id: "other" }, "gm");
  assert.ok(rechargeOf(actor, item));
  await forgetUse(message, "gm");
  assert.equal(rechargeOf(actor, item), null);
  settings.recharges = false;
  await noteUse(message, "gm");
  assert.equal(posted.length, 1, "turned off");
});

test("Combater's count goes first for NPCs; Docker counts what it doesn't read, and characters", async () => {
  reset();
  on.add("pf2e-combater");
  const npc = creature(AGAIN);
  await noteUse(npc.message, "gm");
  assert.equal(posted.length, 0, "Combater does it");
  npc.actor.flags["pf2e-combater"] = { npcRecharge: { i: { combatId: "c", readyRound: 4, rounds: 3, messageId: "m" } } };
  assert.equal(rechargeOf(npc.actor, npc.item).left, 3);
  await setRecharge(npc.actor, npc.item, 1);
  assert.deepEqual(npc.actor.flags["pf2e-combater"].npcRecharge.i, { combatId: "c", readyRound: 2, rounds: 1, messageId: "m" });
  await setRecharge(npc.actor, npc.item, 0);
  assert.deepEqual([rechargeOf(npc.actor, npc.item), npc.actor.flags["pf2e-combater"].npcRecharge], [null, {}]);
  for (const other of [creature(PLAIN), creature(AGAIN, "character")]) {
    await noteUse(other.message, "gm");
    assert.equal(rechargeOf(other.actor, other.item).left, 2);
  }
});

test("Workbench's effect is read instead of rolling again", async () => {
  reset();
  on.add("xdy-pf2e-workbench").add("xdy-pf2e-workbench.reminderBreathWeapon");
  const { actor, item, message } = creature(AGAIN);
  await noteUse(message, "gm");
  assert.deepEqual([posted.length, rechargeOf(actor, item)], [0, null]);
  let gone = false;
  const effect = { slug: "xdy-breath-weapon-reminder-x", name: "Used Breath", isExpired: false, remainingDuration: { remaining: 12 }, system: { duration: { value: 3 } }, update: async (change) => { effect.system.duration.value = change["system.duration.value"]; }, delete: async () => { gone = true; } };
  actor.itemTypes.effect.push({ slug: "aid", name: "Breath" }, effect);
  assert.deepEqual(rechargeOf(actor, item), { left: 2, ready: 3 });
  await setRecharge(actor, item, 4);
  assert.equal(effect.system.duration.value, 5);
  await setRecharge(actor, item, 0);
  assert.ok(gone);
});

test("the slot dims and counts; the GM's menu changes it; a card says when it is back", async () => {
  reset();
  const { actor, item, message } = creature(AGAIN);
  assert.equal(rechargeMenu(actor, "i"), null, "ready");
  await noteUse(message, "gm");
  const slot = { action: "itemAction", dataset: { id: "i" }, now: { id: "i" }, label: "Breath", glyph: "2" };
  const face = slotFace(slot, { actions: [{ id: "i", name: "Breath", recharge: rechargeOf(actor, item) }] }, (key) => localize(`PF2E_DOCKER.Dock.${key}`));
  assert.deepEqual([face.dim, face.wait, face.text], [true, 2, "Back in 2 rounds"]);
  const menu = rechargeMenu(actor, "i");
  assert.deepEqual(menu.items.map(({ label }) => label), ["Ready now", "1 round", "2 rounds", "3 rounds", "4 rounds"]);
  assert.equal(menu.note, "Back in 2 rounds, on round 3");
  assert.equal(menu.pick("remove"), false);
  await menu.pick("recharge|1");
  assert.equal(rechargeOf(actor, item).left, 1);
  game.user.isGM = false;
  assert.equal(rechargeMenu(actor, "i"), null, "the GM's");
  game.user.isGM = true;
  const cards = (mine = () => true) => rechargeEntries(() => true, mine);
  combat.combatant = { actor, token: { id: "t", name: "Dragon" } };
  assert.equal(cards().length, 0, "not yet");
  combat.round = 2;
  assert.match(cards()[0].html, /Breath is back/);
  assert.equal(cards(() => false).length, 0, "somebody else's");
  combat.round = 3;
  assert.equal(cards().length, 0, "that was last round");
  combat.combatant = null;
});
