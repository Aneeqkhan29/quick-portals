import { MODULE_ID } from "./regions.js";

export function registerSettings(refresh) {
  const { NumberField } = foundry.data.fields;
  const worldSetting = { scope: "world", config: true };

  game.settings.register(MODULE_ID, "radius", {
    ...worldSetting,
    name: "Default portal radius",
    hint: "Radius in canvas pixels. A square portal is twice this value on each side.",
    type: new NumberField({ required: true, nullable: false, integer: true, min: 1, initial: 50 }),
    default: 50
  });
  game.settings.register(MODULE_ID, "shape", {
    ...worldSetting,
    name: "Portal shape",
    type: String,
    choices: { circle: "Circle", square: "Square" },
    default: "circle"
  });
  game.settings.register(MODULE_ID, "twoWay", {
    ...worldSetting,
    name: "Two-way portals",
    hint: "Enable travel between both endpoints. Turn this off to allow travel from Point A to Point B only.",
    type: Boolean,
    default: true
  });
  game.settings.register(MODULE_ID, "showLabels", {
    ...worldSetting,
    name: "Show GM portal labels",
    hint: "Display a small A or B over each Quick Portals endpoint on the canvas.",
    type: Boolean,
    default: true,
    onChange: refresh
  });
  // Remembered from the placement bar
  game.settings.register(MODULE_ID, "visible", { scope: "world", config: false, type: Boolean, default: true });
  game.settings.register(MODULE_ID, "askFirst", { scope: "world", config: false, type: Boolean, default: false });
}

export function renderSettingsHeader(_application, element) {
  const category = element.querySelector(`[data-category="${MODULE_ID}"].tab`);
  if (!category || category.querySelector(".quick-portals-settings-header")) return;

  const header = document.createElement("header");
  header.className = "quick-portals-settings-header";
  header.innerHTML = `
    <h3>Quick Portals</h3>
    <a href="https://discord.gg/hVHTsyXhCC" target="_blank" rel="noopener noreferrer">
      Join Discord / Request Features
    </a>
    
  `;
  category.prepend(header);
}
