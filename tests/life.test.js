// Dying from damage, and awake again from healing: the rules, what the cards say, and how it is applied and taken back.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const lang = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const localize = (key) => { const text = key.split(".").reduce((at, part) => at?.[part], lang); return typeof text === "string" ? text : key.replace("PF2E.ConditionType", ""); };
globalThis.foundry ??= { applications: { api: { ApplicationV2: class {} } }, data: { operators: {} } };
globalThis.CONFIG ??= {};
CONFIG.PF2E = { ...CONFIG.PF2E, saves: {}, damageTypes: {} };
const workbench = {};
const settings = { damageDying: true };
const actors = {};
globalThis.fromUuidSync = (uuid) => actors[uuid] ?? null;
globalThis.game = {
  ...globalThis.game, system: { id: "pf2e" }, user: { id: "me", isGM: false }, combat: null,
  modules: { get: () => ({ active: Object.keys(workbench).length > 0 }) }, pf2e: { settings: { tokens: {} } },
  settings: { get: (scope, key) => (scope === "pf2e-docker" ? settings[key] : workbench[key]) },
  i18n: { localize, format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, name) => data[name]) },
};
const { lifeAfter } = await import("../scripts/domain/life.js");
const { expectLife, foreseeLife, leaveOut, noteLife, restoreLife } = await import("../scripts/foundry/life.js");
const { dealtCard } = await import("../scripts/ui/dealt.js");

const well = { hp: 12, then: 0, max: 78, loss: 18, dying: 0, dyingMax: 4, wounded: 0, woundedMax: 3, unconscious: false };
const says = (life, how) => { const r = lifeAfter({ ...well, ...life }, how); return r && [r.kind, r.dying, r.wounded, r.unconscious, r.dead]; };

test("a hit that takes a character down", () => {
  assert.deepEqual(says({}), ["down", 1, 0, true, false]);
  assert.deepEqual(says({}, { crit: true }), ["down", 2, 0, true, false]);
  assert.deepEqual(says({ wounded: 1 }, { crit: true }), ["down", 3, 1, true, false], "wounded adds its value");
  assert.deepEqual(says({ wounded: 3 }, { crit: true }), ["down", 4, 3, true, true], "no further than the maximum");
  assert.equal(says({ then: 3 }), null, "still standing");
  assert.equal(says({ hp: 12, then: 12, loss: 0 }), null);
});

test("nonlethal damage only knocks out", () => {
  assert.deepEqual(says({}, { nonlethal: true, crit: true }), ["down", 0, 0, true, false]);
  assert.equal(says({ hp: 0, unconscious: true }, { nonlethal: true }), null, "already out");
  assert.deepEqual(says({ hp: 0, unconscious: true }), ["down", 1, 0, true, false], "stable, and hurt again");
});

test("massive damage and death effects kill", () => {
  assert.deepEqual(says({ loss: 156 }), ["down", 4, 0, true, true]);
  assert.deepEqual(says({ loss: 155 }), ["down", 1, 0, true, false]);
  assert.deepEqual(says({}, { deadly: true }), ["down", 4, 0, true, true]);
  assert.equal(says({ then: 3 }, { deadly: true }), null, "only at 0 hit points");
});

test("damage while dying", () => {
  const dying = { hp: 0, dying: 2, unconscious: true, wounded: 1, loss: 9 };
  assert.deepEqual(says(dying), ["worse", 3, 1, true, false], "wounded doesn't add again");
  assert.deepEqual(says(dying, { crit: true }), ["worse", 4, 1, true, true]);
  assert.equal(says({ ...dying, loss: 0 }), null);
});

test("healing wakes them up", () => {
  const down = { hp: 0, then: 15, loss: -15, unconscious: true };
  assert.deepEqual(says({ ...down, dying: 2 }), ["up", 0, 1, false, false]);
  assert.deepEqual(says({ ...down, dying: 1, wounded: 3 }), ["up", 0, 3, false, false]);
  assert.deepEqual(says({ ...down, wounded: 1 }), ["up", 0, 1, false, false], "stable: no more wounded");
  assert.equal(says({ hp: 5, then: 20, loss: -15, unconscious: true }), null, "asleep, not knocked out");
});

