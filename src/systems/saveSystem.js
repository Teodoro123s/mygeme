import { residents } from "../database/worldData.js";
import { ACTIVE_SAVE_ID, openSaveDatabase } from "./saveDatabase.js";
export const SAVE_FORMAT_VERSION = 2;

export async function loadGame() {
  const db = await openSaveDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction("saves", "readonly").objectStore("saves").get(ACTIVE_SAVE_ID);
    request.onsuccess = async () => {
      const record = request.result;
      db.close();
      if (!record) {
        resolve(null);
        return;
      }
      try {
        const needsUpgrade = record.version === undefined || record.version === 1;
        if (record.version !== undefined && !needsUpgrade && record.version !== SAVE_FORMAT_VERSION) {
          throw new Error("This save uses an unsupported version. It was kept and not overwritten.");
        }
        const state = needsUpgrade ? migrateLegacyState(record.state) : record.state;
        if (!validateSave(state)) {
          throw new Error("A damaged save was found; it was kept and not overwritten.");
        }
        if (needsUpgrade) await saveGame(state);
        resolve(state);
      } catch (error) {
        reject(error);
      }
    };
    request.onerror = () => {
      db.close();
      reject(new Error("Could not load the saved game."));
    };
  });
}

export async function saveGame(state) {
  if (!validateSave(state)) {
    throw new Error("The current game state failed validation; the existing save was not replaced.");
  }
  const db = await openSaveDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("saves", "readwrite");
    transaction.objectStore("saves").put({
      id: ACTIVE_SAVE_ID,
      version: SAVE_FORMAT_VERSION,
      state,
      updatedAt: new Date().toISOString(),
    });
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(new Error("Could not save your game."));
    };
    transaction.onabort = () => {
      db.close();
      reject(new Error("Saving your game was interrupted."));
    };
  });
}

export function validateSave(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { character, day, minutes, quest, inventory, weather } = value;
  const validCharacter = Boolean(
    character &&
    typeof character.name === "string" && character.name.trim().length > 0 &&
    Number.isInteger(character.health) && character.health >= 0 && character.health <= 100 &&
    Number.isInteger(character.hunger) && character.hunger >= 0 && character.hunger <= 100 &&
    Number.isInteger(character.energy) && character.energy >= 0 && character.energy <= 100 &&
    Number.isInteger(character.money) && character.money >= 0 &&
    Number.isInteger(character.locationId) && character.locationId >= 1 && character.locationId <= 5,
  );
  const validQuestShape = Boolean(
    quest &&
    quest.id === 1 &&
    quest.title === "The Missing Package" &&
    typeof quest.description === "string" &&
    ["available", "active", "completed"].includes(quest.status) &&
    Number.isInteger(quest.stage) && quest.stage >= 0 && quest.stage <= 5 &&
    Array.isArray(quest.objectives) &&
    quest.objectives.length === 5 &&
    quest.objectives.every((objective) =>
      typeof objective.description === "string" && typeof objective.complete === "boolean"),
  );
  const expectedCompletedObjectives = quest?.status === "available"
    ? 0
    : quest?.status === "completed"
      ? 5
      : quest?.stage === 0
        ? 1
        : quest?.stage === 1
          ? 2
          : quest?.stage === 2
            ? 3
            : quest?.stage === 3
              ? 4
              : -1;
  const validQuestProgress = Boolean(
    validQuestShape &&
    ((quest.status === "available" && quest.stage === 0) ||
      (quest.status === "active" && [0, 1, 2, 3].includes(quest.stage)) ||
      (quest.status === "completed" && quest.stage === 5)) &&
    quest.objectives.every((objective, index) =>
      objective.complete === (index < expectedCompletedObjectives)),
  );
  const discoveries = value.discoveries;
  const validDiscoveries = Boolean(
    discoveries &&
    Array.isArray(discoveries.residentIds) &&
    discoveries.residentIds.every((id) => Number.isInteger(id) && id >= 1 && id <= 5) &&
    new Set(discoveries.residentIds).size === discoveries.residentIds.length &&
    Array.isArray(discoveries.clueIds) &&
    discoveries.clueIds.every((id) => Number.isInteger(id) && id >= 1 && id <= 2) &&
    new Set(discoveries.clueIds).size === discoveries.clueIds.length &&
    (quest.status !== "completed" ||
      (discoveries.clueIds.includes(1) && discoveries.clueIds.includes(2))),
  );
  const validConversationHistory = Array.isArray(value.conversationHistory) &&
    value.conversationHistory.length <= 200 &&
    value.conversationHistory.every((entry) =>
      entry &&
      Number.isInteger(entry.residentId) && entry.residentId >= 1 && entry.residentId <= 5 &&
      ["TALK", "DIALOGUE"].includes(entry.type) &&
      typeof entry.message === "string" && entry.message.length <= 2000 &&
      Number.isInteger(entry.day) && entry.day >= 1 &&
      Number.isInteger(entry.minutes) && entry.minutes >= 0 && entry.minutes < 1440);
  const expectedMoney = quest?.status === "completed" ? 600 : 500;
  const validInventory = quest?.status === "completed"
    ? inventory?.length === 1 && inventory[0]?.item_name === "Delivered Package" && inventory[0]?.quantity === 1
    : Array.isArray(inventory) && inventory.length === 0;
  return Boolean(
    validCharacter &&
    Number.isInteger(day) && day >= 1 &&
    Number.isInteger(minutes) && minutes >= 0 && minutes < 1440 &&
    typeof weather === "string" &&
    validQuestProgress &&
    validDiscoveries &&
    validConversationHistory &&
    character.money === expectedMoney &&
    validInventory &&
    (value.activeConversation === null ||
      (Number.isInteger(value.activeConversation) && value.activeConversation >= 1 && value.activeConversation <= 5)) &&
    (value.activeConversation === null ||
      residentsAtLocation(value.activeConversation, character.locationId)),
  );
}

function residentsAtLocation(residentId, locationId) {
  return residents.some((resident) =>
    resident.id === residentId && resident.location_id === locationId);
}

function migrateLegacyState(state) {
  if (!state || typeof state !== "object" || Array.isArray(state)) return state;
  const stage = state.quest?.stage ?? 0;
  const locationId = state.character?.locationId;
  const inferredClueIds = [];
  if (state.quest?.status === "completed" || stage >= 2 || (stage === 1 && locationId === 5)) inferredClueIds.push(1);
  if (state.quest?.status === "completed" || (state.quest?.status === "active" && stage === 3 && locationId === 4)) {
    inferredClueIds.push(2);
  }
  const existingDiscoveries = state.discoveries && typeof state.discoveries === "object"
    ? state.discoveries
    : {};
  return {
    ...state,
    discoveries: {
      residentIds: Array.isArray(existingDiscoveries.residentIds)
        ? existingDiscoveries.residentIds
        : Number.isInteger(state.activeConversation) ? [state.activeConversation] : [],
      clueIds: Array.isArray(existingDiscoveries.clueIds)
        ? existingDiscoveries.clueIds
        : inferredClueIds,
    },
    conversationHistory: Array.isArray(state.conversationHistory) ? state.conversationHistory : [],
  };
}
