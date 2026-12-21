import { MODULE_ID } from "./regions.js";

const HANDOFF_QUERY = `${MODULE_ID}.movementHandoff`;
const QUERY_TIMEOUT = 8000;
const LOCK_TIMEOUT = 30000;
const STALE_DRAG_TIMEOUT = 30000;
const cancelled = Symbol("Portal movement superseded");
// Draft UI text for human authorship before Foundry submission.
const HANDOFF_WARNING = "Quick Portals could not confirm a safe transfer. Check with your GM before trying again.";

/**
 * Foundry 14.371 may delete the source token on the GM before the moving client's
 * fire-and-forget stopMovement update has arrived. Fence that update and other
 * in-flight movement before invoking the native transfer.
 */
export function installCrossSceneHandoff({
  client, backend, events, moveIn, regionPrototype, resolveUuid, hooks,
  notify = message => ui.notifications.warn(message)
}) {
  const pendingWrites = new WeakMap();
  const locks = new WeakMap();
  const failedStops = new WeakMap();
  const activeEvents = new WeakMap();
  const recentTransfers = new WeakMap();
  const warnedMovements = new WeakMap();
  const update = backend.update;
  const onMoveIn = events[moveIn];
  const teleportToken = regionPrototype.teleportToken;

  if (typeof onMoveIn !== "function" || typeof teleportToken !== "function") return;

  function canTransfer(user) {
    return user.can("TOKEN_CREATE") && user.can("TOKEN_DELETE");
  }

  function crossSceneDestination(behavior) {
    if (!behavior?.active || behavior.type !== "teleportToken") return;
    const { choice, destinations } = behavior.system;
    if (choice || destinations.size !== 1) return;
    const source = behavior.region;
    const endpoint = source.getFlag(MODULE_ID, "endpoint");
    if (endpoint !== "A" && endpoint !== "B") return;

    const [uuid] = destinations;
    const destination = resolveUuid(uuid, { relative: behavior });
    const opposite = endpoint === "A" ? "B" : "A";
    if (destination?.parent !== source.parent && destination?.getFlag(MODULE_ID, "endpoint") === opposite) {
      return destination;
    }
  }

  function current(token, context) {
    return token.parent.tokens.get(token.id) === token
      && token.movement.id === context.movementId
      && token.regions.has(context.behavior.region)
      && crossSceneDestination(context.behavior) === context.destination;
  }

  function warnOnce(token, movementId) {
    if (warnedMovements.get(token) === movementId) return;
    warnedMovements.set(token, movementId);
    notify(HANDOFF_WARNING);
  }

  function release(token, lock) {
    if (locks.get(token) !== lock) return;
    clearTimeout(lock.timer);
    locks.delete(token);
  }

  hooks.on("deleteToken", (token, options) => {
    const lock = locks.get(token);
    if (!lock) return;
    const replacement = options?.replacements?.[token.id];
    if (replacement?.startsWith("Scene.") && !replacement.startsWith(`${token.parent.uuid}.Token.`)) {
      let transfers = recentTransfers.get(token.parent);
      if (!transfers) recentTransfers.set(token.parent, transfers = new Map());
      const now = Date.now();
      for (const [id, expiry] of transfers) {
        if (expiry <= now) transfers.delete(id);
      }
      // Foundry can still submit a drop from the old canvas after its token
      // collection has processed the transfer's delete response.
      transfers.set(token.id, now + STALE_DRAG_TIMEOUT);
    }
    release(token, lock);
  });

  function prepare(token, context) {
    if (!current(token, context) || failedStops.get(token) === context.movementId) return;
    const previous = locks.get(token);
    if (previous) {
      if (previous.movementId === context.movementId) return previous;
      release(token, previous);
    }

    const lock = { movementId: context.movementId };
    lock.timer = setTimeout(() => {
      release(token, lock);
      if (token.movement.user.isSelf && current(token, context)) warnOnce(token, context.movementId);
    }, LOCK_TIMEOUT);
    locks.set(token, lock);
    // The mover must stop its own movement. The backend wrapper below captures
    // the acknowledgement from the synchronous stopMovement call.
    if (token.movement.user.isSelf) {
      lock.allowStop = true;
      try {
        token.stopMovement();
      } catch (error) {
        lock.stopAcknowledgement = Promise.resolve(false);
        console.error("Quick Portals could not stop the source movement", error);
      } finally {
        lock.allowStop = false;
      }
    }
    lock.ready = Promise.all([
      Promise.allSettled(pendingWrites.get(token) ?? []),
      lock.stopAcknowledgement ?? true
    ]).then(([, stopped]) => {
      if (!stopped) failedStops.set(token, context.movementId);
      return stopped && locks.get(token) === lock && current(token, context);
    });
    return lock;
  }

  backend.update = function updateTokenDocuments(documentClass, operation, ...args) {
    const scene = operation.parent;
    if (documentClass.documentName !== "Token" || !scene?.tokens || scene.pack || operation.dryRun) {
      return update.call(this, documentClass, operation, ...args);
    }

    const tokens = new Set();
    const residualUpdates = [];
    const filteredIds = new Set();
    const { _stopMovement, _pauseMovement, _resumeMovement, movement } = operation;
    const hasMovementControl = _stopMovement || _pauseMovement || _resumeMovement;
    let stopping;
    const updates = operation.updates.flatMap(changes => {
      const token = scene.tokens.get(changes._id);
      const lock = locks.get(token);
      const recentTransfer = !token && recentTransfers.get(scene)?.get(changes._id) > Date.now();
      if (lock?.allowStop && _stopMovement === lock.movementId) {
        stopping = { lock, token };
      } else if (lock || recentTransfer) {
        const nonMovement = Object.fromEntries(Object.entries(changes).filter(([key]) =>
          !documentClass.MOVEMENT_FIELDS.includes(key.split(".", 1)[0].replace(/^-=/, ""))));
        if (hasMovementControl || movement?.[changes._id]
          || Object.keys(nonMovement).length !== Object.keys(changes).length) {
          filteredIds.add(changes._id);
          // A stale drag cannot update the deleted document. A live document
          // can still receive its non-movement fields.
          if (!token || Object.keys(nonMovement).length <= 1) return [];
          if (hasMovementControl) {
            residualUpdates.push(nonMovement);
            return [];
          }
          changes = nonMovement;
        }
      }
      if (token) tokens.add(token);
      return [changes];
    });

    if (residualUpdates.length) {
      // Operation-wide stop/pause/resume flags cannot accompany these rows.
      const cleanOperation = { ...operation, updates: residualUpdates };
      for (const key of ["_stopMovement", "_pauseMovement", "_resumeMovement", "movement"]) delete cleanOperation[key];
      const requests = [updateTokenDocuments.call(this, documentClass, cleanOperation, ...args)];
      if (updates.length) requests.push(updateTokenDocuments.call(this, documentClass, { ...operation, updates }, ...args));
      return Promise.all(requests).then(results => results.flat());
    }
    if (!updates.length) return Promise.resolve([]);
    if (filteredIds.size) {
      operation = { ...operation, updates };
      if (movement) {
        operation.movement = Object.fromEntries(Object.entries(movement).filter(([id]) => !filteredIds.has(id)));
      }
    }

    const request = update.call(this, documentClass, operation, ...args);
    for (const token of tokens) {
      let writes = pendingWrites.get(token);
      if (!writes) pendingWrites.set(token, writes = new Set());
      writes.add(request);
      const forget = () => writes.delete(request);
      void request.then(forget, forget);
    }
    if (!stopping) return request;

    // Core discards the Promise returned by TokenDocument.update in stopMovement.
    // Consume this one rejection and let the handoff fail before any deletion.
    const { lock, token } = stopping;
    lock.stopAcknowledgement = request.then(documents => documents.includes(token), error => {
      console.error("Quick Portals could not confirm the source movement stop", error);
      return false;
    });
    return request.catch(() => []);
  };

  client.queries[HANDOFF_QUERY] = async (data, { user }) => {
    if (!canTransfer(user)) return false;
    if (typeof data?.tokenUuid !== "string" || typeof data.behaviorUuid !== "string") return false;
    const token = resolveUuid(data.tokenUuid);
    if (token?.documentName !== "Token" || !token.isOwner || !token.testUserPermission(user, "OWNER")) return false;
    if (data.release) {
      const lock = locks.get(token);
      if (lock?.movementId === data.movementId && lock.coordinator === user.id) release(token, lock);
      if (data.failed === true && token.movement?.user?.isSelf
        && (!lock?.coordinator || lock.coordinator === user.id)) {
        const behavior = resolveUuid(data.behaviorUuid);
        const destination = crossSceneDestination(behavior);
        if (destination && current(token, { behavior, destination, movementId: data.movementId })) {
          warnOnce(token, data.movementId);
        }
      }
      return true;
    }
    const behavior = resolveUuid(data.behaviorUuid);
    const destination = crossSceneDestination(behavior);
    if (!destination) return false;

    // The GM can receive the triggering update just before the mover receives
    // its own acknowledgement. Let an already-submitted move finish locally.
    if (token.movement.id !== data.movementId) await Promise.allSettled(pendingWrites.get(token) ?? []);
    const lock = prepare(token, { behavior, destination, movementId: data.movementId });
    if (!lock || (lock.coordinator && lock.coordinator !== user.id)) return false;
    lock.coordinator = user.id;
    return lock.ready;
  };

  events[moveIn] = async function(event) {
    const behavior = this.behavior;
    const destination = crossSceneDestination(behavior);
    const { token, movement } = event.data;
    if (!destination || movement.passed.waypoints.at(-1)?.action === "displace"
      || ![...client.users].some(user => user.active && canTransfer(user))) {
      return onMoveIn.call(this, event);
    }

    const context = { behavior, destination, movementId: movement.id };
    let active;
    while ((active = activeEvents.get(token))) {
      if (active.movementId === movement.id) return;
      await active.done;
    }
    if (!current(token, context)) return;
    const { promise, resolve } = Promise.withResolvers();
    context.done = promise;
    activeEvents.set(token, context);
    // On the mover, stop before Foundry can schedule the next movement segment.
    // The native handler still elects the client that performs the teleport.
    const local = event.user.isSelf ? prepare(token, context) : null;
    try {
      if (local && !await local.ready) {
        if (failedStops.get(token) === movement.id) warnOnce(token, movement.id);
        release(token, local);
        return;
      }
      await onMoveIn.call(this, event);
    } catch (error) {
      if (local) release(token, local);
      if (error !== cancelled) {
        console.error("Quick Portals cross-scene transfer failed", error);
        warnOnce(token, movement.id);
      }
    } finally {
      activeEvents.delete(token);
      resolve();
    }
  };

  regionPrototype.teleportToken = async function(token, ...args) {
    const context = activeEvents.get(token);
    if (context?.destination !== this) return teleportToken.call(this, token, ...args);
    const lock = prepare(token, context);
    if (!lock) throw cancelled;

    // Only the native executor reaches this call. Collect acknowledgements from
    // active token owners before Foundry's create/delete batch can run.
    const mover = token.movement.user;
    const participants = [];
    const data = { tokenUuid: token.uuid, behaviorUuid: context.behavior.uuid, movementId: context.movementId };
    let failed = false;
    try {
      if (!mover.isSelf && !mover.active) throw new Error("The moving client disconnected.");
      if (client.user.can("QUERY_USER")) {
        for (const user of client.users) {
          if (!user.isSelf && user.active && (user === mover || token.testUserPermission(user, "OWNER"))) {
            participants.push(user);
          }
        }
      } else if (!mover.isSelf) {
        throw new Error("The transferring user needs permission to query the moving client.");
      }
      const acknowledgements = await Promise.allSettled([
        lock.ready,
        ...participants.map(user => user.query(HANDOFF_QUERY, data, { timeout: QUERY_TIMEOUT }))
      ]);
      if (locks.get(token) !== lock || !current(token, context)) throw cancelled;
      const rejected = acknowledgements.find(result => result.status === "rejected");
      if (rejected) throw rejected.reason;
      if (!acknowledgements.every(result => result.value === true)) {
        throw new Error("A participating client did not acknowledge the portal handoff.");
      }
      return await teleportToken.call(this, token, ...args);
    } catch (error) {
      failed = error !== cancelled;
      throw error;
    } finally {
      release(token, lock);
      void Promise.allSettled(participants.map(user => user.query(HANDOFF_QUERY, { ...data, release: true, failed },
        { timeout: QUERY_TIMEOUT })));
    }
  };
}
