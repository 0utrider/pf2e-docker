// Several cards above the dock: one open, the others a line each.
import test from "node:test";
import assert from "node:assert/strict";
import { listRoom, mainButton, onlyWaits, openCard } from "../scripts/domain/fold.js";

const button = (does, { go = false, off = false } = {}) => `<button type="button" class="${go ? "docker-in-go" : ""}" data-in="${does}" ${off ? "disabled" : ""}>x</button>`;
const go = { go: true };

test("a long list gives way so the cards stay below the tracker", () => {
  const at = (more) => listRoom({ natural: 300, rest: 400, ceiling: 150, floor: 900, least: 84, ...more });
  assert.equal(at({}), 300, "there is room for all of it");
  assert.equal(at({ rest: 550 }), 200);
  assert.equal(at({ rest: 900 }), 84, "two rows at least");
  assert.equal(at({ rest: 900, natural: 40 }), 40, "never more than it has");
});

test("a line keeps the button to press next", () => {
  const dealt = [button("dismiss"), button("apply", go), button("apply"), button("apply")].join("");
  assert.equal(mainButton(dealt), 1);
  assert.equal(mainButton([button("dismiss"), button("roll", go), button("roll", go)].join("")), null, "two saves to choose from");
  assert.equal(mainButton([button("dismiss"), button("apply", go), button("apply", go), button("applyAll", go)].join("")), 3);
  assert.equal(mainButton([button("dismiss"), button("remind")].join("")), 1);
  assert.equal(mainButton([button("dismiss"), button("remind"), button("remind")].join("")), null);
  assert.equal(mainButton([button("undo"), button("dismiss")].join("")), 0);
  assert.equal(mainButton([button("dismiss"), button("give", { go: true, off: true })].join("")), null);
});

test("a card that only waits has nothing but one reminder; a party's list is no such card", () => {
  const ready = button("dismiss") + button("remind");
  assert.equal(onlyWaits(ready, "ready"), true);
  assert.equal(onlyWaits(ready, "initiative"), false);
  assert.equal(onlyWaits(ready + button("npcs", go), "save"), false);
  assert.equal(onlyWaits(button("dismiss"), "skill"), false);
});

test("the newest that needs something is open, and stays open when it is done", () => {
  const card = (key, extra = {}) => ({ key, ...extra });
  let state = openCard({}, [card("ready", { waiting: true })]);
  assert.equal(state.open, null);
  state = openCard(state, [card("a"), card("ready", { waiting: true })]);
  assert.equal(state.open, "a");
  state = openCard(state, [card("a"), card("ready", { waiting: true }), card("b")]);
  assert.equal(state.open, "b");
  state = openCard(state, [card("a"), card("b", { settled: true })]);
  assert.equal(state.open, "b", "nothing moves under the pointer");
  state = openCard(state, [card("a")]);
  assert.equal(state.open, "a", "gone: the next one that needs something");
});

test("one the user opened stays open until another comes", () => {
  const cards = [{ key: "ready", waiting: true }, { key: "a" }, { key: "b" }];
  const seen = new Set(["ready", "a", "b"]);
  const state = openCard({ open: "ready", picked: true, seen }, cards);
  assert.equal(state.open, "ready");
  assert.equal(openCard({ open: "ready", picked: false, seen }, cards).open, "b", "it only waits by now");
  assert.equal(openCard(state, [...cards, { key: "c" }]).open, "c");
  assert.equal(openCard(state, [...cards, { key: "c", settled: true }]).open, "ready");
});
