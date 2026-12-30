// The cards above the dock can be dragged elsewhere, each user for themself.
import test from "node:test";
import assert from "node:assert/strict";
import { createCardsPlace, placeAt } from "../scripts/ui/cards-place.js";

const screen = { width: 1600, height: 900 };

test("cards at the top grow down, those at the bottom up, and all stay on screen", () => {
  const high = { h: "left", x: 100, v: "top", y: 60 }, low = { h: "right", x: 50, v: "bottom", y: 40 };
  assert.deepEqual(placeAt(high, { width: 400, height: 100 }, screen), { left: 100, top: 60 });
  assert.deepEqual(placeAt(high, { width: 400, height: 300 }, screen), { left: 100, top: 60 });
  assert.deepEqual(placeAt(low, { width: 400, height: 100 }, screen), { left: 1150, top: 760 });
  assert.deepEqual(placeAt(low, { width: 400, height: 300 }, screen), { left: 1150, top: 560 });
  assert.deepEqual(placeAt({ ...high, x: 1500 }, { width: 400, height: 100 }, screen), { left: 1200, top: 60 });
  assert.deepEqual(placeAt(high, { width: 400, height: 1000 }, screen), { left: 100, top: 0 }, "taller than the screen");
});

test("a drag is kept, a click isn't, and a double-click puts them back", () => {
  const old = { window: globalThis.window, document: globalThis.document, localStorage: globalThis.localStorage, game: globalThis.game };
  const stored = {}, heard = {};
  const on = (type, fn) => { (heard[type] ??= []).push(fn); };
  const parts = [];
  // What is heard on the page, or on a part of the cards: 0 the handle, 1 the grip.
  const fire = (type, x = 0, y = 0, at = 0) => ((parts[at]?.heard[type]) ?? heard[type] ?? []).forEach((fn) => fn({ button: 0, clientX: x, clientY: y, preventDefault() {} }));
  globalThis.window = { innerWidth: screen.width, innerHeight: screen.height, addEventListener: on };
  globalThis.document = { createElement: () => { const part = { dataset: {}, heard: {}, addEventListener: (type, fn) => { (part.heard[type] ??= []).push(fn); } }; parts.push(part); return part; } };
  globalThis.localStorage = { getItem: (k) => stored[k] ?? null, setItem: (k, v) => { stored[k] = v; }, removeItem: (k) => { delete stored[k]; } };
  globalThis.game = { i18n: { localize: (key) => key } };
  try {
    const KEY = "pf2e-docker.cardsSpot", size = { width: 400, height: 100 };
    const style = {}, at = { left: 600, top: 500 };
    const box = { append() {}, style: { setProperty: (k, v) => { style[k] = v; } }, classList: { add() {}, remove() {} }, getBoundingClientRect: () => ({ ...at, right: at.left + size.width, bottom: at.top + size.height, ...size }) };
    const place = createCardsPlace(() => {});
    place.attach(box);
    assert.equal(place.at(size), null, "above the dock until moved");
    assert.equal(place.down, false);
    fire("pointerdown", 700, 495);
    fire("pointermove", 702, 496);
    fire("pointerup");
    assert.equal(stored[KEY], undefined);
    fire("pointerdown", 700, 495);
    fire("pointermove", 200, 75);
    assert.deepEqual(place.at(size), { left: 100, top: 80 });
    assert.equal(stored[KEY], undefined, "not before it is let go");
    assert.equal(place.down, false, "nor are they turned around under the pointer");
    fire("pointerup");
    assert.equal(place.down, true, "at the top: the newest first");
    assert.deepEqual(JSON.parse(stored[KEY]), { h: "left", x: 100, v: "top", y: 80 });
    assert.deepEqual(createCardsPlace(() => {}).at(size), { left: 100, top: 80 }, "after a reload");
    fire("dblclick");
    assert.equal(place.down, false);
    assert.equal(stored[KEY], undefined);
    assert.equal(place.at(size), null);
    // The corner grip: above the dock, half of a change goes to each side.
    const SIZE = "pf2e-docker.cardsScale";
    fire("pointerdown", 1000, 600, 1);
    fire("pointermove", 1040, 620);
    fire("pointerup");
    assert.equal(stored[SIZE], "1.2");
    assert.equal(style.zoom, "1.2");
    assert.equal(stored[KEY], undefined, "resizing doesn't move them");
    fire("pointerdown", 1000, 600, 1);
    fire("pointermove", 1500, 600);
    assert.equal(style.zoom, "1.4", "no bigger than the dock gets");
    fire("pointercancel");
    assert.equal(style.zoom, "1.2", "called off");
    fire("dblclick", 0, 0, 1);
    assert.equal(style.zoom, "1");
    assert.equal(stored[SIZE], undefined);
    // Moved: all of it goes to the corner that is dragged, also for cards kept by the right edge.
    stored[KEY] = JSON.stringify({ h: "right", x: 100, v: "top", y: 80 });
    parts.length = 0;
    Object.assign(at, { left: 1100, top: 80 });
    const right = createCardsPlace(() => {});
    right.attach(box);
    fire("pointerdown", 1500, 180, 1);
    fire("pointermove", 1540, 190);
    assert.equal(style.zoom, "1.1");
    assert.equal(right.at({ width: 440, height: 110 }).left, 1100, "its other corner stays");
    fire("pointerup");
    assert.deepEqual(JSON.parse(stored[KEY]), { h: "right", x: 100, v: "top", y: 80 });
  } finally {
    Object.assign(globalThis, old);
  }
});
