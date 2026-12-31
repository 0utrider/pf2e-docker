// An effect, condition or thing to carry dropped on the dock goes to whoever the dock shows, as if dropped on their token. On a slot it
// becomes a shortcut instead (hotbar.js); the macros and journals tabs take their own things first.
import { I18N } from "../constants.js";
import { crowdTokens } from "../foundry/crowd.js";
import { giveAndTell } from "../foundry/given.js";

const APPLIES = ["effect", "condition", "affliction"];

/** Something to carry: a kit too, which comes apart into its items. */
const isGear = (item) => Boolean(item && (item.type === "kit" || item.isOfType?.("physical")));

/** What a drop means here: "apply"; "give" for gear; "refuse" for any other item, as it would change what a creature can do; null for anything else. */
export function dropKind(data, itemType, gear = false) {
  if (data?.type === "PersistentDamage") return "apply";
  if (data?.type !== "Item") return null;
  if (gear) return "give";
  return APPLIES.includes(itemType) ? "apply" : "refuse";
}

/** The system's own way for a drop on a token: it knows levels, values, origins, and Alt for an unidentified effect. */
async function applyTo(actor, text, { altKey, shiftKey }) {
  const dataTransfer = new DataTransfer();
  dataTransfer.setData("text/plain", text);
  const { sheet } = actor;
  const event = new DragEvent("drop", { altKey, shiftKey, dataTransfer });
  await (typeof sheet.handleDrop === "function" ? sheet.handleDrop(JSON.parse(text), event) : sheet._onDrop(event));
}

/** Whoever a drop there is for: the party member under it on the empty dock, all selected creatures, or the dock's one. */
function receivers(dock, target) {
  const member = target.closest?.('[data-action="pickMember"]');
  if (member) return [game.actors.get(member.dataset.actor)].filter(Boolean);
  if (!dock.actor) return [];
  return dock.showsCrowd ? crowdTokens().map((token) => token.actor) : [dock.actor];
}

/** Attached after the slots and tabs: what they take is already spoken for. */
export function attachApplyDrop(dock) {
  const root = dock.element;
  let own = false;
  const lit = (on) => root.classList.toggle("docker-applying", on);
  root.addEventListener("dragstart", () => { own = true; });
  for (const name of ["dragend", "drop"]) {
    document.addEventListener(name, () => { own = false; lit(false); }, { capture: true, signal: dock.lifetime?.signal });
  }
  root.addEventListener("dragover", (event) => {
    const takes = !own && !event.defaultPrevented && event.dataTransfer?.types.includes("text/plain") && receivers(dock, event.target).length > 0;
    lit(takes);
    if (takes) event.preventDefault();
  });
  root.addEventListener("dragleave", (event) => { if (!root.contains(event.relatedTarget)) lit(false); });
  root.addEventListener("drop", async (event) => {
    if (event.defaultPrevented) return;
    const text = event.dataTransfer.getData("text/plain");
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      // not something from Foundry
    }
    if (data?.type !== "Item" && data?.type !== "PersistentDamage") return;
    event.preventDefault();
    const { altKey, shiftKey } = event;
    const actors = receivers(dock, event.target);
    const item = data.type === "Item" ? await Item.implementation.fromDropData(data) : null;
    const kind = dropKind(data, item?.type, isGear(item));
    if (kind === "refuse") return void ui.notifications.warn(game.i18n.localize(`${I18N}.Warn.OnlyEffects`));
    // Someone's own item goes to one creature. The system asks how many, and between players whether to trade.
    const moves = kind === "give" && Boolean(item.actor);
    if (moves && actors.length > 1) return void ui.notifications.warn(game.i18n.localize(`${I18N}.Warn.GiveOne`));
    const able = actors.filter((actor) => moves || actor.canUserModify(game.user, "update"));
    if (able.length < actors.length) ui.notifications.warn(game.i18n.localize("PF2E.ErrorMessage.NoUpdatePermission"));
    // Its own effect or item, dragged from its sheet, is already on it.
    const takers = able.filter((actor) => item?.actor?.uuid !== actor.uuid);
    const put = (actor) => applyTo(actor, text, { altKey, shiftKey });
    if (kind === "give") return void (await giveAndTell(takers, item, put));
    for (const actor of takers) await put(actor);
  });
}
