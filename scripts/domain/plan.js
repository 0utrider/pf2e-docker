// What the dock shows of PF2e Combater's planned turn: the steps there are still actions for, with names short enough to
// read side by side. Pure.

const PARTS = " -> ";
// "+1 Striking Longsword" is just the Longsword here: beside a step's cost and penalty the rest reads as noise.
const RUNES = /^\+\d\s+(?:(?:greater |major |mythic )?striking\s+)?/i;

const groupOf = ({ label }) => (label.includes(PARTS) ? label.split(PARTS)[0] : null);

/**
 * The steps still worth showing with `left` actions to spend (null: not known). What was done stays, to undo; a step
 * that costs more than is left goes, and with it the free steps that are part of it.
 */
export function payableSteps(steps, left) {
  if (!Number.isFinite(left)) return steps;
  let rest = left;
  let dropped = null;
  return steps.filter((step) => {
    if (step.status === "done") {
      dropped = null;
      return true;
    }
    const group = groupOf(step);
    if (!step.cost && group && group === dropped) return false;
    dropped = null;
    if (step.cost > rest) {
      dropped = group ?? step.label;
      return false;
    }
    rest -= step.cost;
    return true;
  });
}

/**
 * Each step's short name: { name, part }. "Double Slice -> +1 Striking Longsword" is "Double Slice", and a free step of the
 * same activity right after it is a `part` of it, called by its weapon.
 */
export function stepNames(steps) {
  return steps.map((step, at) => {
    const parts = step.label.split(PARTS);
    const part = at > 0 && !step.cost && groupOf(step) !== null && groupOf(step) === (groupOf(steps[at - 1]) ?? steps[at - 1].label);
    const name = part ? parts.at(-1) : parts[0];
    return { name: name.replace(RUNES, "") || name, part };
  });
}
