// Abilities that can't be used again for a while: "The dragon can't use Breath Weapon again for 1d4 rounds." The system
// has no field for it, only the text and, mostly, a roll in it labelled "Recharge …".
const AGAIN = /\b(?:can['’]t|cannot)\b [^.]*?\bagain for\b([^.]*?)\brounds?\b/i;
const LABELLED = /\[\[\/\w+ (\d+d\d+(?:\s*[+-]\s*\d+)?) #Recharge\b/i;
const FORMULA = /\d+d\d+(?:\s*[+-]\s*\d+)?|\d+/i;
// What PF2e Combater goes by (scripts/engine/npc-recharge-state.js there). It misses "cannot", and those without "again".
const COMBATER_READS = /can['’]t [^.]*?\bagain for\b([^.]*?)\brounds?\b/i;

/** How many rounds an ability is away, as a dice formula or a number; null when it can be used at will. */
export function rechargeFormula(description) {
  const text = String(description ?? "");
  const found = text.match(AGAIN)?.[1].match(FORMULA)?.[0] ?? text.match(LABELLED)?.[1] ?? null;
  return found?.replace(/\s+/g, "") ?? null;
}

/** Whether Combater keeps count of it on an NPC. */
export const combaterReads = (description) => FORMULA.test(String(description ?? "").match(COMBATER_READS)?.[1] ?? "");

/** The most rounds a formula can give. */
export function mostRounds(formula) {
  const [, dice, sides, extra] = String(formula ?? "").match(/^(\d+)d(\d+)([+-]\d+)?$/) ?? [];
  return Math.max(1, dice ? dice * sides + Number(extra ?? 0) : Number(formula) || 1);
}

/** What a count kept on an actor says in this encounter: { left, ready }, or null when it is over or from another fight. */
export function standing(kept, combat) {
  if (!kept || !combat || kept.combatId !== combat.id) return null;
  const left = Number(kept.readyRound) - (Number(combat.round) || 0);
  return left > 0 ? { left, ready: Number(kept.readyRound) } : null;
}
