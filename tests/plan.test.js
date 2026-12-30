// The planned turn on the dock: names that can be read, and only steps there are actions for.
import test from "node:test";
import assert from "node:assert/strict";
import { payableSteps, stepNames as stepParts } from "../scripts/domain/plan.js";

const stepNames = (steps) => stepParts(steps).map(({ name }) => name);

const step = (label, cost = 1, status = "pending") => ({ instanceId: label, label, cost, status });
const DOUBLE = [step("Double Slice -> +1 Striking Longsword", 2), step("Double Slice -> +1 Striking Shortsword", 0)];
const labels = (steps) => steps.map(({ label }) => label);

test("an activity's name, then the weapons of its other Strikes", () => {
  assert.deepEqual(stepNames(DOUBLE), ["Double Slice", "Shortsword"]);
  assert.deepEqual(stepParts(DOUBLE).map(({ part }) => part), [false, true]);
  assert.deepEqual(stepNames([step("Double Slice", 2), step("Double Slice -> Longsword", 0)]), ["Double Slice", "Longsword"]);
  assert.deepEqual(stepNames([step("+1 Striking Longsword"), step("+2 Greater Striking Bo Staff"), step("Raise a Shield")]), ["Longsword", "Bo Staff", "Raise a Shield"]);
  assert.deepEqual(stepNames([step("Reload -> Musket"), step("Musket")]), ["Reload", "Musket"]);
  // Two of the same activity in a row, each paid for.
  assert.deepEqual(stepNames([step("Quick Reversal -> Bo Staff"), step("Quick Reversal -> Bo Staff")]), ["Quick Reversal", "Quick Reversal"]);
});

test("steps there are no actions left for go, with what is part of them", () => {
  assert.deepEqual(payableSteps(DOUBLE, 1), []);
  assert.equal(payableSteps(DOUBLE, 2).length, 2);
  assert.equal(payableSteps(DOUBLE, null).length, 2, "not known: all of them");
  assert.deepEqual(labels(payableSteps([step("Stride", 1, "done"), ...DOUBLE, step("Raise a Shield")], 1)), ["Stride", "Raise a Shield"]);
  assert.deepEqual(labels(payableSteps([step("Release", 0), step("Stride")], 0)), ["Release"], "free ones stay");
  // The activity is paid: its other Strike is still to come.
  assert.equal(payableSteps([{ ...DOUBLE[0], status: "done" }, DOUBLE[1]], 0).length, 2);
});