/** A character that keeps its conditions as the system does: Dying brings Unconscious, and takes it along. */
function hero({ hp = 12, type = "character", ...values } = {}) {
  const has = new Map(Object.entries(values));
  const actor = {
    uuid: `hero-${Object.keys(actors).length}`, type, isOwner: true, hitPoints: { value: hp, max: 78 }, has,
    system: { attributes: { hp: { value: hp, max: 78 }, dying: { max: 4 }, wounded: { max: 3 } } }, attributes: { immunities: [], hp: { value: hp, max: 78 } },
    getCondition: (slug) => (has.has(slug) ? { value: has.get(slug) } : null), hasCondition: (slug) => has.has(slug),
    increaseCondition: async (slug, { value = 1 } = {}) => { has.set(slug, (has.get(slug) ?? 0) + value); if (slug === "dying") has.set("unconscious", 1); },
    decreaseCondition: async (slug, { forceRemove } = {}) => {
      const left = forceRemove ? 0 : has.get(slug) - 1;
      if (left > 0) return void has.set(slug, left);
      has.delete(slug);
      if (slug === "dying") has.delete("unconscious");
    },
  };
  return (actors[actor.uuid] = actor);
}
const all = ({ has }) => Object.fromEntries([...has].sort(([a], [b]) => a.localeCompare(b)));
/** The message the system posts once damage, or healing, was applied. */
function taken(actor, to, extra = {}) {
  const was = actor.hitPoints.value;
  actor.hitPoints.value = to;
  const message = { flags: { pf2e: { context: { type: "damage-taken" }, appliedDamage: { uuid: actor.uuid, isHealing: to > was, updates: was === to ? [] : [{ path: "system.attributes.hp.value", value: was - to }], ...extra } } } };
  message.update = async (changes) => { for (const [path, value] of Object.entries(changes)) { const [, scope, key, sub] = path.split("."); const flags = (message.flags[scope] ??= {}); if (sub) flags[key][sub] = value; else flags[key] = value; } };
  return message;
}
async function take(actor, plan, to) {
  expectLife(actor, plan);
  const message = taken(actor, to);
  await noteLife(message, "me");
  return message;
}

test("taking the damage gives Dying, and undoing it takes it away", async () => {
  const valeros = hero({ wounded: 1 });
  const message = await take(valeros, { loss: 18, crit: true }, 0);
  assert.deepEqual(all(valeros), { dying: 3, unconscious: 1, wounded: 1 });
  valeros.hitPoints.value = 12;
  await restoreLife(message);
  assert.deepEqual(all(valeros), { wounded: 1 });
  valeros.has.set("dying", 1);
  await restoreLife(message);
  assert.equal(valeros.has.get("dying"), 1, "only once");
});

test("healing, and undoing that", async () => {
  const valeros = hero({ hp: 0, dying: 2, unconscious: 1 });
  const message = await take(valeros, { loss: -15 }, 15);
  assert.deepEqual(all(valeros), { wounded: 1 });
  valeros.hitPoints.value = 0;
  await restoreLife(message);
  assert.deepEqual(all(valeros), { dying: 2, unconscious: 1 });
});

test("hurt at 0 hit points: nothing left to lose, but Dying goes up", async () => {
  const valeros = hero({ hp: 0, dying: 1, unconscious: 1 });
  await take(valeros, { loss: 9 }, 0);
  assert.equal(valeros.has.get("dying"), 2);
});

test("only what Docker's cards apply counts, and only characters", async () => {
  const valeros = hero();
  await noteLife(taken(valeros, 0), "me");
  assert.deepEqual(all(valeros), {}, "from the chat");
  const goblin = hero({ type: "npc" });
  await take(goblin, { loss: 18 }, 0);
  assert.deepEqual(all(goblin), {});
  settings.damageDying = false;
  await take(hero(), { loss: 18 }, 0).then(() => {});
  assert.equal(foreseeLife(hero(), { hp: { now: 12, then: 0, max: 78 }, loss: 18 }), null);
  settings.damageDying = true;
});

