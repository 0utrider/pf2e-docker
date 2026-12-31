// What a drop on the dock means.
import test from "node:test";
import assert from "node:assert/strict";
globalThis.foundry ??= { applications: { api: { ApplicationV2: class {} } }, data: { operators: {} } };
const { dropKind } = await import("../scripts/ui/apply-drop.js");

test("effects, conditions, afflictions and persistent damage go on the creature", () => {
  for (const type of ["effect", "condition", "affliction"]) assert.equal(dropKind({ type: "Item" }, type), "apply");
  assert.equal(dropKind({ type: "PersistentDamage", formula: "1d6[persistent,fire]" }), "apply");
});

test("what can be carried is given", () => {
  assert.equal(dropKind({ type: "Item" }, "weapon", true), "give");
  assert.equal(dropKind({ type: "Item" }, "kit", true), "give");
});

test("other items are refused, and anything else is left alone", () => {
  assert.equal(dropKind({ type: "Item" }, "feat"), "refuse");
  assert.equal(dropKind({ type: "Item" }, undefined), "refuse");
  assert.equal(dropKind({ type: "Macro" }), null);
  assert.equal(dropKind(null), null);
});
