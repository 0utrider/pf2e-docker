// Counters from rule elements: which are listed, how they look, and using them.
import test from "node:test";
import assert from "node:assert/strict";
globalThis.foundry ??= { applications: { api: { ApplicationV2: class {} } }, data: { operators: {} } };
const { changeResource, resourceList } = await import("../scripts/foundry/resources.js");
const { resourceRow } = await import("../scripts/ui/dock-view.js");

function creature(resources) {
  const actor = { isOwner: true, synthetics: { resources: {} }, set: [] };
  for (const [slug, r] of Object.entries(resources)) actor.synthetics.resources[slug.replace(/-(.)/g, (_, c) => c.toUpperCase())] = { slug, ...r };
  actor.getResource = (slug) => Object.values(actor.synthetics.resources).find((r) => r.slug === slug) ?? null;
  actor.updateResource = async (slug, value) => { await null; actor.getResource(slug).value = value; actor.set.push(value); };
  return actor;
}

test("lists what has a maximum; vials only for those without the alchemy tab", () => {
  const actor = creature({ "luck-points": { label: "Luck", value: 2, max: 3 }, empty: { label: "Empty", value: 0, max: 0 }, "versatile-vials": { label: "Vials", value: 4, max: 6 } });
  assert.deepEqual(resourceList(actor).map((r) => r.slug), ["luck-points", "versatile-vials"]);
  assert.deepEqual(resourceList(actor, { brews: true }), [{ slug: "luck-points", label: "Luck", value: 2, max: 3 }]);
  assert.deepEqual(resourceList({}), []);
});

test("quick clicks each count, and it stops at none and at the most", async () => {
  const actor = creature({ luck: { label: "Luck", value: 2, max: 3 } });
  await Promise.all([1, 2, 3].map(() => changeResource(actor, "luck", -1)));
  assert.deepEqual(actor.set, [1, 0]);
  await Promise.all([1, 2, 3, 4].map(() => changeResource(actor, "luck", 1)));
  assert.deepEqual(actor.set, [1, 0, 1, 2, 3]);
  actor.isOwner = false;
  await changeResource(actor, "luck", -1);
  assert.equal(actor.getResource("luck").value, 3);
});

test("small counters are dots, bigger ones a number, and none is no line", () => {
  const html = resourceRow([{ slug: "luck", label: "<Luck>", value: 2, max: 3 }, { slug: "embers", label: "Embers", value: 7, max: 12 }], (key) => key);
  assert.equal(html.match(/docker-hero-pip/g).length, 3);
  assert.equal(html.match(/docker-empty/g).length, 1);
  assert.match(html, /&lt;Luck&gt;[\s\S]*data-slug="embers"[\s\S]*<b>7<\/b> \/ 12/);
  assert.equal(resourceRow([], (key) => key), "");
  assert.equal(resourceRow(undefined, (key) => key), "");
});
