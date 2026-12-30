// The fight summary: what is counted while a fight lasts, how it adds up, and what players are shown of it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newTally, noteCheck, noteHp, tallyUp } from "../scripts/domain/fight-tally.js";

const lang = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const localize = (key) => { const text = key.split(".").reduce((at, part) => at?.[part], lang); return typeof text === "string" ? text : key; };
globalThis.foundry = { ...globalThis.foundry, applications: { api: { ApplicationV2: class {} } }, utils: { escapeHTML: (text) => text } };
globalThis.Hooks ??= { callAll() {}, on() {} };
globalThis.game = { ...globalThis.game, i18n: { localize, format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (_all, name) => data[name]) } };
const { openReport } = await import("../scripts/foundry/fight-tally.js");
const { factsOf, summaryCard, summaryPost } = await import("../scripts/ui/fight-summary.js");

const PARTY = [{ who: "v", name: "Valeros", img: "" }, { who: "s", name: "Seoni", img: "" }];
const hit = (id, by, amount, foe = true) => ({ id, by, amount, foe, what: "Longsword", target: "Goblin", known: true });

test("damage to enemies and healing of friends count, what was undone doesn't", () => {
  const tally = newTally();
  tally.hits.push(hit("1", "v", 10), hit("2", "v", 34), hit("3", "s", 5, false), hit("4", "s", -8, false), hit("5", "s", 20));
  const { rows, best } = tallyUp(tally, PARTY, { undone: (id) => id === "5" });
  assert.deepEqual(rows.map(({ name, dealt, healed }) => [name, dealt, healed]), [["Valeros", 44, 0], ["Seoni", 0, 8]]);
  assert.equal(best.amount, 34);
});

test("hit points lost are taken, whoever took them away; an undo takes them back", () => {
  const tally = newTally();
  noteHp(tally, "v", 40);
  noteHp(tally, "v", 25);
  noteHp(tally, "v", 30);
  noteHp(tally, "v", 20);
  assert.equal(tally.taken.v, 25);
  noteHp(tally, "v", 30, { undone: true });
  assert.equal(tally.taken.v, 15);
  // Healing taken back.
  noteHp(tally, "v", 26, { undone: true });
  assert.equal(tally.taken.v, 15);
});

test("who went down, and when they were up again", () => {
  const tally = newTally();
  noteHp(tally, "v", 10);
  noteHp(tally, "v", 0, { round: 3 });
  noteHp(tally, "v", 6, { round: 4 });
  noteHp(tally, "v", 0, { round: 5 });
  noteHp(tally, "v", 6, { round: 5, undone: true });
  assert.deepEqual(tallyUp(tally, PARTY).downs, [{ name: "Valeros", round: 3, up: 4 }]);
});

test("critical hits and Hero Points", () => {
  const tally = newTally();
  noteCheck(tally, { id: "1", who: "v", kind: "attack-roll", outcome: "failure", attack: true });
  noteCheck(tally, { id: "2", who: "v", kind: "saving-throw", outcome: "criticalSuccess" });
  noteCheck(tally, { id: "3", who: "v", kind: "attack-roll", outcome: "criticalSuccess", attack: true, hero: true });
  noteCheck(tally, { id: "4", who: "v", kind: "saving-throw", outcome: "success", hero: true });
  noteCheck(tally, { id: "5", who: "s", kind: "attack-roll", outcome: "criticalSuccess", attack: true });
  const { rows, hero } = tallyUp(tally, PARTY, { missed: (id) => id === "5" });
  assert.deepEqual(rows.map(({ crits }) => crits), [1, 0]);
  assert.deepEqual(hero, { used: 2, turned: 1 });
  assert.equal(tallyUp(newTally(), PARTY), null);
});

const REPORT = {
  id: "c", at: 1, rounds: 4, down: 5, won: true, rating: "severe", xp: 120, rows: [{ name: "Valeros", img: "", dealt: 44, taken: 0, healed: 0, crits: 1 }],
  best: { name: "Valeros", what: "Longsword", amount: 34, target: "The Whisperer", known: false }, downs: [{ name: "Seoni", round: 3, up: null }], hero: null,
};

test("players are told neither the difficulty, the XP nor a name they don't know", () => {
  const shown = openReport(REPORT);
  const all = summaryPost(shown, true) + summaryCard({ id: "x" }, shown, { gm: false, table: true });
  assert.doesNotMatch(all, /Whisperer|Severe|120|showFight/);
  assert.match(all, /4 rounds · 5 enemies down/);
  assert.match(all, /Seoni in round 3/);
});

test("in the chat only what there is a number for is said, and the bars go by the most damage", () => {
  const shown = openReport(REPORT);
  const rows = shown.rows.map((one) => ({ ...one, dealt: 5, taken: 3, healed: 0, crits: 0 }));
  const post = summaryPost({ ...shown, rows }, true);
  assert.equal(post.match(/<li>/g).length, rows.length);
  assert.doesNotMatch(post, /Healed|Crits/);
  const best = summaryPost({ ...shown, rows: [{ ...rows[0], healed: 4 }, { ...rows[0], dealt: 20 }] }, true);
  assert.equal(best.match(/Healed/g).length, 1);
  assert.deepEqual(best.match(/width:[\d.]+%/g), ["width:25.0%", "width:100.0%"]);
  assert.doesNotMatch(summaryPost(shown, false), /<li>/);
});

test("the GM's card has all of it, and only the highlights without the table", () => {
  const card = summaryCard({ id: "x" }, REPORT, { gm: true, table: true, shown: false, xp: 120 });
  assert.match(card, /120 XP[\s\S]*docker-fs-table[\s\S]*Show to players/);
  assert.doesNotMatch(summaryCard({ id: "x" }, REPORT, { gm: true, table: false }), /docker-fs-table/);
  assert.equal(factsOf(REPORT)[0].text, "Valeros, Longsword, 34 on The Whisperer");
});
