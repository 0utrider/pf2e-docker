// Twin Takedown, Flurry of Blows, Sudden Charge, Power Attack: the action pays for the Strikes, Strides and Steps it
// makes, so making them right after costs no more actions. Strikes still count toward the multiple attack penalty.
import test from "node:test";
import assert from "node:assert/strict";
import { coverUse } from "../scripts/domain/economy.js";
import { includedActions, includedMoves } from "../scripts/domain/included.js";

test("what an action's text says it includes", () => {
  assert.deepEqual(includedActions("<p>Make two Strikes against your hunted prey, one with each of the required weapons.</p>"), { strike: 2 }, "Twin Takedown");
  assert.deepEqual(includedActions("<p>Make two unarmed Strikes. If both hit the same creature, combine their damage.</p>"), { strike: 2 }, "Flurry of Blows");
  assert.deepEqual(includedActions("<p>You lash out at your foe with both weapons. Make two Strikes, one with each of your two melee weapons.</p>"), { strike: 2 }, "Double Slice");
  assert.deepEqual(includedActions("<p>You unleash a particularly powerful attack. Make a melee Strike.</p>"), { strike: 1 }, "Power Attack");
  assert.deepEqual(includedActions("<p>With a quick sprint, you dash up to your foe and swing. Stride twice. If you end your movement within melee reach of at least one enemy, you can make a melee Strike against that enemy.</p>"), { strike: 1, stride: 2 }, "Sudden Charge");
  assert.deepEqual(includedActions("<p>You Step, then make a Strike.</p>"), { strike: 1, step: 1 });
  assert.deepEqual(includedActions("<p>You Stride up to your Speed.</p>"), { stride: 1 });
  assert.deepEqual(includedActions("<p>You Strike twice with your <em>fist</em>.</p>"), { strike: 2 });
  assert.deepEqual(includedActions("<p>Make three ranged Strikes.</p>"), { strike: 3 });
  assert.deepEqual(includedActions("<p>You raise your shield.</p>"), {});
  assert.deepEqual(includedActions(null), {});
});

test("a Strike the action paid for costs no action but still counts as an attack", () => {
  const record = { round: 1, spent: 1, attacks: 0, reactionUsed: false, covered: { strike: 2 } };
  const first = coverUse(record, "strike", { actions: 1, reaction: false, attack: true });
  assert.deepEqual(first.charge, { actions: 0, reaction: false, attack: true });
  const second = coverUse(first.record, "strike", { actions: 1, reaction: false, attack: true });
  assert.equal(second.charge.actions, 0);
  assert.equal(coverUse(second.record, "strike", { actions: 1, reaction: false, attack: true }).charge.actions, 1, "the third Strike is a new action");
});

test("Sudden Charge: two Strides and a Strike, in any order, all paid for; something else ends it", () => {
  let record = { round: 1, spent: 2, attacks: 0, reactionUsed: false, covered: { stride: 2, strike: 1 } };
  for (const kind of ["stride", "strike", "stride"]) {
    const used = coverUse(record, kind, { actions: 1, reaction: false, attack: kind === "strike" });
    assert.equal(used.charge.actions, 0, kind);
    record = used.record;
  }
  const again = { ...record, covered: { stride: 1, strike: 1 } };
  const other = coverUse(again, null, { actions: 1, reaction: false, attack: false });
  assert.equal(other.charge.actions, 1);
  assert.deepEqual(other.record.covered, {}, "another action ends what was left");
});

test("with nothing paid for, a use costs as usual", () => {
  const record = { round: 1, spent: 0, attacks: 0, reactionUsed: false };
  assert.deepEqual(coverUse(record, "strike", { actions: 1, reaction: false, attack: true }).charge, { actions: 1, reaction: false, attack: true });
});

const link = (name) => `@UUID[Compendium.pf2e.actionspf2e.Item.abc]{${name}}`;

