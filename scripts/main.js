import {
  MODULE_ID, clearPortalLabels, createPortalPair, endpointsOverlap, refreshPortalLabels
} from "./regions.js";
import { registerSettings, renderSettingsHeader } from "./settings.js";
import { installCrossSceneHandoff } from "./cross-scene.js";
import { clearPortalEffects, refreshPortalEffects } from "./effects.js";
import { closePortalBar, createToggle, listenForPortalClicks, refreshPortalBar } from "./controls.js";

class PortalPlacement {
  #session = null;

  get active() {
    return Boolean(this.#session);
  }

  toggle() {
    if (!game.user.isGM) return;
    if (this.#session) {
      if (!this.#session.saving) this.#finish();
      return;
    }
    if (!canvas.ready || canvas.loading || !canvas.level) return;
    closePortalBar();

    const controller = new AbortController();
    const hud = document.createElement("div");
    hud.className = "quick-portals-placement";
    hud.setAttribute("role", "group");
    hud.setAttribute("aria-label", "Quick Portals placement");
    hud.innerHTML = `
      <span class="quick-portals-status" role="status"></span>
      <span class="quick-portals-toggles"></span>
      <button type="button" data-destination hidden>Choose another Scene</button>
      <button type="button" data-cancel>Cancel</button>
    `;
    const session = this.#session = {
      controller, hud, scene: canvas.scene, level: canvas.level.id,
      settings: {
        radius: game.settings.get(MODULE_ID, "radius"),
        shape: game.settings.get(MODULE_ID, "shape"),
        twoWay: game.settings.get(MODULE_ID, "twoWay"),
        visible: game.settings.get(MODULE_ID, "visible"),
        askFirst: game.settings.get(MODULE_ID, "askFirst")
      }
    };
    hud.querySelector("[data-destination]").addEventListener("click", () => this.#chooseScene(session));
    hud.querySelector("[data-cancel]").addEventListener("click", () => this.#finish());
    this.#renderToggles(session);
    document.body.append(hud);
    canvas.app.view.classList.add("quick-portals-placing");
    this.#updateStatus(session, "Click Point A on the map.");

    const options = { capture: true, signal: controller.signal };
    document.addEventListener("pointerdown", event => this.#onPointerDown(event, session), options);
    document.addEventListener("pointerup", event => this.#onPointerUp(event, session), options);
    document.addEventListener("pointercancel", () => { session.press = null; }, options);
    window.addEventListener("blur", () => { session.press = null; }, options);
    window.addEventListener("keydown", event => {
      if (event.key !== "Escape" || session.dialog || session.saving) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.#finish();
    }, options);
  }

  onCanvasTearDown(nextScene) {
    const session = this.#session;
    if (!session || session.saving || (session.switching && session.switching === nextScene)) return;
    this.#finish();
  }

  /** The choices for this portal. They are remembered for the next one. */
  #renderToggles(session) {
    const { settings } = session;
    session.hud.querySelector(".quick-portals-toggles").replaceChildren(...["twoWay", "visible", "askFirst"].map(name =>
      createToggle(name, settings[name], () => {
        if (session.saving) return;
        settings[name] = !settings[name];
        this.#renderToggles(session);
        session.hud.querySelector(`[data-toggle="${name}"]`).focus();
        game.settings.set(MODULE_ID, name, settings[name]).catch(error => this.#reportError(error));
      })));
  }

  #updateStatus(session, message) {
    session.hud.querySelector(".quick-portals-status").textContent = message;
    const chooseScene = session.hud.querySelector("[data-destination]");
    chooseScene.hidden = !session.origin || !game.scenes.some(scene => scene !== session.scene);
    chooseScene.disabled = Boolean(session.switching || session.dialog || session.saving);
    session.hud.querySelector("[data-cancel]").disabled = Boolean(session.saving);
  }

  #finish() {
    const session = this.#session;
    this.#session = null;
    session.controller.abort();
    session.hud.remove();
    canvas.app.view.classList.remove("quick-portals-placing");
    if (session.dialog) void session.dialog.close();
  }

  #onPointerDown(event, session) {
    if (event.button !== 0 || !event.isPrimary || event.target !== canvas.app.view) return;
    if (session.dialog || session.switching || session.saving || !canvas.ready || canvas.loading) return;
    if (canvas.scene !== session.scene || canvas.level?.id !== session.level) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    session.press = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  #onPointerUp(event, session) {
    const press = session.press;
    if (!press || event.button !== 0 || event.pointerId !== press.id) return;
    session.press = null;
    if (event.target !== canvas.app.view) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) return;
    if (session.dialog || session.switching || !canvas.ready || canvas.loading) return;
    if (canvas.scene !== session.scene || canvas.level?.id !== session.level) return;

    const point = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
    if (!canvas.dimensions.sceneRect.contains(point.x, point.y)) {
      ui.notifications.warn("Quick Portals: Choose a point inside the map.");
      return;
    }
    const endpoint = { ...point, scene: session.scene, level: session.level };
    if (!session.origin) {
      session.origin = endpoint;
      this.#updateStatus(session, "Point A set. Click Point B on the map.");
    } else {
      const { radius, shape } = session.settings;
      if (endpointsOverlap(session.origin, endpoint, radius, shape)) {
        ui.notifications.warn("Quick Portals: Choose a Point B farther from Point A so the Regions do not overlap.");
        return;
      }
      void this.#save(session, endpoint);
    }
  }

  #chooseScene(session) {
    const scenes = game.scenes.filter(scene => scene !== session.scene)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!scenes.length) return;

