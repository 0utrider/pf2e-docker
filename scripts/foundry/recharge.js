// Counts the rounds until an ability such as a Breath Weapon can be used again. PF2e Combater counts them for NPCs and
// keeps them on the actor, so Docker shows and changes that count. PF2e Workbench puts an effect on the creature. What
// neither has, Docker counts itself, in the same form as Combater.
import { I18N, MODULE_ID } from "../constants.js";
import { combaterReads, mostRounds, rechargeFormula, standing } from "../domain/recharge.js";
import { setting } from "../settings.js";
import { combaterRuns } from "./combater.js";
import { moduleDoes, WORKBENCH } from "./end-turn.js";

const COMBATER = "pf2e-combater";
const [OWN_KEY, COMBATER_KEY] = ["recharge", "npcRecharge"];
const WORKBENCH_EFFECT = "xdy-breath-weapon-reminder-";
const ROUND = 6;
const say = (key, data) => game.i18n.format(`${I18N}.Recharge.${key}`, data);
const textOf = (item) => item?.system?.description?.value;
const workbenchCounts = () => moduleDoes(WORKBENCH, "reminderBreathWeapon");

/** Where counts are kept on an actor, the one that goes first in front. */
const stores = () => [...(combaterRuns() ? [[COMBATER, COMBATER_KEY]] : []), [MODULE_ID, OWN_KEY]];
const keptIn = (actor, [scope, key]) => actor?.flags?.[scope]?.[key] ?? {};

/** Workbench names its effect after the ability, in the language of whoever used it. */
function workbenchEffect(actor, item) {
  if (!workbenchCounts()) return null;
  return (actor.itemTypes?.effect ?? []).find((effect) => (effect.slug ?? effect.system?.slug ?? "").startsWith(WORKBENCH_EFFECT) && effect.name.includes(item.name) && !effect.isExpired) ?? null;
}

const leftOf = (effect) => Math.max(1, Math.ceil((effect.remainingDuration?.remaining ?? 0) / ROUND));

/** While an ability is away: { left, ready } in rounds, or null when it can be used. */
export function rechargeOf(actor, item, combat = game.combat) {
  if (!item || !combat || !setting("recharges")) return null;
  for (const store of stores()) {
    const now = standing(keptIn(actor, store)[item.id], combat);
    if (now) return now;
  }
  const effect = workbenchEffect(actor, item);
  const left = effect && leftOf(effect);
  return left ? { left, ready: combat.round + left } : null;
}

/** The most rounds this ability can be away. */
export const longestRecharge = (item) => mostRounds(rechargeFormula(textOf(item)));

/** The GM changes the rounds left, wherever they are counted; 0 makes it ready. */
export async function setRecharge(actor, item, rounds, combat = game.combat) {
  for (const store of stores()) {
    const [scope, key] = store;
    const kept = keptIn(actor, store)[item.id];
    if (!standing(kept, combat)) continue;
    if (rounds > 0) await actor.setFlag(scope, `${key}.${item.id}`, { ...kept, rounds, readyRound: combat.round + rounds });
    else await actor.unsetFlag(scope, `${key}.${item.id}`);
    return;
  }
  const effect = workbenchEffect(actor, item);
  if (!effect) return;
  if (rounds > 0) await effect.update({ "system.duration.value": effect.system.duration.value + rounds - leftOf(effect) });
  else await effect.delete();
}

/** What comes back this round for the creature whose turn it is: { actor, token, items }, or null. */
export function backNow(mine, combat = game.combat) {
  const { combatant } = combat ?? {};
  const actor = combatant?.actor;
  if (!combat?.started || !actor || !setting("recharges") || !mine(actor)) return null;
  const ids = new Set(stores().flatMap((store) => Object.entries(keptIn(actor, store)).filter(([, kept]) => kept?.combatId === combat.id && kept.readyRound === combat.round).map(([id]) => id)));
  const items = [...ids].map((id) => actor.items.get(id)).filter((item) => item && !rechargeOf(actor, item, combat));
  return items.length ? { actor, token: combatant.token, items } : null;
}

/** An ability's own card in the chat, not a roll from it nor the damage it did: it was used. */
function usedAbility(message) {
  const context = message.flags?.[game.system.id]?.context?.type;
  if (message.isRoll || (context && context !== "self-effect")) return null;
  const { item } = message;
  const { actor } = item ?? {};
  return actor && ["action", "feat"].includes(item.type) && (!message.actor || message.actor.uuid === actor.uuid) ? { actor, item } : null;
}

/** Counts an ability this user used, from the dock, the sheet or a macro. */
export async function noteUse(message, userId, combat = game.combat) {
  if (userId !== game.user.id || !combat || !setting("recharges")) return;
  const { actor, item } = usedAbility(message) ?? {};
  const formula = rechargeFormula(textOf(item));
  if (!formula || !actor.isOwner || workbenchCounts()) return;
  if (combaterRuns() && actor.type === "npc" && combaterReads(textOf(item))) return;
  const { total } = await new Roll(formula).evaluate();
  const rounds = Math.max(1, total || 1);
  const readyRound = (combat.round || 0) + rounds;
  const note = await ChatMessage.create({
    content: say(rounds === 1 ? "NoteOne" : "Note", { name: item.name, n: rounds, round: readyRound }),
    whisper: ChatMessage.getWhisperRecipients("GM").map(({ id }) => id),
    speaker: ChatMessage.getSpeaker({ actor }),
  });
  await actor.setFlag(MODULE_ID, `${OWN_KEY}.${item.id}`, { combatId: combat.id, readyRound, rounds, messageId: message.id, noteId: note?.id ?? null });
}

/** Its card was deleted from the chat: it wasn't used after all. */
export async function forgetUse(message, userId) {
  if (userId !== game.user.id) return;
  const actor = message.item?.actor ?? message.actor;
  if (!actor?.isOwner) return;
  for (const [id, kept] of Object.entries(keptIn(actor, [MODULE_ID, OWN_KEY]))) {
    if (kept?.messageId !== message.id) continue;
    await actor.unsetFlag(MODULE_ID, `${OWN_KEY}.${id}`);
    const note = game.messages.get(kept.noteId);
    if (note?.isOwner) await note.delete();
  }
}

export function registerRecharge() {
  const failed = (error) => console.warn(`${MODULE_ID} | Counting a recharge failed`, error);
  Hooks.on("createChatMessage", (message, _options, userId) => void noteUse(message, userId).catch(failed));
  Hooks.on("deleteChatMessage", (message, _options, userId) => void forgetUse(message, userId).catch(failed));
}
