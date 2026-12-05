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

  it("returns committed employment actions through the worker response protocol", async () => {
    const state = createInitialGameState();
    const workedState = {
      ...state,
      character: { ...state.character, money: 620, energy: 80 },
      workSessions: [{
        id: 1,
        employmentId: 1,
        jobId: 1,
        day: 1,
        startMinutes: 480,
        endMinutes: 600,
        energyBefore: 100,
        wagePesos: 120,
      }],
    };
    const worker = new FakeWorker({
      responses: [{ ok: true, response: {
        kind: "action",
        actionType: "WORK",
        message: "You completed a Market Helper shift and earned ₱120.",
        state: workedState,
      } }],
    });
    const client = createSqlWorkerClient({
      workerFactory: () => worker,
      initializationTimeoutMs: 100,
    });

    await expect(client.execute(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('WORK', 1)",
      state,
    )).resolves.toMatchObject({
      kind: "action",
      actionType: "WORK",
      state: workedState,
    });
    expect(worker.messages[1].sql).toContain("'WORK', 1");
  });

  it("returns survival actions and day changes through the worker response protocol", async () => {
    const state = createInitialGameState();
    const sleptState = {
      ...state,
      day: 2,
      minutes: 340,
      character: { ...state.character, energy: 100, hunger: 48 },
      sleepSessions: [{
        id: 1,
        startDay: 1,
        startMinutes: 1300,
        endDay: 2,
        endMinutes: 340,
        durationMinutes: 480,
        healthBefore: 100,
        healthAfter: 100,
        hungerBefore: 0,
        hungerAfter: 48,
        energyBefore: 20,
        energyAfter: 100,
      }],
    };
    const worker = new FakeWorker({
      responses: [{ ok: true, response: {
        kind: "action",
        actionType: "SLEEP",
        message: "You slept for 8 hours and restored energy.",
        state: sleptState,
      } }],
    });
    const client = createSqlWorkerClient({
      workerFactory: () => worker,
      initializationTimeoutMs: 100,
    });

    await expect(client.execute(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('SLEEP', 1)",
      state,
    )).resolves.toMatchObject({
      kind: "action",
      actionType: "SLEEP",
      state: { day: 2, minutes: 340, character: { energy: 100, hunger: 48 } },
    });
    expect(worker.messages[1].sql).toContain("'SLEEP', 1");
  });

  it("terminates timed-out workers, ignores stale replies, and recovers committed state", async () => {
    const initialState = createInitialGameState();
    const committedState = {
      ...initialState,
      character: { ...initialState.character, locationId: 2 },
    };
    const firstWorker = new FakeWorker({
      responses: [
        { ok: true, response: {
          kind: "action",
          actionType: "BUY_ITEM",
          message: "You bought Bottled Water.",
          state: committedState,
        } },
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
      actionType: "BUY_ITEM",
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
