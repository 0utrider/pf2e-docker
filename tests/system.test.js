// Starfinder 2e keeps the same things under other names.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { conditionList } from "../scripts/foundry/actor-data.js";
import { ownConditions } from "../scripts/foundry/creature.js";
import { packHere, systemFlags, uuidHere } from "../scripts/foundry/system.js";
import { saveEffects } from "../scripts/domain/save-effects.js";

const play = (id) => { globalThis.game = { system: { id } }; };
afterEach(() => { delete globalThis.game; });

test("packs go by Starfinder's names in a Starfinder world only", () => {
  assert.equal(packHere("pf2e.actionspf2e"), "pf2e.actionspf2e");
  assert.equal(uuidHere("Compendium.pf2e.conditionitems.Item.x"), "Compendium.pf2e.conditionitems.Item.x");
  play("sf2e");
  assert.equal(packHere("pf2e.actionspf2e"), "sf2e.actions");
  assert.equal(packHere("my-module.actionspf2e"), "my-module.actionspf2e");
  assert.equal(uuidHere("Compendium.pf2e.conditionitems.Item.x"), "Compendium.sf2e.conditions.Item.x");
  assert.equal(uuidHere("Compendium.pf2e.equipment-effects.Item.x"), "Compendium.sf2e.equipment-effects.Item.x");
  assert.equal(uuidHere("Actor.a.Item.b"), "Actor.a.Item.b");
});

test("a condition that comes with another one is left out in Starfinder too", () => {
  const pair = (system) => [{ id: "a", slug: "dying" }, { id: "b", slug: "unconscious", flags: { [system]: { grantedBy: { id: "a" } } } }];
  assert.deepEqual(ownConditions(pair("pf2e")).map(({ id }) => id), ["a"]);
  play("sf2e");
  assert.deepEqual(ownConditions(pair("sf2e")).map(({ id }) => id), ["a"]);
  assert.equal(conditionList({ conditions: { active: pair("sf2e") } }).length, 1);
  assert.deepEqual(systemFlags(undefined), {});
});

test("a save's conditions are read from Starfinder's links", () => {
  const known = [{ slug: "suppressed", name: "Suppressed", id: "idS" }];
  const read = (pack) => saveEffects(`<p><strong>Failure</strong> The target is @UUID[Compendium.${pack}.Item.idS]{Suppressed} until the end of its next turn.</p>`, { known, words: { failure: "failure" }, own: true });
  assert.deepEqual(read("sf2e.conditions"), read("pf2e.conditionitems"));
  assert.match(JSON.stringify(read("sf2e.conditions")), /suppressed/);
});
