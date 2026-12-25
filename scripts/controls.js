// The small bar that opens when the GM clicks the A or B mark of a portal.
import {
  MODULE_ID, deletePortalPair, findPortalPair, isPortalOn, isPortalVisible, isTwoWay, portalAsksFirst,
  portalLabelAt, setPortalAsksFirst, setPortalOn, setPortalTwoWay, setPortalVisible
} from "./regions.js";

const TWO_WAY = "Two-way portals";
export const TOGGLES = {
  twoWay: { icon: ["fa-arrow-right", "fa-arrow-right-arrow-left"], label: TWO_WAY },
  visible: { icon: ["fa-eye-slash", "fa-eye"], label: "SIDEBAR.PLACEABLES.ACTIONS.Visible" },
  askFirst: { icon: ["fa-circle-question", "fa-circle-question"], label: "BEHAVIOR.TYPES.teleportToken.FIELDS.choice.label" },
  on: { icon: ["fa-power-off", "fa-power-off"], label: "CONTROLS.CommonOnOff" }
};

export function createIconButton(icon, label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "quick-portals-icon";
  button.dataset.tooltip = "";
  button.ariaLabel = game.i18n.localize(label);
  const image = document.createElement("i");
  image.className = `fa-solid ${icon}`;
  image.inert = true;
  button.append(image);
  button.addEventListener("click", onClick);
  return button;
}

export function createToggle(name, pressed, onClick) {
  const { icon, label } = TOGGLES[name];
  const button = createIconButton(icon[Number(pressed)], label, onClick);
  button.dataset.toggle = name;
  button.setAttribute("aria-pressed", pressed);
  return button;
}

let bar = null;

export function closePortalBar() {
  bar?.element.remove();
  bar = null;
}

/** Close the bar when one of its two Regions is gone. Redraw it when they changed. */
export function refreshPortalBar(deletedRegion) {
  if (!bar) return;
  if (deletedRegion && (deletedRegion === bar.region || deletedRegion === bar.pair.a || deletedRegion === bar.pair.b)) closePortalBar();
  else if (!bar.busy) render();
}

function openPortalBar(region) {
  closePortalBar();
  const element = document.createElement("div");
  element.className = "quick-portals-placement";
  element.setAttribute("role", "group");
  bar = { element, region, pair: null, busy: false };
  render();
  document.body.append(element);
}

function render() {
  const { element, region } = bar;
  const pair = bar.pair = findPortalPair(region);
  const complete = Boolean(pair.a && pair.b);
  const name = document.createElement("span");
  name.className = "quick-portals-status";
  name.textContent = region.name.replace(/ [AB]$/, "");
  element.setAttribute("aria-label", name.textContent);

  const toggle = (key, pressed, change) => {
    const button = createToggle(key, pressed, () => run(() => change(pair, !pressed)));
    button.disabled = bar.busy || !complete;
    return button;
  };
  const remove = createIconButton("fa-trash", "COMMON.Delete", () => run(() => confirmDelete(pair, name.textContent)));
  remove.disabled = bar.busy;
  const focused = element.contains(document.activeElement) ? document.activeElement.dataset.toggle : null;
  element.replaceChildren(
    name,
    toggle("twoWay", isTwoWay(pair), setPortalTwoWay),
    toggle("visible", isPortalVisible(region), setPortalVisible),
    toggle("askFirst", portalAsksFirst(pair), setPortalAsksFirst),
    toggle("on", isPortalOn(region), setPortalOn),
    remove,
    createIconButton("fa-xmark", "COMMON.Close", closePortalBar)
  );
  if (focused) element.querySelector(`[data-toggle="${focused}"]`)?.focus();
}

async function run(action) {
  const current = bar;
  if (!current || current.busy) return;
  current.busy = true;
  try {
    await action();
  } catch (error) {
    console.error("Quick Portals", error);
    ui.notifications.error(`Quick Portals: ${error.message}`);
  } finally {
    current.busy = false;
    if (bar === current) render();
  }
}

async function confirmDelete(pair, name) {
  const paragraph = document.createElement("p");
  paragraph.textContent = game.i18n.localize("COMMON.AreYouSure");
  const confirmed = await foundry.applications.api.DialogV2.confirm({
    window: { title: `${game.i18n.localize("COMMON.Delete")}: ${name}`, icon: "fa-solid fa-trash" },
    content: paragraph.outerHTML,
    modal: true
  });
  if (!confirmed) return;
  await deletePortalPair(pair);
  closePortalBar();
}

/** Clicks on a mark are ours. A token under the pointer always wins, so it can still be moved. */
export function listenForPortalClicks(isPlacing) {
  let swallow = null;
  document.addEventListener("pointerdown", event => {
    swallow = null;
    if (event.button !== 0 || !event.isPrimary || event.target !== canvas.app?.view) return;
    if (!game.user.isGM || !canvas.ready || canvas.loading || isPlacing() || canvas.tokens.hover) return;
    const region = portalLabelAt(canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY }));
    if (!region) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    swallow = event.pointerId;
    openPortalBar(region);
  }, { capture: true });
  document.addEventListener("pointerup", event => {
    if (swallow === null || event.pointerId !== swallow) return;
    swallow = null;
    if (event.target === canvas.app?.view) event.stopImmediatePropagation();
  }, { capture: true });
  window.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !bar || bar.busy) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    closePortalBar();
  }, { capture: true });
}
