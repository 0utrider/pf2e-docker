// A character has rolled initiative: a card with what it can do for free right then, and what was done, to take back or to
// have done by itself every fight. It stands with the other cards above the dock (ui/incoming.js) until the first turn is over.
import { I18N, MODULE_ID } from "../constants.js";
import { isUsed } from "../domain/opening.js";
import { inOpening, isUnderWay, openingsOf, opens, setEveryFight, undoOpening, useOpening } from "../foundry/opening.js";
import { esc, tipName } from "./dock-view.js";
import { act, icon, inCards, row, since, turnCard } from "./turn-card.js";

const say = (key, data) => (data ? game.i18n.format(`${I18N}.Opening.${key}`, data) : game.i18n.localize(`${I18N}.Opening.${key}`));
const forOne = (id, more = "") => `data-opening="${esc(id)}" ${more}`;

/** A button for each choice; last fight's stands out, as does one without an alternative. */
export function choiceButtons({ id, choices, habit }) {
  return choices.map(({ value, label, hint }) => {
    const last = choices.length > 1 && value === habit?.last;
    const words = `${last ? icon("clock-rotate-left") : ""}<span>${esc(label)}</span>`;
    const tip = [last ? say("Last") : "", hint ? say("Needs", { what: hint }) : ""].filter(Boolean).join(" · ");
    return act("opening", words, last || choices.length === 1 ? "docker-in-go" : "", forOne(id, `data-value="${esc(value)}" ${tip ? tipName(`${label}: ${tip}`) : ""}`));
  }).join("");
}

const doneTitle = ({ does, record }) => (does === "stance" ? say("InStance", { name: record.name }) : record.name);
const doneButtons = ({ id, habit }) => {
  const on = Boolean(habit?.always);
  return `${act("everyFight", `<i class="fa-${on ? "solid" : "regular"} fa-square${on ? "-check" : ""}" inert></i>${esc(say("EveryFight"))}`, `docker-in-tick${on ? " docker-on" : ""}`, forOne(id, `aria-pressed="${on}" ${tipName(say("EveryFightHint"))}`))}<span class="docker-in-grow"></span>${act("undoOpening", `${icon("rotate-left")}${esc(inCards("Undo"))}`, "", forOne(id))}`;
};

/** `openings`: as foundry/opening.js gives them. */
export function openingCard(card, { name, img, openings }) {
  const open = openings.filter(({ record }) => !isUsed(record)), done = openings.filter(({ record }) => isUsed(record));
  const [one] = openings;
  const alone = openings.length === 1;
  const title = !alone ? say("Title") : isUsed(one.record) ? doneTitle(one) : one.does === "stance" ? say("Stance") : one.does === "use" ? say("Title") : one.name;
  // Those with one button share a row; a choice has its own.
  const single = open.filter(({ choices }) => choices.length === 1);
  const choice = open.filter(({ choices }) => choices.length > 1).map((opening) => row(`${alone ? "" : `<small>${esc(opening.name)}</small>`}${choiceButtons(opening)}`));
  const finished = done.map((opening) => row(`${alone ? "" : `<b class="docker-in-plain">${esc(doneTitle(opening))}</b>`}${doneButtons(opening)}`));
  return turnCard({ kind: "opening", card, img, mine: true, title, about: alone && one.name !== title ? `${name} · ${one.name}` : name, chip: say("Initiative"), rows: [...choice, row(single.map(choiceButtons).join("")), ...finished] });
}

const does = (actor, entry) => (action, _event, target) => {
  // As it is now: another may have been used since the card was drawn.
  const opening = [...openingsOf(actor, entry), ...openingsOf(actor, entry, "before")].find(({ id }) => id === target.dataset.opening);
  if (!opening) return undefined;
  if (action === "opening") return isUsed(opening.record) ? undefined : useOpening(actor, entry, opening, target.dataset.value);
  if (!isUsed(opening.record)) return undefined;
  if (action === "everyFight") return setEveryFight(actor, opening, !opening.habit?.always);
  return action === "undoOpening" ? undoOpening(actor, entry, opening) : undefined;
};

/** For the cards above the dock. `news`: how long it stays once there is nothing left to choose. */
export function openingEntries(shows, acts, news, combat = game.combat) {
  if (!combat || !opens()) return [];
  return [...combat.combatants].filter((entry) => entry.actor?.type === "character" && inOpening(entry) && !isUnderWay(entry) && acts(entry.actor)).flatMap((entry) => {
    const { actor, token } = entry;
    const openings = openingsOf(actor, entry);
    if (!openings.length) return [];
    const key = `${MODULE_ID}-opening:${combat.id}:${entry.id}`;
    const settled = openings.every(({ record }) => isUsed(record));
    if (!shows(key, settled, openings.map(({ record, habit }) => `${record?.value}${Boolean(habit?.always)}`).join(), news)) return [];
    const card = { id: key, actor: actor.uuid, time: since(key) };
    return [{ key, card, settled, rows: [{ actor: actor.uuid, token: token ?? { actor, name: entry.name } }], does: does(actor, entry), html: openingCard(card, { name: entry.name, img: actor.img, openings }) }];
  });
}

/** For the card that rolls initiative (ui/exploring.js): what has to be used before the roll. */
export function beforeRoll(actor, entry) {
  const openings = opens() ? openingsOf(actor, entry, "before") : [];
  const open = openings.filter(({ record }) => !isUsed(record));
  const done = openings.filter(({ record }) => isUsed(record)).map(({ name }) => `<small>${icon("check")} ${esc(name)}</small>`).join("");
  return openings.length ? `${open.length ? `<small>${esc(say("Before"))}</small>` : ""}${open.map((one) => choiceButtons(one).replace("docker-in-go", "")).join("")}${done}` : "";
}
export const useBeforeRoll = (actor, entry, target) => does(actor, entry)("opening", null, target);
