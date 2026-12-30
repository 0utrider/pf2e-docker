// Stunned as a turn starts, what falls as someone is knocked out, and what is put away after a fight.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const lang = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const localize = (key) => { const text = key.split(".").reduce((at, part) => at?.[part], lang); return typeof text === "string" ? text : key.replace("PF2E.ConditionType", ""); };
globalThis.foundry ??= { applications: { api: { ApplicationV2: class {} } }, data: { operators: {} } };
globalThis.CONFIG ??= {};
CONFIG.PF2E = { ...CONFIG.PF2E, saves: {}, damageTypes: {} };
const workbench = {};
const settings = { damageDying: true, dropHeld: true, putAway: true, lowerStunned: true };
const actors = {};
globalThis.fromUuidSync = (uuid) => actors[uuid] ?? null;
globalThis.game = {
  ...globalThis.game, system: { id: "pf2e" }, user: { id: "me", isGM: false }, combat: null,
  modules: { get: () => ({ active: Object.keys(workbench).length > 0 }) },
  pf2e: { settings: { tokens: {} }, ConditionManager: { updateConditionValue: async (id, actor, value) => {
    if (value) actor.itemTypes.condition.find((item) => item.id === id).value = value;
    else actor.itemTypes.condition = actor.itemTypes.condition.filter((item) => item.id !== id);
  } } },
  settings: { get: (scope, key) => (scope === "pf2e-docker" ? settings[key] : workbench[key]) },
  i18n: { localize, format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, name) => data[name]) },
};
const { chosen, expectLife, foreseeLife, leaveOut, noteLife, restoreLife } = await import("../scripts/foundry/life.js");
const { heldBy } = await import("../scripts/foundry/held-items.js");
const { noteStunned, stunnedNow } = await import("../scripts/foundry/stunned.js");
const { lifeChips, lifeText } = await import("../scripts/ui/dealt.js");
const { noteFightEnd, putAwayEntries } = await import("../scripts/ui/put-away.js");

const item = (id, { type = "weapon", traits = [], hands = 1 } = {}) => ({
  id, name: id, img: `${id}.webp`, type, traits: new Set(traits), system: { equipped: { carryType: hands ? "held" : "worn", handsHeld: hands, inSlot: false } },
  get isHeld() { return this.system.equipped.carryType === "held"; },
});
function hero(...items) {
  const has = new Map();
  const bag = Object.assign([...items], { get: (id) => items.find((one) => one.id === id) });
  const actor = {
    id: `h${Object.keys(actors).length}`, type: "character", isOwner: true, name: "Valeros", img: "v.webp", items: bag, has, itemTypes: { condition: [] },
    hitPoints: { value: 12, max: 78 }, system: { attributes: { hp: { value: 12, max: 78 }, dying: { max: 4 }, wounded: { max: 3 } } }, attributes: { immunities: [], hp: { value: 12, max: 78 } },
    getCondition: (slug) => (has.has(slug) ? { value: has.get(slug) } : null), hasCondition: (slug) => has.has(slug),
    increaseCondition: async (slug, { value = 1 } = {}) => { has.set(slug, value); if (slug === "dying") has.set("unconscious", 1); },
    decreaseCondition: async (slug) => { has.delete(slug); if (slug === "dying") has.delete("unconscious"); },
    changeCarryType: async (one, equipped) => { one.system.equipped = equipped; },
  };
  actor.uuid = `Actor.${actor.id}`;
  return (actors[actor.uuid] = actor);
}
const fall = { hp: { now: 12, then: 0, max: 78 }, loss: 18 };
const carried = (actor) => actor.items.map(({ system }) => system.equipped.carryType).join();
async function fell(actor, message) {
  expectLife(actor, { loss: 18, message });
  actor.hitPoints.value = 0;
  const said = { flags: { pf2e: { context: { type: "damage-taken" }, appliedDamage: { uuid: actor.uuid, updates: [{ path: "system.attributes.hp.value", value: 12 }] } } } };
  said.update = async (changes) => { for (const [path, value] of Object.entries(changes)) { const [, scope, key, sub] = path.split("."); const flags = (said.flags[scope] ??= {}); if (sub) flags[key][sub] = value; else flags[key] = value; } };
  await noteLife(said, "me");
  return said;
}

test("knocked out: the sword falls, the shield and the gauntlet stay, and Undo puts it back in hand", async () => {
  const actor = hero(item("sword", { hands: 2 }), item("shield", { type: "shield" }), item("gauntlet", { traits: ["free-hand"] }), item("bow", { hands: 0 }));
  assert.equal(lifeText(foreseeLife(actor, fall)), "Dying 1, Drops sword");
  const said = await fell(actor, "m1");
  assert.equal(carried(actor), "dropped,held,held,worn");
  assert.match(lifeChips({ ...said.flags["pf2e-docker"].life, done: true }), /Dropped sword/);
  await restoreLife(said);
  assert.deepEqual(actor.items[0].system.equipped, { carryType: "held", handsHeld: 2, inSlot: false });
});

