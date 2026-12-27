// What a skill action's result does: the rules' own list, the card that offers it, and taking it back.
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SKILL_RESULTS, lastingTurns, LASTS, partsOf, skillActionOf } from "../scripts/domain/skill-results.js";

const lang = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const localize = (key) => { const text = key.split(".").reduce((at, part) => at?.[part], lang); return typeof text === "string" ? text : key; };
const brief = (action, outcome, who) => partsOf(action, outcome, who).map(({ on, kind, slug, value, formula }) => [on, kind === "condition" ? slug : kind, value ?? formula].filter(Boolean).join(" "));

test("each action does what its rules say, by degree", () => {
  assert.deepEqual(brief("demoralize", "criticalSuccess"), ["target frightened 2", "target immunity"]);
  assert.deepEqual(brief("demoralize", "failure"), ["target immunity"]);
  assert.deepEqual(brief("trip", "criticalSuccess"), ["target prone", "target damage 1d6[bludgeoning]"]);
  assert.deepEqual(brief("trip", "failure"), []);
  assert.deepEqual(brief("grapple", "success"), ["target grabbed"]);
  assert.deepEqual(brief("grapple", "criticalFailure"), ["target release", "self grabbed", "self prone"]);
  assert.deepEqual(brief("shove", "success"), []);
  // A High Jump has no critical success of its own here, and nothing on a success.
  assert.deepEqual(brief("high-jump", "criticalSuccess"), []);
  assert.deepEqual(brief("arcane-slam", "criticalSuccess", { str: 4 }), ["target prone", "target damage 4", "target release"]);
  assert.deepEqual(brief("tamper", "criticalFailure", { level: 5 }), ["self damage 5[fire]"]);
});

test("Whirling Throw's damage grows with Strength", () => {
  const of = (str) => partsOf("whirling-throw", "success", { str }).find(({ kind }) => kind === "damage")?.formula;
  assert.equal(of(0), "(1d6)[bludgeoning]");
  assert.equal(of(4), "(3d6 + 4)[bludgeoning]");
  assert.equal(of(-1), undefined);
});

test("a scoundrel's Feint lasts longer", () => {
  const [plain] = partsOf("feint", "success"), [rogue] = partsOf("feint", "success", { scoundrel: true });
  assert.deepEqual([plain.once, plain.lasts], [true, LASTS.thisEnd]);
  assert.deepEqual([rogue.once, rogue.lasts], [false, LASTS.nextEnd]);
});

test("an action is known by its roll, a variant by its whole name", () => {
  assert.equal(skillActionOf(["skill-check", "action:trip"]), "trip");
  assert.equal(skillActionOf(["action:administer-first-aid", "action:administer-first-aid:stabilize"]), "administer-first-aid:stabilize");
  assert.equal(skillActionOf(["action:administer-first-aid", "action:administer-first-aid:stop-bleeding"]), null);
  assert.equal(skillActionOf(["action:toString"]), null);
  for (const action of Object.keys(SKILL_RESULTS)) for (const outcome of ["criticalSuccess", "success", "failure", "criticalFailure"]) {
    const keys = partsOf(action, outcome, { str: 2, level: 3 }).map(({ key }) => key);
    assert.equal(new Set(keys).size, keys.length, `${action} ${outcome}`);
  }
});

test("the end of the next turn counts from whose turn it is", () => {
  assert.equal(lastingTurns(LASTS.nextEnd, { acting: true, acted: false }).value, 1);
  assert.equal(lastingTurns(LASTS.nextEnd, { acting: false, acted: true }).value, 1);
  assert.equal(lastingTurns(LASTS.nextEnd, { acting: false, acted: false }).value, 0);
  assert.equal(lastingTurns(LASTS.thisEnd, { acting: true, acted: false }).value, 0);
});

