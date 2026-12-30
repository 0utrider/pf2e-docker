// The last enemy is down: the GM's card to end the encounter, which is otherwise in the tracker's menu.
import { I18N } from "../constants.js";
import { esc } from "./dock-view.js";
import { act, icon, since, turnCard } from "./turn-card.js";

const say = (key, data) => (data ? game.i18n.format(`${I18N}.FightOver.${key}`, data) : game.i18n.localize(`${I18N}.FightOver.${key}`));

const isDown = (combatant) => Boolean(combatant.isDefeated || combatant.actor?.isDead);

/** The enemies of an encounter under way when all of them are down, hazards among them; else null. */
export function downedFoes(combat) {
  if (!combat?.started) return null;
  const all = [...combat.combatants].filter(({ actor }) => actor);
  const foes = all.filter(({ actor }) => actor.alliance === "opposition" || actor.type === "hazard");
  return foes.length && foes.every(isDown) && all.some(({ actor }) => actor.alliance === "party") ? foes : null;
}

/** For the cards above the dock (ui/incoming.js). Closed, it comes back only once more enemies have joined and fallen. */
export function fightOverEntries(shows, combat = game.combat) {
  const foes = game.user.isGM ? downedFoes(combat) : null;
  if (!foes) return [];
  const key = `over:${combat.id}:${foes.length}`;
  if (!shows(key, false)) return [];
  const { actor, token, img } = foes.at(-1);
  const card = { id: key, actor: actor.uuid, time: since(key) };
  const about = foes.length > 1 ? say("All", { n: foes.length }) : say("One", { name: token?.name ?? actor.name });
  const html = turnCard({ kind: "over", card, img: token?.texture?.src || img || actor.img, title: say("Title"), about, chip: "", mine: true, rows: [`<div class="docker-in-row">${act("endCombat", `${icon("flag-checkered")}${esc(say("End"))}`, "docker-in-go")}</div>`] });
  // Foundry asks before it ends it.
  return [{ key, card, rows: [{ actor: actor.uuid, token }], does: () => combat.endCombat(), html }];
}
