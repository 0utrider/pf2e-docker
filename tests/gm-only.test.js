// "Who uses Docker: Only the GM": every part is off for players, whatever they chose, and nothing changes for the GM.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { playersUseDocker, setting, usesDocker } from "../scripts/settings.js";

const as = (isGM, dockerFor) => {
  globalThis.game = { user: { isGM }, settings: { get: (_module, key) => (key === "dockerFor" ? dockerFor : true) } };
};
const PARTS = ["dockEnabled", "dockShow", "ribbonEnabled", "partyEnabled", "clockEnabled", "diceEnabled", "targetCardEnabled", "creatureCardEnabled", "incomingShow", "hideMacroBar", "clickTargets"];

test("only the GM: a player has no part of it, but still writes what the GM's cards read", () => {
  as(false, "gm");
  assert.deepEqual([playersUseDocker(), usesDocker()], [false, false]);
  assert.deepEqual(PARTS.filter((key) => setting(key)), []);
  assert.equal(setting("incomingEnabled"), true);
  as(true, "gm");
  assert.deepEqual([playersUseDocker(), usesDocker()], [false, true]);
  assert.deepEqual(PARTS.filter((key) => !setting(key)), []);
});

test("everyone: as each chose", () => {
  as(false, "everyone");
  assert.equal(usesDocker(), true);
  assert.deepEqual(PARTS.filter((key) => !setting(key)), []);
});

test("only frosted glass blurs the map", () => {
  const css = readFileSync(new URL("../styles/docker.css", import.meta.url), "utf8");
  assert.deepEqual([...css.matchAll(/backdrop-filter:\s*([^;]+);/g)].map(([, value]) => value).filter((value) => value !== "none" && value !== "var(--docker-frost)"), []);
});