const settings = { incomingEnabled: true, skillResults: true };
globalThis.foundry = { ...globalThis.foundry, applications: { api: { ApplicationV2: class {} } }, data: { operators: {} }, utils: { escapeHTML: (text) => text, mergeObject: (a, b) => ({ ...a, ...b, system: { ...a.system, ...b.system } }) } };
globalThis.CONFIG = { ...globalThis.CONFIG, PF2E: { saves: { will: "Will" }, conditionTypes: { frightened: "Frightened", prone: "Prone", grabbed: "Grabbed", restrained: "Restrained", "off-guard": "Off-Guard" } } };
let messages = [], tokens = {};
globalThis.fromUuidSync = (uuid) => tokens[uuid] ?? null;
const user = { id: "gm", isGM: true, targets: new Set() };
globalThis.game = {
  ...globalThis.game, system: { id: "pf2e" }, combat: null, user, settings: { get: (_id, key) => settings[key] },
  messages: { get contents() { return messages; }, has: (id) => messages.some((message) => message.id === id) },
  pf2e: { actions: new Map(), ConditionManager: { getCondition: (slug) => ({ slug, name: slug, img: `${slug}.webp`, sourceId: slug }) } },
  i18n: { lang: "en", localize, format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, name) => data[name]) },
};
const { doPart, noteMelee, noteTarget, rerollable, rowsOf, skillCards, takeBack } = await import("../scripts/foundry/skill-results.js");
const { partText, skillEntries } = await import("../scripts/ui/skill-results.js");

let made = 0;
/** A creature that keeps conditions and effects as the system does. */
function creature(name, { immunities = [], own = true, named = true } = {}) {
  const condition = (slug, value, by = null) => ({ id: `c${++made}`, slug, isLocked: Boolean(by), appliedBy: by, system: { value: { value } } });
  const actor = {
    name, uuid: `Actor.${name}`, isOwner: own, img: "a.webp", signature: `sig-${name}`, flags: {}, level: 5, abilities: { str: { mod: 3 } }, inventory: [],
    itemTypes: { condition: [], effect: [] }, system: { attributes: { immunities: immunities.map((type) => ({ type })) }, actions: [] },
    isImmuneTo: () => false,
    async setFlag(scope, key, value) { (this.flags[scope] ??= {})[key] = value; },
    async unsetFlag(scope, key) { delete this.flags[scope]?.[key]; },
    async increaseCondition(slug, { value } = {}) { const at = this.itemTypes.condition.find((x) => x.slug === slug); if (at) at.system.value.value += value ?? 1; else this.itemTypes.condition.push(condition(slug, value ?? null)); },
    async decreaseCondition(at, { forceRemove } = {}) { at.system.value.value -= 1; if (forceRemove || at.system.value.value <= 0) this.itemTypes.condition = this.itemTypes.condition.filter((x) => x !== at); },
    async createEmbeddedDocuments(_type, [data]) {
      const effect = { ...data, id: `e${++made}`, async update() {}, toObject: () => ({ _id: "x", ...structuredClone(data) }) };
      this.itemTypes.effect.push(effect);
      const slug = data.system.rules?.find(({ key }) => key === "GrantItem")?.uuid;
      if (slug) this.itemTypes.condition.push(condition(slug, null, effect));
      return [effect];
    },
    async deleteEmbeddedDocuments(_type, ids) { this.itemTypes.effect = this.itemTypes.effect.filter(({ id }) => !ids.includes(id)); this.itemTypes.condition = this.itemTypes.condition.filter((x) => !ids.includes(x.appliedBy?.id)); },
  };
  const token = { uuid: `Token.${name}`, name, actor, texture: { src: "t.webp" }, playersCanSeeName: named };
  tokens[token.uuid] = token;
  return { actor, token };
}
const has = (actor) => actor.itemTypes.condition.map(({ slug, system }) => `${slug}${system.value.value ?? ""}`);

function roll(id, by, at, action, outcome, more = {}) {
  const message = { id, timestamp: Date.now(), actor: by.actor, token: by.token, isAuthor: true, rolls: [{ total: 20 }], flags: { pf2e: { context: { type: "skill-check", outcome, options: [`action:${action}`], dc: { slug: "will", value: 18 }, target: at && { token: at.token.uuid, actor: at.actor.uuid }, ...more } } } };
  messages.push(message);
  return message;
}
const cardOf = (id) => skillCards().find((card) => card.id === id);
const states = (id) => rowsOf(cardOf(id)).flatMap(({ parts }) => parts.map(({ key, state }) => `${key} ${state}`));
async function press(id, key) { const card = cardOf(id), row = rowsOf(card).find(({ parts }) => parts.some((part) => part.key === key)); await doPart(card, row, row.parts.find((part) => part.key === key)); }

beforeEach(() => { messages = []; tokens = {}; settings.skillResults = true; Object.assign(user, { id: "gm", isGM: true, targets: new Set() }); });

