// The GM's party on the empty dock: who is faded for not being on the scene.
import test from "node:test";
import assert from "node:assert/strict";
import { emptyDockHtml } from "../scripts/ui/dock-view.js";

const member = (name, away) => ({ id: name, name, img: "x.webp", away, hp: { value: 5, max: 5, tone: "good" }, stats: null, conditions: [], activity: "", hint: "" });
const faded = (...party) => (emptyDockHtml({ party }, {}).match(/docker-pick-away/g) ?? []).length;

test("only the missing are faded, and nobody when all are missing", () => {
  assert.equal(faded(member("Ed", false), member("Flint", true)), 1);
  assert.equal(faded(member("Ed", true), member("Flint", true)), 0);
  assert.equal(faded(member("Ed", false), member("Flint", false)), 0);
});
