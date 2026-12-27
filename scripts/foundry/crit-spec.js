// Critical hits by someone with the weapon's critical specialization, read from the damage they rolled: the system adds a
// line of text to it, the card does what it says. What each group does is in domain/crit-spec.js.
import { MODULE_ID } from "../constants.js";
import { specParts, weaponDice } from "../domain/crit-spec.js";
import { DAMAGE, contextOf, damageFor, rollerOf, targetOf } from "./roll-facts.js";

const TEXT = "PF2E.Item.Weapon.CriticalSpecialization.";
/** On the damage a second creature takes from an axe: its token. */
const SECOND = "skillSecond";
const NEXT_TO = 5;
const after = (options, prefix) => options.find((option) => option.startsWith(prefix))?.slice(prefix.length) ?? null;

export function readCritSpec(message) {
  const context = contextOf(message);
  const options = context?.options ?? [];
  if (context?.type !== "damage-roll" || context.outcome !== "criticalSuccess" || !options.includes("critical-specialization")) return null;
  const group = after(options, "item:group:");
  // A feat with a text of its own does something else.
  const usual = [TEXT + group, game.i18n.localize(TEXT + group)];
  if (!context.notes?.some(({ text }) => usual.includes(text))) return null;
  const { item } = message;
  const self = rollerOf(message), target = targetOf(message);
  if (!item || !self || !target) return null;
  let parts = specParts(group, { dc: self.actor.classDC?.dc?.value ?? self.actor.getStatistic?.("class")?.dc?.value ?? null, potency: item.system.runes?.potency ?? 0 });
  const sides = { target, second: null, self };
  if (group === "axe") {
    const rolled = damageFor(message.id, parts[0].key);
    const second = rolled && targetOf(rolled, rolled.flags[MODULE_ID][SECOND]);
    if (second) {
      sides.second = second;
      parts = [{ ...parts[0], on: "second", kind: "damage", formula: "" }];
    }
  }
  return parts.length ? { kind: "crit", id: message.id, message, action: null, sides, parts, outcome: context.outcome, name: item.name, img: item.img ?? self.actor.img } : null;
}

/** The attack roll this damage came from. */
const attackOf = (card) => game.messages.contents.slice(0, game.messages.contents.indexOf(card.message)).findLast((message) => {
  const context = contextOf(message);
  return context?.type === "attack-roll" && message.actor === card.message.actor && message.item === card.message.item && context.target?.token === contextOf(card.message).target?.token;
}) ?? null;

/** Whom an axe can reach as well: [{ token, name, img, ac, misses }], next to the one it hit. */
export function besides(card) {
  const { self, target } = card.sides;
  const [by, hit] = [self.token.object, target.token.object];
  if (!hit) return [];
  const reach = self.actor.getReach?.({ action: "attack", weapon: card.message.item }) ?? NEXT_TO;
  const total = attackOf(card)?.rolls[0]?.total ?? null;
  return canvas.tokens.placeables.filter((token) => token !== by && token !== hit && token.actor?.hitPoints?.max && !token.actor.isDead && token.visible && token.distanceTo(hit) <= NEXT_TO && (!by || by.distanceTo(token) <= reach))
    .map((token) => {
      const ac = token.actor.armorClass?.value ?? token.actor.attributes?.ac?.value ?? null;
      return { token: token.document, name: token.name, img: token.document.texture.src, ac, misses: total !== null && ac !== null && ac >= total };
    });
}

/** The weapon's own dice once more, for the second creature. */
export async function cleave(card, part, uuid) {
  const { message } = card;
  const [die] = message.rolls[0]?.dice ?? [];
  if (!die) return;
  const total = weaponDice(die.results.filter(({ active }) => active).map(({ result }) => result), Number(after(contextOf(message).options, "item:damage:die:number:")) || 0);
  const type = message.rolls[0].instances.find(({ persistent }) => !persistent)?.type ?? "slashing";
  const DamageRoll = CONFIG.Dice.rolls.find(({ name }) => name === "DamageRoll");
  const roll = await new DamageRoll(`${total}[${type}]`).evaluate();
  const { actor, token } = card.sides.self;
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor, ...(token.object ? { token: token.object } : {}) }), flavor: `<strong>${foundry.utils.escapeHTML(card.name)}</strong>`, flags: { [MODULE_ID]: { [DAMAGE]: `${card.id}|${part.key}`, [SECOND]: uuid } } });
}
