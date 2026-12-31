// Several cards above the dock: one is open, the others are a line each. Which one is open, and which of a card's
// buttons its line keeps. Pure.

/** Lists of the whole party: their reminders are only part of them. */
const LISTS = new Set(["break", "exploring", "initiative", "since", "loot"]);
/** One button for everything on a card. */
const WHOLE = new Set(["all", "applyAll", "everyone"]);

const buttonsOf = (html) => [...html.matchAll(/<button\b[^>]*>/g)].map(([tag], at) => ({
  at, does: /\bdata-in="([^"]*)"/.exec(tag)?.[1] ?? "", go: /\bclass="[^"]*\bdocker-in-go\b/.test(tag), off: /\sdisabled\b/.test(tag),
}));
const only = (list) => (list.length === 1 ? list[0] : null);

/** The button a card's line keeps, by its place among the card's buttons: the one to press next, or null when there are several. */
export function mainButton(html) {
  const buttons = buttonsOf(html).filter(({ off }) => !off);
  const go = buttons.filter((one) => one.go);
  const found = go.length > 1 ? only(go.filter(({ does }) => WHOLE.has(does)))
    : go[0] ?? only(buttons.filter(({ does }) => does === "remind")) ?? only(buttons.filter(({ does }) => does.startsWith("undo")));
  return found?.at ?? null;
}

/**
 * How tall the list on a card may be, so that the cards end below `ceiling`: its own height when there is room.
 * `rest`: the height of all but the list; `floor`: where the cards end at the bottom; `least`: never less than this.
 */
export const listRoom = ({ natural, rest, ceiling, floor, least }) => Math.max(Math.min(least, natural), Math.min(natural, floor - ceiling - rest));

/** Whether a card only waits for someone else: nothing to press but a reminder. */
export function onlyWaits(html, kind) {
  // Whose turn is next is never more than a line.
  if (kind === "next") return true;
  const buttons = buttonsOf(html);
  return !LISTS.has(kind) && !buttons.some(({ go }) => go) && buttons.filter(({ does }) => does === "remind").length === 1;
}

/**
 * Which card is open. `was`: { open, picked, seen } as this returned it; `picked`: the user opened it. `cards`: [{ key,
 * waiting, settled }], the newest last. A new card that needs something opens; otherwise the open one stays, so nothing
 * moves under the pointer when it is done.
 */
export function openCard({ open = null, picked = false, seen = new Set() } = {}, cards) {
  const now = new Set(cards.map(({ key }) => key));
  const asks = cards.filter(({ waiting }) => !waiting);
  const fresh = asks.findLast(({ key, settled }) => !settled && !seen.has(key));
  if (fresh) return { open: fresh.key, picked: false, seen: now };
  const current = cards.find(({ key }) => key === open);
  if (current && (picked || !current.waiting)) return { open, picked, seen: now };
  return { open: (asks.findLast(({ settled }) => !settled) ?? asks.at(-1))?.key ?? null, picked: false, seen: now };
}
