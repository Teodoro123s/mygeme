import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { createInitialGameState, resolveAction } from "../src/database/actionProcessor.js";
import {
  archiveAndStartNewGame,
  archiveDeadLife,
  deleteArchivedLife,
  getArchivedLife,
  listArchivedLives,
} from "../src/systems/archiveSystem.js";
import { ARCHIVE_FORMAT_VERSION } from "../src/systems/archiveSystem.js";
import {
  loadGame,
  saveGame,
  SAVE_FORMAT_VERSION,
  validateSave,
} from "../src/systems/saveSystem.js";
import { getWeatherAt } from "../src/database/weatherSystem.js";

async function clearSaveDatabase() {
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("sql-barangay-saves");
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
  });
}

async function writeRawSave(record) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("sql-barangay-saves", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("saves", { keyPath: "id" });
      request.result.createObjectStore("history", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise((resolve, reject) => {
    const transaction = db.transaction("saves", "readwrite");
    transaction.objectStore("saves").put(record);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  db.close();
}

async function writeRawArchive(record) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("sql-barangay-saves", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("saves", { keyPath: "id" });
      request.result.createObjectStore("history", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise((resolve, reject) => {
    const transaction = db.transaction("history", "readwrite");
    transaction.objectStore("history").put(record);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  db.close();
}

async function readRawSave() {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("sql-barangay-saves", 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return new Promise((resolve, reject) => {
    const request = db.transaction("saves", "readonly").objectStore("saves").get("active");
    request.onsuccess = () => {
      db.close();
      resolve(request.result);
    };
    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

describe("IndexedDB save system", () => {
  beforeEach(async () => {
    await clearSaveDatabase();
  });

  it("round-trips a valid save and rejects corrupted state", async () => {
    const state = createInitialGameState();
    state.character.locationId = 3;
    state.character.money = 500;
    await saveGame(state);
    expect(await loadGame()).toEqual(state);
    expect(validateSave(state)).toBe(true);
    expect(validateSave({ ...state, character: { ...state.character, health: 101 } })).toBe(false);
  });

  it("rejects malformed survival history without throwing", () => {
    const state = createInitialGameState();
    const malformedState = { ...state, foodConsumptions: undefined };
    expect(() => validateSave(malformedState)).not.toThrow();
    expect(validateSave(malformedState)).toBe(false);
  });

  it("round-trips discoveries, dialogue history, and active quest progress", async () => {
    let state = createInitialGameState();
    state = resolveAction("TRAVEL", 2, state).state;
    state = resolveAction("TALK", 1, state).state;
    state = resolveAction("ACCEPT_QUEST", 1, state).state;
    state = resolveAction("DIALOGUE", 1, state).state;
    state = resolveAction("TRAVEL", 5, state).state;
    expect(state.discoveries.clueIds).toEqual([1]);
    expect(state.conversationHistory).toHaveLength(2);
    await saveGame(state);
    expect(await loadGame()).toEqual(state);
  });

  it("persists social records and isolates them from a new character life", async () => {
    let state = createInitialGameState();
    state.character.locationId = 9;
    state.minutes = 1080;
    state.weather = getWeatherAt(state.day, state.minutes).id;
    state = resolveAction("TALK", 10, state).state;
    state = resolveAction("LISTEN_GOSSIP", 1, state).state;
    expect(validateSave(state)).toBe(true);

    await saveGame(state);
    expect(await loadGame()).toEqual(state);
    await archiveAndStartNewGame(state);
    const [archive] = await listArchivedLives();
    expect(archive.state.gossipDiscoveries).toMatchObject([{ gossipId: 1, status: "heard" }]);
    expect(archive.state.relationships.find((entry) => entry.residentId === 10))
      .toMatchObject({ score: 2, trust: 1 });

    const freshLife = createInitialGameState();
    expect(freshLife.gossipDiscoveries).toEqual([]);
    expect(freshLife.socialHistory).toEqual([]);
    expect(freshLife.relationships.find((entry) => entry.residentId === 10))
      .toMatchObject({ score: 0, trust: 0, friendshipStatus: "Stranger" });
    await saveGame(freshLife);
    expect(await loadGame()).toEqual(freshLife);
  });

  it("upgrades version seven saves with fresh social state", async () => {
    const legacy = createInitialGameState();
    delete legacy.relationships;
    delete legacy.gossipDiscoveries;
    delete legacy.socialHistory;
    await writeRawSave({ id: "active", version: 7, state: legacy });

    const restored = await loadGame();
    expect(restored.relationships).toHaveLength(18);
    expect(restored.gossipDiscoveries).toEqual([]);
    expect(restored.socialHistory).toEqual([]);
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
  });

  it("restores a rumor verified by a newly discovered quest clue", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("TALK", 1, state).state;
    state = resolveAction("ACCEPT_QUEST", 1, state).state;
    state = resolveAction("DIALOGUE", 1, state).state;
    state = resolveAction("LISTEN_GOSSIP", 5, state).state;
    state = resolveAction("TRAVEL", 5, state).state;
    expect(state.gossipDiscoveries[0]).toMatchObject({ gossipId: 5, status: "verified" });
    expect(validateSave(state)).toBe(true);

    await saveGame(state);
    expect(await loadGame()).toEqual(state);
  });

  it("preserves existing saves when a conversation becomes stale under the new schedule", async () => {
    const state = createInitialGameState();
    state.character.locationId = 2;
    state.minutes = 1260;
    state.weather = getWeatherAt(state.day, state.minutes).id;
    state.activeConversation = 1;
    expect(validateSave(state)).toBe(true);
    await saveGame(state);
    expect(await loadGame()).toEqual(state);
  });

  it("persists purchase and sale balances, inventory, and store stock", async () => {
    let state = createInitialGameState();
    state = resolveAction("TRAVEL", 2, state).state;
    state = resolveAction("BUY_ITEM", 1, state).state;
    state = resolveAction("SELL_ITEM", 1, state).state;
    expect(validateSave(state)).toBe(true);
    await saveGame(state);
    expect(await loadGame()).toEqual(state);
  });

  it("persists employment and work history while keeping a new life isolated", async () => {
    let state = resolveAction("TRAVEL", 6, createInitialGameState()).state;
    state = resolveAction("ACCEPT_JOB", 1, state).state;
    state = resolveAction("WORK", 1, state).state;
    expect(validateSave(state)).toBe(true);
    await saveGame(state);
    expect(await loadGame()).toEqual(state);
    await archiveAndStartNewGame(createInitialGameState());

    const [archive] = await listArchivedLives();
    expect(await getArchivedLife(archive.id)).toMatchObject({
      state: {
        character: { money: 620, locationId: 6 },
        currentEmployment: { employmentId: 1, jobId: 1 },
        employmentHistory: [{ id: 1, jobId: 1, endDay: null }],
        workSessions: [{ id: 1, jobId: 1, wagePesos: 120 }],
      },
    });
    expect(await loadGame()).toBeNull();
    const freshLife = createInitialGameState();
    expect(freshLife.currentEmployment).toBeNull();
    expect(freshLife.employmentHistory).toEqual([]);
    expect(freshLife.workSessions).toEqual([]);
    expect(freshLife.character.money).toBe(500);
  });

  it("persists food consumption and overnight sleep history", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    state = resolveAction("EAT_ITEM", 4, state).state;
    state = resolveAction("TRAVEL", 1, state).state;
    state.minutes = 1300;
    state = resolveAction("SLEEP", 1, state).state;
    expect(validateSave(state)).toBe(true);
    await saveGame(state);
    expect(await loadGame()).toEqual(state);
    expect(state.foodConsumptions).toMatchObject([{ productId: 4, hungerRestored: 2 }]);
    expect(state.sleepSessions).toMatchObject([{ durationMinutes: 480, endDay: 2, endMinutes: 340 }]);
  });

  it("migrates version six weather and retains it in the archived life", async () => {
    const legacy = createInitialGameState();
    legacy.day = 3;
    legacy.minutes = 720;
    legacy.weather = "Sunny";
    await writeRawSave({ id: "active", version: 6, state: legacy });

    const restored = await loadGame();
    expect(restored.weather).toBe("STORMY");
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
    await archiveAndStartNewGame(restored);

    const [archive] = await listArchivedLives();
    expect(archive.state.weather).toBe("STORMY");
    expect(createInitialGameState()).toMatchObject({
      day: 1,
      minutes: 480,
      weather: "SUNNY",
      illness: null,
      treatmentHistory: [],
      inventory: [],
      currentEmployment: null,
      character: { money: 500 },
    });
  });

  it("round-trips a new location, its resident, and a paid boarding-house rest", async () => {
    let state = createInitialGameState();
    for (const locationId of [13, 6, 5, 8, 15]) {
      state = resolveAction("TRAVEL", locationId, state).state;
    }
    state = resolveAction("TALK", 15, state).state;
    state = resolveAction("SLEEP", 15, state).state;

    expect(validateSave(state)).toBe(true);
    await saveGame(state);
    expect(await loadGame()).toEqual(state);
    expect(state).toMatchObject({
      character: { locationId: 15, money: 470, energy: 100 },
      discoveries: { residentIds: [15] },
      sleepSessions: [{ locationId: 15, costPesos: 30 }],
    });
  });

  it("round-trips multiple units consumed in one recorded food action", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    state.character.hunger = 60;
    state = resolveAction("EAT_ITEM", 4, state, 2).state;

    expect(validateSave(state)).toBe(true);
    await saveGame(state);
    expect(await loadGame()).toEqual(state);
    expect(state.foodConsumptions).toMatchObject([{ quantity: 2, hungerRestored: 48 }]);
    expect(state.inventory).toEqual([]);
  });

  it("persists illness and treatment records and keeps a fresh life isolated", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    state = resolveAction("TRAVEL", 3, state).state;
    state = resolveAction("TRAVEL", 10, state).state;
    state.character.health = 70;
    state.character.energy = 40;
    state.illness = {
      type: "exhaustion_fever",
      severity: "mild",
      startedDay: 1,
      startedMinutes: 500,
      durationMinutes: 720,
      remainingMinutes: 680,
    };
    expect(validateSave(state)).toBe(true);
    await saveGame(state);
    expect(await loadGame()).toEqual(state);

    state = resolveAction("MEDICAL_TREATMENT", 1, state).state;
    expect(validateSave(state)).toBe(true);
    await saveGame(state);
    expect(await loadGame()).toEqual(state);
    await archiveAndStartNewGame(createInitialGameState());

    const [archive] = await listArchivedLives();
    expect(await getArchivedLife(archive.id)).toMatchObject({
      state: {
        character: { health: 100, energy: 75, money: 433 },
        illness: null,
        treatmentHistory: [{ treatmentId: 1, costPesos: 55, illnessTypeBefore: "exhaustion_fever" }],
        inventory: [{ item_name: "Bread", quantity: 1, product_id: 4 }],
      },
    });
    const freshLife = createInitialGameState();
    expect(freshLife).toMatchObject({
      character: { health: 100, energy: 100, money: 500 },
      illness: null,
      treatmentHistory: [],
      inventory: [],
    });
    await saveGame(freshLife);
    expect(await loadGame()).toEqual(freshLife);
  });

  it("archives death while ill without transferring illness into the next life", async () => {
    const ill = createInitialGameState();
    ill.character.health = 5;
    ill.character.hunger = 90;
    ill.survival.severeHungerMinutes = 119;
    ill.illness = {
      type: "exhaustion_fever",
      severity: "mild",
      startedDay: 1,
      startedMinutes: 480,
      durationMinutes: 720,
      remainingMinutes: 720,
    };
    const dead = resolveAction("TRAVEL", 2, ill).state;
    expect(dead.character.health).toBe(0);
    expect(validateSave(dead)).toBe(true);
    await saveGame(ill);
    await archiveDeadLife(dead);

    const [archive] = await listArchivedLives();
    expect(await getArchivedLife(archive.id)).toMatchObject({
      outcome: "death",
      state: {
        character: { health: 0 },
        illness: { type: "exhaustion_fever", severity: "mild" },
      },
    });
    expect(createInitialGameState()).toMatchObject({
      illness: null,
      treatmentHistory: [],
      inventory: [],
      character: { money: 500 },
    });
    expect(await loadGame()).toBeNull();
  });

  it("rejects quest saves whose stage and objective flags disagree", () => {
    const state = createInitialGameState();
    const accepted = {
      ...state,
      quest: {
        ...state.quest,
        status: "active",
        objectives: state.quest.objectives.map((objective, index) => ({
          ...objective,
          complete: index === 0,
        })),
      },
    };
    expect(validateSave(accepted)).toBe(true);
    expect(validateSave({
      ...accepted,
      quest: { ...accepted.quest, stage: 2 },
    })).toBe(false);
    expect(validateSave({
      ...state,
      quest: { ...state.quest, status: "completed", stage: 5 },
    })).toBe(false);
  });

  it("archives the existing life before replacing the active save", async () => {
    const oldLife = createInitialGameState();
    oldLife.day = 4;
    oldLife.weather = getWeatherAt(oldLife.day, oldLife.minutes).id;
    await saveGame(oldLife);
    await archiveAndStartNewGame(createInitialGameState());
    expect(await loadGame()).toBeNull();
    const history = await listArchivedLives();
    expect(history).toHaveLength(1);
    expect(history[0].state.day).toBe(4);
    expect(history[0].archiveVersion).toBe(ARCHIVE_FORMAT_VERSION);
    expect(await getArchivedLife(history[0].id)).toEqual(history[0]);
  });

  it("archives the exact deceased record and preserves earlier lives", async () => {
    let previousLife = createInitialGameState();
    previousLife.day = 3;
    previousLife.weather = getWeatherAt(previousLife.day, previousLife.minutes).id;
    await saveGame(previousLife);
    await archiveAndStartNewGame(createInitialGameState());

    let state = resolveAction("TRAVEL", 6, createInitialGameState()).state;
    state = resolveAction("ACCEPT_JOB", 1, state).state;
    state = resolveAction("WORK", 1, state).state;
    state = resolveAction("TRAVEL", 5, state).state;
    state = resolveAction("TRAVEL", 2, state).state;
    state = resolveAction("BUY_ITEM", 1, state).state;
    state.character.health = 5;
    state.character.hunger = 90;
    state.survival.severeHungerMinutes = 119;
    const deceased = resolveAction("TRAVEL", 1, state).state;
    expect(deceased.character.health).toBe(0);
    expect(validateSave(deceased)).toBe(true);

    await saveGame(state);
    await archiveDeadLife(deceased);
    expect(await loadGame()).toBeNull();
    const archives = await listArchivedLives();
    expect(archives).toHaveLength(2);
    const deathRecord = archives.find((record) => record.outcome === "death");
    expect(deathRecord).toMatchObject({
      archiveVersion: ARCHIVE_FORMAT_VERSION,
      deathCause: "severe hunger",
      state: {
        character: { health: 0, money: 605 },
        currentEmployment: { jobId: 1 },
        workSessions: [{ jobId: 1, wagePesos: 120 }],
        inventory: [{ item_name: "Bottled Water", quantity: 1, product_id: 1 }],
        storeTransactions: [{ actionType: "BUY_ITEM", productId: 1 }],
      },
    });
    expect(archives.find((record) => record.id !== deathRecord.id).state.day).toBe(3);

    await saveGame(createInitialGameState());
    await expect(archiveDeadLife(state)).rejects.toThrow("health reached zero");
    expect(await loadGame()).toEqual(createInitialGameState());
    expect(await listArchivedLives()).toHaveLength(2);
  });

  it("keeps archived completed progress isolated from the active save and requires deletion confirmation", async () => {
    const archivedState = createInitialGameState();
    archivedState.quest.status = "completed";
    archivedState.quest.stage = 5;
    archivedState.quest.objectives = archivedState.quest.objectives.map((objective) => ({
      ...objective,
      complete: true,
    }));
    archivedState.character.money = 600;
    archivedState.inventory = [{ item_name: "Delivered Package", quantity: 1 }];
    archivedState.discoveries.clueIds = [1, 2];
    await saveGame(archivedState);
    await archiveAndStartNewGame(createInitialGameState());

    const [archive] = await listArchivedLives();
    const freshActiveState = createInitialGameState();
    await saveGame(freshActiveState);
    expect(await getArchivedLife(archive.id)).toMatchObject({
      archiveVersion: ARCHIVE_FORMAT_VERSION,
      state: {
        character: { money: 600 },
        quest: { status: "completed", objectives: expect.any(Array) },
        inventory: [{ item_name: "Delivered Package", quantity: 1 }],
      },
    });
    await expect(deleteArchivedLife(archive.id)).rejects.toThrow("Confirm deletion");
    await expect(deleteArchivedLife("active", true)).rejects.toThrow("identifier is invalid");

    await deleteArchivedLife(archive.id, true);
    expect(await listArchivedLives()).toEqual([]);
    expect(await loadGame()).toEqual(freshActiveState);
  });

  it("keeps archived store transactions separate from a fresh active life", async () => {
    let archivedState = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    archivedState = resolveAction("BUY_ITEM", 1, archivedState).state;
    await saveGame(archivedState);
    await archiveAndStartNewGame(createInitialGameState());

    const [archive] = await listArchivedLives();
    expect(await loadGame()).toBeNull();
    expect(await getArchivedLife(archive.id)).toMatchObject({
      state: {
        character: { money: 485, locationId: 2 },
        inventory: [{ item_name: "Bottled Water", quantity: 1, product_id: 1 }],
        storeInventory: expect.arrayContaining([{ productId: 1, stock: 29 }]),
        storeTransactions: [{ actionType: "BUY_ITEM", productId: 1 }],
      },
    });
    const freshState = createInitialGameState();
    expect(freshState.character.money).toBe(500);
    expect(freshState.inventory).toEqual([]);
    expect(freshState.storeInventory[0]).toEqual({ productId: 1, stock: 30 });
  });

  it("reads legacy archives without rewriting their stored records", async () => {
    const legacy = {
      id: "life-legacy",
      version: 2,
      state: createInitialGameState(),
      archivedAt: "2025-01-01T00:00:00.000Z",
    };
    await writeRawArchive(legacy);
    expect(await getArchivedLife(legacy.id)).toEqual(legacy);
    expect(await listArchivedLives()).toEqual([legacy]);
  });

  it("migrates a valid legacy save and persists the current save format", async () => {
    const legacy = createInitialGameState();
    delete legacy.discoveries;
    delete legacy.conversationHistory;
    await writeRawSave({ id: "active", state: legacy, updatedAt: "2025-01-01T00:00:00.000Z" });
    const restored = await loadGame();
    expect(restored).toMatchObject({
      discoveries: { residentIds: [], clueIds: [] },
      conversationHistory: [],
    });
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
  });

  it("migrates version 2 saves with the initial store state and preserves their progress", async () => {
    const legacy = createInitialGameState();
    legacy.character.money = 600;
    legacy.quest.status = "completed";
    legacy.quest.stage = 5;
    legacy.quest.objectives = legacy.quest.objectives.map((objective) => ({ ...objective, complete: true }));
    legacy.inventory = [{ item_name: "Delivered Package", quantity: 1 }];
    legacy.discoveries.clueIds = [1, 2];
    delete legacy.storeInventory;
    delete legacy.storeTransactions;
    await writeRawSave({ id: "active", version: 2, state: legacy });

    const restored = await loadGame();
    expect(restored).toMatchObject({
      character: { money: 600 },
      inventory: [{ item_name: "Delivered Package", quantity: 1 }],
      storeInventory: expect.arrayContaining([{ productId: 1, stock: 30 }]),
      storeTransactions: [],
    });
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
  });

  it("migrates version 3 saves that have no employment or survival data", async () => {
    const legacy = createInitialGameState();
    delete legacy.currentEmployment;
    delete legacy.employmentHistory;
    delete legacy.workSessions;
    delete legacy.survival;
    delete legacy.foodConsumptions;
    delete legacy.sleepSessions;
    await writeRawSave({ id: "active", version: 3, state: legacy });

    const restored = await loadGame();
    expect(restored).toMatchObject({
      currentEmployment: null,
      employmentHistory: [],
      workSessions: [],
      survival: { hungerRemainderMinutes: 0, deathCause: null },
      foodConsumptions: [],
      sleepSessions: [],
    });
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
  });

  it("migrates version 4 saves without survival tracking fields", async () => {
    const legacy = createInitialGameState();
    delete legacy.survival;
    delete legacy.foodConsumptions;
    delete legacy.sleepSessions;
    await writeRawSave({ id: "active", version: 4, state: legacy });

    const restored = await loadGame();
    expect(restored).toMatchObject({
      survival: { hungerRemainderMinutes: 0, severeHungerMinutes: 0, deathCause: null },
      foodConsumptions: [],
      sleepSessions: [],
    });
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
  });

  it("migrates version 5 saves with no illness or treatment records", async () => {
    const legacy = createInitialGameState();
    delete legacy.illness;
    delete legacy.treatmentHistory;
    delete legacy.survival.illnessRiskMinutes;
    await writeRawSave({ id: "active", version: 5, state: legacy });

    const restored = await loadGame();
    expect(restored).toMatchObject({
      illness: null,
      treatmentHistory: [],
      survival: { illnessRiskMinutes: 0 },
    });
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
  });

  it("preserves discovery and conversation fields already present in a legacy record", async () => {
    let legacyState = createInitialGameState();
    legacyState = resolveAction("TRAVEL", 2, legacyState).state;
    legacyState = resolveAction("TALK", 1, legacyState).state;
    legacyState = resolveAction("ACCEPT_QUEST", 1, legacyState).state;
    legacyState = resolveAction("DIALOGUE", 1, legacyState).state;
    legacyState = resolveAction("TRAVEL", 5, legacyState).state;
    await writeRawSave({ id: "active", version: 1, state: legacyState });
    expect(await loadGame()).toEqual(legacyState);
  });

  it("preserves unsupported future saves instead of replacing them", async () => {
    const state = createInitialGameState();
    const futureRecord = { id: "active", version: 99, state, updatedAt: "2025-01-01T00:00:00.000Z" };
    await writeRawSave(futureRecord);
    await expect(loadGame()).rejects.toThrow("unsupported version");
    expect(await readRawSave()).toEqual(futureRecord);
  });

  it("does not overwrite a valid save with inconsistent protected state", async () => {
    const state = createInitialGameState();
    await saveGame(state);
    await expect(saveGame({
      ...state,
      character: { ...state.character, money: 900 },
    })).rejects.toThrow("failed validation");
    expect(await loadGame()).toEqual(state);
  });

  it("rejects store save changes inconsistent with transaction history", () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("BUY_ITEM", 1, state).state;
    expect(validateSave(state)).toBe(true);
    expect(validateSave({
      ...state,
      storeInventory: state.storeInventory.map((entry) =>
        entry.productId === 1 ? { ...entry, stock: 30 } : entry),
    })).toBe(false);
    expect(validateSave({
      ...state,
      character: { ...state.character, money: 900 },
    })).toBe(false);
  });
});
