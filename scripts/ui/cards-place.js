// Where the cards above the dock are: right above it, or where this user dragged them by the handle that shows over them.
// Kept as the dock's own spot is, by the nearest edges of the window, so they grow away from those. The grip at
// their bottom right corner makes them bigger or smaller.
import { I18N } from "../constants.js";
import { moveFor, readCardsScale, readCardsSpot, saveCardsScale, saveCardsSpot, spotOf, zoomed } from "./dock-place.js";

// Less than this is a click.
const THRESHOLD = 4;
/** Above the cards the handle needs this much; without it, it hangs below them. */
const GRIP = 16;

const view = () => ({ width: window.innerWidth, height: window.innerHeight });

/** The left and top that put a box of this size at `spot`, all of it on screen where it fits. */
export const placeAt = (spot, { width, height }, screen) => {
  const { x, y } = moveFor(spot, { left: 0, top: 0, width, height }, screen);
  return { left: x, top: y };
};

/** `onMove`: puts the cards where at() says. One for the page: the cards come and go, this stays. */
export function createCardsPlace(onMove) {
  let spot = readCardsSpot();
  let scale = readCardsScale();
  let drag = null;
  let box = null;
  const part = (name, glyph, hint) => {
    const element = document.createElement("div");
    element.className = name;
    element.innerHTML = `<i class="fa-solid fa-${glyph}" inert></i>`;
    element.dataset.tooltip = game.i18n.localize(`${I18N}.Incoming.${hint}`);
    return element;
  };
  const grip = part("docker-in-grip", "grip-lines", "MoveHint");
  const corner = part("docker-in-size", "up-right-and-down-left-from-center", "SizeHint");
  // A moved box is placed in screen pixels, which its zoom would multiply: see place() in ui/incoming.js.
  const zoom = () => { for (const property of ["zoom", "--docker-zoom"]) box?.style.setProperty(property, String(scale)); };

  const grab = (event, sizes) => {
    if (event.button !== 0 || !box) return;
    const rect = box.getBoundingClientRect();
    drag = { sizes, down: spot?.v === "top", corner: { h: "left", x: Math.round(rect.left), v: "top", y: Math.round(rect.top) }, dx: event.clientX - rect.left, dy: event.clientY - rect.top, x: event.clientX, y: event.clientY, width: rect.width, spot, scale };
    event.preventDefault();
  };
  grip.addEventListener("pointerdown", (event) => grab(event, false));
  corner.addEventListener("pointerdown", (event) => grab(event, true));
  window.addEventListener("pointermove", (event) => {
    if (!drag || !box) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < THRESHOLD) return;
    drag.moved = true;
    if (drag.sizes) {
      // Above the dock they grow to both sides. Elsewhere the opposite corner stays, so this one is under the pointer.
      const dx = event.clientX - drag.x;
      if (drag.spot) spot = drag.corner;
      scale = zoomed(drag.scale, drag.spot ? dx / 2 : dx, drag.width);
      zoom();
      onMove();
      return;
    }
    const { width, height } = box.getBoundingClientRect();
    const left = event.clientX - drag.dx;
    const top = event.clientY - drag.dy;
    // Held by what is nearest now, so cards that come or go meanwhile don't pull it from under the pointer.
    spot = spotOf({ left, top, right: left + width, bottom: top + height }, view());
    box.classList.add("docker-moving");
    onMove();
  });
  const end = (keep) => {
    if (!drag) return;
    const { moved, sizes: sized, spot: before, scale: old } = drag;
    drag = null;
    box?.classList.remove("docker-moving");
    if (!moved) return;
    if (!keep) {
      spot = before;
      scale = old;
      zoom();
    } else {
      if (sized) saveCardsScale(scale);
      if (sized && spot && box) spot = spotOf(box.getBoundingClientRect(), view());
      if (spot) saveCardsSpot(spot);
    }
    onMove();
  };
  window.addEventListener("pointerup", () => end(true));
  window.addEventListener("pointercancel", () => end(false));
  grip.addEventListener("dblclick", () => {
    saveCardsSpot(spot = null);
    onMove();
  });
  corner.addEventListener("dblclick", () => {
    saveCardsScale(scale = 1);
    zoom();
    onMove();
  });

  return {
    /** Puts the handle and the grip on the cards, after each time they are drawn. */
    attach(element) {
      box = element;
      if (!box) return;
      box.append(grip, corner);
      zoom();
    },
    /** Where the cards go, or null: above the dock. */
    at: (size) => (spot ? placeAt(spot, size, view()) : null),
    /** Whether they are kept by the top of the window, the newest first then. Not changed while they are dragged. */
    get down() { return drag ? drag.down : spot?.v === "top"; },
    /** Whether the handle has no room above cards this far from the top. */
    high: (top) => top < GRIP * scale,
  };
}
