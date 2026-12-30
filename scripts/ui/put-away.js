// An encounter is over: a card for each player whose character still has something in hand. It stands with the other cards
// above the dock (ui/incoming.js). The GM has none.
import { I18N, MODULE_ID } from "../constants.js";
import { asksToPutAway, heldBy, putAway } from "../foundry/held-items.js";
import { esc, stillImage } from "./dock-view.js";
import { act, icon, row, turnCard } from "./turn-card.js";

const say = (key, data) => (data ? game.i18n.format(`${I18N}.PutAway.${key}`, data) : game.i18n.localize(`${I18N}.PutAway.${key}`));
/** Past this it is no longer about that fight. */
const STANDS = 15 * 60 * 1000;
/** The characters asked, on this computer: actor uuid → { at, combat, actor, token, before }, `before` being the other encounters that were running then. */
const asked = new Map();

/** The encounters under way that a character is in. One can be left running and forgotten. */
const fightsOf = (actor) => [...(game.combats ?? [])].filter((combat) => combat.started && [...combat.combatants].some((one) => one.actor === actor)).map(({ id }) => id);

/** An encounter is over. `mine(actor)`: whether this player answers for a character. */
export function noteFightEnd(combat, mine) {
  if (game.user.isGM || !(combat.round > 0) || !asksToPutAway()) return false;
  for (const { actor, token } of combat.combatants) {
    if (actor?.type !== "character" || !mine(actor) || actor.isDead || actor.hasCondition?.("unconscious") || !heldBy(actor).length) continue;
    asked.set(actor.uuid, { at: Date.now(), combat: combat.id, actor, token, before: new Set([combat.id, ...fightsOf(actor)]) });
  }
  return asked.size > 0;
}

function cardHtml(card, { actor, token }, held) {
  const all = held.length === 1 ? say("One", { name: held[0].name }) : say(held.length === 2 ? "Both" : "All");
  const each = held.length === 1 ? "" : held.map(({ id, name, img }) => act("putAway", `<img src="${esc(stillImage(img))}" alt=""><span>${esc(name)}</span>`, "docker-in-cond docker-in-item", `data-item="${esc(id)}"`)).join("");
  return turnCard({ kind: "away", card, img: token?.texture?.src || actor.img, title: say("Title"), about: say("About", { name: token?.name ?? actor.name }), chip: "", mine: true, rows: [row(`${act("putAway", `${icon("check")}<span>${esc(all)}</span>`, "docker-in-go docker-in-item")}${each}`)] });
}

/** For the cards above the dock. It goes with the last thing in hand, or as the character joins another fight. */
export function putAwayEntries(shows, now = Date.now()) {
  return [...asked].flatMap(([uuid, one]) => {
    const held = heldBy(one.actor);
    if (!held.length || now - one.at > STANDS || fightsOf(one.actor).some((id) => !one.before.has(id))) {
      asked.delete(uuid);
      return [];
    }
    const key = `${MODULE_ID}-away:${one.combat}:${uuid}`;
    if (!shows(key, false)) return [];
    const card = { id: key, actor: uuid, time: one.at };
    const does = (_action, _event, target) => putAway(one.actor, target.dataset.item ? [target.dataset.item] : heldBy(one.actor).map(({ id }) => id));
    return [{ key, card, rows: [{ actor: uuid, token: one.token }], does, html: cardHtml(card, one, held) }];
  });
}
