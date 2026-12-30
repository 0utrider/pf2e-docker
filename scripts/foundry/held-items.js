// What a character has in hand: dropped as it is knocked out, and put away once a fight is over. PF2e Workbench can do both
// by itself; each is left to it then.
import { setting } from "../settings.js";
import { moduleDoes, WORKBENCH } from "./end-turn.js";

const has = (item, trait) => Boolean(item.traits?.has?.(trait) ?? item.system?.traits?.value?.includes(trait));
const pictured = ({ id, name, img }) => ({ id, name, img });

/** What it holds. A free-hand weapon is worn on the hand, not held in it. */
export const heldBy = (actor) => [...(actor?.items ?? [])].filter((item) => item.isHeld && !has(item, "free-hand"));

/** What it would drop: [{ id, name, img }]. A shield is strapped on. */
export function dropsOf(actor) {
  if (!setting("dropHeld") || moduleDoes(WORKBENCH, "dropHeldItemsOnBecomingUnconscious")) return [];
  return heldBy(actor).filter((item) => item.type !== "shield" && !has(item, "attached-to-shield")).map(pictured);
}

/** Lets go of items; returns how they were held: [{ id, carried }]. */
export async function dropHeld(actor, items) {
  const were = [];
  for (const { id } of items) {
    const item = actor.items.get(id);
    if (!item?.isHeld) continue;
    const { carryType, handsHeld = 0, inSlot = false } = item.system.equipped;
    were.push({ id, carried: { carryType, handsHeld, inSlot } });
    await actor.changeCarryType(item, { carryType: "dropped", handsHeld: 0, inSlot: false });
  }
  return were;
}

/** Back in hand, unless somebody has picked it up or put it elsewhere. */
export async function takeBack(actor, were) {
  for (const { id, carried } of were) {
    const item = actor.items.get(id);
    if (item?.system.equipped.carryType === "dropped") await actor.changeCarryType(item, carried);
  }
}

/** Carried, no longer in hand. */
export async function putAway(actor, ids) {
  for (const id of ids) {
    const item = actor.items.get(id);
    if (item?.isHeld) await actor.changeCarryType(item, { carryType: "worn", handsHeld: 0, inSlot: false });
  }
}

export const asksToPutAway = () => setting("putAway") && !moduleDoes(WORKBENCH, "sheatheHeldItemsAfterEncounter");
