const DEFAULT_QUERY_TIMEOUT_MS = 1500;
const DEFAULT_INITIALIZATION_TIMEOUT_MS = 15000;

function defaultWorkerFactory() {
  return new Worker(new URL("../database/sqlWorker.js", import.meta.url), { type: "module" });
}

function cloneState(state) {
  return structuredClone(state);
}

export function createSqlWorkerClient({
  workerFactory = defaultWorkerFactory,
  queryTimeoutMs = DEFAULT_QUERY_TIMEOUT_MS,
  initializationTimeoutMs = DEFAULT_INITIALIZATION_TIMEOUT_MS,
} = {}) {
  let worker = null;
  let generation = 0;
  let requestSequence = 0;
  let initialized = false;
  let initializationPromise = null;
  let committedState = null;
  const pendingRequests = new Map();

  function rejectGeneration(workerGeneration, error) {
    pendingRequests.forEach((request, requestId) => {
      if (request.generation !== workerGeneration) return;
      clearTimeout(request.timeout);
      pendingRequests.delete(requestId);
      request.reject(error);
    });
  }

  function discardWorker(instance, error) {
    if (worker !== instance) return;
    const discardedGeneration = generation;
    worker = null;
    initialized = false;
    initializationPromise = null;
    generation += 1;
    instance.onmessage = null;
    instance.onerror = null;
    instance.terminate();
    if (error) rejectGeneration(discardedGeneration, error);
  }

  function request(instance, workerGeneration, type, payload, timeoutMs) {
    return new Promise((resolve, reject) => {
      const requestId = ++requestSequence;
      const timeout = setTimeout(() => {
        const message = type === "execute"
          ? "SQL execution timed out; its worker was terminated."
          : "SQL worker initialization timed out; its worker was terminated.";
        discardWorker(instance, new Error(message));
      }, timeoutMs);

      pendingRequests.set(requestId, { generation: workerGeneration, resolve, reject, timeout });
      try {
        instance.postMessage({ requestId, generation: workerGeneration, type, ...payload });
      } catch (error) {
        discardWorker(instance, new Error(
          error instanceof Error ? `Could not send a request to the SQL worker: ${error.message}` : "Could not send a request to the SQL worker.",
        ));
      }
    });
  }

  async function ensureWorker() {
    if (initialized) return;
    if (initializationPromise) return initializationPromise;

    let instance;
    try {
      instance = workerFactory();
    } catch (error) {
      throw new Error(error instanceof Error ? `Could not start the SQL worker: ${error.message}` : "Could not start the SQL worker.");
    }
    const workerGeneration = ++generation;
    worker = instance;
    instance.onmessage = (event) => {
      if (worker !== instance || workerGeneration !== generation) return;
      const message = event.data;
      if (message?.generation !== workerGeneration) return;
      const pending = pendingRequests.get(message.requestId);
      if (!pending || pending.generation !== workerGeneration) return;
      clearTimeout(pending.timeout);
      pendingRequests.delete(message.requestId);
      if (message.ok) pending.resolve(message);
      else pending.reject(new Error(message.error?.message ?? "The SQL worker request failed."));
    };
    instance.onerror = () => {
      discardWorker(instance, new Error("The SQL worker stopped unexpectedly and was terminated."));
    };

    initializationPromise = request(
      instance,
      workerGeneration,
      "initialize",
      { state: cloneState(committedState) },
      initializationTimeoutMs,
    ).then(() => {
      if (worker !== instance || generation !== workerGeneration) {
        throw new Error("The SQL worker was replaced during initialization.");
      }
      initialized = true;
    }).catch((error) => {
      discardWorker(instance);
      throw error;
    }).finally(() => {
      if (worker === instance && generation === workerGeneration) initializationPromise = null;
    });
    return initializationPromise;
  }

  async function execute(sql, initialState) {
    if (!committedState) committedState = cloneState(initialState);
    await ensureWorker();
    const message = await request(worker, generation, "execute", { sql }, queryTimeoutMs);
    if (message.response?.kind === "action") committedState = cloneState(message.response.state);
    return message.response;
  }

  async function reset(state) {
    if (worker) discardWorker(worker, new Error("The SQL worker was reset."));
    committedState = cloneState(state);
    await ensureWorker();
  }

  function terminate() {
    if (worker) discardWorker(worker, new Error("The SQL worker was closed."));
    committedState = null;
  }

  return { execute, reset, terminate };
}

const sqlWorkerClient = createSqlWorkerClient();

export const runPlayerSqlInWorker = (sql, state) => sqlWorkerClient.execute(sql, state);
export const resetSqlWorker = (state) => sqlWorkerClient.reset(state);
export const terminateSqlWorker = () => sqlWorkerClient.terminate();
