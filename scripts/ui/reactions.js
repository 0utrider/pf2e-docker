// The card of a reaction a trigger just gave someone: use it, with which weapon, or skip it. The GM sees who is still
// deciding. It stands with the others above the dock (ui/incoming.js).
import { I18N } from "../constants.js";
import { signed } from "../foundry/actor-data.js";
import { reactionPrompts, skipReaction, useReaction, waitingFor } from "../foundry/reactions.js";
import { esc } from "./dock-view.js";
import { openMenu } from "./menu.js";
import { act, icon, inCards, row, turnCard } from "./turn-card.js";

const say = (key, data) => (data ? game.i18n.format(`${I18N}.Reaction.${key}`, data) : game.i18n.localize(`${I18N}.Reaction.${key}`));
// More weapons than this are behind "Other…".
const WEAPONS = 3;
/** Its card has the damage and the shield on it: see hitCard() in ui/incoming.js. */
const ELSEWHERE = new Set(["shield-block"]);

const strikeText = ({ label, bonus }) => `${label}${Number.isFinite(bonus) ? ` ${signed(bonus)}` : ""}`;

function buttonsFor(option) {
  const attrs = `data-reaction="${esc(option.reactionId)}"`;
  if (!option.strikes.length) return act("useReaction", `${icon("reply")}${esc(say("Use"))}`, "docker-in-go", attrs);
  const shown = option.strikes.length > WEAPONS ? option.strikes.slice(0, WEAPONS - 1) : option.strikes;
  const hint = `data-tooltip="${esc(say("NoPenalty"))}"`;
  const strikes = shown.map((strike, at) => act("useReaction", `${at ? "" : icon("reply")}${esc(strikeText(strike))}`, at ? "" : "docker-in-go", `${attrs} data-strike="${esc(strike.id)}" ${hint}`));
  return `${strikes.join("")}${shown.length < option.strikes.length ? act("otherStrike", esc(say("Other")), "", attrs) : ""}`;
}

const notesOf = ({ note, trigger }) => [note, trigger].filter(Boolean).join(" · ");
const chipOf = ({ certain }) => say(certain ? "Reaction" : "MayApply");

/** `view`: { role: "own" | "gm" | "waits", name, img }: whoever uses it, the GM for a creature of theirs, or the GM while its player decides. */
export function reactionCard(card, prompt, { role, name, img }) {
  const { options, sentence, state } = prompt;
  const [first] = options;
  const base = { kind: "react", card, img, mine: role === "own" };
  const about = role === "own" ? sentence : `${name}: ${sentence}`;
  if (role === "waits") {
    const what = `${options.map((option) => option.name).join(", ")}${first.target ? ` → ${first.target}` : ""}`;
    return turnCard({ ...base, title: name, about: what, chip: say("Deciding"), rows: [row(act("remind", `${icon("bell")}${esc(inCards("Remind", { name }))}`, "", `data-actor="${esc(card.actor)}"`))] });
  }
  if (state === "used") return turnCard({ ...base, title: prompt.usedName || first.name, about, chip: say("Spent"), tone: "good", rows: [row(`<b class="docker-in-good">${esc(say("Used"))}</b>`)] });
  const skip = act("skipReaction", esc(say("Skip")));
  if (options.length === 1) {
    return turnCard({ ...base, title: first.name, about, chip: chipOf(first), rows: [row(`${buttonsFor(first)}${skip}`), row(notesOf(first) && `<small>${esc(notesOf(first))}</small>`)] });
  }
  const lines = options.map((option) => `<div class="docker-in-row docker-in-line"><span><b>${esc(option.name)}</b> <small>${esc([option.certain ? "" : say("MayApply"), notesOf(option)].filter(Boolean).join(" · "))}</small></span>${buttonsFor(option)}</div>`);
  return turnCard({ ...base, title: say("Choose"), about, chip: say("Reaction"), rows: [...lines, row(skip)] });
}

/** Asks which weapon to use it with. Null when the menu was closed. */
const pickStrike = (anchor, prompt, { reactionId, name, strikes }) => new Promise((resolve, reject) => {
  let answered = false;
  const open = openMenu(anchor, {
    title: name,
    items: strikes.map((strike) => ({ value: strike.id, label: strikeText(strike) })),
    onPick: (strikeId, event) => {
      answered = true;
      const used = useReaction(prompt, { reactionId, strikeId }, event);
      used.then(resolve, reject);
      return used;
    },
    onClose: () => setTimeout(() => !answered && resolve(null)),
  });
  if (!open) resolve(null);
});

/**
 * A reaction used from the dock while a trigger waits for it: the same as Use on its card, so it counts for what set it
 * off. Undefined when none waits, or its card is elsewhere.
 */
export function answerReaction(actor, id, anchor, event) {
  const { prompt, option } = waitingFor(actor, id) ?? {};
  if (!option || ELSEWHERE.has(option.slug)) return undefined;
  return option.strikes.length > 1 ? pickStrike(anchor, prompt, option) : useReaction(prompt, { reactionId: id, strikeId: option.strikes[0]?.id ?? null }, event);
}

/** The name of the reaction a creature used this turn, for the card of its Strike; "" when none. */
export const reactionUsedBy = (actor) => reactionPrompts().findLast((prompt) => prompt.actor === actor && prompt.state === "used")?.usedName ?? "";

export function reactionEntries(shows, answers) {
  const prompts = reactionPrompts().map((prompt) => ({ ...prompt, options: prompt.options.filter(({ slug }) => !ELSEWHERE.has(slug)) }));
  return prompts.flatMap((prompt) => {
    const { actor, token, options, state } = prompt;
    const own = answers(actor);
    if (!options.length || !["pending", "used"].includes(state) || (!own && (!game.user.isGM || state === "used"))) return [];
    const used = state === "used";
    // What came of a Strike is on a card of its own: ui/attacks.js.
    if (used && options.find(({ name }) => name === prompt.usedName)?.strikes.length) return [];
    const card = { id: `react-${prompt.id}`, actor: actor.uuid, time: prompt.at, name: options[0].name, what: options.map(({ name }) => name).join(", "), reminder: "Reaction" };
    const key = `${card.id}:${actor.uuid}`;
    if (!shows(key, used, state)) return [];
    const does = (action, event, button) => {
      const reactionId = button.dataset.reaction;
      if (action === "useReaction") return useReaction(prompt, { reactionId, strikeId: button.dataset.strike ?? null }, event);
      if (action === "skipReaction") return skipReaction(prompt);
      if (action !== "otherStrike") return undefined;
      return void pickStrike(button, prompt, options.find((option) => option.reactionId === reactionId));
    };
    const role = own ? (game.user.isGM ? "gm" : "own") : "waits";
    return [{ key, card, rows: [{ actor: actor.uuid, token }], does, settled: used, html: reactionCard(card, prompt, { role, name: token.name, img: role === "waits" ? token.texture?.src || actor.img : actor.items.get(options[0].reactionId)?.img || actor.img }) }];
  });
}
