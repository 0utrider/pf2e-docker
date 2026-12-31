// Items given from the dock: what arrived is told to the one who gave it, and to the players whose creature got it. The
// system tells nobody.
import { I18N, MODULE_ID } from "../constants.js";
import { arrived, together } from "../domain/given.js";

const QUERY = `${MODULE_ID}.given`;
// The system moves an item without saying when it is done.
const WAIT = 2000;
const STEP = 100;
const KEPT = 5;
// Given one after another, things are told on one card.
const SOON = 20000;

const carried = (actor) => [...(actor.inventory?.contents ?? [])].map(({ id, name, img, quantity }) => ({ id, name, img, quantity }));

/** What `give` puts on `actor`: [{ id, name, img, n }]. Empty when nothing came, or the other player is still asked. */
async function watch(actor, give) {
  const before = carried(actor);
  await give();
  for (let waited = 0; ; waited += STEP) {
    const items = arrived(before, carried(actor));
    if (items.length || waited >= WAIT) return items;
    await new Promise((resolve) => { setTimeout(resolve, STEP); });
  }
}

/** Who it is from, for the players: a monster's name may be a secret, so that is from the GM. */
function giver(item) {
  if (item?.actor?.hasPlayerOwner) return item.actor.name;
  return game.user.isGM ? "" : game.user.character?.name ?? game.user.name;
}

const listed = (list) => new Intl.ListFormat(game.i18n.lang).format(list);
export const named = ({ name, n }) => (n > 1 ? `${name} ×${n}` : name);

/** Gives `item` to each of `actors`, `give(actor)` at a time, and says so. */
export async function giveAndTell(actors, item, give) {
  const got = [];
  for (const actor of actors) {
    const items = await watch(actor, () => give(actor));
    if (!items.length) continue;
    got.push({ actor, items });
    const users = game.users.filter((user) => user.active && !user.isSelf && !user.isGM && actor.testUserPermission(user, "OWNER"));
    // A player who is just leaving doesn't hold up the others.
    void Promise.allSettled(users.map((user) => user.query(QUERY, { actor: actor.uuid, items, from: giver(item) })));
  }
  if (got.length) ui.notifications.info(game.i18n.format(`${I18N}.Given.Gave`, { items: listed(got[0].items.map(named)), names: listed(got.map(({ actor }) => actor.token?.name ?? actor.name)) }));
}

let news = [];
/** What this player's creatures were given, the newest last: [{ id, time, actor, items, from }]. */
export const givenNews = () => news;
export const forgetGiven = (id) => { news = news.filter((entry) => entry.id !== id); };

/** `told(entry)`: shows it. */
export function registerGiven(told) {
  CONFIG.queries[QUERY] = ({ actor: uuid, items, from }) => {
    const actor = fromUuidSync(uuid);
    if (!actor?.isOwner || !items?.length) return false;
    const now = Date.now();
    const last = news.find((entry) => entry.actor.uuid === uuid && entry.from === (from ?? "") && now - entry.time < SOON);
    const entry = { id: last?.id ?? foundry.utils.randomID(), time: now, actor, items: together(last?.items ?? [], items), from: from ?? "" };
    news = [...news.filter((other) => other !== last), entry].slice(-KEPT);
    told({ ...entry, items });
    return true;
  };
}