test("two weapons are one mark; left out, or staying up, nothing falls", async () => {
  const actor = hero(item("sword"), item("axe"));
  const life = foreseeLife(actor, fall);
  assert.equal(lifeText(life), "Dying 1, Drops 2 items");
  leaveOut("m2", actor.uuid, "dying");
  assert.deepEqual(chosen(life, "m2", actor.uuid).marks.map(({ slug, out }) => [slug, out]), [["dying", true]], "whoever stays up keeps hold");
  await fell(actor, "m2");
  assert.equal(carried(actor), "held,held");
  leaveOut("m3", actor.uuid, "drops");
  await fell(actor, "m3");
  assert.deepEqual([carried(actor), actor.has.get("dying")], ["held,held", 1]);
});

test("something picked up in the meantime isn't taken back", async () => {
  const actor = hero(item("sword"));
  const said = await fell(actor, "m4");
  actor.items[0].system.equipped = { carryType: "worn" };
  await restoreLife(said);
  assert.equal(carried(actor), "worn");
});

test("nothing falls when that is off, or Workbench's to do", () => {
  const actor = hero(item("sword"));
  settings.dropHeld = false;
  assert.equal(lifeText(foreseeLife(actor, fall)), "Dying 1");
  settings.dropHeld = true;
  workbench.dropHeldItemsOnBecomingUnconscious = true;
  assert.equal(lifeText(foreseeLife(actor, fall)), "Dying 1");
  delete workbench.dropHeldItemsOnBecomingUnconscious;
});

function turn(...conditions) {
  const actor = hero();
  actor.itemTypes.condition = conditions;
  const combat = { round: 2 };
  const combatant = { id: "c", isOwner: true, actor, combat, flags: {}, setFlag: async (scope, key, value) => { combatant.flags[scope] = { [key]: value }; } };
  combat.combatant = combatant;
  return { actor, combat, combatant };
}
const condition = (slug, value, extra = {}) => ({ id: slug, slug, active: true, value, system: { value: { isValued: value !== null, value } }, ...extra });
const left = ({ actor }) => actor.itemTypes.condition.find(({ slug }) => slug === "stunned")?.value ?? 0;

test("Stunned is lowered as the turn starts, and what it took is kept for that turn only", async () => {
  const one = turn(condition("stunned", 4));
  await noteStunned(one.combatant, one.combat);
  assert.equal(left(one), 1);
  assert.deepEqual(stunnedNow(one.combatant), { lost: 3, left: 1, most: 0 });
  one.combat.round = 3;
  assert.equal(stunnedNow(one.combatant), null, "another round");
  one.combat.round = 2;
  one.combat.combatant = { id: "other" };
  assert.equal(stunnedNow(one.combatant), null, "another's turn");
});

test("Stunned that lasts for a time, or belongs to an effect, is left alone", async () => {
  for (const stunned of [condition("stunned", null), condition("stunned", 1, { isLocked: true })]) {
    const one = turn(stunned);
    await noteStunned(one.combatant, one.combat);
    assert.equal(one.actor.itemTypes.condition.length, 1);
    assert.equal(stunnedNow(one.combatant), null);
  }
});

test("lowered by Workbench: Docker only keeps the count; with both off it does nothing", async () => {
  workbench.autoReduceStunned = true;
  const one = turn(condition("stunned", 2));
  await noteStunned(one.combatant, one.combat);
  assert.deepEqual([left(one), stunnedNow(one.combatant)], [2, { lost: 2, left: 0, most: 1 }]);
  delete workbench.autoReduceStunned;
  settings.lowerStunned = false;
  const two = turn(condition("stunned", 2));
  await noteStunned(two.combatant, two.combat);
  assert.deepEqual([left(two), stunnedNow(two.combatant)], [2, null]);
  settings.lowerStunned = true;
});

test("after a fight: one card for what is in hand, gone once the hands are empty", async () => {
  const actor = hero(item("sword"), item("shield", { type: "shield" }), item("gauntlet", { traits: ["free-hand"] }));
  const fight = { id: "f", round: 3, combatants: [{ actor, token: { name: "Valeros" } }, { actor: hero(), token: null }] };
  const mine = () => true;
  const shows = () => true;
  const forgotten = { id: "old", started: true, combatants: [{ actor }] };
  game.combats = [forgotten];
  assert.equal(noteFightEnd({ ...fight, round: 0 }, mine), false, "it never started");
  game.user.isGM = true;
  assert.equal(noteFightEnd(fight, mine), false, "not the GM");
  game.user.isGM = false;
  assert.equal(noteFightEnd(fight, () => false), false, "somebody else's");
  assert.equal(noteFightEnd(fight, mine), true);
  const [card, ...others] = putAwayEntries(shows);
  assert.equal(others.length, 0, "empty hands need no card");
  assert.match(card.html, /data-kind="away"/, "a fight left running doesn't matter");
  assert.match(card.html, /Put both away.*data-item="sword".*data-item="shield"/s);
  await card.does("putAway", null, { dataset: { item: "sword" } });
  assert.match(putAwayEntries(shows)[0].html, /Put away shield/);
  await putAwayEntries(shows)[0].does("putAway", null, { dataset: {} });
  assert.deepEqual([carried(actor), heldBy(actor).length, putAwayEntries(shows).length], ["worn,worn,held", 0, 0]);
  actor.items[0].system.equipped = { carryType: "held", handsHeld: 1 };
  noteFightEnd(fight, mine);
  assert.equal(putAwayEntries(shows).length, 1);
  game.combats = [forgotten, { id: "next", started: true, combatants: [{ actor }] }];
  assert.equal(putAwayEntries(shows).length, 0, "the next fight has begun");
  game.combats = [];
});
