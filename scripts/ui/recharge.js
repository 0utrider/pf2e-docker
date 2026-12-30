// Abilities that recharge (foundry/recharge.js): the GM's menu to change the count, and the card as one comes back.
import { I18N } from "../constants.js";
import { backNow, longestRecharge, rechargeOf, setRecharge } from "../foundry/recharge.js";
import { since, turnCard } from "./turn-card.js";

const say = (key, data) => (data ? game.i18n.format(`${I18N}.Recharge.${key}`, data) : game.i18n.localize(`${I18N}.Recharge.${key}`));
const rounds = (n) => say(n === 1 ? "Round" : "Rounds", { n });
const MOST = 6;

/** The menu's part for an ability on its way back: { note, items, pick }, or null when there is nothing to change. `pick` returns false for a value that isn't its own. */
export function rechargeMenu(actor, itemId) {
  const item = actor?.items?.get(itemId);
  const now = game.user.isGM ? rechargeOf(actor, item) : null;
  if (!now) return null;
  const counts = new Set([...Array(Math.min(longestRecharge(item), MOST)).keys()].map((at) => at + 1).concat(now.left));
  return {
    note: say(now.left === 1 ? "NextRound" : "Back", { n: now.left, round: now.ready }),
    items: [
      { value: "recharge|0", label: say("Ready"), icon: "fa-solid fa-bolt" },
      ...[...counts].sort((a, b) => a - b).map((n) => ({ value: `recharge|${n}`, label: rounds(n), icon: `fa-solid fa-${n === now.left ? "check" : "hourglass-half"}` })),
    ],
    pick: (value) => {
      const [kind, n] = value.split("|");
      return kind === "recharge" && setRecharge(actor, item, Number(n));
    },
  };
}

/** For the cards above the dock (ui/incoming.js): a creature's turn starts, and something is ready again. It leaves by itself. */
export function rechargeEntries(shows, mine) {
  const back = backNow(mine);
  if (!back) return [];
  const { actor, token, items } = back;
  const key = `recharge:${game.combat.id}:${game.combat.round}:${items.map(({ id }) => id).join()}:${token?.id ?? actor.id}`;
  if (!shows(key, true)) return [];
  const card = { id: key, actor: actor.uuid, time: since(key) };
  const names = new Intl.ListFormat(game.i18n.lang).format(items.map(({ name }) => name));
  return [{ key, card, rows: [{ actor: actor.uuid, token }], html: turnCard({ kind: "recharge", card, img: token?.texture?.src || actor.img, title: say(items.length > 1 ? "AreBack" : "IsBack", { name: names }), about: token?.name ?? actor.name, chip: "", mine: true, rows: [] }) }];
}
