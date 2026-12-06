import { restoreProtectedState } from "./actionProcessor.js";
import { createInitialGameState } from "./gameState.js";
import { initializeGameDatabase } from "./initialize.js";
import { runPlayerSql } from "./queryEngine.js";
import { listArchivedLives } from "../systems/archiveSystem.js";
import { syncLegacyPublicDatabase } from "./legacySystem.js";

let databases;
let state;

self.addEventListener("message", async (event) => {
  const { requestId, generation, type } = event.data ?? {};
  try {
    if (type === "initialize") {
      if (databases) throw new Error("The SQL worker is already initialized.");
      const nextState = event.data.state ?? createInitialGameState();
      await import("node-sql-parser/build/sqlite.js");
      const nextDatabases = await initializeGameDatabase();
      try {
        restoreProtectedState(nextDatabases.privateDb, nextState, nextDatabases.queryDb);
        syncLegacyPublicDatabase(
          nextDatabases.queryDb,
          await listArchivedLives(),
        );
      } catch (error) {
        nextDatabases.privateDb.close();
        nextDatabases.queryDb.close();
        throw error;
      }
      databases = nextDatabases;
      state = nextState;
      self.postMessage({ requestId, generation, ok: true });
      return;
    }

    if (type !== "execute" || !databases || !state) {
      throw new Error("The SQL worker is not ready.");
    }
    const response = await runPlayerSql(event.data.sql, state, databases);
    if (response.kind === "action") state = response.state;
    self.postMessage({ requestId, generation, ok: true, response });
  } catch (error) {
    self.postMessage({
      requestId,
      generation,
      ok: false,
      error: { message: error instanceof Error ? error.message : "The SQL worker request failed." },
    });
  }
});
