// Items given from the dock: what arrived, who hears of it, and the card.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const lang = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const localize = (key) => key.split(".").reduce((at, part) => at?.[part], lang) ?? key;
globalThis.foundry ??= { applications: { api: { ApplicationV2: class {} } }, data: { operators: {} } };
globalThis.foundry.utils = { ...globalThis.foundry.utils, randomID: () => "r1" };
globalThis.CONFIG = { ...globalThis.CONFIG, queries: {} };
const said = [];
globalThis.ui = { notifications: { info: (text) => said.push(text) } };
const asked = [];
const user = (id, extra = {}) => ({ id, active: true, isSelf: false, isGM: false, query: async (_name, data) => { asked.push([id, data]); }, ...extra });
globalThis.game = {
  ...globalThis.game, user: { id: "gm", isGM: true }, users: [user("gm", { isSelf: true, isGM: true }), user("bob"), user("ann"), user("away", { active: false })],
  i18n: { lang: "en", localize, format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, name) => data[name]) },
};
const { arrived, together } = await import("../scripts/domain/given.js");
const { giveAndTell, registerGiven } = await import("../scripts/foundry/given.js");
const { givenEntries } = await import("../scripts/ui/given.js");

const thing = (id, name, quantity) => ({ id, name, img: `${id}.webp`, quantity });
const hero = (contents, owner = "bob") => ({ uuid: "Actor.v", name: "Valeros", isOwner: true, inventory: { contents }, items: new Map(), testUserPermission: ({ id }) => ["gm", "away", owner].includes(id) });

test("new things and larger stacks arrived, what went or stayed didn't", () => {
  const before = [thing("a", "Bolts", 10), thing("b", "Rope", 1), thing("c", "Torch", 3)];
  const after = [thing("a", "Bolts", 15), thing("b", "Rope", 1), thing("c", "Torch", 2), thing("d", "Sword", 1)];
  assert.deepEqual(arrived(before, after).map(({ name, n }) => [name, n]), [["Bolts", 5], ["Sword", 1]]);
});

test("its player and the giver hear of it, nobody else", async () => {
  const actor = hero([thing("a", "Bolts", 10)]);
  await giveAndTell([actor], { actor: { hasPlayerOwner: false, name: "Secret Villain" } }, async () => { actor.inventory.contents = [thing("a", "Bolts", 15)]; });
  assert.deepEqual(asked.map(([id]) => id), ["bob"]);
  assert.equal(asked[0][1].from, "", "a monster's name stays with the GM");
  assert.deepEqual(said, ["Gave Bolts ×5 to Valeros."]);
});

test("the card says what and from whom, and leaves by itself", () => {
  const actor = hero([]);
  globalThis.fromUuidSync = () => actor;
  let told = 0;
  registerGiven(() => { told += 1; });
  const tell = CONFIG.queries["pf2e-docker.given"];
  assert.equal(tell({ actor: "Actor.v", items: [{ id: "a", name: "<b>Bolts", img: "a.webp", n: 5 }], from: "" }), true);
  const [entry] = givenEntries((_key, done, _mark, linger) => done && linger === 20000, 20000);
  assert.match(entry.html, /&lt;b&gt;Bolts ×5[\s\S]*Given to Valeros by the GM[\s\S]*data-in="look"/);
  assert.equal(givenEntries(() => false, 1).length, 0);
  tell({ actor: "Actor.v", items: [{ id: "b", name: "Rope", n: 1 }], from: "" });
  const both = givenEntries(() => true, 1);
  assert.equal(both.length, 1, "given one after another: one card");
  assert.match(both[0].html, /Bolts ×5 and Rope/);
  assert.doesNotMatch(both[0].html, /data-in="look"/);
  actor.isOwner = false;
  assert.equal(tell({ actor: "Actor.v", items: [{ id: "a", name: "x", n: 1 }] }), false);
  assert.equal(told, 2);
  assert.deepEqual(together([{ id: "a", n: 2 }], [{ id: "a", n: 3 }, { id: "b", n: 1 }]), [{ id: "a", n: 5 }, { id: "b", n: 1 }]);
});