    const content = document.createElement("div");
    content.innerHTML = `
      <p>Choose a Scene, then click Point B on its map.</p>
      <label for="quick-portals-destination">Destination Scene</label>
      <select id="quick-portals-destination" name="scene"></select>
    `;
    const select = content.querySelector("select");
    for (const scene of scenes) select.add(new Option(scene.name, scene.id));

    const { DialogV2 } = foundry.applications.api;
    let destinationId;
    const dialog = session.dialog = new DialogV2({
      id: "quick-portals-scene-picker",
      window: { title: "Choose Portal Destination", icon: "fa-solid fa-door-open" },
      position: { width: 380 },
      modal: true,
      content,
      buttons: [
        { action: "cancel", label: "Cancel" },
        {
          action: "view", label: "View Scene", default: true,
          callback: (_event, button) => { destinationId = button.form.elements.scene.value; }
        }
      ]
    });
    dialog.addEventListener("close", () => {
      if (this.#session !== session) return;
      session.dialog = null;
      this.#updateStatus(session, "Click Point B on the map.");
      if (destinationId) void this.#viewScene(session, destinationId);
    }, { once: true });
    this.#updateStatus(session, "Choose the Scene for Point B.");
    void dialog.render({ force: true }).catch(error => {
      if (this.#session !== session) return;
      session.dialog = null;
      this.#updateStatus(session, "Click Point B on the map.");
      this.#reportError(error);
    });
  }

  async #viewScene(session, destinationId) {
    const destination = game.scenes.get(destinationId);
    if (!destination) {
      ui.notifications.warn("Quick Portals: The selected Scene is no longer available.");
      return;
    }
    session.switching = destination;
    this.#updateStatus(session, "Loading the destination Scene…");
    try {
      await destination.view({ transition: { type: null } });
      if (!canvas.ready || canvas.scene !== destination || !canvas.level) {
        throw new Error("Foundry could not open the destination Scene.");
      }
      session.scene = destination;
      session.level = canvas.level.id;
    } catch (error) {
      if (this.#session !== session) return;
      this.#reportError(error);
      if (!canvas.ready || canvas.scene !== session.scene || canvas.level?.id !== session.level) this.#finish();
    } finally {
      session.switching = null;
      if (this.#session === session) this.#updateStatus(session, "Click Point B on the map.");
    }
  }

  async #save(session, destination) {
    session.saving = true;
    this.#updateStatus(session, "Creating portal Regions…");
    try {
      await createPortalPair(session.origin, destination, session.settings);
      ui.notifications.info(session.settings.twoWay
        ? "Quick Portals: Two-way portal created."
        : "Quick Portals: One-way portal created from A to B.");
    } catch (error) {
      this.#reportError(error);
    } finally {
      this.#finish();
    }
  }

  #reportError(error) {
    console.error("Quick Portals", error);
    ui.notifications.error(`Quick Portals: ${error.message}`);
  }
}

const placement = new PortalPlacement();

Hooks.once("init", () => {
  registerSettings(refresh);
  installCrossSceneHandoff({
    client: { get user() { return game.user; }, get users() { return game.users; }, queries: CONFIG.queries },
    backend: CONFIG.DatabaseBackend,
    events: foundry.data.regionBehaviors.TeleportTokenRegionBehaviorType.events,
    moveIn: CONST.REGION_EVENTS.TOKEN_MOVE_IN,
    regionPrototype: foundry.documents.RegionDocument.prototype,
    resolveUuid: foundry.utils.fromUuidSync,
    hooks: Hooks
  });
});
Hooks.on("renderSettingsConfig", renderSettingsHeader);
Hooks.on("getSceneControlButtons", controls => {
  if (!game.user.isGM) return;
  const control = controls.regions ?? controls.tokens;
  if (!control) return;

  control.tools[MODULE_ID] = {
    name: MODULE_ID,
    title: "Create 2-Click Portal",
    icon: "fa-solid fa-door-open",
    order: Math.max(0, ...Object.values(control.tools).map(tool => tool.order ?? 0)) + 1,
    button: true,
    visible: true,
    onChange: () => placement.toggle()
  };
});

function refresh() {
  refreshPortalLabels();
  refreshPortalEffects();
}

Hooks.once("ready", () => listenForPortalClicks(() => placement.active));
Hooks.on("canvasReady", refresh);
Hooks.on("canvasTearDown", (_canvas, options) => {
  placement.onCanvasTearDown(options?.nextScene);
  closePortalBar();
  clearPortalLabels();
  clearPortalEffects();
});
for (const action of ["create", "update", "delete"]) {
  Hooks.on(`${action}Region`, region => {
    // A portal can lead to another Scene, so a change there can matter here too
    if (!region.getFlag(MODULE_ID, "endpoint")) return;
    refresh();
    refreshPortalBar(action === "delete" ? region : undefined);
  });
  Hooks.on(`${action}RegionBehavior`, behavior => {
    if (!behavior.parent?.getFlag(MODULE_ID, "endpoint")) return;
    refresh();
    refreshPortalBar();
  });
}
