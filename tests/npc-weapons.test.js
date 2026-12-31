// PF2e gives monsters no hands and no ammunition: every attack is always ready. Docker reads both from the weapon
// behind the attack, and counts the shots of a weapon that reloads.
import test from "node:test";
import assert from "node:assert/strict";

const combater = { active: false };
const settings = { npcHands: true, actionTracker: false };
globalThis.foundry ??= { applications: { api: { ApplicationV2: class {} } }, data: { operators: {} } };
globalThis.Hooks ??= { callAll() {}, on() {} };
globalThis.game = {
  system: { id: "pf2e" }, user: { id: "gm", isGM: true },
  i18n: { localize: (key) => key, format: (key) => key },
  modules: { get: (id) => (id === "pf2e-combater" ? combater : undefined) },
  settings: { get: (_scope, key) => settings[key] },
};
const { noteShot, forgetShot, freshFight } = await import("../scripts/foundry/npc-weapons.js");
const { strikeList } = await import("../scripts/foundry/actor-data.js");
const { drawIndex, reloadWeapon, rollStrike, unloadWeapon, useAuxiliary } = await import("../scripts/foundry/use.js");

const weapon = (id, { carry = "worn", hands = 1, held = hands, value = "held-in-one-hand", type = "held", traits = [] } = {}) => ({
  id, name: id, type: "weapon",
  system: { equipped: { carryType: carry, handsHeld: carry === "held" ? held : 0 }, usage: { type, value, hands }, traits: { value: traits } },
});

/** An NPC with an attack for each weapon, and jaws. */
function npc(weapons, { type = "npc", started = true, traits = {} } = {}) {
  const actor = {
    id: "npc", uuid: "Actor.npc", type, isOwner: true, items: new Map(weapons.map((w) => [w.id, w])), flags: {},
    combatant: { parent: { started } },
    async changeCarryType(item, { carryType, handsHeld = 0 }) { Object.assign(item.system.equipped, { carryType, handsHeld }); },
    async setFlag(scope, key, value) { (this.flags[scope] ??= {})[key] = { ...this.flags[scope]?.[key], ...value }; },
  };
  const attack = (id, linkedWeapon = null) => ({
    id: `${id}-attack`, type: "melee", actor, linkedWeapon, flags: { pf2e: linkedWeapon ? { linkedWeapon: linkedWeapon.id } : {} },
    system: { traits: { value: traits[id] ?? [] } },
  });
  const melee = [...weapons.map((w) => attack(w.id, w)), attack("jaws")];
  actor.itemTypes = { melee, weapon: weapons };
  actor.system = { actions: melee.map((item) => ({ type: "strike", slug: item.id, label: item.id, ready: true, item, variants: [{ label: "+10" }], damage() {} })) };
  return actor;
}
const ready = (actor) => strikeList(actor).map((s) => s.ready);
let n = 0;
const shot = (actor, at = 0) => ({ id: `m${++n}`, actor, item: actor.system.actions[at].item, flags: { pf2e: { context: { type: "attack-roll" } } } });

test("only the weapon in hand is ready; jaws always are", () => {
  const actor = npc([weapon("sword", { carry: "held" }), weapon("bow", { value: "held-in-one-plus-hands" })]);
  assert.deepEqual(ready(actor), [true, false, true]);
  settings.npcHands = false;
  assert.deepEqual(ready(actor), [true, true, true], "the world can switch it off");
  settings.npcHands = true;
  const hero = npc([weapon("sword", { carry: "held" }), weapon("bow")], { type: "character" });
  assert.deepEqual(ready(hero), [true, true, true], "the system decides for characters");
});

const offers = (actor, at) => strikeList(actor)[at].auxiliary.map((a) => [a.annotation, a.hands, a.cost?.value ?? 0]);

test("a weapon can be drawn before the first Strike too", async () => {
  const actor = npc([weapon("sword"), weapon("bow")]);
  assert.deepEqual(ready(actor), [true, true, true]);
  assert.deepEqual(offers(actor, 0), [["draw", 1, 1]]);
  await useAuxiliary(actor, 0, 0);
  assert.deepEqual(ready(actor), [true, false, true]);
});

