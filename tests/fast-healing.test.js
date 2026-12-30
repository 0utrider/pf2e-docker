// Fast healing and regeneration: the card for what the system rolls as a turn starts.
import test from "node:test";
import assert from "node:assert/strict";
globalThis.foundry ??= { applications: { api: { ApplicationV2: class {} } }, data: { operators: {} } };
globalThis.CONFIG ??= {};
CONFIG.PF2E = { ...CONFIG.PF2E, saves: {}, damageTypes: {} };
const words = { "fast-healing.Name": "Fast Healing", "fast-healing.ReceivedMessage": "Received fast healing", "regeneration.Name": "Regeneration", "regeneration.ReceivedMessage": "Received regeneration" };
const local = (key) => words[key.split("FastHealing.")[1]] ?? (key.split(".").slice(2).join(".") || key);
let workbench = false;
globalThis.game = { ...globalThis.game, system: { id: "pf2e" }, user: { id: "gm", isGM: true }, combat: null,
  modules: { get: (id) => (id === "xdy-pf2e-workbench" ? { active: workbench } : null) }, settings: { get: (id, key) => id === "xdy-pf2e-workbench" && key === "applyPersistentHealing" },
  pf2e: { settings: { tokens: {} } }, i18n: { localize: local, format: (key, data) => `${local(key)}(${Object.values(data).join("|")})` } };
const { healingFact, keepHealing } = await import("../scripts/foundry/fast-healing.js");
const { dealtDone, dealtOf } = await import("../scripts/domain/incoming.js");
const { dealtCard, owedCard } = await import("../scripts/ui/dealt.js");

let made = 0;
function message({ value = 20, kind = "regeneration", note = "Deactivated by acid or fire", ...extra } = {}) {
  const actor = { uuid: "troll", name: "Troll", hitPoints: { value, max: 115 } };
  const flavor = `<div>${words[`${kind}.ReceivedMessage`]}</div><div data-visibility="owner">${note}</div>`;
  const one = { id: `m${++made}`, author: { id: "gm" }, actor, token: { uuid: "t", name: "Troll", actor }, flags: {}, flavor, rolls: [{ total: 20, kinds: new Set(["healing"]) }], ...extra };
  one.updateSource = (changes) => { for (const [, value] of Object.entries(changes)) one.flags["pf2e-docker"] = { heals: value }; };
  return one;
}

test("the system's fast healing and regeneration are for the creature itself", () => {
  const { dealt } = healingFact(message());
  assert.deepEqual([dealt.name, dealt.note, dealt.total, dealt.heals, dealt.rows.map(({ actor }) => actor)], ["Regeneration", "Deactivated by acid or fire", 20, true, ["troll"]]);
  assert.equal(healingFact(message({ kind: "fast-healing", note: "Fast Healing 10" })).dealt.note, "", "its name again says nothing");
  assert.equal(healingFact(message({ kind: "fast-healing", note: "Vital Beacon &amp; Co" })).dealt.note, "Vital Beacon & Co");
});

test("other rolls are not", () => {
  assert.equal(healingFact(message({ flavor: "Healing Potion" })), null);
  assert.equal(healingFact(message({ rolls: [{ total: 5, kinds: new Set(["damage"]) }] })), null);
  assert.equal(healingFact(message({ flags: { pf2e: { context: { type: "damage-roll" } } } })), null);
});

test("a creature at full hit points gets no card, nor when it is hurt later that turn", () => {
  const kept = message({ value: 115 });
  keepHealing(kept);
  kept.actor.hitPoints.value = 50;
  assert.equal(healingFact(kept).dealt, null);
  const seen = message({ value: 115 });
  assert.equal(healingFact(seen).dealt, null, "from someone without Docker");
  seen.actor.hitPoints.value = 50;
  assert.equal(healingFact(seen).dealt, null);
});

test("it is known in every language once its author has marked it", () => {
  const one = message();
  keepHealing(one);
  one.flavor = "<div>Regeneration erhalten</div>";
  assert.equal(healingFact(one).dealt.name, "Regeneration");
  const other = message({ author: { id: "someone" } });
  keepHealing(other);
  assert.deepEqual(other.flags, {}, "only its author marks it");
});

test("no card while Workbench applies it", () => {
  workbench = true;
  assert.equal(healingFact(message()).dealt, null);
  workbench = false;
  assert.ok(healingFact(message()).dealt);
});

test("healing settles it, other damage taken meanwhile doesn't", () => {
  const fact = healingFact(message());
  const taken = (heals, damage = null) => ({ kind: "taken", actor: "troll", item: null, message: heals ? "healed" : "hurt", damage, heals });
  const row = (...facts) => dealtOf([fact, ...facts])[0].rows[0].taken;
  assert.equal(row(taken(false)), null);
  assert.deepEqual(row(taken(true)), ["healed"], "from the chat's own button");
  assert.deepEqual(row(taken(false), taken(true, fact.id)), ["healed"], "from the card");
  assert.equal(dealtDone(dealtOf([fact])[0]), false);
});

test("its next turn's healing takes the place of one nobody took", () => {
  const at = (seconds, value) => ({ ...healingFact(message({ value, timestamp: seconds * 1000 })) });
  const rounds = (...facts) => dealtOf(facts).map(({ id }) => id);
  const [first, second, full] = [at(0), at(60), at(60, 115)];
  assert.deepEqual(rounds(first, second), [second.id]);
  assert.deepEqual(rounds(first, full), [], "nothing to heal by then");
  assert.deepEqual(rounds(first, { kind: "taken", actor: "troll", item: null, message: "healed", damage: first.id, heals: true }, second), [first.id, second.id], "taken: it can still be undone");
  const [one, two] = [at(0), at(1)];
  assert.deepEqual(rounds(one, two), [one.id, two.id], "two of the same turn");
});

test("the card names the creature once, with what stops it", () => {
  const [card] = dealtOf([healingFact(message())]);
  const view = { mine: false, caster: "Troll", rolled: "20 healing", rows: [{ actor: "troll", name: "Troll", img: "troll.webp", heals: true, hp: { now: 20, max: 115 }, taken: false, shares: [{ total: 20, why: [], sure: true, hp: { now: 20, then: 40, max: 115 } }] }] };
  const html = dealtCard(card, view);
  assert.match(html, /<b>Regeneration<\/b><small>Troll · Deactivated by acid or fire<\/small>/);
  assert.match(html, /src="troll\.webp"/);
  assert.match(html, /data-share="-1"/);
  assert.match(owedCard(card, view.rows[0], { caster: "Troll" }), /<small>Troll · Deactivated by acid or fire<\/small>/);
});
