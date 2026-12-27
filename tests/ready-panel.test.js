// What is readied: the button on the dock, and a line of its panel.
import test from "node:test";
import assert from "node:assert/strict";
globalThis.foundry ??= { applications: { api: { ApplicationV2: class {} } }, data: { operators: {} } };
globalThis.CONFIG ??= {};
globalThis.game = { ...globalThis.game, i18n: { localize: (key) => key.split(".").slice(2).join("."), format: (key, data) => `${key.split(".").slice(2).join(".")}(${Object.values(data).join("|")})` } };
const { readyButton, readyRow } = await import("../scripts/ui/held-actions.js");

test("the button counts what is readied, and is lit for one's own", () => {
  assert.equal(readyButton([]), "");
  assert.match(readyButton([{ own: false }, { own: false }]), /class="docker-ready" data-action="readied"[\s\S]*<b>2<\/b>/);
  assert.match(readyButton([{ own: false }, { own: true }]), /class="docker-ready docker-on"/);
});

test("one's own can be used or let go; another's only gets a reminder", () => {
  const ready = { label: "Longbow", slug: "longbow", strike: true, lost: 5, img: "bow.webp" };
  const own = readyRow(ready, { id: "c1", own: true, gm: false, name: "Valeros", img: "v.webp", spent: false });
  assert.match(own, /bow\.webp[\s\S]*StrikeOf\(Longbow\)[\s\S]*FromYourTurn\(−5\)[\s\S]*data-value="use:c1"[\s\S]*data-value="drop:c1"/);
  const other = readyRow({ label: "Trip", strike: false, lost: 0 }, { id: "c2", own: false, gm: true, name: "<b>Seoni", img: "s.webp", spent: true });
  assert.match(other, /&lt;b&gt;Seoni[\s\S]*Trip[\s\S]*data-value="remind:c2"/);
  assert.doesNotMatch(other, /use:|drop:|ReactionSpent/);
});
