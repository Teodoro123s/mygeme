import { ACTIVE_SAVE_ID, openSaveDatabase } from "./saveDatabase.js";
import { SAVE_FORMAT_VERSION, validateSave } from "./saveSystem.js";

export const ARCHIVE_FORMAT_VERSION = 3;

function assertArchiveId(id) {
  if (typeof id !== "string" || !/^life-[a-zA-Z0-9-]+$/.test(id)) {
    throw new Error("The archived life identifier is invalid.");
  }
}

function getCharacterId(state) {
  return state?.life?.id ?? state?.character?.id ?? null;
}

function hasArchivedCharacter(records, state) {
  const characterId = getCharacterId(state);
  return characterId !== null && records.some((record) =>
    record.characterId === characterId || getCharacterId(record.state) === characterId);
}

export async function archiveAndStartNewGame(currentState) {
  const db = await openSaveDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(["saves", "history"], "readwrite");
    const historyStore = transaction.objectStore("history");
    const savesStore = transaction.objectStore("saves");
    const activeRequest = savesStore.get(ACTIVE_SAVE_ID);
    activeRequest.onsuccess = () => {
      const activeRecord = activeRequest.result;
      const stateToArchive = activeRecord?.state ?? currentState;
      const historyRequest = historyStore.getAll();
      historyRequest.onsuccess = () => {
        try {
          if (!hasArchivedCharacter(historyRequest.result, stateToArchive)) {
            historyStore.add({
              id: `life-${crypto.randomUUID()}`,
              characterId: getCharacterId(stateToArchive),
              recordType: "archived-life",
              archiveVersion: ARCHIVE_FORMAT_VERSION,
              outcome: "retirement",
              sourceSaveVersion: activeRecord?.version ?? SAVE_FORMAT_VERSION,
              version: SAVE_FORMAT_VERSION,
              state: stateToArchive,
              archivedAt: new Date().toISOString(),
            });
          }
          savesStore.delete(ACTIVE_SAVE_ID);
        } catch {
          transaction.abort();
        }
      };
      historyRequest.onerror = () => {
        transaction.abort();
      };
    };
    activeRequest.onerror = () => {
      transaction.abort();
    };
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(new Error("Could not archive the previous life."));
    };
    transaction.onabort = () => {
      db.close();
      reject(new Error("Starting a new life was interrupted."));
    };
  });
}

export async function archiveDeadLife(deadState) {
  if (!validateSave(deadState) || deadState.character.health !== 0) {
    throw new Error("Only a valid character whose health reached zero can be archived as deceased.");
  }
  const db = await openSaveDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(["saves", "history"], "readwrite");
    const historyStore = transaction.objectStore("history");
    const savesStore = transaction.objectStore("saves");
    const activeRequest = savesStore.get(ACTIVE_SAVE_ID);
    activeRequest.onsuccess = () => {
      const activeRecord = activeRequest.result;
      const historyRequest = historyStore.getAll();
      historyRequest.onsuccess = () => {
        try {
          if (!hasArchivedCharacter(historyRequest.result, deadState)) {
            historyStore.add({
              id: `life-${crypto.randomUUID()}`,
              characterId: getCharacterId(deadState),
              recordType: "archived-life",
              archiveVersion: ARCHIVE_FORMAT_VERSION,
              outcome: "death",
              deathCause: deadState.survival.deathCause,
              sourceSaveVersion: activeRecord?.version ?? SAVE_FORMAT_VERSION,
              version: SAVE_FORMAT_VERSION,
              state: deadState,
              archivedAt: new Date().toISOString(),
            });
          }
          if (getCharacterId(activeRecord?.state) === getCharacterId(deadState)) {
            savesStore.delete(ACTIVE_SAVE_ID);
          }
        } catch {
          transaction.abort();
        }
      };
      historyRequest.onerror = () => transaction.abort();
    };
    activeRequest.onerror = () => transaction.abort();
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(new Error("Could not archive the deceased life."));
    };
    transaction.onabort = () => {
      db.close();
      reject(new Error("The deceased life was not archived; its active save was preserved."));
    };
  });
}

export async function listArchivedLives() {
  const db = await openSaveDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction("history", "readonly").objectStore("history").getAll();
    request.onsuccess = () => {
      const lives = request.result;
      db.close();
      lives.sort((left, right) => String(right.archivedAt ?? "").localeCompare(String(left.archivedAt ?? "")));
      resolve(lives);
    };
    request.onerror = () => {
      db.close();
      reject(new Error("Could not load life history."));
    };
  });
}

export async function getArchivedLife(id) {
  assertArchiveId(id);
  const db = await openSaveDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction("history", "readonly").objectStore("history").get(id);
    request.onsuccess = () => {
      const record = request.result;
      db.close();
      if (record?.archiveVersion > ARCHIVE_FORMAT_VERSION) {
        reject(new Error("This archived life uses an unsupported archive version; it was kept unchanged."));
        return;
      }
      resolve(record ?? null);
    };
    request.onerror = () => {
      db.close();
      reject(new Error("Could not inspect the archived life."));
    };
  });
}

export async function deleteArchivedLife(id, confirmed = false) {
  assertArchiveId(id);
  if (confirmed !== true) throw new Error("Confirm deletion before removing an archived life.");
  const db = await openSaveDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("history", "readwrite");
    transaction.objectStore("history").delete(id);
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(new Error("Could not delete the archived life."));
    };
    transaction.onabort = () => {
      db.close();
      reject(new Error("Deleting the archived life was interrupted."));
    };
  });
}
