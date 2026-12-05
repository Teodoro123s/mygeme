import { describe, expect, it } from "vitest";
import { createInitialGameState } from "../src/database/gameState.js";
import { createSqlWorkerClient } from "../src/systems/sqlWorkerClient.js";

class FakeWorker {
  constructor({ initializationError, responses = [] } = {}) {
    this.initializationError = initializationError;
    this.responses = responses;
    this.messages = [];
    this.terminated = false;
    this.onmessage = null;
    this.onerror = null;
  }

  postMessage(message) {
    this.messages.push(message);
    if (message.type === "initialize") {
      const response = this.initializationError
        ? { ok: false, error: { message: this.initializationError } }
        : { ok: true };
      queueMicrotask(() => this.onmessage?.({ data: {
        requestId: message.requestId,
        generation: message.generation,
        ...response,
      } }));
      return;
    }

    const response = this.responses.shift();
    if (!response) return;
    queueMicrotask(() => this.onmessage?.({ data: {
      requestId: message.requestId,
      generation: message.generation,
      ...response,
    } }));
  }

  terminate() {
    this.terminated = true;
  }
}

describe("SQL worker client", () => {
  it("surfaces worker initialization failures and terminates the failed worker", async () => {
    const worker = new FakeWorker({ initializationError: "WASM load failed." });
    const client = createSqlWorkerClient({
      workerFactory: () => worker,
      initializationTimeoutMs: 100,
    });

    await expect(client.execute("SELECT 1", createInitialGameState())).rejects.toThrow("WASM load failed.");
    expect(worker.terminated).toBe(true);
  });

  it("terminates timed-out workers, ignores stale replies, and recovers committed state", async () => {
    const initialState = createInitialGameState();
    const committedState = {
      ...initialState,
      character: { ...initialState.character, locationId: 2 },
    };
    const firstWorker = new FakeWorker({
      responses: [
        { ok: true, response: { kind: "action", state: committedState } },
      ],
    });
    const replacementWorker = new FakeWorker({
      responses: [{ ok: true, response: { kind: "query", result: [] } }],
    });
    const workers = [firstWorker, replacementWorker];
    const client = createSqlWorkerClient({
      workerFactory: () => workers.shift(),
      queryTimeoutMs: 10,
      initializationTimeoutMs: 100,
    });

    await expect(client.execute("INSERT INTO player_actions", initialState)).resolves.toMatchObject({
      kind: "action",
      state: committedState,
    });
    const staleHandler = firstWorker.onmessage;
    const staleRequest = firstWorker.messages[1];
    await expect(client.execute("SELECT 1", committedState)).rejects.toThrow("timed out");
    expect(firstWorker.terminated).toBe(true);

    staleHandler({ data: {
      requestId: staleRequest.requestId,
      generation: staleRequest.generation,
      ok: true,
      response: { kind: "action", state: initialState },
    } });
    await expect(client.execute("SELECT 1", committedState)).resolves.toMatchObject({
      kind: "query",
      result: [],
    });
    expect(replacementWorker.messages[0]).toMatchObject({
      type: "initialize",
      state: committedState,
    });
  });
});
