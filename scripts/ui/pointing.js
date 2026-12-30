// Who a card above the dock is about, on the map: pointing at a card outlines everyone on it, pointing at one of its rows
// marks that creature, and a click on its name goes there. Only for tokens this user sees anyway.
import { setting } from "../settings.js";
import { esc } from "./dock-view.js";
import { panTo } from "./overlay.js";

const ALL = 0x8fb4ff;
const ONE = 0xffd876;
const ON_TOP = 950;
const GAP = 4;

/** A name on a card that goes to its creature. */
export const nameLink = (name) => `<u class="docker-in-at">${esc(name)}<i class="fa-solid fa-location-crosshairs" inert></i></u>`;
/** On a card's row: whose it is. */
export const whose = (uuid) => `data-who="${esc(uuid)}"`;

/** The creatures an entry is about: [{ actor, token }]. `also`: those that have no row of their own. */
const creaturesOf = (entry) => [...(entry?.rows ?? []), ...(entry?.also ?? [])].filter(({ token }) => token);

/** What to draw for an entry with the pointer on creature `uuid`, or on none: [{ token, one }]. */
export function marksFor(entry, uuid = null) {
  const seen = new Set();
  return creaturesOf(entry).flatMap(({ actor, token }) => {
    const { object } = token;
    if (!object?.visible || seen.has(object)) return [];
    seen.add(object);
    return [{ token: object, one: Boolean(uuid) && actor === uuid }];
  });
}

let drawn = null;
function clear() {
  if (drawn && !drawn.destroyed) drawn.destroy();
  drawn = null;
}

function draw(marks) {
  clear();
  if (!marks.length || !globalThis.canvas?.ready) return;
  drawn = new PIXI.Graphics();
  drawn.eventMode = "none";
  drawn.zIndex = ON_TOP;
  // As thick on screen however far the map is zoomed.
  const px = 1 / canvas.stage.scale.x;
  for (const { token, one } of marks) {
    const { x, y, width, height } = token.bounds;
    for (const [thick, alpha] of [[one ? 14 : 9, 0.25], [one ? 5 : 3, 1]]) {
      drawn.lineStyle({ width: thick * px, color: one ? ONE : ALL, alpha });
      drawn.drawRoundedRect(x - GAP * px, y - GAP * px, width + 2 * GAP * px, height + 2 * GAP * px, 10 * px);
    }
  }
  canvas.interface.addChild(drawn);
}

/** Wires the box of the cards. `entryOf(article)`: the entry it shows. Returns { redrawn, gone }. */
export function attachPointing(box, entryOf) {
  let under = null;
  const show = () => {
    const article = setting("cardOutlines") ? under?.closest?.("[data-card]") : null;
    if (!article || !box.contains(article)) return clear();
    const row = under.closest("[data-who], [data-row]");
    draw(marksFor(entryOf(article), row?.dataset.who ?? row?.dataset.row ?? null));
  };
  box.addEventListener("pointerover", (event) => {
    under = event.target;
    show();
  });
  box.addEventListener("pointerleave", () => {
    under = null;
    clear();
  });
  return {
    /** The cards were drawn anew: what the pointer is on now. */
    redrawn() {
      if (under) under = [...box.querySelectorAll(":hover")].at(-1) ?? null;
      show();
    },
    gone: clear,
  };
}

/** A click on a name goes to its creature. True when it was one. */
export function goToName(target, entry) {
  const row = setting("cardOutlines") && target.closest(".docker-in-at") ? target.closest("[data-who]") : null;
  const mark = row && marksFor(entry, row.dataset.who).find(({ one }) => one);
  if (mark) void panTo(mark.token);
  return Boolean(mark);
}
