// PF2e Automations beside the dock: Toolbelt's saves are passed on to it, and its own damage roll isn't asked for again.
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

const { damageByAutomations, noteLanded, noteRaised, rerolledInToolbelt, savedInToolbelt } = await import("../scripts/foundry/automations.js");

const calls = [];
let active, messages;
class Message {
  constructor(data) { Object.assign(this, data); }
  static getSpeaker = ({ actor, token }) => ({ actor: actor.id, token: token.id, alias: actor.name });
}
beforeEach(() => {
  calls.length = 0; active = true; messages = [];
  globalThis.game = { system: { id: "pf2e" }, user: { id: "me" }, modules: { get: () => ({ active }) }, messages: { get contents() { return messages; } } };
  globalThis.Hooks = { callAll: (name, message) => calls.push([name, message]) };
  globalThis.CONFIG = { ChatMessage: { documentClass: Message } };
});

function creature(isOwner = true) {
  const items = new Map();
  const actor = { id: "croc", name: "Crocodile", isOwner, items, itemTypes: { condition: [] } };
  const add = (id, type, value = null, flags = {}) => {
    const item = { id, type, actor, flags, system: { value: { value } }, delete: async () => items.delete(id), update: async (change) => { item.system.value.value = change["system.value.value"]; } };
    items.set(id, item);
    if (type === "condition") actor.itemTypes.condition.push(item);
    return item;
  };
  return { actor, add, token: { id: "t1", actor } };
}
const card = { id: "fear" };
const rerolled = { context: { type: "saving-throw", outcome: "success" }, origin: { uuid: "Item.fear" } };
const roll = { toJSON: () => ({ total: 25 }) };

test("a save Toolbelt rolled is passed on once, as it is", () => {
  const { token } = creature(), rollMessage = {};
  savedInToolbelt({ message: card, rollMessage, target: token });
  assert.deepEqual(calls, [["patreon-v3.processMessage", rollMessage]]);
});

test("a reroll takes back what the first save did, and is passed on", async () => {
  const { actor, add, token } = creature();
  const old = add("frightened", "condition", 1), before = add("bane", "effect");
  savedInToolbelt({ message: card, rollMessage: {}, target: token });
  old.system.value.value = 3; noteRaised(old);
  noteLanded(add("fleeing-effect", "effect"));
  noteLanded(add("fleeing", "condition", null, { pf2e: { grantedBy: { id: "fleeing-effect" } } }));
  noteLanded(add("mine", "effect", null, { "pf2e-docker": {} }));
  await rerolledInToolbelt({ message: card, keptRoll: roll, rollMessageData: rerolled, target: token });
  assert.equal(old.system.value.value, 1);
  assert.ok(actor.items.has(before.id) && actor.items.has("mine"));
  assert.ok(!actor.items.has("fleeing-effect"));
  assert.ok(actor.items.has("fleeing"), "the system takes it along with its effect");
  const [name, message] = calls.at(-1);
  assert.equal(name, "patreon-v3.processMessage");
  assert.deepEqual([message.author, message.speaker.token, message.flags.pf2e.context.outcome], ["me", "t1", "success"]);
});

test("a condition changed since stays, and so does another's creature", async () => {
  const mine = creature(), frightened = mine.add("frightened", "condition", 1);
  savedInToolbelt({ message: card, rollMessage: {}, target: mine.token });
  frightened.system.value.value = 3; noteRaised(frightened);
  frightened.system.value.value = 2;
  await rerolledInToolbelt({ message: card, keptRoll: roll, rollMessageData: rerolled, target: mine.token });
  assert.equal(frightened.system.value.value, 2);
  const other = creature(false);
  savedInToolbelt({ message: card, rollMessage: {}, target: other.token });
  noteLanded(other.add("prone", "condition"));
  await rerolledInToolbelt({ message: card, keptRoll: roll, rollMessageData: rerolled, target: other.token });
  assert.ok(other.actor.items.has("prone"));
});

test("Trip's damage is found by who rolled it, what and when", () => {
  const author = {}, hero = { name: "Valeros" };
  const check = { id: "trip", author, timestamp: 1000, rolls: [{}], flags: { pf2e: { context: { type: "skill-check" } } } };
  const damage = (over = {}) => ({ author, timestamp: 1200, speaker: { alias: "Valeros" }, rolls: [{ formula: "1d6 bludgeoning" }], flags: { pf2e: {} }, ...over });
  const find = (...after) => { messages = [check, ...after]; return damageByAutomations(check, hero, "1d6[bludgeoning]"); };
  const right = damage();
  assert.equal(find(right), right);
  assert.equal(find(damage({ speaker: { alias: "Yoon" } })), null);
  assert.equal(find(damage({ rolls: [{ formula: "2d6 fire" }] })), null);
  assert.equal(find(damage({ timestamp: 9000 })), null, "a roll of the player's own, later");
  assert.equal(find({ ...check, id: "next" }, right), null, "the next check's");
  active = false;
  assert.equal(find(right), null);
});
