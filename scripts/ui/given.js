// The card for a player whose creature was given something (foundry/given.js). It leaves by itself.
import { I18N, MODULE_ID } from "../constants.js";
import { forgetGiven, givenNews, named } from "../foundry/given.js";
import { act, icon, turnCard } from "./turn-card.js";
import { esc } from "./dock-view.js";

const MOST = 3;
const say = (key, data) => (data ? game.i18n.format(`${I18N}.Given.${key}`, data) : game.i18n.localize(`${I18N}.Given.${key}`));

/** "Torch ×2 and Rope", or how many there are when that gets long. */
export const givenTitle = (items) => (items.length > MOST ? say("Many", { n: items.length }) : new Intl.ListFormat(game.i18n.lang).format(items.map(named)));

const about = ({ actor, from }) => say(from ? "From" : "FromGm", { name: actor.token?.name ?? actor.name, from });

/** Without the cards: a line at the top of the screen. */
export const givenLine = (entry) => `${givenTitle(entry.items)}: ${about(entry)}`;

/** For the cards above the dock (ui/incoming.js). */
export function givenEntries(shows, linger) {
  return givenNews().flatMap((entry) => {
    const { id, time, actor, items } = entry;
    const key = `given:${id}`;
    if (!shows(key, true, items.map(named).join(), linger)) return [];
    const card = { id: key, actor: actor.uuid, time };
    const look = items.length === 1 ? act("look", `${icon("eye")}${esc(say("Look"))}`) : "";
    return [{
      key, card, settled: true, rows: [{ actor: actor.uuid, token: actor.getActiveTokens?.(true, true)[0] ?? null }],
      close: () => {
        forgetGiven(id);
        Hooks.callAll(`${MODULE_ID}.cards`);
      },
      does: () => actor.items.get(items[0].id)?.sheet.render(true),
      html: turnCard({ kind: "given", card, img: items[0].img, title: givenTitle(items), about: about(entry), chip: "", mine: true, side: look, rows: [] }),
    }];
  });
}
