// Spells that only put an effect on someone: whom they were cast on is noted as they are cast, and the card gives each the
// effect the spell's text links. Which spells, and who gets what, is in domain/buffs.js.
import { MODULE_ID } from "../constants.js";
import { effectName, isImmunity, linkedEffects, offered, whoGets } from "../domain/buffs.js";
import { isCast } from "./incoming.js";
import { rollerOf, targetOf, tokenAt } from "./roll-facts.js";

/** On the message of a cast: { targets, near }, tokens' uuids. */
const FLAG = "buff";
/** What is known of each effect, once read from its pack. Null while it is on its way, or isn't there. */
const effects = new Map();

const isBuff = (spell) => spell?.type === "spell" && !spell.system.defense?.save && !spell.system.traits?.value?.includes("attack") && linkedEffects(spell.system.description?.value).length > 0;
const allied = (caster, actor) => Boolean(caster && actor) && caster.alliance === actor.alliance;

async function learn(uuid) {
  effects.set(uuid, null);
  const effect = await fromUuid(uuid);
  if (!effect) return;
  const { unit, value } = effect.system.duration ?? {};
  effects.set(uuid, { uuid, name: effect.name, img: effect.img, aura: effect.system.rules.some(({ key }) => key === "Aura"), lasts: ["rounds", "minutes", "hours", "days"].includes(unit) && value > 0 ? { unit, value } : null });
  Hooks.callAll(`${MODULE_ID}.cards`);
}

/** As a spell is cast: whom its caster targets, and who is in its emanation. */
export function noteBuff(message) {
  if (message.author?.id !== game.user.id || message.rolls?.length || !isCast(message) || !isBuff(message.item)) return;
  const { area } = message.item.system;
  const token = message.token?.object ?? message.actor?.getActiveTokens?.(true)[0];
  const near = area?.type === "emanation" && token ? canvas.tokens.placeables.filter((other) => other !== token && other.actor && !other.actor.isDead && allied(token.actor, other.actor) && token.distanceTo(other) <= area.value) : [];
  message.updateSource({ [`flags.${MODULE_ID}.${FLAG}`]: { targets: [...game.user.targets].map(({ document }) => document.uuid), near: near.map(({ document }) => document.uuid) } });
}

/** An area placed for one: whoever is in it. In an emanation, the allies. */
export async function buffArea(region) {
  const message = game.messages.get(region.flags?.[game.system.id]?.messageId);
  if (!message?.flags?.[MODULE_ID]?.[FLAG] || !message.canUserModify(game.user, "update")) return;
  const inside = region.parent.tokens.filter((token) => token.actor && !token.actor.isDead && token.testInsideRegion(region));
  const around = message.item?.system.area?.type === "emanation";
  await message.setFlag(MODULE_ID, FLAG, around ? { near: inside.filter(({ actor }) => allied(message.actor, actor)).map(({ uuid }) => uuid) } : { targets: inside.map(({ uuid }) => uuid) });
}

/** A spell cast on someone, as a card, or null. */
export function readBuff(message) {
  const noted = message.flags?.[MODULE_ID]?.[FLAG];
  const { item } = message;
  if (!noted || !isBuff(item)) return null;
  const linked = linkedEffects(item.system.description.value);
  for (const uuid of linked) if (!effects.has(uuid)) void learn(uuid);
  const found = offered(linked.map((uuid) => effects.get(uuid)).filter(Boolean), item.slug);
  const self = rollerOf(message);
  if (!found.length || !self) return null;
  const { target, range, area } = item.system;
  const sides = {}, parts = [];
  const sideFor = (uuid) => {
    const known = uuid === "self" ? null : targetOf(message, uuid);
    if (uuid !== "self" && !known) return null;
    if (!known || known.actor === self.actor) return "self";
    const key = Object.keys(sides).find((side) => sides[side].actor === known.actor) ?? `on${Object.keys(sides).length}`;
    sides[key] = known;
    return key;
  };
  const targets = (noted.targets ?? []).map((uuid) => ({ uuid, ally: allied(self.actor, tokenAt(uuid)?.actor) }));
  const several = found.filter(({ name }) => !isImmunity(name)).length > 1;
  for (const effect of found) {
    const who = whoGets({ target: target?.value, range: range?.value, area: area?.type ?? null }, { aura: effect.aura, caster: "self", targets, near: noted.near });
    const immunity = isImmunity(effect.name);
    for (const on of new Set(who.map(sideFor).filter(Boolean))) {
      parts.push({ on, kind: "effect", key: `${on}:effect:${effect.uuid.split(".").at(-1)}`, slug: effect.uuid, uuid: effect.uuid, img: effect.img, choice: null, pick: several && !immunity ? "variant" : null, buff: true, immunity, label: effectName(effect.name), lasting: effect.lasts });
    }
  }
  if (!parts.length) return null;
  const rank = message.flags[game.system.id].origin?.castRank ?? item.rank ?? null;
  return { kind: "buff", id: message.id, message, action: null, sides: { ...sides, self }, parts, outcome: null, name: item.name, img: item.img, rank, lasts: found.find(({ name }) => !isImmunity(name))?.lasts ?? null };
}

/** What the system writes on an effect dragged from a spell: the rank it was cast at, and whose it is. */
export function castAs(card) {
  const spell = card.message.item;
  const { spellcasting } = spell;
  return {
    level: card.rank,
    origin: {
      item: spell.uuid ?? null, rollOptions: card.message.flags[game.system.id].origin?.rollOptions ?? [],
      spellcasting: spellcasting ? { attribute: { type: spell.attribute, mod: spellcasting.statistic?.attributeModifier?.value ?? 0 }, tradition: spellcasting.tradition ?? null } : null,
    },
  };
}