test("a two-handed weapon let go of with one hand needs both again", async () => {
  const actor = npc([weapon("greataxe", { carry: "held", hands: 2, value: "held-in-two-hands" }), weapon("dagger")]);
  assert.deepEqual(offers(actor, 0), [["grip", 1, 0], ["sheathe", 0, 1], ["drop", 0, 0]], "letting go is free");
  await useAuxiliary(actor, 0, 0);
  assert.deepEqual(ready(actor), [false, false, true]);
  assert.equal(strikeList(actor)[0].hands, 2);
  await useAuxiliary(actor, 1, drawIndex(actor.system.actions[1]));
  assert.deepEqual(ready(actor), [false, true, true], "the free hand draws");
  const grip = strikeList(actor)[0].auxiliary[drawIndex(actor.system.actions[0])];
  assert.deepEqual([grip.annotation, grip.hands, grip.cost.value], ["grip", 2, 1]);
  await useAuxiliary(actor, 0, grip.index);
  assert.deepEqual(ready(actor), [true, false, true], "and the dagger made room");
});

test("a weapon for one hand or two is drawn and held either way", async () => {
  const actor = npc([weapon("bastard sword", { traits: ["two-hand-d12"] })]);
  assert.deepEqual(offers(actor, 0), [["draw", 1, 1], ["draw", 2, 1]]);
  await useAuxiliary(actor, 0, 1);
  assert.equal(actor.items.get("bastard sword").system.equipped.handsHeld, 2);
  assert.deepEqual(offers(actor, 0)[0], ["grip", 1, 0]);
  await useAuxiliary(actor, 0, 0);
  assert.deepEqual(offers(actor, 0)[0], ["grip", 2, 1]);
  assert.deepEqual(ready(actor), [true, true]);
});

test("gauntlets need no drawing", () => {
  assert.deepEqual(ready(npc([weapon("sword", { carry: "held" }), weapon("gauntlet", { type: "worn", value: "worngloves" })])), [true, true, true]);
});

test("with nothing in hand yet, the first Strike says what it holds", async () => {
  const actor = npc([weapon("sword"), weapon("bow")]);
  assert.deepEqual(ready(actor), [true, true, true]);
  await noteShot(shot(actor), "someone-else");
  assert.deepEqual(ready(actor), [true, true, true], "whoever rolled it writes it");
  await noteShot(shot(actor, 2), "gm");
  assert.deepEqual(ready(actor), [true, true, true], "a bite draws nothing");
  await noteShot(shot(actor), "gm");
  assert.equal(actor.items.get("sword").system.equipped.carryType, "held");
  assert.deepEqual(ready(actor), [true, false, true]);
  const idle = npc([weapon("sword"), weapon("bow")], { started: false });
  await noteShot(shot(idle), "gm");
  assert.deepEqual(ready(idle), [true, true, true], "only in a fight");
});

test("a weapon let go of leaves the hands empty, not free to fill", async () => {
  const actor = npc([weapon("sword", { carry: "held" }), weapon("bow")]);
  const drop = strikeList(actor)[0].auxiliary.find((a) => a.annotation === "drop");
  assert.equal(drop.cost, null, "Release is free");
  await useAuxiliary(actor, 0, drop.index);
  assert.deepEqual(ready(actor), [false, false, true]);
  assert.equal(strikeList(actor)[0].auxiliary[0].annotation, "pick-up");
});

test("drawing with a free hand keeps what is held", async () => {
  const actor = npc([weapon("sword", { carry: "held" }), weapon("dagger")]);
  const at = drawIndex(actor.system.actions[1]);
  assert.equal(strikeList(actor)[1].auxiliary[at].cost.value, 1);
  await useAuxiliary(actor, 1, at);
  assert.deepEqual(ready(actor), [true, true, true]);
});

test("with full hands it is a swap: what is in the way is put away", async () => {
  const actor = npc([weapon("sword", { carry: "held" }), weapon("greataxe", { hands: 2, value: "held-in-two-hands" })]);
  await useAuxiliary(actor, 1, drawIndex(actor.system.actions[1]));
  assert.deepEqual(ready(actor), [false, true, true]);
  assert.equal(actor.items.get("greataxe").system.equipped.handsHeld, 2);
  await useAuxiliary(actor, 0, drawIndex(actor.system.actions[0]));
  assert.deepEqual(ready(actor), [true, false, true], "and back");
});

test("two weapons in the way cost an action each", () => {
  const actor = npc([weapon("sword", { carry: "held" }), weapon("dagger", { carry: "held" }), weapon("bow", { value: "held-in-one-plus-hands" })]);
  assert.equal(strikeList(actor)[2].auxiliary[0].cost.value, 2);
});

