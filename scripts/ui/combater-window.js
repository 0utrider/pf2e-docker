// PF2e Combater opens its window by itself when a turn starts. While the dock shows the same turn, that window
// steps aside: hidden before it is drawn, then closed. One the user opened (key, scene control, the dock's menu) stays.
import { sharesWithCombater } from "../foundry/combater.js";
import { setting } from "../settings.js";

// What Combater's window names as the reason it opened when nobody asked for it.
const BY_ITSELF = new Set(["combat-turn", "ready"]);

/**
 * `dockShows()`: whether the dock shows a creature now; `dockOn()`: whether it may, as it goes on to the creature whose
 * turn starts a moment after the turn does. `delay`: Combater's turn start (Auto-fill) and that settle first.
 */
export function registerCombaterWindow({ dockShows, dockOn, delay = 1000 }) {
  const seen = new WeakSet();
  const uninvited = new WeakSet();
  let current = null;
  let timer = null;

  // The style sheet hides the window while the page has this class and the window isn't marked as asked for: waiting for
  // it to be drawn would let it flash.
  const holdBack = () => {
    const hold = setting("combaterWindowAside") && sharesWithCombater() && dockOn();
    document.body.classList.toggle("docker-combater-aside", hold);
    return hold;
  };
  const show = (panel, on) => panel.element?.classList.toggle("docker-asked", on);

  const stepAside = () => {
    clearTimeout(timer);
    timer = null;
    const hold = holdBack();
    show(current, !hold);
    if (!hold) return;
    timer = setTimeout(() => {
      timer = null;
      if (!current) return;
      // No dock after all.
      if (!dockShows()) return void show(current, true);
      // Closing would cancel a target or destination being picked on the map.
      if (current._destinationPicker || current._areaPicker) stepAside();
      else void current.close({ animate: false });
    }, delay);
  };

  Hooks.on("renderCombaterPanel", (panel) => {
    if (!seen.has(panel)) {
      seen.add(panel);
      if (BY_ITSELF.has(panel.refreshSource)) uninvited.add(panel);
    }
    current = uninvited.has(panel) ? panel : null;
    if (current) stepAside();
    else show(panel, true);
  });
  // Before Combater hears of the new turn's window, and when it opens as the world loads.
  Hooks.on("updateCombat", holdBack);
  holdBack();
  Hooks.on("closeCombaterPanel", (panel) => {
    if (panel === current) current = null;
  });
  // The dock can appear after the window did.
  Hooks.on("renderDock", () => {
    if (current && !timer && dockShows()) stepAside();
  });
}
