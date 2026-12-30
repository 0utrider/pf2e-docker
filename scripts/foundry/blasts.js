// A kineticist's Elemental Blasts, read and rolled through the system's own class. They are attacks like strikes, but
// the system keeps them apart from them.
import { actionGlyph } from "../domain/glyphs.js";
import { bonusOf } from "./actor-data.js";
import { withFlatCheck } from "./flat-check.js";
import { pay, useItemAction } from "./use.js";

const SLUG = "elemental-blast";
const loc = (key) => globalThis.game?.i18n?.localize?.(key) ?? key;

function blastOf(actor) {
  const Blast = globalThis.game?.pf2e?.ElementalBlast;
  if (!Blast || actor?.type !== "character" || !actor.itemTypes?.action?.some((item) => item.slug === SLUG)) return null;
  try {
    return new Blast(actor);
  } catch (error) {
    console.warn("pf2e-docker | Elemental Blast unavailable", error);
    return null;
  }
}

/** The sheet's choice between one and two actions, as { value, label, selected } with what setting it needs. */
function costsOf(actor) {
  const toggle = Object.values(actor.synthetics?.toggles?.[SLUG] ?? {}).find((x) => x?.suboptions?.length === 2 && x.suboptions.every((s) => ["1", "2"].includes(String(s.value))));
  return (toggle?.suboptions ?? []).map((s) => ({ value: String(s.value), selected: Boolean(s.selected), domain: toggle.domain, option: toggle.option, item: toggle.itemId ?? "" }));
}

/** What an infusion lets the player pick for the next blast (Weapon Infusion's melee and ranged traits), while its effect is on. */
function infusionsOf(actor, costs) {
  return Object.values(actor.synthetics?.toggles?.[SLUG] ?? {}).filter((x) => x?.suboptions?.length && x.option !== costs[0]?.option).map((x) => ({
    label: loc(x.label), options: x.suboptions.map((s) => ({ value: String(s.value), label: loc(s.label ?? s.value), selected: Boolean(x.checked && s.selected), domain: x.domain, option: x.option, item: x.itemId ?? "" })),
  }));
}

/** Weapon Infusion itself, to use before there is anything to pick. */
function infuserOf(actor, infusions) {
  const feat = infusions.length ? null : actor.itemTypes.feat?.find((item) => item.slug === "weapon-infusion");
  return feat ? { id: feat.id, label: feat.name } : null;
}

/** How far a blast from near reaches: the creature's own reach, and an infusion's. */
const meleeReach = (actor, infusion) => actor.getReach?.({ action: "attack", weapon: { isOfType: () => false, system: { traits: { value: infusion?.traits?.melee ?? [] } } } }) || 5;

const variantsOf = (maps) => [maps?.map0, maps?.map1, maps?.map2].filter(Boolean).map((label, index) => ({ index, label: bonusOf(label), title: label }));

/** Each gate's element. The system lists them only while the kinetic aura is up, so without it they are read from the gates. */
function gatesOf(actor) {
  const rules = [...(actor.items?.values?.() ?? [])].flatMap((item) => item.system?.rules ?? []);
  const found = rules.filter((rule) => /kineticist\.elementalBlast\.\w+$/.test(rule.path ?? "") && rule.value?.element).map((rule) => rule.value);
  return [...new Map(found.map((value) => [value.element, value])).values()].map((value) => ({ ...value, range: null, damageTypes: [], maps: null }));
}

