// What a fight comes to: noted while it lasts, added up when it is over. Pure.
const GOOD = new Set(["success", "criticalSuccess"]);

export const newTally = () => ({ hp: {}, taken: {}, hits: [], crits: [], downs: [], heroes: [], last: {} });

/** A character's hit points are now `hp`. `undone`: damage or healing taken back, so neither happened. */
export function noteHp(tally, who, hp, { round = 0, undone = false } = {}) {
  const before = tally.hp[who];
  tally.hp[who] = hp;
  if (before === undefined || before === hp) return false;
  const down = tally.downs.findLast((one) => one.who === who);
  if (hp < before) {
    // Healing that is taken back was no damage.
    if (!undone) tally.taken[who] = (tally.taken[who] ?? 0) + before - hp;
    if (hp <= 0) {
      if (undone && down?.up) down.up = null;
      else tally.downs.push({ who, round, up: null });
    }
    return true;
  }
  if (undone) tally.taken[who] = Math.max(0, (tally.taken[who] ?? 0) - (hp - before));
  if (before <= 0 && down) {
    if (undone) tally.downs.splice(tally.downs.indexOf(down), 1);
    else down.up = round;
  }
  return true;
}

/** A check was rolled. `kind`: its type, so a reroll is held against the roll it replaces. `hero`: it cost a Hero Point. */
export function noteCheck(tally, { id, who, kind, outcome, attack = false, hero = false }) {
  const key = `${who}|${kind}`;
  if (hero) tally.heroes.push({ who, turned: !GOOD.has(tally.last[key]) && GOOD.has(outcome) });
  tally.last[key] = outcome;
  if (attack && outcome === "criticalSuccess") tally.crits.push({ id, who });
}

/**
 * Adds a tally up for `party`, [{ who, name, img }]. `undone(id)`: whether a hit was taken back; `missed(id)`: whether a
 * critical hit missed after all. { rows, best, downs, hero }, or null when nothing happened.
 */
export function tallyUp(tally, party, { undone = () => false, missed = () => false } = {}) {
  const names = new Map(party.map(({ who, name }) => [who, name]));
  const hits = tally.hits.filter(({ id }) => !undone(id));
  const sum = (who, test) => hits.filter((hit) => hit.by === who && test(hit)).reduce((all, { amount }) => all + Math.abs(amount), 0);
  const rows = party.map(({ who, name, img }) => ({
    name, img,
    dealt: sum(who, ({ amount, foe }) => foe && amount > 0),
    taken: tally.taken[who] ?? 0,
    healed: sum(who, ({ amount, foe }) => !foe && amount < 0),
    crits: tally.crits.filter((crit) => crit.who === who && !missed(crit.id)).length,
  })).sort((a, b) => b.dealt - a.dealt);
  const top = hits.filter(({ by, foe, amount }) => foe && amount > 0 && names.has(by)).reduce((most, hit) => (hit.amount > (most?.amount ?? 0) ? hit : most), null);
  const best = top && { name: names.get(top.by), what: top.what, amount: top.amount, target: top.target, known: top.known };
  const downs = tally.downs.filter(({ who }) => names.has(who)).map(({ who, round, up }) => ({ name: names.get(who), round, up }));
  const heroes = tally.heroes.filter(({ who }) => names.has(who));
  const hero = heroes.length ? { used: heroes.length, turned: heroes.filter(({ turned }) => turned).length } : null;
  return rows.some(({ dealt, taken, healed, crits }) => dealt || taken || healed || crits) || hero ? { rows, best, downs, hero } : null;
}