test("someone else's message is left to them", async () => {
  const valeros = hero();
  expectLife(valeros, { loss: 18 });
  await noteLife(taken(valeros, 0), "other");
  assert.deepEqual(all(valeros), {});
});

const fall = { hp: { now: 12, then: 0, max: 78 }, loss: 18 };
const rise = { hp: { now: 0, then: 15, max: 78 }, loss: -15 };
const marks = (life) => life?.marks.map(({ slug, from, to }) => `${slug} ${from}>${to}`) ?? null;

test("what Workbench does is left to it", async () => {
  const down = () => hero({ hp: 0, dying: 2, unconscious: 1 });
  assert.deepEqual(marks(foreseeLife(hero(), fall)), ["dying 0>1"]);
  assert.deepEqual(marks(foreseeLife(down(), rise)), ["dying 2>0", "wounded 0>1"]);
  Object.assign(workbench, { autoGainDyingAtZeroHP: "no", autoRemoveDyingAtGreaterThanZeroHP: "noRemove" });
  assert.deepEqual(marks(foreseeLife(hero(), fall)), ["dying 0>1"], "its settings are off");
  workbench.autoGainDyingAtZeroHP = "addWoundedLevelForCharacters";
  assert.equal(foreseeLife(hero(), fall), null);
  const valeros = hero();
  await take(valeros, { loss: 18 }, 0);
  assert.deepEqual(all(valeros), {});
  workbench.giveWoundedWhenDyingRemoved = true;
  assert.deepEqual(marks(foreseeLife(down(), rise)), ["dying 2>0"]);
  workbench.autoRemoveDyingAtGreaterThanZeroHP = "remove";
  assert.equal(foreseeLife(down(), rise), null);
  for (const key of Object.keys(workbench)) delete workbench[key];
});

test("what is left out isn't given", async () => {
  const valeros = hero();
  leaveOut("m1", valeros.uuid, "dying");
  await take(valeros, { loss: 18, message: "m1" }, 0);
  assert.deepEqual(all(valeros), {});
  leaveOut("m1", valeros.uuid, "dying");
  valeros.hitPoints.value = 12;
  await take(valeros, { loss: 18, message: "m1" }, 0);
  assert.equal(valeros.has.get("dying"), 1, "clicked again");
});

test("the card says it before and after", () => {
  const life = (actor, what) => foreseeLife(actor, what);
  const card = { id: "d", name: "Longsword", total: 18, img: "i" };
  const view = (row) => ({ mine: true, caster: "Orc", rolled: "18 slashing", rows: [{ actor: "a", name: "Valeros", hp: { now: 12, max: 78 }, ...row }] });
  const share = (n, more) => ({ total: n, why: [], sure: true, hp: fall.hp, ...more });
  const open = dealtCard(card, view({ shares: [share(18, { life: life(hero(), { ...fall, crit: true }) }), share(9), share(36)] }));
  assert.match(open, /data-in="leaveOut"[^>]*data-slug="dying"[^>]*>.*?Dying 2<\/span><\/button><em>critical<\/em>/);
  const dead = dealtCard(card, view({ shares: [share(18, { life: life(hero({ hp: 0, dying: 3 }), { hp: { now: 0, then: 0, max: 78 }, loss: 9 }) }), share(9), share(36)] }));
  assert.match(dead, /Dying 4: dies/);
  const over = dealtCard(card, view({ taken: true, lost: 18, became: { marks: [{ slug: "dying", from: 0, to: 2 }] } }));
  assert.match(over, /docker-in-life[^>]*>.*?Dying 2<\/span>/);
  assert.doesNotMatch(over, /leaveOut/);
  const hurt = dealtCard(card, view({ taken: true, lost: 0, became: { marks: [{ slug: "dying", from: 2, to: 3 }], loss: 9 } }));
  assert.match(hurt, /Took 9<\/b>.*Dying 2 → 3/, "no hit points left to lose, but it hurt");
});
