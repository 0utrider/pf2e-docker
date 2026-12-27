// What the readers of cards from the chat share: a roll's context, whose it is, and the rolls that belong to a card.
import { MODULE_ID } from "../constants.js";

/** On a damage roll made from a card: "card id|part". */
export const DAMAGE = "skillDamage";

export const contextOf = (message) => message?.flags?.[game.system.id]?.context;
export const tokenAt = (uuid) => (typeof uuid === "string" ? fromUuidSync(uuid, { strict: false }) : null);

/** Whoever rolled or cast: { actor, token }, with a stand-in where it has no token here. */
export function rollerOf(message) {
  const { actor } = message;
  return actor && { actor, token: message.token ?? tokenAt(contextOf(message)?.origin?.token) ?? { name: actor.name, texture: { src: actor.img } } };
}

/** The creature a roll was aimed at: { actor, token }, or null. */
export function targetOf(message, uuid = contextOf(message)?.target?.token) {
  const token = tokenAt(uuid);
  return token?.actor ? { actor: token.actor, token } : null;
}

/** The damage rolled for a part of a card, or null. */
export const damageFor = (id, key) => game.messages.contents.findLast((message) => message.flags?.[MODULE_ID]?.[DAMAGE] === `${id}|${key}`) ?? null;
