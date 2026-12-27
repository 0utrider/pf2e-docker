// The counters rule elements give a creature (SpecialResource): homebrew points, uses a day, and items counted that way.
import { VIALS } from "./alchemy.js";

/** [{ slug, label, value, max }]. Versatile vials are on the Quick Alchemy tab, for whoever has it. */
export function resourceList(actor, { brews = false } = {}) {
  return Object.values(actor?.synthetics?.resources ?? {}).flatMap((rule) => {
    const { slug } = rule;
    if (!slug || rule.ignored || (brews && slug === VIALS)) return [];
    const { label, value, max } = actor.getResource?.(slug) ?? {};
    return Number(max) > 0 ? [{ slug, label: String(label ?? slug), value: Number(value) || 0, max: Number(max) }] : [];
  });
}

// One after another, so two quick clicks count as two.
let last = Promise.resolve();

/** Take one (-1) or give one back (1); the system keeps the count and any item behind it. */
export function changeResource(actor, slug, by) {
  const change = async () => {
    const now = resourceList(actor).find((r) => r.slug === slug);
    if (!now || !actor.isOwner) return;
    const next = Math.max(0, Math.min(now.max, now.value + by));
    if (next !== now.value) await actor.updateResource(slug, next);
  };
  last = last.then(change, change);
  return last;
}