/** The blasts of each gate, without their damage. Empty for anyone but a kineticist who has chosen an element. */
export function readBlasts(actor) {
  const blast = blastOf(actor);
  if (!blast) return [];
  const aura = Boolean(actor.rollOptions?.all?.["self:effect:kinetic-aura"]);
  const channel = actor.itemTypes.action.find((item) => item.slug === "channel-elements");
  const costs = costsOf(actor);
  const infusions = infusionsOf(actor, costs);
  const infuser = infuserOf(actor, infusions);
  const listed = [...blast.configs].filter((config) => config.ready);
  return (listed.length || aura ? listed : gatesOf(actor)).map((config) => ({
    element: config.element,
    label: loc(config.label),
    img: config.img,
    ready: aura,
    channel: channel ? { id: channel.id, label: channel.name } : null,
    cost: Number(blast.actionCost) || 1,
    glyph: actionGlyph(Number(blast.actionCost) || 1),
    costs,
    infusions,
    infuser,
    range: config.range?.label ?? "",
    reach: config.range ? { max: config.range.max, increment: config.range.increment ?? null } : null,
    types: config.damageTypes.map(({ value, label, icon, selected }) => ({ value, label, icon, selected: Boolean(selected) })),
    ways: [
      { ranged: true, label: loc("PF2E.NPCAttackRanged"), reach: config.range?.increment ?? config.range?.max ?? null, variants: variantsOf(config.maps?.ranged) },
      { ranged: false, label: loc("PF2E.NPCAttackMelee"), reach: meleeReach(actor, blast.infusion), variants: variantsOf(config.maps?.melee) },
    ],
  }));
}

/** The blasts with the damage each way of using them does. */
export async function blastList(actor) {
  const blasts = readBlasts(actor);
  if (!blasts.length) return blasts;
  const source = blastOf(actor);
  const formula = async (b, way, outcome) => {
    try {
      const text = await source.damage({ element: b.element, damageType: typeOf(b), melee: !way.ranged, outcome, getFormula: true });
      return typeof text === "string" ? text.replace(/<[^>]*>/g, "") : null;
    } catch {
      return null;
    }
  };
  for (const b of blasts) {
    for (const way of b.ways) way.formulas = { damage: await formula(b, way, "success"), critical: await formula(b, way, "criticalSuccess") };
  }
  return blasts;
}

const typeOf = (b) => (b.types.find((x) => x.selected) ?? b.types[0])?.value;

/** Attack with a blast. `melee`: "1" from near, "" from afar. */
export async function rollBlast(actor, { element, melee }, mapIncreases, event) {
  const b = readBlasts(actor).find((x) => x.element === element);
  if (!b?.ready) return;
  return pay(actor, { type: "action", value: b.cost }, { attack: true, label: b.label, kind: "elemental-blast" }, () => withFlatCheck(actor, () => blastOf(actor).attack({ element, damageType: typeOf(b), melee: Boolean(melee), mapIncreases, event })));
}

export async function blastDamage(actor, { element, melee }, critical, event) {
  const b = readBlasts(actor).find((x) => x.element === element);
  if (b) await blastOf(actor).damage({ element, damageType: typeOf(b), melee: Boolean(melee), outcome: critical ? "criticalSuccess" : "success", event });
}

export async function setBlastType(actor, element, damageType) {
  await blastOf(actor)?.setDamageType({ element, damageType });
}

/**
 * Use Weapon Infusion and put its effect on, as the Apply Effect button on its chat card does: the melee and ranged
 * infusions can be picked right away. The card then says it is applied, so it isn't put on twice.
 */
export async function infuse(actor, itemId, event) {
  const feat = actor?.items.get(itemId);
  if (!feat) return;
  const known = new Set(game.messages.map((message) => message.id));
  if ((await useItemAction(actor, itemId, event)) === null) return;
  const effect = await fromUuid(feat.system.selfEffect?.uuid ?? "");
  // Another module may have put it on already.
  if (!effect || actor.itemTypes.effect.some((item) => item.slug === effect.slug && !item.isExpired)) return;
  const card = game.messages.contents.findLast((message) => !known.has(message.id) && message.flags.pf2e?.context?.item === itemId);
  const source = effect.toObject();
  const token = actor.getActiveTokens?.(true, true)[0]?.uuid ?? null;
  source._id = null;
  source.system.context = {
    origin: { actor: actor.uuid, token, item: feat.uuid, spellcasting: null, rollOptions: feat.getOriginData().rollOptions },
    target: { actor: actor.uuid, token },
    roll: null,
  };
  source.system.traits.value = (feat.system.traits.value ?? []).filter((trait) => trait in (effect.constructor.validTraits ?? {}));
  await actor.createEmbeddedDocuments("Item", [source]);
  if (!card) return;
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
