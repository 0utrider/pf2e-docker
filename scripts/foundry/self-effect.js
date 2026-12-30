// The effect an action or feat puts on its user, put on as the Apply Effect button on its chat card does.

/** Chat cards there are now, to tell the one a use posts. */
export const cardsNow = () => new Set(game.messages.map((message) => message.id));

/** The card a use of `item` posted since `known`, or null. */
export const cardSince = (known, item) => game.messages.contents.findLast((message) => {
  const flags = message.flags?.[game.system.id];
  return !known.has(message.id) && (flags?.context?.item === item.id || flags?.origin?.uuid === item.uuid);
}) ?? null;

/** Puts the effect on. The card then says it is applied, so it isn't put on twice. Returns the new effect, or null when it is there already. */
export async function putOnSelf(actor, item, uuid, card) {
  const effect = await fromUuid(uuid ?? "");
  // Another module may have put it on already.
  if (!effect || actor.itemTypes.effect.some((one) => one.slug === effect.slug && !one.isExpired)) return null;
  const source = effect.toObject();
  const token = actor.getActiveTokens?.(true, true)[0]?.uuid ?? null;
  source._id = null;
  source.system.context = {
    origin: { actor: actor.uuid, token, item: item.uuid, spellcasting: null, rollOptions: item.getOriginData().rollOptions },
    target: { actor: actor.uuid, token },
    roll: null,
  };
  source.system.traits.value = (item.system.traits.value ?? []).filter((trait) => trait in (effect.constructor.validTraits ?? {}));
  const made = await actor.createEmbeddedDocuments("Item", [source]);
  if (card) await tellCard(card, effect);
  return made?.[0] ?? null;
}

async function tellCard(card, effect) {
  const content = document.createElement("div");
  content.innerHTML = card.content;
  const button = content.querySelector(".message-buttons button[data-action=applyEffect]");
  if (!button) return;
  const applied = document.createElement("span");
  applied.className = "effect-applied";
  applied.innerHTML = game.i18n.format("PF2E.Item.Ability.SelfAppliedEffect.Applied", { effect: effect.toAnchor({ attrs: { draggable: "true" } }).outerHTML });
  button.replaceWith(applied);
  await card.update({ content: content.innerHTML });
}
