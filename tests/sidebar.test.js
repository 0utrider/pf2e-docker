import assert from "node:assert/strict";
import { test } from "node:test";
import { lightSidebar, openSidebar } from "../scripts/foundry/sidebar.js";

const fake = (expanded = false) => {
  const calls = [];
  return { calls, expanded, expand() { calls.push("expand"); this.expanded = true; }, changeTab(tab, group) { calls.push(`${group}:${tab}`); } };
};

test("on load, the sidebar opens on the chat when the player asked for it", () => {
  const sidebar = fake();
  assert.equal(openSidebar(sidebar, true), true);
  assert.deepEqual(sidebar.calls, ["expand", "primary:chat"]);
});

test("left alone when the setting is off, already open, or there is no sidebar", () => {
  const off = fake();
  assert.equal(openSidebar(off, false), false);
  assert.deepEqual(off.calls, []);
  const open = fake(true);
  assert.equal(openSidebar(open, true), false, "an open sidebar keeps the tab it is on");
  assert.deepEqual(open.calls, []);
  assert.equal(openSidebar(null, true), false);
});

/** Foundry's sidebar as far as lightSidebar uses it: tabs with a list each, its hooks, and a clock that runs by hand. */
const page = (rows, active = "chat") => {
  const tabs = {};
  const list = (tab, names) => ({
    childNodes: [...names],
    isConnected: true,
    parentElement: { closest: () => null },
    get childElementCount() { return this.childNodes.length; },
    closest: () => ({ classList: { contains: () => tabs.active === tab } }),
    replaceChildren(...nodes) { this.childNodes = nodes; },
  });
  const lists = Object.fromEntries(Object.entries(rows).map(([tab, names]) => [tab, list(tab, names)]));
  tabs.active = active;
  const hooks = {};
  const due = [];
  const call = (name) => hooks[name]?.forEach((fn) => fn());
  return {
    lists,
    due,
    options: {
      doc: { querySelectorAll: () => Object.entries(lists).filter(([tab]) => tab !== tabs.active).map(([, l]) => l) },
      hooks: { on: (name, fn) => (hooks[name] ??= []).push(fn) },
      later: (fn) => due.push(fn),
    },
    open(tab) { tabs.active = tab; call("changeSidebarTab"); },
    redraw(tab, names) { lists[tab].isConnected = false; lists[tab] = list(tab, names); call("renderAbstractSidebarTab"); },
    pass() { for (const fn of due.splice(0)) fn(); },
    shown: () => Object.fromEntries(Object.entries(lists).map(([tab, l]) => [tab, l.childNodes.join()])),
  };
};

test("the lists of the tabs out of view leave the page, and come back when their tab opens", () => {
  const p = page({ actors: ["a", "b"], playlists: ["p"] });
  lightSidebar(p.options).set(true);
  assert.deepEqual(p.shown(), { actors: "a,b", playlists: "p" }, "not in the middle of loading");
  p.pass();
  assert.deepEqual(p.shown(), { actors: "", playlists: "" });
  p.open("actors");
  assert.deepEqual(p.shown(), { actors: "a,b", playlists: "" }, "at once, not a second later");
  p.open("playlists");
  assert.deepEqual(p.shown(), { actors: "a,b", playlists: "p" }, "a search still running can finish");
  p.pass();
  assert.deepEqual(p.shown(), { actors: "", playlists: "p" });
});

test("a list Foundry redrew out of view is the one that comes back", () => {
  const p = page({ actors: ["old"] });
  lightSidebar(p.options).set(true);
  p.pass();
  p.redraw("actors", ["new", "newer"]);
  p.pass();
  assert.deepEqual(p.shown(), { actors: "" });
  p.open("actors");
  assert.deepEqual(p.shown(), { actors: "new,newer" });
});

test("a list something else filled in the meantime is left as it is", () => {
  const p = page({ actors: ["old"] });
  lightSidebar(p.options).set(true);
  p.pass();
  p.lists.actors.childNodes = ["theirs"];
  p.open("actors");
  assert.deepEqual(p.shown(), { actors: "theirs" });
});

test("turning the setting off brings every list back, and on again takes them away", () => {
  const p = page({ actors: ["a"], playlists: ["p"] });
  const light = lightSidebar(p.options);
  light.set(false);
  p.pass();
  assert.deepEqual(p.shown(), { actors: "a", playlists: "p" });
  light.set(true);
  p.pass();
  light.set(false);
  assert.deepEqual(p.shown(), { actors: "a", playlists: "p" });
  p.open("actors");
  p.redraw("playlists", ["p2"]);
  p.pass();
  assert.deepEqual(p.shown(), { actors: "a", playlists: "p2" });
  light.set(true);
  p.pass();
  assert.deepEqual(p.shown(), { actors: "a", playlists: "" });
});

test("many redraws at once are one round of work", () => {
  const p = page({ actors: ["a"] });
  lightSidebar(p.options).set(true);
  for (let i = 0; i < 5; i++) p.redraw("actors", [i]);
  assert.equal(p.due.length, 1);
});
