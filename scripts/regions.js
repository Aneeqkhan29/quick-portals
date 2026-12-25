export const MODULE_ID = "quick-portals";

export const ENDPOINT_COLORS = { A: "#5cbdb0", B: "#e5b970" };

export function endpointsOverlap(a, b, radius, shape) {
  if (a.scene !== b.scene || a.level !== b.level) return false;
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  const diameter = radius * 2;
  return shape === "square" ? dx < diameter && dy < diameter : Math.hypot(dx, dy) < diameter;
}

function regionData(point, endpoint, pairNumber, { radius, shape, visible = false }) {
  const { x, y, level } = point;
  const regionShape = shape === "square"
    ? { type: "rectangle", x: x - radius, y: y - radius, width: radius * 2, height: radius * 2 }
    : { type: "circle", x, y, radius };

  return {
    name: `Quick Portal ${pairNumber} ${endpoint}`,
    color: ENDPOINT_COLORS[endpoint],
    levels: [level],
    shapes: [regionShape],
    flags: { [MODULE_ID]: { endpoint, visible } }
  };
}

function linkRegion(source, destination, { askFirst = false, disabled = false } = {}) {
  return source.createEmbeddedDocuments("RegionBehavior", [{
    name: `Teleport to ${destination.name}`,
    type: "teleportToken",
    disabled,
    system: {
      destinations: [destination.uuid],
      placement: "center",
      snap: false,
      choice: askFirst,
      transition: { type: "fade", duration: 500 }
    }
  }]);
}

export async function createPortalPair(a, b, settings) {
  for (const { scene, level } of [a, b]) {
    if (game.scenes.get(scene.id) !== scene || !scene.levels.has(level)) {
      throw new Error("A selected Scene or level no longer exists.");
    }
  }

  const scenes = new Set([a.scene, b.scene]);
  const names = new Set([...scenes].flatMap(scene => scene.regions.map(region => region.name)));
  let pairNumber = 1;
  while (names.has(`Quick Portal ${pairNumber} A`) || names.has(`Quick Portal ${pairNumber} B`)) pairNumber++;
  const sourceData = regionData(a, "A", pairNumber, settings);
  const destinationData = regionData(b, "B", pairNumber, settings);
  const created = [];

  try {
    if (a.scene === b.scene) {
      created.push(...await a.scene.createEmbeddedDocuments("Region", [sourceData, destinationData]));
    } else {
      created.push(...await a.scene.createEmbeddedDocuments("Region", [sourceData]));
      if (created.length !== 1) throw new Error("Foundry did not create Point A.");
      created.push(...await b.scene.createEmbeddedDocuments("Region", [destinationData]));
    }
    if (created.length !== 2) throw new Error("Foundry did not create both Regions.");

    const [source, destination] = created;
    if (!(await linkRegion(source, destination, settings)).length) throw new Error("Foundry did not link Point A.");
    if (settings.twoWay && !(await linkRegion(destination, source, settings)).length) {
      throw new Error("Foundry did not link Point B.");
    }
  } catch (error) {
    const cleanup = await Promise.allSettled([...scenes].map(async scene => {
      const ids = created.filter(region => region.parent === scene && scene.regions.has(region.id))
        .map(region => region.id);
      if (ids.length) await scene.deleteEmbeddedDocuments("Region", ids);
      if (ids.some(id => scene.regions.has(id))) throw new Error(`Could not clean up Regions in ${scene.name}.`);
    }));
    if (cleanup.some(result => result.status === "rejected")) {
      throw new AggregateError([error, ...cleanup.filter(result => result.status === "rejected").map(result => result.reason)],
        "Portal setup failed and some Regions could not be removed. Check the affected Scenes.");
    }
    throw error;
  }
}

/* Existing portals */

const isEndpoint = region => ["A", "B"].includes(region?.getFlag(MODULE_ID, "endpoint"));
const findLinks = region => region?.behaviors.filter(behavior => behavior.type === "teleportToken") ?? [];

function findDestination(region) {
  for (const behavior of findLinks(region)) {
    for (const uuid of behavior.system.destinations) {
      const destination = foundry.utils.fromUuidSync(uuid, { relative: behavior });
      if (isEndpoint(destination)) return destination;
    }
  }
}

