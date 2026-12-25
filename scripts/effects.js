// The glowing portal under the tokens. Players see it only when the GM made the portal visible.
import { ENDPOINT_COLORS, MODULE_ID, isPortalOn, isPortalVisible, portalsInView } from "./regions.js";

const TURN_MS = 9000;
const PULSE_MS = 2600;
const ARMS = 5;

let effects = [];

export function clearPortalEffects() {
  canvas.app?.ticker.remove(animate);
  for (const { ring, swirl } of effects) {
    for (const graphics of [ring, swirl]) if (!graphics.destroyed) graphics.destroy();
  }
  effects = [];
}

export function refreshPortalEffects() {
  clearPortalEffects();
  if (!canvas.ready) return;
  const showHidden = game.user.isGM && game.settings.get(MODULE_ID, "showLabels");
  for (const region of portalsInView()) {
    const visible = isPortalVisible(region);
    if (visible || showHidden) effects.push(createEffect(region, visible));
  }
  if (effects.some(effect => effect.on) && !canvas.photosensitiveMode) canvas.app.ticker.add(animate);
}

function createEffect(region, visible) {
  const { center, width, height } = region.bounds;
  const radius = Math.min(width, height) / 2;
  const on = isPortalOn(region);
  const color = on ? Color.from(ENDPOINT_COLORS[region.getFlag(MODULE_ID, "endpoint")]) : 0x8b9290;
  const square = region.shapes[0]?.type === "rectangle";

  const ring = createGraphics(region, center, 0);
  const plate = size => square
    ? ring.drawRoundedRect(-radius * size, -radius * size, radius * size * 2, radius * size * 2, radius * 0.2)
    : ring.drawCircle(0, 0, radius * size);
  // Light around the portal, a dark opening, light from the middle
  for (let step = 0; step < 6; step++) {
    ring.beginFill(color, 0.07);
    plate(1.4 - step * 0.07);
    ring.endFill();
  }
  ring.beginFill(0x0b1416, 0.82);
  plate(0.97);
  ring.endFill();
  for (let step = 0; step < 6; step++) {
    ring.beginFill(color, 0.09);
    ring.drawCircle(0, 0, radius * (0.8 - step * 0.12));
    ring.endFill();
  }
  ring.lineStyle({ width: Math.max(3, radius * 0.1), color, alpha: 1 });
  plate(0.95);

  const swirl = createGraphics(region, center, 1);
  const bright = Color.from(color).mix(Color.from(0xffffff), 0.45);
  for (let arm = 0; arm < ARMS; arm++) drawArm(swirl, radius, arm * Math.PI * 2 / ARMS, color, bright);
  swirl.lineStyle(0).beginFill(bright, 0.95).drawCircle(0, 0, radius * 0.1).endFill();

  const strength = (visible ? 1 : 0.45) * (on ? 1 : 0.55);
  ring.alpha = swirl.alpha = strength;
  return { ring, swirl, on, strength };
}

/** A curved blade: wide near the middle, a point at the rim. */
function drawArm(graphics, radius, start, color, bright) {
  for (const [shade, alpha, scale] of [[color, 0.75, 1], [bright, 0.8, 0.4]]) {
    const outer = [];
    const inner = [];
    for (let step = 0; step <= 20; step++) {
      const along = step / 20;
      const distance = radius * (0.08 + 0.78 * along);
      const angle = start + along * Math.PI * 0.95;
      const half = 0.3 * scale * (1 - along) ** 0.8;
      outer.push(Math.cos(angle + half) * distance, Math.sin(angle + half) * distance);
      inner.unshift(Math.cos(angle - half) * distance, Math.sin(angle - half) * distance);
    }
    graphics.beginFill(shade, alpha).drawPolygon([...outer, ...inner]).endFill();
  }
}

function createGraphics(region, center, sort) {
  const { PrimaryGraphics } = foundry.canvas.primary;
  const graphics = new PrimaryGraphics({ name: `${MODULE_ID}.${region.id}.${sort}` });
  graphics.elevation = canvas.level?.elevation.base ?? 0;
  graphics.sortLayer = canvas.primary.constructor.SORT_LAYERS.DRAWINGS;
  graphics.sort = sort - 2; // Below drawings and tokens
  graphics.position.set(center.x, center.y);
  return canvas.primary.addChild(graphics);
}

function animate() {
  const now = performance.now();
  for (const { ring, swirl, on, strength } of effects) {
    if (!on || swirl.destroyed) continue;
    swirl.rotation = now / TURN_MS * Math.PI * 2;
    ring.alpha = strength * (0.85 + 0.15 * Math.sin(now / PULSE_MS * Math.PI * 2));
  }
}
