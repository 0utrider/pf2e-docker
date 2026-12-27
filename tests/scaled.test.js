// Half and double of a damage roll: the system's false alarm is held back, real errors aren't.
import test from "node:test";
import assert from "node:assert/strict";
import { scaled } from "../scripts/foundry/scaled.js";

test("only the empty roll's error is held back, and the console is left as it was", () => {
  const real = console.error, said = [];
  const listen = (...args) => said.push(args[0]);
  console.error = listen;
  try {
    const roll = { alter: (share, add) => {
      for (const formula of ["", "{}", "1d6[fir"]) console.error(`Failed to parse damage formula "${formula}"`);
      return [share, add];
    } };
    assert.deepEqual(scaled(roll, 0.5), [0.5, 0]);
    assert.deepEqual(said, ['Failed to parse damage formula "1d6[fir"']);
    assert.throws(() => scaled({ alter: () => { throw new Error("no"); } }, 2), /no/);
    assert.equal(console.error, listen);
  } finally {
    console.error = real;
  }
});
