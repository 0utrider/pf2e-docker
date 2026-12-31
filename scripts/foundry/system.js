// Docker runs on Pathfinder 2e and on Starfinder 2e, which is built from the same code: both keep `game.pf2e`
// and `CONFIG.PF2E`. What differs is where the system's files are, and whether Starfinder's rules are in play.

/** "pf2e" or "sf2e". */
export const systemId = () => (globalThis.game?.system?.id === "sf2e" ? "sf2e" : "pf2e");

/** Starfinder is played here: its own system, or Pathfinder with the Starfinder Anachronism content. */
export const playsStarfinder = () => systemId() === "sf2e" || Boolean(globalThis.game?.modules?.get?.("sf2e-anachronism")?.active);

// Starfinder's own names for the packs called something else there.
const PACKS = { conditionitems: "conditions", actionspf2e: "actions", classfeatures: "class-features", "feats-srd": "feats", "equipment-srd": "equipment", "spells-srd": "spells" };

/** What the system keeps on a document: the item that granted it, choices made in its rules… */
export const systemFlags = (doc) => doc?.flags?.[systemId()] ?? {};

/** A Pathfinder pack as the running system has it: "pf2e.actionspf2e" is Starfinder's "sf2e.actions". */
export function packHere(pack) {
  const [, name] = /^pf2e\.(.+)$/.exec(pack) ?? [];
  return name && systemId() === "sf2e" ? `sf2e.${PACKS[name] ?? name}` : pack;
}

/** The same for something in a pack. Both systems give what they share the same id. */
export const uuidHere = (uuid) => uuid.replace(/^(Compendium\.)(pf2e\.[\w-]+)/, (_all, start, pack) => start + packHere(pack));

/** A file of the running system, e.g. `icons/conditions/prone.webp`. */
export const systemFile = (path) => `systems/${systemId()}/${path}`;
