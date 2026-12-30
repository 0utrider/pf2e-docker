// Fast healing and regeneration, with the system: as a turn starts it rolls them into the chat, for someone to apply.
// They get the same card as any other healing (ui/dealt.js). PF2e Workbench can apply them by itself; no card then.
import { MODULE_ID } from "../constants.js";
import { WORKBENCH, moduleDoes } from "./end-turn.js";

const KINDS = ["fast-healing", "regeneration"];
const wordsOf = (kind, key) => game.i18n.localize(`PF2E.Encounter.Broadcast.FastHealing.${kind}.${key}`);
const full = ({ hitPoints }) => !hitPoints?.max || hitPoints.value >= hitPoints.max;
const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#x27;": "'" };

/** "fast-healing", "regeneration" or null. The system marks these messages only by their words, in their author's language. */
function kindOf(message) {
  const kept = message.flags?.[MODULE_ID]?.heals?.kind;
  if (kept) return kept;
  if (message.flags?.[game.system.id]?.context || !message.rolls?.[0]?.kinds?.has("healing")) return null;
  return KINDS.find((kind) => message.flavor?.includes(wordsOf(kind, "ReceivedMessage"))) ?? null;
}

/** Keeps on such a message which it is, for those who play in another language, and whether there was anything to heal. */
export function keepHealing(message) {
  if (message.author?.id !== game.user.id) return;
  const kind = kindOf(message);
  if (kind && message.actor) message.updateSource({ [`flags.${MODULE_ID}.heals`]: { kind, full: full(message.actor) } });
}

// The same for messages from someone without this module: as it was when first seen here.
const wasFull = new Map();
function nothingToHeal(message, actor) {
  const kept = message.flags?.[MODULE_ID]?.heals;
  if (kept) return kept.full;
  if (!wasFull.has(message.id)) wasFull.set(message.id, full(actor));
  return wasFull.get(message.id);
}

/** What the system says of it to the creature's owner, such as "Deactivated by acid", unless that is only its name again. */
function noteOf(message, name) {
  const text = /data-visibility="owner">([^<]*)</.exec(message.flavor ?? "")?.[1].replace(/&(?:amp|lt|gt|quot|#39|#x27);/g, (entity) => ENTITIES[entity]).trim() ?? "";
  return text.toLowerCase().startsWith(name.toLowerCase()) ? "" : text;
}

/** Such a message as dealtOf() takes it: a fact with `dealt`, or without when it leaves nothing to do. Null for any other message. */
export function healingFact(message) {
  const kind = kindOf(message);
  if (!kind) return null;
  const { actor } = message;
  const fact = { kind: "healing", id: message.id, message, item: null, actor: actor?.uuid ?? null, time: message.timestamp, dealt: null };
  const token = message.token ?? actor?.getActiveTokens?.(true, true)[0];
  if (!token?.actor || nothingToHeal(message, actor) || moduleDoes(WORKBENCH, "applyPersistentHealing")) return fact;
  const name = wordsOf(kind, "Name");
  const rows = [{ actor: token.actor.uuid, token, rolls: [0], applied: false }];
  return { ...fact, dealt: { message, time: message.timestamp, heals: true, own: true, note: noteOf(message, name), damage: { message }, total: message.rolls[0].total, name, img: null, caster: actor, casterToken: token, rows } };
}
