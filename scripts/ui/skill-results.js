// The cards of skill actions that were rolled: what the result does to the target, or to whoever rolled, a click each.
// The GM's has everyone, a player's their own creatures and the reroll. With the others above the dock (ui/incoming.js).
import { I18N } from "../constants.js";
import { signed } from "../foundry/actor-data.js";
import { rerollsOf } from "../foundry/incoming.js";
import { doPart, rerollable, rerollSkill, rowsOf, skillCards, takeBack } from "../foundry/skill-results.js";
import { esc, stillImage, tip, tipName } from "./dock-view.js";
import { act, icon, inCards, result } from "./turn-card.js";

const say = (key, data) => (data ? game.i18n.format(`${I18N}.SkillResult.${key}`, data) : game.i18n.localize(`${I18N}.SkillResult.${key}`));
const REROLL_ICONS = { "hero-points": "hand-sparkles", "mythic-points": "star" };
const conditionName = (slug) => game.i18n.localize(CONFIG.PF2E.conditionTypes?.[slug] ?? slug);
const pictureOf = (part, card) => part.img ?? (["condition", "guard"].includes(part.kind) ? game.pf2e.ConditionManager?.getCondition?.(part.slug)?.img : card.img) ?? card.img;
const DOWN = { release: "Release", stable: "Stable", worse: "Worse" };

/** What a part's button says, and what its tooltip adds. `who`: { roller, other }: names this user may know. */
export function partText(part, who, done = false) {
  const { kind, slug, value, lasts } = part;
  if (kind === "condition") {
    const by = part.pick === "answer" ? who.other : who.roller;
    const until = lasts ? say(lasts.next ? (lasts.expiry === "turn-end" ? "UntilEnd" : "UntilStart") : "UntilNow", { name: by }) : "";
    return { text: [conditionName(slug), value].filter(Boolean).join(" "), hint: until };
  }
  if (kind === "immunity") return { text: done ? say("Immune") : `${say("Immune")} · ${inCards("Lasts.minutes.Many", { n: 10 })}`, hint: say("ImmuneHint", { name: who.roller }) };
  if (kind === "guard") {
    const by = part.on === "self" ? who.other : who.roller;
    if (done) return { text: conditionName(slug), hint: "" };
    return { text: say(part.once ? "ToNext" : "ToMelee", { condition: conditionName(slug), name: by }), hint: say(lasts.next ? "UntilEnd" : "UntilNow", { name: who.roller }) };
  }
  if (kind === "drop") return { text: say(done ? "Dropped" : "Drops", { item: part.name }), hint: "" };
  if (DOWN[kind]) return { text: say(done ? `${DOWN[kind]}Done` : DOWN[kind]), hint: "" };
  if (kind === "effect") {
    const id = slug.split(".").at(-1);
    const words = { GoSls6SKCFmSoDxT: ["BonMot", { n: signed(part.choice) }], PuDS0DEq0CnaSIFV: ["WeakGrip"], wHWWHkjDXmJl4Ia6: ["Subsist"], "1FrAlPeNseApVrX3": ["NextPoison", { n: signed(part.choice ?? 0) }], TGGdM7XnjQkkijK7: ["NextDisease", { n: signed(part.choice ?? 0) }] }[id] ?? [part.label];
    return { text: [say(...words), part.name].filter(Boolean).join(" · "), hint: say(`${words[0]}Hint`) };
  }
  return { text: "", hint: "" };
}

function partHtml(card, row, part, who) {
  const face = `<img src="${esc(pictureOf(part, card))}" alt="">`;
  const attrs = `data-row="${row.side}" data-key="${esc(part.key)}"`;
  const did = (words, mark = true) => `<span class="docker-in-did">${words}${mark ? icon("check") : ""}</span>`;
  if (part.kind === "damage") {
    if (part.state === "given") return did(esc(part.total ? inCards("TookOf", { n: part.total }) : inCards("TookNone")));
    if (!part.can) return "";
    return part.state === "open" ? act("rollDamage", `${icon("dice-d20")}${esc(say("RollDamage", { formula: part.formula.replace(/^\(|\)?\[\w+\]$/g, "") }))}`, "docker-in-go", attrs) : act("takeRow", esc(inCards("Take.Full", { n: part.total })), "docker-in-go", attrs);
  }
  if (part.state === "immune") return did(`${face}${esc(inCards("Why.Immune", { what: part.name ?? conditionName(part.slug) }))}`, false);
  const { text, hint } = partText(part, who, part.state !== "open");
  if (part.state !== "open") return did(`${face}${esc(text)}`);
  return part.can ? act("give", `${face}${esc(text)}`, "docker-in-cond", `${attrs} ${hint ? tip(hint) : ""}`) : "";
}

const doable = (part) => part.can && (part.state === "open" || part.state === "rolled");
/** What one click can do at once: no choice between two, and no dice. */
const atOnce = (part) => doable(part) && !part.pick && !(part.kind === "damage" && part.state === "open");