test("a weapon goes away before the shield does", async () => {
  const shield = { ...weapon("shield", { carry: "held" }), type: "shield" };
  const actor = npc([weapon("sword", { carry: "held" }), weapon("spear")]);
  actor.items = new Map([["shield", shield], ...actor.items]);
  await useAuxiliary(actor, 1, 0);
  assert.equal(shield.system.equipped.carryType, "held");
  assert.deepEqual(ready(actor), [false, true, true]);
});

for (const [name, scope, key] of [["Docker", "pf2e-docker", "npcReload"], ["Combater", "pf2e-combater", "npcReloadState"]]) {
  test(`a shot empties a pistol until it is reloaded, counted by ${name}`, async () => {
    combater.active = scope === "pf2e-combater";
    const actor = npc([weapon("pistol", { carry: "held" })], { traits: { pistol: ["reload-1"] } });
    const ammo = () => strikeList(actor)[0].ammo;
    assert.deepEqual([ammo().loaded, ammo().glyph], [1, "1"]);
    assert.equal(strikeList(actor)[1].ammo, null, "jaws load nothing");
    await noteShot(shot(actor), "gm");
    // Combater notes it itself, by its own hook.
    if (combater.active) {
      assert.deepEqual(actor.flags, {});
      await actor.setFlag(scope, key, { pistol: false });
    }
    assert.equal(ammo().loaded, 0);
    await reloadWeapon(actor, 0, "");
    assert.equal(ammo().loaded, 1);
    assert.equal(actor.flags[scope][key].pistol, true);
    await unloadWeapon(actor, 0);
    assert.equal(ammo().loaded, 0, "the GM can say it is empty");
    combater.active = false;
  });
}

test("an attack that doesn't name its reload has its weapon's, from afar only", () => {
  const bow = weapon("bow", { carry: "held" });
  bow.system.reload = { value: "1" };
  const actor = npc([bow]);
  assert.equal(strikeList(actor)[0].ammo, null, "a blow with it");
  actor.itemTypes.melee[0].system.range = { increment: 60, max: null };
  assert.equal(strikeList(actor)[0].ammo.glyph, "1");
  bow.system.reload.value = "-";
  assert.equal(strikeList(actor)[0].ammo, null, "a javelin");
});

test("an empty weapon doesn't fire: it is reloaded first", async () => {
  const actor = npc([weapon("pistol", { carry: "held" }), weapon("rapier")], { traits: { pistol: ["reload-1"] } });
  const [pistol] = actor.system.actions;
  let rolls = 0;
  const warned = [];
  pistol.variants = [{ label: "+10", roll: async () => { rolls += 1; } }];
  globalThis.ui = { notifications: { warn: (message) => warned.push(message), info() {} } };
  await noteShot(shot(actor), "gm");
  assert.deepEqual(ready(actor), [false, false, true]);
  await rollStrike(actor, 0, 0, null);
  assert.deepEqual([rolls, warned.length], [0, 1], "said, not rolled");
  const first = strikeList(actor)[0].auxiliary[drawIndex(pistol)];
  assert.deepEqual([first.annotation, first.cost.value], ["reload", 1]);
  await useAuxiliary(actor, 0, first.index);
  assert.deepEqual(ready(actor), [true, false, true]);
  await noteShot(shot(actor), "gm");
  settings.npcHands = false;
  assert.deepEqual(ready(actor), [false, true, true], "also where hands don't matter");
  settings.npcHands = true;
  await useAuxiliary(actor, 1, drawIndex(actor.system.actions[1]));
  await useAuxiliary(actor, 0, strikeList(actor)[0].auxiliary.find((a) => a.annotation === "sheathe").index);
  assert.equal(strikeList(actor)[0].auxiliary[drawIndex(pistol)].annotation, "draw", "drawn before it is loaded");
});

test("taking the shot's card back loads it again, clearing the chat doesn't", async () => {
  const actor = npc([weapon("pistol", { carry: "held" })], { traits: { pistol: ["reload-1"] } });
  const fired = shot(actor);
  const loaded = () => strikeList(actor)[0].ammo.loaded;
  await noteShot(fired, "gm");
  await forgetShot(fired, { deleteAll: true }, "gm");
  assert.equal(loaded(), 0);
  await forgetShot(shot(actor), {}, "gm");
  assert.equal(loaded(), 0, "another card");
  await forgetShot(fired, {}, "gm");
  assert.equal(loaded(), 1);
  await noteShot(shot(actor), "gm");
  await freshFight({ actor }, "gm");
  assert.equal(loaded(), 1, "a new fight starts loaded");
});
