// Stunned as a turn starts. It takes actions, and goes down by those it took; the system leaves that to the table. Docker
// lowers it and keeps what it took with the turn, so the actions stay lost. PF2e Workbench can lower it too: then only the
// count is kept. PF2e Combater fixes a turn's actions as it starts, before this.
import { MODULE_ID } from "../constants.js";
import { stunnedToll } from "../domain/economy.js";
import { setting } from "../settings.js";
import { moduleDoes, WORKBENCH } from "./end-turn.js";

const FLAG = "stunned";
const slugOf = (item) => item.slug ?? item.system?.slug;
const conditions = (actor, slug) => (actor.itemTypes?.condition ?? []).filter((item) => slugOf(item) === slug && item.active !== false);

/** A turn starts. Runs on the one computer where the system starts it. */
export async function noteStunned(combatant, combat) {
  const { actor } = combatant;
  if (!actor?.isOwner || !combatant.isOwner) return;
  const lowers = setting("lowerStunned") && !moduleDoes(WORKBENCH, "autoReduceStunned");
  if (!lowers && !moduleDoes(WORKBENCH, "autoReduceStunned")) return;
  const stunned = conditions(actor, "stunned");
  // Without a value it lasts for a time and takes every action; one that an effect holds in place goes with that effect.
  if (!stunned.length || stunned.some((item) => item.system?.value?.isValued === false || item.isLocked || item.inMemoryOnly)) return;
  const values = stunned.map((item) => item.value ?? item.system.value.value);
  const toll = stunnedToll(Math.max(...values), { quickened: conditions(actor, "quickened").length > 0 });
  // Kept first: lowered before that, the actions would be back for a moment.
  await combatant.setFlag(MODULE_ID, FLAG, { round: combat.round, ...toll });
  if (!lowers) return;
  for (const [at, item] of stunned.entries()) await game.pf2e.ConditionManager.updateConditionValue(item.id, actor, Math.max(0, values[at] - toll.lost));
}

/** What Stunned took from a combatant's running turn, as stunnedToll() has it, or null. */
export function stunnedNow(combatant) {
  const { combat } = combatant ?? {};
  const kept = combat?.combatant?.id === combatant?.id ? combatant?.flags?.[MODULE_ID]?.[FLAG] : null;
  return kept && kept.round === combat.round ? { lost: kept.lost, left: kept.left, most: kept.most } : null;
}