/** `view`: { gm, about, who, rerolls, known }. */
export function skillCard(card, rows, view) {
  const all = rows.flatMap(({ parts }) => parts).filter(atOnce).length > 1 ? act("everyone", icon("check-double"), "docker-in-go docker-in-small", tipName(say("DoAll"))) : "";
  const mark = card.rerolled ? `<i class="fa-solid fa-${REROLL_ICONS[card.rerolledWith] ?? "dice"} docker-in-rerolled" role="img" ${tipName(inCards(`Rerolled.${REROLL_ICONS[card.rerolledWith] ? card.rerolledWith : "other"}`))}></i>` : "";
  const lines = rows.map((row) => {
    const back = row.parts.some(({ state, can }) => state === "given" && can) ? act("undoResult", icon("rotate-left"), "docker-in-small", `data-row="${row.side}" ${tipName(inCards("Undo"))}`) : "";
    return `<div class="docker-in-row docker-in-who docker-in-result"><img src="${esc(stillImage(row.token.texture?.src ?? row.actor.img))}" alt=""><span>${esc(row.name)}</span><div class="docker-in-does">${row.parts.map((part) => partHtml(card, row, part, view.who)).join("")}${back}</div></div>`;
  }).join("");
  const left = ({ resource, left: n }) => inCards(`Left.${resource}.${n === 1 ? "One" : "Many"}`, { n });
  const again = view.rerolls.length ? `<div class="docker-in-row">${view.rerolls.map(({ resource }) => act("reroll", `${icon(REROLL_ICONS[resource])}${esc(inCards(`Reroll.${resource}`))}`, "docker-in-go", `data-resource="${esc(resource)}"`)).join("")}${rows.length ? "" : act("dismiss", esc(inCards("Keep")))}<small>${esc(view.rerolls.map(left).join(" · "))}</small></div>` : "";
  return `<article class="docker-in-card${view.gm ? "" : " docker-in-mine"}" data-kind="skill" data-card="${esc(card.id)}"><div class="docker-in-row"><img src="${esc(stillImage(card.img))}" alt=""><div class="docker-in-name"><b>${esc(card.name)}</b><small>${esc(view.about)}</small></div>${all}${mark}${result(card)}${act("dismiss", icon("xmark"), "docker-in-x", tipName(inCards("Dismiss")))}</div>${lines}${again}</article>`;
}

function dcText({ dc }) {
  if (!Number.isFinite(dc?.value)) return "";
  const { saves } = CONFIG.PF2E;
  const what = saves[dc.slug] ? game.i18n.localize(saves[dc.slug]) : dc.slug === "perception" ? game.i18n.localize("PF2E.PerceptionLabel") : "";
  return what ? inCards("Dc", { save: what, dc: dc.value }) : say("Dc", { dc: dc.value });
}

/** `answers`: whether this user answers for an actor. `known`: they may see results. */
export function skillEntries(shows, answers, undoFor, known) {
  const gm = game.user.isGM;
  if (!known) return [];
  return skillCards().flatMap((card) => {
    const { self, target } = card.sides;
    const nameOf = (side) => (!side ? "" : gm || side.token.playersCanSeeName !== false ? side.token.name : "");
    const who = { roller: nameOf(self) || say("Someone"), other: nameOf(target) || say("Someone") };
    const rows = rowsOf(card).map((row) => ({ ...row, name: nameOf(card.sides[row.side]) || say("Someone") }))
      // A player's: their own creatures, and what their own roll gives them: its damage, an opening for their attacks.
      .map((row) => (gm || answers(row.actor) ? row : { ...row, parts: row.parts.filter(({ kind, can, state }) => can && (kind === "guard" || (kind === "damage" && state === "open"))) })).filter(({ parts }) => parts.length);
    const rerolls = !gm && answers(self.actor) && rerollable(card) ? rerollsOf({ token: self, save: { message: card.message, rerolled: card.rerolled } }) : [];
    if (!rows.length && !rerolls.length) return [];
    const parts = rows.flatMap((row) => row.parts);
    const open = parts.some(doable) || rerolls.length > 0;
    const undoable = parts.some(({ state, can }) => state === "given" && can);
    // The GM's stays until it is closed.
    if (!shows(`skill:${card.id}`, !open && !gm, parts.map(({ key, state }) => `${key}${state}`).join(), undoable ? undoFor : undefined)) return [];
    const about = gm ? [who.roller, dcText(card)].filter(Boolean).join(" · ") : target ? inCards("At", { who: who.roller, target: who.other }) : who.roller;
    const does = async (action, event, button) => {
      const row = rows.find(({ side }) => side === button.dataset.row);
      if (action === "reroll") return rerollSkill(card, button.dataset.resource);
      if (action === "undoResult") return takeBack(card, row);
      if (action === "everyone") {
        for (const each of rows) for (const part of each.parts.filter(atOnce)) await doPart(card, each, part, event);
        return undefined;
      }
      const part = row?.parts.find(({ key }) => key === button.dataset.key);
      return part ? doPart(card, row, part, event) : undefined;
    };
    return [{ key: `skill:${card.id}`, card: { id: card.id, message: card.message }, rows: rows.map((row) => ({ actor: row.actor.uuid, token: row.token.actor ? row.token : { actor: row.actor, name: row.name } })), does, settled: !open, html: skillCard(card, rows, { gm, about, who, rerolls }) }];
  });
}
