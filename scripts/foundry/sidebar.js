/**
 * Opens Foundry's sidebar on the chat, for a player who wants it open from the start. An open sidebar keeps the
 * tab it is on. True when it opened it.
 */
export function openSidebar(sidebar, wanted) {
  if (!wanted || !sidebar || sidebar.expanded) return false;
  sidebar.expand();
  sidebar.changeTab?.("chat", "primary");
  return true;
}

/**
 * Keeps the lists of the sidebar tabs out of view off the page. Foundry leaves every tab's list on it, and in a world
 * with thousands of sounds and actors that costs frames all the time (35 a second instead of 120 in one such world).
 * A list comes back the moment its tab opens. `set(false)` brings them all back.
 */
export function lightSidebar({ doc = document, hooks = Hooks, later = (fn) => setTimeout(fn, 1000) } = {}) {
  const away = new Map(); // a list -> its rows
  let on = false;
  let waiting = false;
  const bringBack = (all) => {
    for (const [list, rows] of away) {
      // Foundry redrew this list: the new one has its own rows.
      if (!list.isConnected) away.delete(list);
      else if (all || list.closest(".tab")?.classList.contains("active")) {
        away.delete(list);
        if (!list.childElementCount) list.replaceChildren(...rows);
      }
    }
  };
  const takeAway = () => {
    waiting = false;
    if (!on) return;
    bringBack(false);
    for (const list of doc.querySelectorAll("#sidebar-content > .tab:not(.active) .directory-list")) {
      if (!list.childElementCount || list.parentElement?.closest(".directory-list")) continue;
      away.set(list, [...list.childNodes]);
      list.replaceChildren();
    }
  };
  // Not at once: a search typed just before leaving the tab still goes through its rows.
  const soon = () => {
    if (!on || waiting) return;
    waiting = true;
    later(takeAway);
  };
  hooks.on("changeSidebarTab", () => {
    bringBack(false);
    soon();
  });
  hooks.on("renderAbstractSidebarTab", soon);
  return {
    set(value) {
      on = Boolean(value);
      if (on) soon();
      else bringBack(true);
    },
  };
}
