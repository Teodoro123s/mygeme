import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { createInitialGameState, resolveAction } from "../src/database/actionProcessor.js";
import { archiveAndStartNewGame, deleteArchivedLife, getArchivedLife, listArchivedLives } from "../src/systems/archiveSystem.js";
import { ARCHIVE_FORMAT_VERSION } from "../src/systems/archiveSystem.js";
import { loadGame, saveGame, validateSave } from "../src/systems/saveSystem.js";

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
    await saveGame(oldLife);
    await archiveAndStartNewGame(createInitialGameState());
    expect(await loadGame()).toBeNull();
    const history = await listArchivedLives();
    expect(history).toHaveLength(1);
    expect(history[0].state.day).toBe(4);
    expect(history[0].archiveVersion).toBe(ARCHIVE_FORMAT_VERSION);
    expect(await getArchivedLife(history[0].id)).toEqual(history[0]);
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
    expect((await readRawSave()).version).toBe(2);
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
});
