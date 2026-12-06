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
import { getResidentWorldStatus } from "../src/database/npcScheduleData.js";
import { getWorldPeriod } from "../src/database/worldTime.js";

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

function placeAtNextStoryWindow(state, locationId, periods, residentIds = []) {
  const now = state.day * 1440 + state.minutes;
  for (let day = state.day; day <= state.day + 28; day += 1) {
    for (let minutes = 0; minutes < 1440; minutes += 15) {
      if (day * 1440 + minutes < now || !periods.includes(getWorldPeriod(minutes))) continue;
      const candidate = {
        ...state,
        day,
        minutes,
        weather: getWeatherAt(day, minutes).id,
        activeConversation: null,
        character: { ...state.character, locationId },
      };
      if (residentIds.some((residentId) => {
        const status = getResidentWorldStatus(residentId, minutes, candidate);
        return status.locationId !== locationId || !status.isAvailable;
      })) continue;
      return candidate;
    }
  }
  throw new Error(`Could not find a valid story window at location ${locationId}.`);
}

function completePrivateCanopyStory() {
  let state = createInitialGameState();
  state = placeAtNextStoryWindow(state, 6, ["morning", "afternoon"], [7]);
  state = resolveAction("TALK", 7, state).state;
  state = resolveAction("LISTEN_GOSSIP", 12, state).state;
  state = resolveAction("START_CHARACTER_STORY", 501, state).state;
  state = placeAtNextStoryWindow(state, 2, ["morning", "afternoon"], [1]);
  state = resolveAction("TALK", 1, state).state;
  state = resolveAction("COMPLETE_CHARACTER_STORY_OBJECTIVE", 5101, state).state;
  state = placeAtNextStoryWindow(state, 6, ["morning", "afternoon"]);
  state = resolveAction("INVESTIGATE_CHARACTER_STORY_EVIDENCE", 5801, state).state;
  state = resolveAction("EXAMINE_CHARACTER_STORY_EVIDENCE", 5801, state).state;
  state = resolveAction("COMPLETE_CHARACTER_STORY_OBJECTIVE", 5102, state).state;
  state = placeAtNextStoryWindow(state, 2, ["morning", "afternoon"], [1]);
  state = resolveAction("TALK", 1, state).state;
  state = resolveAction("MAKE_CHARACTER_STORY_DECISION", 5501, state).state;
  return resolveAction("COMPLETE_CHARACTER_STORY", 501, state).state;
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

  it("persists activity histories through refresh and archives them without new-life inheritance", async () => {
    let state = createInitialGameState({ seed: 0 });
    state = resolveAction("TRAVEL", 11, state).state;
    state = resolveAction("FISH", 11, state).state;
    state = resolveAction("TRAVEL", 1, state).state;
    state = resolveAction("COOK", 1, state).state;
    state = resolveAction("TRAVEL", 2, state).state;
    state = resolveAction("TALK", 1, state).state;
    state = resolveAction("DIALOGUE", 30, state).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    state = resolveAction("ACCEPT_ERRAND", 1, state).state;
    state = resolveAction("TRAVEL", 1, state).state;
    state = resolveAction("TRAVEL", 13, state).state;
    state = resolveAction("COMPLETE_ERRAND", 1, state).state;
    expect(validateSave(state)).toBe(true);

    await saveGame(state);
    expect(await loadGame()).toEqual(state);
    await archiveAndStartNewGame(state);
    const [archive] = await listArchivedLives();
    expect(archive.state.fishingHistory).toEqual(state.fishingHistory);
    expect(archive.state.cookingHistory).toEqual(state.cookingHistory);
    expect(archive.state.errands[0].status).toBe("COMPLETED");
    expect(archive.state.errands[0].history.map((entry) => entry.event))
      .toEqual(["DISCOVERED", "ACCEPTED", "COMPLETED"]);

    const freshLife = createInitialGameState({ seed: 2 });
    expect(freshLife.fishingHistory).toEqual([]);
    expect(freshLife.cookingHistory).toEqual([]);
    expect(freshLife.errands.every((entry) => entry.status === "HIDDEN")).toBe(true);
    expect(freshLife.inventory).toEqual([]);
    expect(freshLife.character.money).toBe(500);
  });

  it("migrates version fifteen saves with fresh per-life activity records", async () => {
    const legacy = createInitialGameState({ seed: 42 });
    delete legacy.fishingHistory;
    delete legacy.cookingHistory;
    delete legacy.errands;
    await writeRawSave({ id: "active", version: 15, state: legacy });

    const restored = await loadGame();
    expect(restored.fishingHistory).toEqual([]);
    expect(restored.cookingHistory).toEqual([]);
    expect(restored.errands.every((entry) => entry.status === "HIDDEN")).toBe(true);
    expect(validateSave(restored)).toBe(true);
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
  });

  it("creates distinct seeded lives with balanced backgrounds and no inherited progress", async () => {
    const lives = [1, 2, 3, 4].map((backgroundId) => {
      const state = createInitialGameState({ seed: 100 + backgroundId });
      return resolveAction("CHOOSE_BACKGROUND", backgroundId, state).state;
    });

    expect(new Set(lives.map((state) => state.life.id)).size).toBe(4);
    for (const [index, state] of lives.entries()) {
      expect(validateSave(state)).toBe(true);
      expect(state).toMatchObject({
        life: { backgroundId: index + 1, backgroundSelectionOpen: false },
        character: { health: 100, hunger: 0, energy: 100, money: 500, locationId: 1 },
        quest: { status: "available", stage: 0 },
        inventory: [],
        discoveries: { residentIds: [], clueIds: [] },
        gossipDiscoveries: [],
        eventHistory: [],
        socialHistory: [],
      });
    }
    expect(lives[1].relationships.find((entry) => entry.residentId === 1))
      .toMatchObject({ score: 4, trust: 0 });
    expect(lives[0].relationships.find((entry) => entry.residentId === 1))
      .toMatchObject({ score: 0, trust: 0 });

    const sameSeed = resolveAction(
      "CHOOSE_BACKGROUND",
      2,
      createInitialGameState({ seed: 102 }),
    ).state;
    expect(sameSeed.life.communityFocusEventId).toBe(lives[1].life.communityFocusEventId);
    expect(sameSeed.life.openingContactId).toBe(lives[1].life.openingContactId);
    expect(createInitialGameState({ seed: 101 }).life.communityFocusEventId)
      .not.toBe(createInitialGameState({ seed: 100 }).life.communityFocusEventId);

    await saveGame(lives[0]);
    await archiveAndStartNewGame(lives[0]);
    await saveGame(lives[2]);
    await archiveAndStartNewGame(lives[2]);
    const archived = await listArchivedLives();
    expect(archived.map((entry) => entry.characterId)).toEqual(expect.arrayContaining([
      lives[0].life.id,
      lives[2].life.id,
    ]));
    const freshLife = createInitialGameState({ seed: 104 });
    expect(freshLife.relationships.every((entry) => entry.score === 0 && entry.trust === 0)).toBe(true);
    expect(freshLife.mystery.ending.status).toBe("LOCKED");
    expect(freshLife.characterStories.arcs.every((entry) => entry.status === "HIDDEN")).toBe(true);
  });

  it("migrates version fourteen saves into identified lives without reopening background selection", async () => {
    const legacy = createInitialGameState({ seed: 42 });
    delete legacy.life;
    delete legacy.character.id;
    await writeRawSave({ id: "active", version: 14, state: legacy });

    const restored = await loadGame();
    expect(validateSave(restored)).toBe(true);
    expect(restored.character.id).toBe(restored.life.id);
    expect(restored.life).toMatchObject({
      backgroundId: 1,
      backgroundSelectionOpen: false,
      seed: expect.any(Number),
    });
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
  });

  it("recalculates deterministic NPC sheltering from the restored clock and weather", async () => {
    const state = createInitialGameState();
    state.day = 3;
    state.minutes = 600;
    state.weather = getWeatherAt(state.day, state.minutes).id;
    expect(getResidentWorldStatus(7, state.minutes, state).environmentalState)
      .toBe("SHELTERING");

    await saveGame(state);
    const restored = await loadGame();
    expect(getResidentWorldStatus(7, restored.minutes, restored)).toMatchObject({
      locationId: 6,
      environmentalState: "SHELTERING",
      isActivityAvailable: false,
    });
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

  it("persists completed event rewards in archives without carrying them into a new life", async () => {
    let state = createInitialGameState();
    state.character.locationId = 6;
    state.day = 6;
    state.minutes = 480;
    state.weather = getWeatherAt(state.day, state.minutes).id;
    state = resolveAction("JOIN_EVENT", 2, state).state;
    state = resolveAction("PARTICIPATE_ACTIVITY", 201, state).state;
    expect(validateSave(state)).toBe(true);

    await saveGame(state);
    expect(await loadGame()).toEqual(state);
    await archiveAndStartNewGame(state);
    const [archive] = await listArchivedLives();
    expect(archive.state.eventHistory).toMatchObject([{
      eventId: 2,
      occurrenceDay: 6,
      status: "COMPLETED",
      moneyReward: 60,
    }]);

    const freshLife = createInitialGameState();
    expect(freshLife.eventHistory).toEqual([]);
    await saveGame(freshLife);
    expect(await loadGame()).toEqual(freshLife);
  });

  it("upgrades version nine saves with empty community-event history", async () => {
    const legacy = createInitialGameState();
    delete legacy.eventHistory;
    await writeRawSave({ id: "active", version: 9, state: legacy });

    const restored = await loadGame();
    expect(restored.eventHistory).toEqual([]);
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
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

  it("persists an active nighttime encounter and archives it without transferring safety state", async () => {
    let state = createInitialGameState();
    state.minutes = 1260;
    state.weather = getWeatherAt(state.day, state.minutes).id;
    state = resolveAction("TRAVEL", 11, state).state;
    expect(validateSave(state)).toBe(true);
    await saveGame(state);
    expect(await loadGame()).toEqual(state);

    await archiveAndStartNewGame(state);
    const [archive] = await listArchivedLives();
    expect(archive.state.safety.activeEncounter).toMatchObject({
      locationId: 11,
      type: "SUSPICIOUS_ACTIVITY",
    });
    expect(archive.state.safety.encounterHistory).toMatchObject([{ outcome: "active" }]);
    const freshLife = createInitialGameState();
    expect(freshLife.safety).toEqual({
      isHiding: false,
      hidingLocationId: null,
      activeEncounter: null,
      encounterHistory: [],
    });
  });

  it("upgrades version eight saves with empty danger history", async () => {
    const legacy = createInitialGameState();
    delete legacy.safety;
    await writeRawSave({ id: "active", version: 8, state: legacy });

    const restored = await loadGame();
    expect(restored.safety).toEqual({
      isHiding: false,
      hidingLocationId: null,
      activeEncounter: null,
      encounterHistory: [],
    });
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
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
    expect(history[0].outcome).toBe("retirement");
    expect(history[0].archiveVersion).toBe(ARCHIVE_FORMAT_VERSION);
    expect(await getArchivedLife(history[0].id)).toEqual(history[0]);
    await archiveAndStartNewGame(oldLife);
    expect(await listArchivedLives()).toHaveLength(1);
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

    const activeLife = createInitialGameState();
    await saveGame(activeLife);
    await archiveDeadLife(deceased);
    expect(await loadGame()).toEqual(activeLife);
    await expect(archiveDeadLife(state)).rejects.toThrow("health reached zero");
    expect(await loadGame()).toEqual(activeLife);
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

  it("migrates version 10 saves with a fresh optional mystery state", async () => {
    const legacy = createInitialGameState();
    delete legacy.mystery;
    await writeRawSave({ id: "active", version: 10, state: legacy });

    const restored = await loadGame();
    expect(restored.mystery).toMatchObject({
      questId: 3,
      status: "AVAILABLE",
      outcome: null,
      evidence: [],
      decisions: [],
    });
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
  });

  it("migrates version 11 saves with empty Phase 3.1 narrative records", async () => {
    const legacy = createInitialGameState();
    delete legacy.mystery.revelations;
    delete legacy.mystery.delayedConsequences;
    delete legacy.mystery.ending;
    await writeRawSave({ id: "active", version: 11, state: legacy });

    const restored = await loadGame();
    expect(restored.mystery).toMatchObject({
      revelations: [],
      delayedConsequences: [],
      ending: { status: "LOCKED", endingId: null },
    });
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
  });

  it("migrates version 12 mystery saves with a fresh locked ending state", async () => {
    const legacy = createInitialGameState();
    delete legacy.mystery.ending;
    await writeRawSave({ id: "active", version: 12, state: legacy });

    const restored = await loadGame();
    expect(restored.mystery.ending).toMatchObject({
      status: "LOCKED",
      endingId: null,
      snapshot: null,
    });
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
    expect(validateSave(restored)).toBe(true);
  });

  it("preserves investigation progress in an archive and starts a new life without inheriting it", async () => {
    let state = createInitialGameState();
    state = resolveAction("TRAVEL", 2, state).state;
    state = resolveAction("TRAVEL", 3, state).state;
    state = resolveAction("TALK", 18, state).state;
    state = resolveAction("START_MYSTERY", 3, state).state;
    state = resolveAction("INVESTIGATE", 101, state).state;
    await saveGame(state);
    await archiveAndStartNewGame(state);

    const archived = (await listArchivedLives())[0];
    const record = await getArchivedLife(archived.id);
    expect(record.state.mystery).toMatchObject({
      status: "ACTIVE",
      revealedObjectiveIds: [201],
      evidence: [expect.objectContaining({ evidenceId: 101, status: "DISCOVERED" })],
    });
    expect(record.state.relationships.find((entry) => entry.residentId === 18).trust).toBe(1);
    expect(await loadGame()).toBeNull();
    expect(createInitialGameState().mystery).toMatchObject({
      status: "AVAILABLE",
      evidence: [],
      decisions: [],
    });
  });

  it("persists discovered revelations in saves and archives without transferring them to a new life", async () => {
    let state = createInitialGameState();
    for (const [actionType, targetId] of [
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TALK", 18],
      ["START_MYSTERY", 3],
      ["INVESTIGATE", 101],
      ["EXAMINE_EVIDENCE", 101],
      ["COMPLETE_OBJECTIVE", 201],
      ["INVESTIGATE", 107],
      ["EXAMINE_EVIDENCE", 107],
      ["REVEAL_STORY", 301],
      ["TRAVEL", 5],
      ["TRAVEL", 6],
      ["TRAVEL", 1],
      ["TRAVEL", 11],
      ["INVESTIGATE", 102],
      ["EXAMINE_EVIDENCE", 102],
      ["COMPLETE_OBJECTIVE", 202],
      ["TRAVEL", 1],
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["CONNECT_EVIDENCE", 1],
      ["REVEAL_STORY", 302],
      ["TRAVEL", 5],
      ["MAKE_DECISION", 1],
      ["COMPLETE_OBJECTIVE", 203],
    ]) {
      state = resolveAction(actionType, targetId, state).state;
    }
    expect(validateSave(state)).toBe(true);
    await saveGame(state);

    const restored = await loadGame();
    expect(restored.mystery.revelations).toMatchObject([
      { revelationId: 301, relatedEvidenceIds: [101, 107] },
      { revelationId: 302, interpretation: expect.stringContaining("ledger and physical marks") },
    ]);
    expect(restored.mystery.delayedConsequences).toMatchObject([{
      consequenceId: "NIKO_GUARDED",
      status: "PENDING",
    }]);
    await archiveAndStartNewGame(restored);

    const archived = (await listArchivedLives())[0];
    const archivedMystery = (await getArchivedLife(archived.id)).state.mystery;
    expect(archivedMystery.revelations).toMatchObject([
      { revelationId: 301 },
      { revelationId: 302 },
    ]);
    expect(archivedMystery.delayedConsequences).toMatchObject([{
      consequenceId: "NIKO_GUARDED",
      status: "PENDING",
    }]);
    expect(createInitialGameState().mystery).toMatchObject({
      revelations: [],
      delayedConsequences: [],
      decisions: [],
      evidence: [],
    });
  });

  it("saves, restores, and archives an ending while new lives start without its narrative state", async () => {
    let state = createInitialGameState();
    state = resolveAction("TRAVEL", 2, state).state;
    state = resolveAction("TRAVEL", 3, state).state;
    state = resolveAction("TALK", 18, state).state;
    state = resolveAction("START_MYSTERY", 3, state).state;
    state = resolveAction("CHOOSE_ENDING", 404, state).state;
    state = resolveAction("VIEW_EPILOGUE", 404, state).state;
    expect(validateSave(state)).toBe(true);
    await saveGame(state);

    const restored = await loadGame();
    expect(restored.mystery.ending).toMatchObject({
      status: "VIEWED",
      endingId: 404,
      finalChoiceId: 404,
      epilogueText: expect.stringContaining("You set the inquiry aside"),
    });
    expect(() => resolveAction("VIEW_EPILOGUE", 404, restored))
      .toThrow("There is no unread epilogue");
    restored.character.health = 5;
    restored.character.hunger = 90;
    restored.survival.severeHungerMinutes = 119;
    const deceased = resolveAction("TRAVEL", 2, restored).state;
    expect(deceased.character.health).toBe(0);
    expect(validateSave(deceased)).toBe(true);
    await saveGame(restored);
    await archiveDeadLife(deceased);

    const [archive] = await listArchivedLives();
    const archived = await getArchivedLife(archive.id);
    expect(archived.state.mystery.ending).toMatchObject({
      status: "VIEWED",
      endingId: 404,
      finalChoiceId: 404,
    });
    expect(await loadGame()).toBeNull();
    expect(createInitialGameState().mystery).toMatchObject({
      ending: {
        status: "LOCKED",
        endingId: null,
        snapshot: null,
      },
      evidence: [],
      revelations: [],
      decisions: [],
    });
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

  it("saves and archives optional-story outcomes without transferring them to a new life", async () => {
    const state = completePrivateCanopyStory();
    expect(validateSave(state)).toBe(true);
    await saveGame(state);
    const restored = await loadGame();
    expect(restored.characterStories).toEqual(state.characterStories);
    await archiveAndStartNewGame(restored);

    const [archive] = await listArchivedLives();
    const archived = await getArchivedLife(archive.id);
    expect(archived.state.characterStories.arcs.find((arc) => arc.arcId === 501)).toMatchObject({
      status: "COMPLETED",
      decisionId: 5501,
      outcome: "KEEP_PRIVATE",
      completionApplied: true,
    });
    const fresh = createInitialGameState();
    expect(fresh.characterStories.arcs.every((arc) => arc.status === "HIDDEN")).toBe(true);
    expect(fresh.characterStories.arcs.every((arc) =>
      arc.history.length === 0 && arc.evidence.length === 0)).toBe(true);
    expect(fresh.relationships.every((relationship) =>
      relationship.score === 0 && relationship.trust === 0)).toBe(true);
  });

  it("migrates version 13 saves with fresh arc state and preserves a previously heard gossip lead", async () => {
    let legacy = createInitialGameState();
    legacy.character.locationId = 14;
    legacy.minutes = 1080;
    legacy.weather = getWeatherAt(legacy.day, legacy.minutes).id;
    legacy = resolveAction("TALK", 14, legacy).state;
    legacy = resolveAction("LISTEN_GOSSIP", 3, legacy).state;
    delete legacy.characterStories;
    await writeRawSave({ id: "active", version: 13, state: legacy });

    const migrated = await loadGame();
    expect(migrated.characterStories.arcs.find((arc) => arc.arcId === 503)).toMatchObject({
      status: "AVAILABLE",
      discoveredDay: migrated.day,
      history: [expect.objectContaining({ event: "DISCOVERED", targetId: 3 })],
    });
    expect(migrated.characterStories.arcs.filter((arc) => arc.arcId !== 503)
      .every((arc) => arc.status === "HIDDEN")).toBe(true);
    expect((await readRawSave()).version).toBe(SAVE_FORMAT_VERSION);
    expect(validateSave(migrated)).toBe(true);
  });
});
