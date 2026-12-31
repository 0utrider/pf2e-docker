// PF2e Automations applies what a roll does as the roll's card comes into the chat. PF2e Toolbelt's Target Helper keeps
// the saves it rolls on the spell's own card, so there is no card of theirs for it to see: they are passed on to it here.
import { MODULE_ID } from "../constants.js";

const AUTOMATIONS = "patreon-v3";
const PROCESS = `${AUTOMATIONS}.processMessage`;
// How long after a roll what lands on its creature is taken to come from it.
const SOON = 3000;

export const hasAutomations = () => Boolean(game.modules.get(AUTOMATIONS)?.active);

/** What each save passed on did to its creature, for a reroll: { actor, until, items, values, raised }, by card and token. */
const passed = new Map();
const keyOf = (message, token) => `${message?.id}|${token?.id}`;
const valueOf = (item) => item.system?.value?.value ?? null;
const recent = (actor) => [...passed.values()].filter((record) => record.actor === actor && Date.now() <= record.until);

function passOn(card, token, message) {
  const { actor } = token;
  if (!actor) return;
  passed.set(keyOf(card, token), {
    actor, until: Date.now() + SOON, items: new Set(), raised: new Map(),
    values: new Map((actor.itemTypes?.condition ?? []).map((condition) => [condition.id, valueOf(condition)])),
  });
  Hooks.callAll(PROCESS, message);
}

/** Notes an effect or condition that landed on a creature right after its save. What another one brought goes with that one. */
export function noteLanded(item) {
  if (!["effect", "condition"].includes(item.type) || item.flags?.[MODULE_ID] || item.flags?.[game.system.id]?.grantedBy) return;
  for (const record of recent(item.actor)) record.items.add(item.id);
}

/** Notes a condition the save made worse. */
export function noteRaised(item) {
  if (item.type !== "condition") return;
  for (const record of recent(item.actor)) {
    const from = record.values.get(item.id) ?? null;
    if (from !== null && valueOf(item) > from) record.raised.set(item.id, { from, to: valueOf(item) });
  }
}

/** Takes back what a save did, where this user may. */
async function takeBack(card, token) {
  const record = passed.get(keyOf(card, token));
  passed.delete(keyOf(card, token));
  if (!record?.actor.isOwner) return;
  const { items } = record.actor;
  for (const id of record.items) await items.get(id)?.delete();
  for (const [id, { from, to }] of record.raised) {
    const condition = items.get(id);
    // Changed since: that is someone else's doing.
    if (condition && valueOf(condition) === to) await condition.update({ "system.value.value": from });
  }
}

export const savedInToolbelt = ({ message, rollMessage, target }) => passOn(message, target, rollMessage);

/** Toolbelt tells of a reroll without a message: this makes the one the system would have posted. */
export async function rerolledInToolbelt({ message, keptRoll, rollMessageData, target }) {
  await takeBack(message, target);
  const { context, origin } = rollMessageData;
  const Message = CONFIG.ChatMessage.documentClass;
  passOn(message, target, new Message({
    author: game.user.id,
    speaker: Message.getSpeaker({ actor: target.actor, token: target }),
    rolls: [JSON.stringify(keptRoll.toJSON())],
    flags: { [game.system.id]: { context, origin } },
  }));
}

const bare = (formula) => String(formula).replace(/[()[\]\s]/g, "");

/**
 * The damage PF2e Automations rolled by itself for a skill action: its message has no more to know it by than the roller's
 * name and the formula, right after the check and before the next one.
 */
export function damageByAutomations(check, actor, formula) {
  if (!hasAutomations() || !formula) return null;
  const { contents } = game.messages;
  for (const message of contents.slice(contents.indexOf(check) + 1)) {
    if (message.timestamp - check.timestamp > SOON) return null;
    const context = message.flags?.[game.system.id]?.context;
    if (context && message.author === check.author) return null;
    if (!context && message.author === check.author && message.rolls?.length === 1 && message.speaker?.alias === actor.name
      && !message.flags?.[MODULE_ID] && bare(message.rolls[0].formula) === bare(formula)) return message;
  }
  return null;
}

export function registerAutomations() {
  if (!hasAutomations() || !game.modules.get("pf2e-toolbelt")?.active) return;
  Hooks.on("pf2e-toolbelt.rollSave", savedInToolbelt);
  Hooks.on("pf2e-toolbelt.rerollSave", (data) => void rerolledInToolbelt(data));
  Hooks.on("createItem", noteLanded);
  Hooks.on("updateItem", noteRaised);
}
