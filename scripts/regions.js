export const MODULE_ID = "quick-portals";

const ENDPOINT_COLORS = { A: "#5cbdb0", B: "#e5b970" };

export function endpointsOverlap(a, b, radius, shape) {
  if (a.scene !== b.scene || a.level !== b.level) return false;
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  const diameter = radius * 2;
  return shape === "square" ? dx < diameter && dy < diameter : Math.hypot(dx, dy) < diameter;
}

function regionData(point, endpoint, pairNumber, { radius, shape }) {
  const { x, y, level } = point;
  const regionShape = shape === "square"
    ? { type: "rectangle", x: x - radius, y: y - radius, width: radius * 2, height: radius * 2 }
    : { type: "circle", x, y, radius };

  return {
    name: `Quick Portal ${pairNumber} ${endpoint}`,
    color: ENDPOINT_COLORS[endpoint],
    levels: [level],
    shapes: [regionShape],
    flags: { [MODULE_ID]: { endpoint } }
  };
}

function linkRegion(source, destination) {
  return source.createEmbeddedDocuments("RegionBehavior", [{
    name: `Teleport to ${destination.name}`,
    type: "teleportToken",
    system: {
      destinations: [destination.uuid],
      placement: "center",
      snap: false,
      choice: false,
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
    if (!(await linkRegion(source, destination)).length) throw new Error("Foundry did not link Point A.");
    if (settings.twoWay && !(await linkRegion(destination, source)).length) {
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

let labels;

export function clearPortalLabels() {
  labels?.destroy({ children: true });
  labels = undefined;
}

export function refreshPortalLabels() {
  clearPortalLabels();
  if (!game.user.isGM || !canvas.ready || !game.settings.get(MODULE_ID, "showLabels")) return;

  labels = canvas.interface.addChild(new PIXI.Container());
  labels.eventMode = "none";
  for (const region of canvas.scene.regions) {
    const endpoint = region.getFlag(MODULE_ID, "endpoint");
    if ((endpoint !== "A" && endpoint !== "B") || !region.active || region.area <= 0) continue;
    if (region.levels.size && !region.levels.has(canvas.level.id)) continue;
    const label = new PIXI.Text(endpoint, {
      fill: ENDPOINT_COLORS[endpoint],
      fontFamily: "sans-serif",
      fontSize: 14,
      fontWeight: "bold",
      stroke: "#182022",
      strokeThickness: 4
    });
    label.anchor.set(0.5);
    label.position.copyFrom(region.bounds.center);
    labels.addChild(label);
  }
}
