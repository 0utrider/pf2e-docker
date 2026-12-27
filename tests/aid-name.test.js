// The Aid button says what it does now: getting ready on one's turn, the reaction otherwise.
import test from "node:test";
import assert from "node:assert/strict";
globalThis.foundry ??= { applications: { api: { ApplicationV2: class {} } }, data: { operators: {} } };
const { aidNow } = await import("../scripts/foundry/actor-data.js");
const { slotFace } = await import("../scripts/domain/bar.js");
const { buildCommands } = await import("../scripts/ui/search.js");

const actions = [{ slug: "aid", name: "Aid", glyph: "R" }, { slug: "delay", name: "Delay", glyph: "F" }];

test("on the turn it is Prepare to Aid for an action, else Aid the reaction", () => {
  assert.deepEqual(aidNow(actions, true, "Prepare to Aid"), [{ slug: "aid", name: "Prepare to Aid", glyph: "1" }, actions[1]]);
  assert.equal(aidNow(actions, false, "Prepare to Aid"), actions);
  assert.equal(aidNow(actions, null, "Prepare to Aid"), actions);
});

test("a slot follows, whichever way it was saved, and so does the search", () => {
  const face = (label, glyph, prepares) => {
    const { label: name, glyph: cost } = slotFace({ action: "basicAction", dataset: { slug: "aid" }, now: { slug: "aid" }, label, glyph }, { basicActions: aidNow(actions, prepares, "Prepare to Aid") });
    return [name, cost];
  };
  assert.deepEqual(face("Aid", "R", true), ["Prepare to Aid", "1"]);
  assert.deepEqual(face("Prepare to Aid", "1", false), ["Aid", "R"]);
  const found = buildCommands({ basicActions: aidNow(actions, true, "Prepare to Aid") }).find(({ dataset }) => dataset.slug === "aid");
  assert.deepEqual([found.label, found.glyph], ["Prepare to Aid", "1"]);
});
