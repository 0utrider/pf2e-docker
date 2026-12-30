// Which flat check stands between a creature and what it is doing: to hit someone it can't see well, or to finish an
// action while it is held or stupefied. Pure.
const HARD_TO_SEE = { concealed: 5, hidden: 11, undetected: 11, unnoticed: 11 };
const HELD = 5;

const hardest = (checks) => checks.reduce((most, check) => (check && check.dc > (most?.dc ?? 0) ? check : most), null);

/**
 * The flat check to hit a target: { why, dc }, or null. `seen`: how the target is seen, as many words as say something of
 * it ("concealed", "hidden"…). `blindFight`: the feat of that name. An undetected target is called hidden, as the card
 * would otherwise tell that it is there and unnoticed.
 */
export function sightCheck({ seen = [], dazzled = false, blinded = false, blindFight = false }) {
  const found = hardest([
    ...seen.map((word) => HARD_TO_SEE[word] && { why: word === "concealed" ? word : "hidden", dc: HARD_TO_SEE[word] }),
    blinded && { why: "blinded", dc: HARD_TO_SEE.hidden },
    dazzled && { why: "dazzled", dc: HARD_TO_SEE.concealed },
  ]);
  if (!found || !blindFight) return found;
  return found.dc > HARD_TO_SEE.concealed ? { ...found, dc: HARD_TO_SEE.concealed } : null;
}

/** The flat check to finish an action: { why, dc }, or null. `stupefied`: its value. The hardest counts when there are several. */
export const disruption = ({ manipulate = false, spell = false, grabbed = false, stupefied = 0 }) => hardest([
  manipulate && grabbed && { why: "grabbed", dc: HELD },
  spell && stupefied > 0 && { why: "stupefied", dc: HELD + stupefied },
]);
