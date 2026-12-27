// What a drop on the dock means.
import test from "node:test";
import assert from "node:assert/strict";
globalThis.foundry ??= { applications: { api: { ApplicationV2: class {} } }, data: { operators: {} } };
const { dropKind } = await import("../scripts/ui/apply-drop.js");

test("effects, conditions, afflictions and persistent damage go on the creature", () => {
  for (const type of ["effect", "condition", "affliction"]) assert.equal(dropKind({ type: "Item" }, type), "apply");
  assert.equal(dropKind({ type: "PersistentDamage", formula: "1d6[persistent,fire]" }), "apply");
});

test("other items are refused, and anything else is left alone", () => {
  assert.equal(dropKind({ type: "Item" }, "weapon"), "refuse");
  assert.equal(dropKind({ type: "Item" }, undefined), "refuse");
  assert.equal(dropKind({ type: "Macro" }), null);
  assert.equal(dropKind(null), null);
});