test("Demoralize: Frightened and the immunity, each a click, and Undo", async () => {
  const hero = creature("Seoni"), goblin = creature("Goblin");
  roll("d1", hero, goblin, "demoralize", "success");
  assert.deepEqual(states("d1"), ["target:condition:frightened open", "target:immunity:immunity open"]);
  await press("d1", "target:condition:frightened"); await press("d1", "target:immunity:immunity");
  assert.deepEqual([has(goblin.actor), goblin.actor.itemTypes.effect[0].name], [["frightened1"], "Immune to Demoralize: Seoni"].map((x) => (typeof x === "string" ? x.replace("Demoralize", cardOf("d1").name) : x)));
  assert.deepEqual(states("d1"), ["target:condition:frightened given", "target:immunity:immunity given"]);
  await takeBack(cardOf("d1"), rowsOf(cardOf("d1"))[0]);
  assert.deepEqual([has(goblin.actor), goblin.actor.itemTypes.effect.length], [[], 0]);
  assert.deepEqual(states("d1"), ["target:condition:frightened open", "target:immunity:immunity open"]);
});

test("what another module did already isn't offered, nor what a creature is immune to", async () => {
  const hero = creature("Seoni"), goblin = creature("Goblin"), golem = creature("Golem", { immunities: ["mental"] });
  await goblin.actor.increaseCondition("frightened", { value: 1 });
  goblin.actor.itemTypes.effect.push({ id: "pa", name: "Effect: Demoralize Immunity 10 minutes (Seoni)", slug: "effect-demoralize-immunity-minutes", flags: {}, system: {} });
  roll("a1", hero, goblin, "demoralize", "success");
  assert.deepEqual(states("a1"), ["target:condition:frightened has", "target:immunity:immunity has"]);
  roll("a2", hero, golem, "demoralize", "success");
  assert.deepEqual(states("a2"), ["immune immune"]);
});

test("a new hold takes the old one's place, and Undo brings the old one back", async () => {
  const hero = creature("Valeros"), goblin = creature("Goblin");
  roll("g1", hero, goblin, "grapple", "success");
  await press("g1", "target:condition:grabbed");
  assert.deepEqual(has(goblin.actor), ["grabbed"]);
  roll("g2", hero, goblin, "grapple", "criticalSuccess");
  await press("g2", "target:condition:restrained");
  assert.deepEqual(has(goblin.actor), ["restrained"]);
  await takeBack(cardOf("g2"), rowsOf(cardOf("g2"))[0]);
  assert.deepEqual(has(goblin.actor), ["grabbed"]);
});

test("a critical failure to Grapple: one of the two, the other goes", async () => {
  const hero = creature("Valeros"), goblin = creature("Goblin");
  roll("f1", hero, goblin, "grapple", "criticalFailure");
  assert.deepEqual(states("f1"), ["self:condition:grabbed open", "self:condition:prone open"]);
  await press("f1", "self:condition:prone");
  assert.deepEqual([states("f1"), has(hero.actor)], [["self:condition:prone given"], ["prone"]]);
});

test("Feint opens the target to the one who feinted, for one attack", async () => {
  const hero = creature("Merisiel"), goblin = creature("Goblin");
  roll("o1", hero, goblin, "feint", "success");
  await press("o1", "target:guard:off-guard");
  assert.deepEqual([has(goblin.actor), goblin.actor.itemTypes.effect.length, hero.actor.itemTypes.effect.length], [[], 0, 1]);
  assert.deepEqual(hero.actor.itemTypes.effect[0].system.rules[0].predicate, ["target:signature:sig-Goblin"]);
  const attack = (context) => noteMelee({ actor: hero.actor, flags: { pf2e: { context: { options: ["item:melee"], target: { actor: goblin.actor.uuid }, ...context } } } }, "gm");
  await attack({ type: "attack-roll", outcome: "success" });
  await attack({ type: "attack-roll", outcome: "failure", options: ["item:ranged"] });
  await attack({ type: "attack-roll", outcome: "failure", target: { actor: "Actor.Other" } });
  assert.equal(hero.actor.itemTypes.effect.length, 1);
  await attack({ type: "damage-roll" });
  assert.equal(hero.actor.itemTypes.effect.length, 0);
});

