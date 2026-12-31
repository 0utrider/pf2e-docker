// What came into an inventory between two looks at it, and several gifts told as one. Pure.

/** `before`, `after`: [{ id, name, img, quantity }]. What is new, or more than it was: [{ id, name, img, n }]. */
export function arrived(before, after) {
  const had = new Map(before.map(({ id, quantity }) => [id, quantity]));
  return after.map(({ id, name, img, quantity }) => ({ id, name, img, n: quantity - (had.get(id) ?? 0) })).filter(({ n }) => n > 0);
}

/** One list of both, a thing given twice counted together. */
export function together(items, more) {
  const all = new Map(items.map((item) => [item.id, item]));
  for (const item of more) all.set(item.id, { ...item, n: item.n + (all.get(item.id)?.n ?? 0) });
  return [...all.values()];
}