/** Point B of a one-way portal has no link of its own, so look for the Region that leads to it. */
export function findPortalPair(region) {
  const other = findDestination(region) ?? game.scenes.contents.flatMap(scene => scene.regions.contents)
    .find(candidate => candidate !== region && isEndpoint(candidate) && findDestination(candidate) === region);
  return region.getFlag(MODULE_ID, "endpoint") === "A" ? { a: region, b: other } : { a: other, b: region };
}

const pairLinks = ({ a, b }) => [...findLinks(a), ...findLinks(b)];

export const isPortalVisible = region => region.getFlag(MODULE_ID, "visible") === true;
export const isPortalOn = region => pairLinks(findPortalPair(region)).some(behavior => !behavior.disabled);
export const isTwoWay = ({ a, b }) => findLinks(a).length > 0 && findLinks(b).length > 0;
export const portalAsksFirst = pair => pairLinks(pair).some(behavior => behavior.system.choice);

// Foundry writes the id into the changes it is given, so every update needs its own copy
const updateLinks = (pair, changes) => Promise.all(pairLinks(pair).map(behavior => behavior.update({ ...changes })));
export const setPortalOn = (pair, on) => updateLinks(pair, { disabled: !on });
export const setPortalAsksFirst = (pair, askFirst) => updateLinks(pair, { "system.choice": askFirst });
export const setPortalVisible = ({ a, b }, visible) =>
  Promise.all([a, b].map(region => region.setFlag(MODULE_ID, "visible", visible)));

export async function setPortalTwoWay(pair, twoWay) {
  const { a, b } = pair;
  if (!twoWay) {
    await b.deleteEmbeddedDocuments("RegionBehavior", findLinks(b).map(behavior => behavior.id));
    if (!findLinks(a).length) await linkRegion(a, b);
    return;
  }
  const options = { askFirst: portalAsksFirst(pair), disabled: !isPortalOn(a) };
  if (!findLinks(a).length) await linkRegion(a, b, options);
  if (!findLinks(b).length) await linkRegion(b, a, options);
}

export async function deletePortalPair({ a, b }) {
  if (a && b && a.parent === b.parent) return a.parent.deleteEmbeddedDocuments("Region", [a.id, b.id]);
  for (const region of [a, b]) if (region) await region.delete();
}

/** The portal ends on the level that is on screen. */
export function portalsInView() {
  return canvas.scene.regions.filter(region => isEndpoint(region) && region.area > 0
    && (!region.levels.size || region.levels.has(canvas.level.id)));
}

/* The A and B marks, for the GM only */

const LABEL_RADIUS = 13;
let labels;

export function clearPortalLabels() {
  labels?.destroy({ children: true });
  labels = undefined;
}

export function portalLabelAt({ x, y }) {
  return labels?.children.find(mark => Math.hypot(mark.x - x, mark.y - y) <= LABEL_RADIUS * mark.scale.x * 1.2)?.region;
}

export function refreshPortalLabels() {
  clearPortalLabels();
  if (!game.user.isGM || !canvas.ready || !game.settings.get(MODULE_ID, "showLabels")) return;

  labels = canvas.interface.addChild(new PIXI.Container());
  labels.eventMode = "none";
  for (const region of portalsInView()) {
    const endpoint = region.getFlag(MODULE_ID, "endpoint");
    const mark = labels.addChild(new PIXI.Container());
    mark.region = region;
    mark.addChild(new PIXI.Graphics())
      .lineStyle(2, ENDPOINT_COLORS[endpoint], 1).beginFill(0x182022, 0.95).drawCircle(0, 0, LABEL_RADIUS).endFill();
    const text = mark.addChild(new PIXI.Text(endpoint, {
      fill: ENDPOINT_COLORS[endpoint], fontFamily: "sans-serif", fontSize: 32, fontWeight: "bold"
    }));
    text.anchor.set(0.5);
    text.scale.set(0.5);
    const scale = Math.max(1, canvas.dimensions.size / 100);
    mark.scale.set(scale);
    // Just above the portal, so a token standing on it does not cover the mark
    mark.position.set(region.bounds.center.x, region.bounds.top - LABEL_RADIUS * scale);
  }
}