test("a disarmed creature's items, each its own, and back in its hand", async () => {
  const hero = creature("Valeros"), goblin = creature("Goblin"), { actor } = goblin;
  const item = { id: "w1", name: "Dogslicer", img: "d.webp", isHeld: true, system: { equipped: { carryType: "held", handsHeld: 1 } }, async update(change) { this.system.equipped = change["system.equipped"]; this.isHeld = true; } };
  Object.assign(actor, { inventory: [item], items: new Map([["w1", item]]), async changeCarryType(it, { carryType }) { it.system.equipped = { carryType, handsHeld: 0 }; it.isHeld = false; } });
  roll("x1", hero, goblin, "disarm", "criticalSuccess");
  await press("x1", "target:drop:drop:w1");
  assert.deepEqual([item.system.equipped.carryType, states("x1")], ["dropped", ["target:drop:drop:w1 given"]]);
  await takeBack(cardOf("x1"), rowsOf(cardOf("x1"))[0]);
  assert.deepEqual([item.system.equipped.carryType, item.system.equipped.handsHeld], ["held", 1]);
});

test("the target of First Aid is noted when it is rolled", () => {
  const goblin = creature("Goblin");
  const note = (context) => { const sent = {}; noteTarget({ flags: { pf2e: { context } }, updateSource: (data) => Object.assign(sent, data) }); return sent; };
  user.targets = new Set([{ document: goblin.token }]);
  assert.deepEqual(note({ type: "skill-check", target: null, options: ["action:treat-poison"] }), { "flags.pf2e-docker.skillTarget": "Token.Goblin" });
  assert.deepEqual(note({ type: "skill-check", target: { token: "Token.X" }, options: ["action:trip"] }), {});
  assert.deepEqual(note({ type: "skill-check", target: null, options: ["action:sneak"] }), {});
});

test("only the last roll that missed can be rolled again", () => {
  const hero = creature("Seoni"), goblin = creature("Goblin");
  roll("r1", hero, goblin, "trip", "criticalFailure");
  assert.equal(rerollable(cardOf("r1")), true);
  roll("r2", hero, goblin, "trip", "success");
  assert.deepEqual([rerollable(cardOf("r1")), rerollable(cardOf("r2"))], [false, false]);
});

test("a player sees their own creatures, no hidden name and no DC", () => {
  const hero = creature("Seoni"), goblin = creature("Goblin", { own: false, named: false });
  Object.assign(user, { id: "p", isGM: false });
  const entries = () => skillEntries(() => true, (actor) => actor === hero.actor, 20000, true);
  roll("p1", goblin, hero, "trip", "success");
  const [{ html }] = entries();
  assert.match(html, /Seoni/); assert.doesNotMatch(html, /Goblin|DC/); assert.match(html, /data-in="give"/);
  messages = []; roll("p2", hero, goblin, "demoralize", "success");
  assert.equal(entries().length, 0);
  assert.equal(skillEntries(() => true, () => true, 20000, false).length, 0);
});

test("the GM's card stays until it is closed, a player's goes when it is done or old", async () => {
  const hero = creature("Seoni"), goblin = creature("Goblin");
  const asked = [], shows = (_key, done) => { asked.push(done); return true; };
  const message = roll("k1", hero, goblin, "trip", "criticalFailure");
  message.isAuthor = false;
  await press("k1", "self:condition:prone");
  const [entry] = skillEntries(shows, () => true, 20000, true);
  // Finished, so it makes way for an open one, but it isn't timed.
  assert.deepEqual([asked, entry.settled], [[false], true]);
  message.timestamp -= 60 * 60 * 1000;
  assert.equal(skillCards().length, 1);
  user.isGM = false; message.timestamp = Date.now(); asked.length = 0;
  skillEntries(shows, () => true, 20000, true);
  assert.deepEqual(asked, [true]);
  roll("k2", hero, goblin, "trip", "success").timestamp -= 60 * 60 * 1000;
  assert.equal(cardOf("k2"), undefined);
});

test("off with its setting, and nothing from a roll this user can't see", () => {
  const hero = creature("Seoni"), goblin = creature("Goblin");
  const message = roll("s1", hero, goblin, "trip", "success");
  assert.equal(skillCards().length, 1);
  message.isContentVisible = false; assert.equal(skillCards().length, 0);
  message.isContentVisible = true; settings.skillResults = false; assert.equal(skillCards().length, 0);
});

test("every part has its words", () => {
  const who = { roller: "Seoni", other: "Goblin" };
  for (const action of Object.keys(SKILL_RESULTS)) for (const outcome of ["criticalSuccess", "success", "failure", "criticalFailure"]) for (const part of partsOf(action, outcome, { str: 2, level: 3 })) {
    if (part.kind === "damage") continue;
    const { text, hint } = partText({ ...part, name: part.kind === "drop" ? "Axe" : undefined }, who);
    assert.ok(text && !/PF2E_DOCKER|undefined|\{/.test(text + hint), `${action} ${outcome}: ${text} / ${hint}`);
  }
});