test("what an action includes is read from PF2e's own wording, links and all", () => {
  const cases = [
    [`<p>You ${link("Stride")}, then use ${link("Battle Medicine")} or ${link("Treat Poison")}. You can spend 2 actions for Doctor's Visitation to instead Stride and then use either ${link("Administer First Aid")} or @UUID[X]{Treat Condition}.</p>`, { stride: 1, "battle-medicine": 1, "treat-poison": 1, "administer-first-aid": 1, "treat-condition": 1 }],
    [`<p>Make a melee Strike. If it hits and deals damage, you can attempt an Athletics check to ${link("Trip")} the creature you hit.</p>`, { strike: 1, trip: 1 }],
    [`<p>You Stride, Step, or ${link("Sneak")}, then Interact to reload.</p>`, { stride: 1, step: 1, sneak: 1, interact: 1 }],
    ["<p>You cast a spell that takes 1 or 2 actions to cast. Make a melee Strike with a weapon or unarmed attack.</p>", { spell: 1, strike: 1 }],
    ["<p>Make a melee Strike while keeping one hand free.</p>", { strike: 1 }],
    ["<p>Make a melee weapon or unarmed Strike.</p>", { strike: 1 }],
    ["<p>Attempt Intimidation checks to Demoralize each enemy within 30 feet.</p>", { demoralize: 1 }],
    ["<p>You [[/act feint]] and Stride in either order.</p>", { feint: 1, stride: 1 }],
    ["<p>Make a melee Strike against one of the flanking enemies and make a second Strike with the same weapon against a different enemy.</p>", { strike: 2 }],
    ["<p>Make a ranged Strike. If it hits, make an additional Strike against a second target.</p>", { strike: 2 }],
    ["<p>Make one Strike with each of your weapons.</p>", { strike: 2 }],
    ["<p>Make a Spellstrike with a staff.</p>", { spellstrike: 1, spell: 1, strike: 1 }],
    ["<p>Make two unarmed Strikes. If both hit the same creature, combine their damage.</p>", { strike: 2 }],
    ["<p>Make three melee Strikes with each of the required weapons.</p>", { strike: 6 }],
    ["<p>Your eidolon makes a melee Strike, and then you make a melee Strike. If both Strikes hit, combine their damage.</p>", { strike: 1 }],
    ["<p>@Localize[SOME.Key]</p>", { strike: 1 }],
  ];
  for (const [html, expected] of cases) assert.deepEqual(includedActions(html, () => "Make a melee Strike."), expected, html);
});

test("an action that only talks about others includes nothing", () => {
  for (const html of [
    "<p><strong>Trigger</strong> A creature within your reach Strikes.</p>", "<p>When you Stride this turn, you don't trigger reactions.</p>",
    "<p>If the next action you take is an Athletics check to Disarm, Shove, or Trip, it has a range of 15 feet.</p>",
    "<p>You're quickened, and can use the extra action only to Strike or Stride.</p>", "<p>Your companion Strides.</p>",
    "<p>You can't use this concealment to Hide or Sneak.</p>", "<p>Allies in the aura can Step as a reaction.</p>", "<p>Your melee Strikes deal an additional 1d6 fire damage.</p>",
  ]) assert.deepEqual(includedActions(html), {}, html);
});

test("moves are counted whichever way they are made", () => {
  assert.equal(includedMoves("<p>Stride twice. You can make a melee Strike.</p>"), 2);
  assert.equal(includedMoves("<p>You Stride, Step, or Sneak, then Interact to reload.</p>"), 1);
  assert.equal(includedMoves("<p>You Step twice.</p>"), 2);
});

test("Battle Medicine in Doctor's Visitation is free, First Aid costs only what is more", () => {
  const record = { spent: 1, worth: 1, covered: { "battle-medicine": 1, "administer-first-aid": 1 } };
  assert.equal(coverUse(record, "battle-medicine", { actions: 1 }).charge.actions, 0);
  assert.equal(coverUse(record, "administer-first-aid", { actions: 2 }).charge.actions, 1, "2 actions in all");
  assert.equal(coverUse({ ...record, worth: 2 }, "administer-first-aid", { actions: 2 }).charge.actions, 0);
  assert.equal(coverUse(record, "demoralize", { actions: 1 }).charge.actions, 1);
  assert.deepEqual(coverUse(record, "hunt-prey", { actions: 0 }).record.covered, record.covered, "a free action in between ends nothing");
  assert.equal(coverUse({ covered: { stride: 1 } }, "fly", { actions: 1 }).charge.actions, 0, "a Stride may be flown");
});
