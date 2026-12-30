// What a character can do as a fight starts: free actions and reactions with "You roll initiative" as their trigger,
// told from the item alone. Pure.

/** Those that do something else than what their card says; their trigger isn't always in the text. */
const KNOWN = { "reflexive-stance": "stance", "opening-stance": "stance", attune: "attune", "shift-immanence": "spark" };
const TRIGGER = /<strong>\s*Trigger\s*<\/strong>(.*?)(?=<strong>|<hr|<\/p>|$)/is;
const AFTER = /^you roll(?: ([a-z ,]+?))?(?: for)? initiative\b/i;
const BEFORE = /^you(?:['’]re| are) about to (?:roll|attempt)\b.*\binitiative\b/i;
// Too late once the die is cast.
const CHANGES_ROLL = /bonus to (?:your|the triggering|their|its) initiative|triggering (?:initiative )?roll/i;

const plain = (html) => String(html ?? "").replace(/@UUID\[[^\]]*\]/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** The skills a trigger names, as the system writes their slugs: "Diplomacy or Intimidation". */
const skillsIn = (text) => (text ?? "").toLowerCase().split(/,|\bor\b/).map((word) => word.trim()).filter((word) => word && word !== "for");

/**
 * { when: "before" | "after", does: "stance" | "attune" | "spark" | "use", skills } for an item used as initiative is
 * rolled, or null. `item`: { slug, cost, description }, `cost` being "free", "reaction", "action" or "passive".
 */
export function openingOf({ slug, cost, description }) {
  const does = KNOWN[slug];
  if (does) return { when: "after", does, skills: [] };
  if (!["free", "reaction"].includes(cost)) return null;
  const trigger = plain(TRIGGER.exec(String(description ?? ""))?.[1]);
  if (BEFORE.test(trigger)) return { when: "before", does: "use", skills: [] };
  const after = AFTER.exec(trigger);
  if (!after) return null;
  return { when: CHANGES_ROLL.test(plain(description)) ? "before" : "after", does: "use", skills: skillsIn(after[1]) };
}

/** What an item puts on its user: its own effect, else the "Stance: …" its text links. */
export const effectOf = ({ selfEffect, description }) => selfEffect ?? /@UUID\[(Compendium\.[^\]]*-effects\.Item\.[^\]]+)\]\{Stance:/.exec(String(description ?? ""))?.[1] ?? null;

/** What an ability needs first, in its own words. */
export const requirementOf = (description) => plain(/<strong>\s*Requirements?\s*<\/strong>(.*?)(?=<strong>|<hr|<\/p>|$)/is.exec(String(description ?? ""))?.[1]);

/** Whether the card still has a place: from the roll until the first turn is over. */
export const isOpening = ({ initiative, lastTurnEnd, defeated }) => typeof initiative === "number" && !Number.isFinite(lastTurnEnd) && !defeated;

/** Whether one was used in this fight and not taken back. */
export const isUsed = (record) => Boolean(record) && !record.undone;

/** What to do unasked: the last choice, where the player said every fight and it is still there. Null when nothing is, or it was already dealt with. */
export function choiceUnasked({ choices, habit, record }) {
  if (record || !habit?.always) return null;
  return choices.find(({ value }) => value === habit.last)?.value ?? null;
}
