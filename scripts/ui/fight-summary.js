// How the fight went, once it is over: for the GM, who can show it to the players or post it in the chat. It stands with
// the other cards above the dock (ui/incoming.js).
import { I18N } from "../constants.js";
import { closeReport, lastReport, openReport, sharedReport, shareReport } from "../foundry/fight-tally.js";
import { setting } from "../settings.js";
import { esc, stillImage, tipName } from "./dock-view.js";
import { act, icon, inCards, row } from "./turn-card.js";

const say = (key, data) => (data ? game.i18n.format(`${I18N}.Summary.${key}`, data) : game.i18n.localize(`${I18N}.Summary.${key}`));
const many = (key, n) => say(`${key}.${n === 1 ? "One" : "Many"}`, { n });
/** How long players see it after the GM showed it. */
const SHOWN_FOR = 30 * 60 * 1000;

const titleOf = ({ won }) => say(won ? "Won" : "Over");
const aboutOf = ({ rounds, down, rating }) => [many("Rounds", rounds), down ? many("Down", down) : "", rating ? game.i18n.localize(`${I18N}.Ribbon.Rating.${rating}`) : ""].filter(Boolean).join(" · ");

/** What stands out: [{ icon, tone, name, text }]. */
export function factsOf({ best, downs, hero }) {
  const facts = [];
  if (best) facts.push({ icon: "burst", tone: "warn", name: say("Best"), text: [best.name, best.what, best.target ? say("On", { n: best.amount, target: best.target }) : best.amount].filter(Boolean).join(", ") });
  if (downs.length) facts.push({ icon: "heart-crack", tone: "bad", name: say("WentDown"), text: downs.map(({ name, round, up }) => (up ? say("UpAgain", { name, round, up }) : say("DownIn", { name, round }))).join("; ") });
  if (hero) facts.push({ icon: "hand-sparkles", tone: "brass", name: say("HeroPoints"), text: hero.turned ? say("Turned", { n: hero.used, turned: hero.turned }) : say("Used", { n: hero.used }) });
  return facts;
}

const COLUMNS = ["taken", "healed", "crits"];
const TONES = { taken: "bad", healed: "good", crits: "" };

function tableHtml(rows) {
  const most = Math.max(1, ...rows.map(({ dealt }) => dealt));
  const number = (n, tone) => `<b class="${n ? (tone ? `docker-fs-${tone}` : "") : "docker-fs-none"}">${n || "–"}</b>`;
  const lines = rows.map((one) => `<img src="${esc(stillImage(one.img))}" alt=""><span class="docker-fs-name">${esc(one.name)}</span><span class="docker-fs-dealt"><span aria-hidden="true"><i style="width:${((one.dealt / most) * 100).toFixed(1)}%"></i></span>${number(one.dealt, "")}</span>${COLUMNS.map((key) => number(one[key], TONES[key])).join("")}`).join("");
  return `<div class="docker-in-line docker-fs-table"><small class="docker-fs-first">${esc(say("dealt"))}</small>${COLUMNS.map((key) => `<small>${esc(say(key))}</small>`).join("")}${lines}</div>`;
}

const factsHtml = (facts) => (facts.length ? `<div class="docker-in-line docker-fs-facts">${facts.map((fact) => `<span><i class="fa-solid fa-${fact.icon} docker-fs-${fact.tone}" inert></i><span><b>${esc(fact.name)}:</b> ${esc(fact.text)}</span></span>`).join("")}</div>` : "");

/** `view`: { gm, table, shown, xp }: `shown`: whether players see it. */
export function summaryCard(card, report, { gm, table, shown, xp }) {
  const does = gm ? row(`${act("showFight", `${icon(shown ? "eye-slash" : "eye")}${esc(say(shown ? "Hide" : "Show"))}`, shown ? "" : "docker-in-go")}${act("postFight", `${icon("comment")}${esc(say("Post"))}`)}`) : "";
  return `<article class="docker-in-card${gm ? "" : " docker-in-mine"}" data-kind="summary" data-card="${esc(card.id)}"><div class="docker-in-row"><i class="fa-solid fa-flag-checkered docker-fs-flag" inert></i><div class="docker-in-name"><b>${esc(titleOf(report))}</b><small>${esc(aboutOf(report))}</small></div>${xp ? `<span class="docker-in-chip">${esc(say("Xp", { n: xp }))}</span>` : ""}${act("dismiss", icon("xmark"), "docker-in-x", tipName(inCards("Dismiss")))}</div>${table ? tableHtml(report.rows) : ""}${factsHtml(factsOf(report))}${does}</article>`;
}

/** One member in the chat's card: the damage as a bar, then what else there is to say. The chat is too narrow for columns. */
function memberHtml(one, most) {
  const more = COLUMNS.filter((key) => one[key]).map((key) => `<span>${esc(say(key))} <b class="${TONES[key] ? `docker-fs-${TONES[key]}` : "docker-fs-brass"}">${one[key]}</b></span>`).join("");
  return `<li>${one.img ? `<img src="${esc(stillImage(one.img))}" alt="">` : "<span></span>"}<div><div class="docker-fc-line"><bdi>${esc(one.name)}</bdi><span><b>${one.dealt || "–"}</b> ${esc(say("Dealt"))}</span></div><div class="docker-fc-bar"><i style="width:${((one.dealt / most) * 100).toFixed(1)}%"></i></div>${more ? `<div class="docker-fc-more">${more}</div>` : ""}</div></li>`;
}

/** The same as a chat message, with what everyone may know. */
export function summaryPost(report, table) {
  const most = Math.max(1, ...report.rows.map(({ dealt }) => dealt));
  const facts = factsOf(report).map((fact) => `<p><i class="fa-solid fa-${fact.icon} docker-fs-${fact.tone}"></i><span><b>${esc(fact.name)}:</b> ${esc(fact.text)}</span></p>`).join("");
  return `<div class="docker-fight-card"><header><i class="fa-solid fa-flag-checkered"></i><div><b>${esc(titleOf(report))}</b><small>${esc(aboutOf(report))}</small></div></header>${table && report.rows.length ? `<ul>${report.rows.map((one) => memberHtml(one, most)).join("")}</ul>` : ""}${facts ? `<footer>${facts}</footer>` : ""}</div>`;
}

export function summaryEntries(shows, now = Date.now()) {
  const mode = setting("fightSummary");
  if (mode === "off") return [];
  const gm = game.user.isGM;
  const shared = sharedReport();
  const report = gm ? lastReport() : shared && now - shared.at < SHOWN_FOR ? shared : null;
  if (!report) return [];
  const key = `summary:${report.id}`;
  if (!shows(key, false)) return [];
  const shown = shared?.id === report.id;
  const card = { id: key, time: report.at };
  const table = mode === "full";
  const does = (action) => {
    if (action === "showFight") return shareReport(shown ? null : { ...report, at: Date.now() });
    return action === "postFight" ? ChatMessage.implementation.create({ content: summaryPost(openReport(report), table) }) : undefined;
  };
  const html = summaryCard(card, report, { gm, table, shown, xp: gm && setting("partyXpMode") === "xp" ? report.xp : null });
  return [{ key, card, rows: [], does, html, ...(gm ? { close: closeReport } : {}) }];
}
