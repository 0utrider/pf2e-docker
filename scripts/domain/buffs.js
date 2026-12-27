// Spells that only put an effect on someone, with no save and no attack roll: which effects a spell's text links, and who
// gets them. Pure.

const LINK = /@UUID\[(Compendium\.[\w-]+\.spell-effects\.Item\.[^\]]+)\]/g;
// What only comes of a check, which has a card of its own or none.
const BY_DEGREE = /\((?:critical )?(?:success|failure)\)\s*$/i;
const SELF = /^(?:self|you|yourself)$/i;
// Someone in particular that only the caster knows, never the caster.
const OTHERS = /other than you|^(?:your|1 of your|the triggering|1 ally)\b|companion|eidolon|thrall|minion|summoned/i;
const FRIENDLY = /willing|\ball(?:y|ies)\b/i;

/** The effects a spell's text links, each once. */
export const linkedEffects = (html) => [...new Set([...String(html ?? "").matchAll(LINK)].map(([, uuid]) => uuid))];

/** "Spell Effect: Haste" as a button says it. */
export const effectName = (name) => String(name).replace(/^(?:Spell Effect|Effect|Aura):\s*/i, "");

export const isImmunity = (name) => /\bimmunity$/i.test(name);

/** Which of a spell's effects its card offers. Shield's immunity comes only once the shield has blocked. */
export const offered = (effects, slug) => effects.filter(({ name }) => !BY_DEGREE.test(name) && !(slug === "shield" && isImmunity(name)));

/**
 * Who gets an effect: a list of the creatures' uuids. `spell`: { target, range, area } as its text has them. `aura`: the
 * effect is one its bearer carries around. `caster`; `targets`: [{ uuid, ally }]; `near`: the allies in an emanation.
 */
export function whoGets({ target = "", range = "", area = null }, { aura, caster, targets = [], near = [] }) {
  const text = target.trim();
  if (aura || SELF.test(text) || (!text && !range && !area)) return [caster];
  if (area === "emanation") return [caster, ...near.filter((uuid) => uuid !== caster)];
  // Aimed at an enemy before, and never let go of.
  const aimed = FRIENDLY.test(text) ? targets.filter(({ ally }) => ally) : targets;
  if (aimed.length) return aimed.map(({ uuid }) => uuid);
  return area || OTHERS.test(text) ? [] : [caster];
}
