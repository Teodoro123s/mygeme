import { ACTIVE_SAVE_ID, openSaveDatabase } from "./saveDatabase.js";
import { SAVE_FORMAT_VERSION } from "./saveSystem.js";

export const ARCHIVE_FORMAT_VERSION = 1;

function assertArchiveId(id) {
  if (typeof id !== "string" || !/^life-[a-zA-Z0-9-]+$/.test(id)) {
    throw new Error("The archived life identifier is invalid.");
  }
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
      historyStore.add({
        id: `life-${crypto.randomUUID()}`,
        recordType: "archived-life",
        archiveVersion: ARCHIVE_FORMAT_VERSION,
        sourceSaveVersion: activeRecord?.version ?? 1,
        version: SAVE_FORMAT_VERSION,
        state: stateToArchive,
        archivedAt: new Date().toISOString(),
      });
      savesStore.delete(ACTIVE_SAVE_ID);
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
