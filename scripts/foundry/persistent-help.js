// Helping to end persistent damage: First Aid that stops the bleeding, and the two actions anyone can spend on it, where the
// GM says how well it helps. The flat check is the system's own, against the easier DC. PF2e Combater has the second one
// itself, and keeps it.
import { I18N, MODULE_ID } from "../constants.js";
import { HELPED_DC } from "../domain/skill-results.js";
import { setting } from "../settings.js";
import { contextOf, rollerOf, targetOf } from "./roll-facts.js";
import { pay } from "./use.js";

/** On the message that says someone helps: { target, type }. */
const FLAG = "helps";
const COST = 2;
// The system doesn't wait for its message to be in the chat.
const POSTED = 3000;
const GOOD = new Set(["success", "criticalSuccess"]);
const say = (key, data) => game.i18n.format(`${I18N}.Help.${key}`, data ?? {});

export const burning = (actor) => (actor?.itemTypes?.condition ?? []).filter((condition) => condition.system.persistent);
export const burnOf = (actor, type) => burning(actor).find((condition) => condition.system.persistent.damageType === type) ?? null;
export const typeName = (type) => game.i18n.localize(CONFIG.PF2E.damageTypes?.[type] ?? type);
/** "Fire 1d6". */
export const burnText = (condition) => `${typeName(condition.system.persistent.damageType)} ${condition.system.persistent.formula}`;

/** Whether Docker offers the help: Combater has its own. */
export const offersHelp = () => Boolean(setting("incomingEnabled") && setting("persistentHelp")) && !game.modules.get("pf2e-combater")?.active;

/** Spends the helper's actions and tells the table. The GM decides on the card. */
export function help(actor, token, condition) {
  const { damageType, formula } = condition.system.persistent;
  return pay(actor, { type: "action", value: COST }, { label: say("Title") }, () => ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }), flags: { [MODULE_ID]: { [FLAG]: { target: token.document?.uuid ?? token.uuid, type: damageType, formula } } },
    content: `<p>${foundry.utils.escapeHTML(say("Message", { name: token.name, what: burnText(condition) }))}</p>`,
  }));
}

/** Someone helping, as a card, or null. */
export function readHelp(message) {
  const helps = message.flags?.[MODULE_ID]?.[FLAG];
  if (!helps) return null;
  const self = rollerOf(message), target = targetOf(message, helps.target);
  if (!self || !target) return null;
  const dc = burnOf(target.actor, helps.type)?.system.persistent.dc ?? 15;
  const parts = [{ on: "target", kind: "flat", key: "target:flat", slug: helps.type, dcs: [...new Set([dc, Math.min(dc, HELPED_DC)])], ends: true }];
  return { kind: "help", id: message.id, message, action: null, sides: { target, self }, parts, outcome: null, name: say("Title"), img: game.pf2e.ConditionManager.getCondition("persistent-damage")?.img ?? self.actor.img, what: `${typeName(helps.type)} ${helps.formula}` };
}

/** The flat check a creature rolls while `roll` runs, once it is in the chat; null when none comes. */
async function flatCheck(actor, roll) {
  let hook, found;
  const posted = new Promise((resolve) => {
    hook = Hooks.on("createChatMessage", (message) => {
      if (message.actor === actor && contextOf(message)?.type === "flat-check") resolve(message);
    });
  });
  try {
    await roll();
    found = await Promise.race([posted, new Promise((resolve) => setTimeout(resolve, POSTED, null))]);
  } finally {
    Hooks.off("createChatMessage", hook);
  }
  return found;
}

/** Rolls to end it, or `way` "end": it just ends. What came of it, for the actor's record; null when there is nothing to end. */
export async function endBurn(actor, type, way) {
  const condition = burnOf(actor, type);
  if (!condition) return null;
  const source = condition.toObject();
  if (way === "end") {
    await actor.deleteEmbeddedDocuments("Item", [condition.id]);
    return { ended: true, burn: source };
  }
  const rolled = await flatCheck(actor, () => condition.clone({ "system.persistent.dc": Number(way) }, { keepId: true }).rollRecovery());
  // Rolled where this user can't read it: what became of the damage still says how it went.
  if (!rolled) return burnOf(actor, type) ? null : { ended: true, burn: source };
  const { outcome } = contextOf(rolled);
  return { total: rolled.rolls[0].total, outcome, ended: GOOD.has(outcome), ...(GOOD.has(outcome) ? { burn: source } : {}) };
}
