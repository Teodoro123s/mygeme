import { useCallback, useEffect, useRef, useState } from "react";
import {
  CloudLightning,
  CloudRain,
  CloudSun,
  Compass,
  Database,
  Heart,
  History,
  MapPin,
  Play,
  Save,
  Sparkles,
  Sun,
  UserRound,
  Utensils,
  Zap,
} from "lucide-react";
import { locations, residents } from "./database/worldData.js";
import { createInitialGameState } from "./database/gameState.js";
import { shopProducts } from "./database/shopData.js";
import { medicalTreatments } from "./database/medicalData.js";
import { getSurvivalStatus } from "./database/survivalSystem.js";
import { getBusinessStatus } from "./database/businessData.js";
import { getResidentWorldStatus } from "./database/npcScheduleData.js";
import { getWorldPeriodLabel } from "./database/worldTime.js";
import { getWeatherById } from "./database/weatherSystem.js";
import { GOSSIP_CATALOG } from "./database/socialData.js";
import {
  jobs,
  MAX_WORK_SESSIONS_PER_DAY,
  WORK_ENERGY_COST,
  WORK_SESSION_MINUTES,
} from "./database/jobData.js";
import { useGameStore } from "./stores/gameStore.js";
import {
  runPlayerSqlInWorker,
  terminateSqlWorker,
} from "./systems/sqlWorkerClient.js";
import {
  loadGame,
  saveGame,
  validateSave,
} from "./systems/saveSystem.js";
import {
  archiveAndStartNewGame,
  archiveDeadLife,
  deleteArchivedLife,
  getArchivedLife,
  listArchivedLives,
} from "./systems/archiveSystem.js";

const initialQuery = "SELECT name, location_type, description\nFROM locations;";
const weatherIcons = {
  SUNNY: Sun,
  CLOUDY: CloudSun,
  RAINY: CloudRain,
  STORMY: CloudLightning,
};

function formatTime(minutes) {
  const hour = Math.floor(minutes / 60) % 24;
  const minute = minutes % 60;
  return `${String(hour % 12 || 12).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

function objectiveState(quest) {
  if (quest.status === "available") return "Talk to Aling Maria at the Sari-Sari Store.";
  if (quest.status === "completed") return "The package was delivered to Ana. Barangay mystery solved.";
  return quest.objectives.find((objective) => !objective.complete)?.description ?? "Follow the clues.";
}

export default function App() {
  const mountRef = useRef(null);
  const gameRef = useRef(null);
  const locationIdRef = useRef(null);
  const editorLoadRef = useRef(null);
  const gameState = useGameStore((store) => store.gameState);
  const gameStateRef = useRef(gameState);
  const setGameState = useGameStore((store) => store.setGameState);
  const operationRef = useRef(false);
  const [query, setQuery] = useState(initialQuery);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saveState, setSaveState] = useState("Loading local save...");
  const [saveReady, setSaveReady] = useState(false);
  const [canAutoSave, setCanAutoSave] = useState(false);
  const [databaseReady, setDatabaseReady] = useState(false);
  const [saveWritable, setSaveWritable] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [history, setHistory] = useState([]);
  const [archivedLives, setArchivedLives] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [selectedArchive, setSelectedArchive] = useState(null);
  const [SqlEditor, setSqlEditor] = useState(null);
  const [sqlEditorLoading, setSqlEditorLoading] = useState(false);
  const [sqlEditorError, setSqlEditorError] = useState("");
  const [worldError, setWorldError] = useState("");
  const currentLocation = locations.find((location) => location.id === gameState.character.locationId);
  const localResidents = residents.filter((person) =>
    getResidentWorldStatus(person.id, gameState.minutes).locationId === gameState.character.locationId);
  const survivalStatus = getSurvivalStatus(gameState.character, gameState.illness);
  const weather = getWeatherById(gameState.weather);
  const WeatherIcon = weatherIcons[weather?.id] ?? CloudSun;

  locationIdRef.current = gameState.character.locationId;
  gameStateRef.current = gameState;

  const requestSqlEditor = useCallback(() => {
    if (SqlEditor || editorLoadRef.current) return;
    setSqlEditorLoading(true);
    setSqlEditorError("");
    editorLoadRef.current = import("./components/SqlEditor.jsx")
      .then(({ default: Editor }) => setSqlEditor(() => Editor))
      .catch((caught) => {
        setSqlEditorError(caught instanceof Error ? caught.message : "Could not load SQL syntax highlighting.");
      })
      .finally(() => {
        editorLoadRef.current = null;
        setSqlEditorLoading(false);
      });
  }, [SqlEditor]);

  const executeQuery = useCallback(async () => {
    if (!databaseReady || operationRef.current || gameState.character.health <= 0) return;
    operationRef.current = true;
    setBusy(true);
    setError("");
    setResult(null);
    setHistory((previous) => [query, ...previous.filter((entry) => entry !== query)].slice(0, 8));
    try {
      const response = await runPlayerSqlInWorker(query, gameState);
      if (response?.kind === "action") {
        if (response.state.character.health === 0) {
          try {
            await archiveDeadLife(response.state);
            terminateSqlWorker();
            setGameState(createInitialGameState());
            setCanAutoSave(true);
            setSaveWritable(true);
            setSaveState("Previous life archived. A new life is ready.");
            setSaveError("");
            setResult({
              type: "action",
              message: `${response.message} The life was archived and a new character has started.`,
              actionType: response.actionType,
              affectedRows: response.affectedRows,
            });
            try {
              setArchivedLives(await listArchivedLives());
            } catch (caught) {
              setSaveError(caught instanceof Error ? caught.message : "Could not refresh life history.");
            }
          } catch (caught) {
            terminateSqlWorker();
            setSaveState("Death archive failed.");
            setError(caught instanceof Error
              ? `The life ended, but could not be archived. The action was not applied: ${caught.message}`
              : "The life ended, but could not be archived. The action was not applied.");
          }
        } else {
          setGameState(response.state);
          setResult({
            type: "action",
            message: response.message,
            actionType: response.actionType,
            affectedRows: response.affectedRows,
          });
        }
      } else {
        setResult({ type: "query", tables: response?.result ?? [] });
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The query could not be completed.");
    } finally {
      operationRef.current = false;
      setBusy(false);
    }
  }, [busy, databaseReady, gameState, query, setGameState]);

  useEffect(() => {
    if (!mountRef.current) return undefined;
    let active = true;
    import("./game/WorldScene.js").then(({ createWorldGame }) => {
      if (!active || !mountRef.current) return;
      const game = createWorldGame(mountRef.current);
      gameRef.current = game;
      game.events.once("barangay-ready", (scene) => {
        if (active) {
          scene.movePlayer(locationIdRef.current, false);
          scene.updateWorld(gameStateRef.current);
        }
      });
    }).catch((caught) => {
      if (active) setWorldError(caught instanceof Error ? caught.message : "Could not load the barangay world.");
    });
    return () => {
      active = false;
      terminateSqlWorker();
      gameRef.current?.destroy(true);
      gameRef.current = null;
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function restoreSave() {
      try {
        const saved = await loadGame();
        if (!active) return;
        if (saved && !validateSave(saved)) {
          setDatabaseReady(true);
          setSaveState("A damaged save was found; it was not overwritten.");
          setSaveError("Your existing save did not pass validation. Start a new life only if you want to archive and replace it.");
          setCanAutoSave(false);
          setSaveWritable(false);
          setSaveReady(true);
          return;
        }
        let nextState = saved ?? createInitialGameState();
        let recoveredDeath = false;
        if (saved?.character.health === 0) {
          try {
            await archiveDeadLife(saved);
            nextState = createInitialGameState();
            recoveredDeath = true;
          } catch (caught) {
            setGameState(saved);
            setDatabaseReady(true);
            setSaveState("Death archive pending.");
            setSaveError(caught instanceof Error
              ? `A deceased life could not be archived. Reload to retry: ${caught.message}`
              : "A deceased life could not be archived. Reload to retry.");
            setCanAutoSave(false);
            setSaveWritable(false);
            setSaveReady(true);
            return;
          }
        }
        setGameState(nextState);
        setDatabaseReady(true);
        setSaveState(recoveredDeath
          ? "Previous life archived. A new life is ready."
          : saved ? "Life restored from this browser." : "A new life is ready.");
        setCanAutoSave(true);
        setSaveWritable(true);
        setSaveReady(true);
        setArchivedLives(await listArchivedLives());
      } catch (caught) {
        if (!active) return;
        setDatabaseReady(true);
        setSaveError(caught instanceof Error ? caught.message : "Could not restore local save data.");
        setSaveState("Local save unavailable.");
        setSaveWritable(false);
        setSaveReady(true);
      }
    }
    restoreSave();
    return () => {
      active = false;
    };
  }, [setGameState]);

  useEffect(() => {
    if (!saveReady || !canAutoSave || busy) return undefined;
    let active = true;
    saveGame(gameState).then(() => {
      if (active) {
        setSaveState("All progress saved locally.");
        setSaveError("");
      }
    }).catch((caught) => {
      if (active) {
        setSaveState("Save failed.");
        setSaveError(caught instanceof Error ? caught.message : "Could not save your game.");
      }
    });
    const scene = gameRef.current?.scene.getScene("Barangay");
    if (scene?.sys.isActive()) {
      scene.movePlayer(gameState.character.locationId);
      scene.updateWorld(gameState);
    }
    return () => {
      active = false;
    };
  }, [gameState, saveReady, canAutoSave, busy]);

  const insertQuery = (text) => {
    setQuery(text);
    setError("");
    setResult(null);
  };

  async function saveNow() {
    if (operationRef.current) return;
    if (!saveWritable) {
      setSaveError("Saving is unavailable until the existing save is restored or archived.");
      return;
    }
    operationRef.current = true;
    setBusy(true);
    try {
      await saveGame(gameState);
      setSaveState("All progress saved locally.");
      setSaveError("");
      setCanAutoSave(true);
      setSaveWritable(true);
    } catch (caught) {
      setSaveState("Save failed.");
      setSaveError(caught instanceof Error ? caught.message : "Could not save your game.");
    } finally {
      operationRef.current = false;
      setBusy(false);
    }
  }

  async function startNewLife() {
    if (!databaseReady || operationRef.current) return;
    if (!window.confirm("Archive this life and start a new one? Your current progress will be kept in life history.")) return;
    operationRef.current = true;
    setBusy(true);
    try {
      if (saveWritable) await saveGame(gameState);
      await archiveAndStartNewGame(gameState);
      const freshState = createInitialGameState();
      terminateSqlWorker();
      setCanAutoSave(true);
      setSaveWritable(true);
      setGameState(freshState);
      setResult(null);
      setError("");
      setQuery(initialQuery);
      setArchivedLives(await listArchivedLives());
      setSaveState("New life started. Previous progress is archived.");
      setSaveError("");
    } catch (caught) {
      setSaveError(caught instanceof Error ? caught.message : "Could not start a new life.");
    } finally {
      operationRef.current = false;
      setBusy(false);
    }
  }

  async function inspectArchivedLife(id) {
    try {
      setSelectedArchive(await getArchivedLife(id));
    } catch (caught) {
      setSaveError(caught instanceof Error ? caught.message : "Could not inspect this archived life.");
    }
  }

  async function removeArchivedLife(life) {
    const name = life.state?.character?.name ?? "this life";
    if (!window.confirm(`Permanently delete the archived life of ${name}? This cannot be undone.`)) return;
    try {
      await deleteArchivedLife(life.id, true);
      setArchivedLives(await listArchivedLives());
      setSelectedArchive((selected) => selected?.id === life.id ? null : selected);
    } catch (caught) {
      setSaveError(caught instanceof Error ? caught.message : "Could not delete the archived life.");
    }
  }

  return (
    <main className="game-shell">
      <header className="game-header">
        <div className="game-brand">
          <div className="brand-emblem"><span>SQL</span><i /></div>
          <div><h1>SQL Barangay</h1><p>LIFE BY QUERY</p></div>
        </div>
        <div className="header-center">
          <span className="character-chip"><UserRound size={15} /> {gameState.character.name}</span>
          <span className="header-divider" />
          <span className="day-chip">DAY {String(gameState.day).padStart(2, "0")}</span>
          <span className="time-chip">{formatTime(gameState.minutes)}</span>
          <span className="day-chip">{getWorldPeriodLabel(gameState.minutes).toUpperCase()}</span>
          <span className="weather-chip"><WeatherIcon size={15} /> {weather?.displayName ?? "Unknown weather"}</span>
        </div>
        <div className="header-actions">
          <button className="save-button" onClick={saveNow} disabled={!saveWritable || busy || gameState.character.health <= 0} title="Save now"><Save size={15} /> Save</button>
          <button className="history-button" onClick={() => setShowHistory((visible) => !visible)} title="Life history">
            <History size={15} /><span>{archivedLives.length}</span>
          </button>
          <button className="new-life-button" onClick={startNewLife} disabled={!databaseReady || busy || gameState.character.health <= 0}>New Life</button>
        </div>
      </header>

      {saveError && <div className="save-alert" role="status">{saveError}</div>}
      {showHistory && (
        <section className="history-panel">
          <div className="panel-title"><History size={16} /><strong>Life history</strong><button onClick={() => setShowHistory(false)}>Close</button></div>
          {archivedLives.length ? archivedLives.map((life) => (
            <div className="history-entry" key={life.id}>
              <button type="button" onClick={() => inspectArchivedLife(life.id)}>
                {life.state?.character?.name ?? "Unknown life"} · Day {life.state?.day ?? "?"}
              </button>
              <div className="history-entry-actions">
                <small>Archived {new Date(life.archivedAt).toLocaleString()}</small>
                <button type="button" onClick={() => removeArchivedLife(life)}>Delete</button>
              </div>
            </div>
          )) : <p>No archived lives yet. Starting a new life archives the current one.</p>}
          {selectedArchive && (
            <section className="archive-inspection" aria-label="Archived life details">
              <div className="panel-title">
                <strong>{selectedArchive.state?.character?.name ?? "Unknown life"}</strong>
                <button type="button" onClick={() => setSelectedArchive(null)}>Close</button>
              </div>
              <p>Day {selectedArchive.state?.day ?? "?"} · {locations.find((location) => location.id === selectedArchive.state?.character?.locationId)?.name ?? "Unknown location"}</p>
              <p>Weather: {getWeatherById(selectedArchive.state?.weather)?.displayName ?? selectedArchive.state?.weather ?? "Unknown"}</p>
              <p>Money: ₱{selectedArchive.state?.character?.money ?? "?"} · Quest: {selectedArchive.state?.quest?.status ?? "unknown"}</p>
              {selectedArchive.outcome === "death" && (
                <p>Life ended from {selectedArchive.deathCause ?? "unknown causes"} · Final health {selectedArchive.state?.character?.health ?? "?"}/100</p>
              )}
              {selectedArchive.state?.character && (
                <p>Final needs: hunger {selectedArchive.state.character.hunger}/100 · energy {selectedArchive.state.character.energy}/100</p>
              )}
              {selectedArchive.state?.illness && (
                <p>Final illness: {selectedArchive.state.illness.type.replaceAll("_", " ")} ({selectedArchive.state.illness.severity})</p>
              )}
              <p>Treatments received: {selectedArchive.state?.treatmentHistory?.length ?? 0}</p>
              <p>Social records: {selectedArchive.state?.relationships?.filter((entry) => entry.score > 0).length ?? 0} relationships developed · {selectedArchive.state?.gossipDiscoveries?.length ?? 0} rumors heard</p>
              {(selectedArchive.state?.inventory ?? []).length > 0 && (
                <p>Inventory: {selectedArchive.state.inventory.map((item) => `${item.item_name} × ${item.quantity}`).join(", ")}</p>
              )}
              <ul>
                {(selectedArchive.state?.quest?.objectives ?? []).map((objective, index) => (
                  <li key={`${objective.description}-${index}`}>{objective.complete ? "Complete: " : "Pending: "}{objective.description}</li>
                ))}
              </ul>
              <small>Read-only archive · format {selectedArchive.archiveVersion ?? "legacy"}</small>
            </section>
          )}
        </section>
      )}

      <div className="main-grid">
        <section className="world-panel">
          <div className="world-heading">
            <div>
              <div className="overline"><Compass size={13} /> PUROK SAN ISIDRO</div>
              <h2>{currentLocation?.name ?? "Barangay"}</h2>
            </div>
            <div className="location-indicator"><MapPin size={14} /> LOCATION {gameState.character.locationId} / {locations.length}</div>
          </div>
          <div className="world-frame">
            {worldError && <p className="world-error" role="alert">{worldError}</p>}
            <div ref={mountRef} className="phaser-mount" />
          </div>
          <div className="world-caption">
            <span>Hover over a neighbor to learn who they are.</span>
            <span><i /> SQL-DRIVEN WORLD</span>
          </div>
          <section className="character-card">
            <div className="character-title"><h3><UserRound size={16} /> Character Status</h3><span>{gameState.character.name} · Resident</span></div>
            <div className="status-grid">
              <StatusMeter icon={<Heart size={15} />} label="Health" value={gameState.character.health} tone="health" suffix="%" />
              <StatusMeter icon={<Utensils size={15} />} label="Hunger" value={gameState.character.hunger} tone="hunger" suffix="%" />
              <StatusMeter icon={<Zap size={15} />} label="Energy" value={gameState.character.energy} tone="energy" suffix="%" />
              <div className="money-status"><span>₱</span><div><small>POCKET MONEY</small><strong>₱{gameState.character.money}</strong></div></div>
            </div>
            <div className={`survival-condition ${survivalStatus.level}`} role="status">
              <span>CURRENT CONDITION</span><strong>{survivalStatus.condition}</strong>
            </div>
            <div className={`illness-indicator ${gameState.illness ? "ill" : "healthy"}`} aria-label="Health condition">
              <span>HEALTH CONDITION</span>
              <strong>{gameState.illness
                ? `Ill · ${gameState.illness.type.replaceAll("_", " ")} (${gameState.illness.severity})`
                : "Healthy"}</strong>
              {gameState.illness && (
                <small>{Math.ceil(gameState.illness.remainingMinutes / 60)} in-game hours remaining</small>
              )}
            </div>
            {survivalStatus.warnings.length > 0 && (
              <ul className={`survival-warnings ${survivalStatus.level}`} aria-label="Survival warnings">
                {survivalStatus.warnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
            )}
            <div className="inventory-row">
              <span><Database size={14} /> INVENTORY</span>
              {gameState.inventory.length
                ? gameState.inventory.map((item) => <b key={item.item_name}>{item.item_name} × {item.quantity}</b>)
                : <i>Your pockets are empty.</i>}
            </div>
            <details className="survival-examples">
              <summary>Food and sleep · SQL actions</summary>
              <p>Eating quantity is optional and capped at 10 per action. Sleep is available at approved rest locations; home is free and the Boarding House costs ₱30.</p>
              <pre>{`SELECT product_id, product_name, hunger_restore
FROM food_items;`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id, quantity)
VALUES ('EAT_ITEM', 4, 2);`}</pre>
              <pre>{`SELECT location_id, location_name, rest_type, cost_pesos
FROM rest_locations;`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('SLEEP', 1);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('SLEEP', 15);`}</pre>
            </details>
          </section>
        </section>

        <aside className="right-rail">
          <section className="quest-panel">
            <div className="quest-heading">
              <div className="quest-spark"><Sparkles size={17} /></div>
              <div><div className="overline">LOCAL STORY</div><h3>{gameState.quest.title}</h3></div>
              <span className={`quest-badge ${gameState.quest.status}`}>{gameState.quest.status.toUpperCase()}</span>
            </div>
            <p className="quest-description">{gameState.quest.description}</p>
            <div className="quest-next">
              <span>NEXT OBJECTIVE</span>
              <p>{objectiveState(gameState.quest)}</p>
            </div>
            <ol className="objective-list">
              {(gameState.quest.status === "available"
                ? []
                : gameState.quest.status === "completed"
                  ? gameState.quest.objectives
                  : gameState.quest.objectives.slice(0, Math.min(gameState.quest.stage + 2, gameState.quest.objectives.length)))
                .map((objective, index) => (
                <li className={objective.complete ? "complete" : ""} key={objective.description}>
                  <span>{objective.complete ? "✓" : String(index + 1).padStart(2, "0")}</span>{objective.description}
                </li>
              ))}
            </ol>
          </section>

          <SocialPanel
            relationships={gameState.relationships}
            residentIds={gameState.discoveries.residentIds}
            gossipDiscoveries={gameState.gossipDiscoveries}
          />

          {gameState.character.locationId === 2 && (
            <StorePanel
              inventory={gameState.inventory}
              money={gameState.character.money}
              minutes={gameState.minutes}
              products={shopProducts}
              result={result}
              error={error}
              storeInventory={gameState.storeInventory}
            />
          )}

          {gameState.character.locationId === 10 && (
            <MedicalPanel
              money={gameState.character.money}
              health={gameState.character.health}
              energy={gameState.character.energy}
              minutes={gameState.minutes}
              illness={gameState.illness}
              treatmentHistory={gameState.treatmentHistory}
              treatments={medicalTreatments}
              result={result}
              error={error}
            />
          )}

          <EmploymentPanel
            currentEmployment={gameState.currentEmployment}
            employmentHistory={gameState.employmentHistory}
            workSessions={gameState.workSessions}
          />

          <section className="terminal-panel">
            <div className="terminal-title">
              <div className="terminal-icon"><Database size={16} /></div>
              <div><div className="overline">QUERY CONSOLE</div><h3>SQL Terminal</h3></div>
              <span className="engine-pill">SQLite · WASM</span>
            </div>
            <p className="terminal-hint">Read public records or submit a validated action. SQL is the only way to play.</p>
            <div className="table-tags">
              {["locations", "residents", "resident_status", "world_clock", "weather_status", "weather_activity_status", "business_status", "dialogue_options", "my_relationships", "available_gossip", "my_gossip", "clues", "quests", "quest_objectives", "player_status", "conversation_history", "shop_inventory", "inventory", "available_jobs", "food_items", "available_treatments", "rest_locations"].map((name) => <span key={name}>{name}</span>)}
            </div>
            <details className="world-status-examples">
              <summary>World status · public SQL</summary>
              <pre>{`SELECT day, time_text, period FROM world_clock;`}</pre>
              <pre>{`SELECT weather_id, display_name, description, next_change_day, next_change_minutes
FROM weather_status;`}</pre>
              <pre>{`SELECT action_type, location_name, activity, weather_available, reason
FROM weather_activity_status
ORDER BY location_id;`}</pre>
              <pre>{`SELECT resident_id, name, location_name, activity, is_available
FROM resident_status
ORDER BY resident_id;`}</pre>
              <pre>{`SELECT business_name, operating_hours, status
FROM business_status
ORDER BY location_id;`}</pre>
            </details>
            <form
              onSubmit={(event) => { event.preventDefault(); executeQuery(); }}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                  event.preventDefault();
                  executeQuery();
                }
              }}
            >
              <div className="editor-label"><span>query.sql</span><span>Ctrl + Enter to run</span></div>
              {SqlEditor ? (
                <SqlEditor
                  value={query}
                  onChange={setQuery}
                  onCreateEditor={(view) => view.focus()}
                />
              ) : (
                <textarea
                  className="sql-editor-fallback"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onFocus={requestSqlEditor}
                  aria-label="SQL query editor"
                  spellCheck="false"
                />
              )}
              {sqlEditorLoading && <p className="editor-load-status" role="status">Loading syntax highlighting…</p>}
              {sqlEditorError && <p className="editor-load-error" role="alert">{sqlEditorError}</p>}
              <div className="editor-tools">
                <button type="button" onClick={() => { setQuery(""); setResult(null); setError(""); }}>Clear</button>
                <button type="button" onClick={() => insertQuery(`SELECT id, name, occupation\nFROM residents\nWHERE location_id = ${gameState.character.locationId};`)}>Residents here</button>
                <button type="button" onClick={() => insertQuery(`SELECT id, prompt\nFROM dialogue_options\nWHERE resident_id = ${gameState.activeConversation ?? -1};`)}>Dialogue options</button>
                <button type="button" onClick={() => insertQuery(`SELECT id, name, location_type\nFROM locations;`)}>Locations</button>
              </div>
              <button className="execute-button" type="submit" disabled={busy || !databaseReady || gameState.character.health <= 0}>
                <Play size={14} fill="currentColor" /> {busy ? "Executing..." : "Execute query"} <kbd>Ctrl ↵</kbd>
              </button>
            </form>

            <section className="query-output">
              <div className="output-header">
                <span>RESULTS</span>
                {result && <b className="success-indicator">{result.type === "action" ? `${result.affectedRows} ACTION APPLIED` : "QUERY COMPLETE"}</b>}
                {error && <b className="error-indicator">ERROR</b>}
              </div>
              <div className="output-body">
                {error ? <p className="output-error">{error}</p> : result?.type === "action" ? (
                  <p className="dialogue-output">{result.message}</p>
                ) : result?.type === "query" ? (
                  <QueryTables tables={result.tables} />
                ) : <p className="output-empty">Results, dialogue, and validation messages appear here.</p>}
              </div>
            </section>

            <div className="history-row">
              <span><History size={12} /> QUERY HISTORY</span>
              {history.length ? history.slice(0, 3).map((entry, index) => (
                <button key={`${entry}-${index}`} title={entry} onClick={() => insertQuery(entry)}>
                  {entry.split("\n")[0].slice(0, 29)}
                </button>
              )) : <i>Recent SQL statements appear here</i>}
            </div>
            <div className="database-status"><span><i /> SQL WORKER · ON DEMAND</span><span>{saveState}</span></div>
          </section>
          <div className="resident-chip"><CloudSun size={14} /><span>{localResidents.length} neighbor{localResidents.length === 1 ? "" : "s"} nearby</span><span className="resident-names">{localResidents.map((person) => person.name).join(" · ")}</span></div>
        </aside>
      </div>

      <footer className="game-footer">
        <span>SQL BARANGAY: LIFE BY QUERY</span>
        <span>Every query shapes your life. Every decision changes your world.</span>
        <span><Save size={12} /> INDEXEDDB SAVE · {saveState}</span>
      </footer>
    </main>
  );
}

function SocialPanel({ relationships, residentIds, gossipDiscoveries }) {
  const knownRelationships = relationships
    .filter((entry) => residentIds.includes(entry.residentId))
    .map((entry) => ({
      ...entry,
      resident: residents.find((resident) => resident.id === entry.residentId),
    }))
    .filter((entry) => entry.resident);
  const heardRumors = [...gossipDiscoveries].reverse().slice(0, 3).map((discovery) => ({
    discovery,
    gossip: GOSSIP_CATALOG.find((entry) => entry.id === discovery.gossipId),
  })).filter((entry) => entry.gossip);

  return (
    <section className="social-panel" aria-label="Relationships and rumors">
      <div className="social-heading">
        <div><div className="overline">COMMUNITY · SOCIAL RECORD</div><h3>Relationships & Gossip</h3></div>
        <span>{knownRelationships.length} known</span>
      </div>
      <div className="social-list">
        {knownRelationships.length
          ? knownRelationships.map(({ resident, ...relationship }) => (
            <div className="social-resident" key={resident.id}>
              <span>{resident.name}<small>{relationship.friendshipStatus}</small></span>
              <span className="social-score">{relationship.score} · trust {relationship.trust}</span>
            </div>
          ))
          : <p className="social-empty">Meet neighbors through SQL conversations to establish relationships.</p>}
      </div>
      <div className="rumor-list">
        <div className="social-subheading">RECENTLY HEARD</div>
        {heardRumors.length
          ? heardRumors.map(({ discovery, gossip }) => (
            <article className="rumor-entry" key={gossip.id}>
              <div><strong>{gossip.title}</strong><span>{discovery.status.toUpperCase()} · {gossip.reliability} reliability</span></div>
              <p>{gossip.content}</p>
            </article>
          ))
          : <p className="social-empty">No rumors heard in this life yet.</p>}
      </div>
      <details className="social-examples">
        <summary>Social interactions · SQL only</summary>
        <p>Talk to a present resident first. Rumors and responses depend on who is present and what you have discovered.</p>
        <pre>{`SELECT resident_id, name, relationship_score, trust, friendship_status
FROM my_relationships;`}</pre>
        <pre>{`SELECT gossip_id, title, source_name, reliability, discovery_status
FROM available_gossip;`}</pre>
        <pre>{`SELECT gossip_id, title, content, verification_status
FROM my_gossip;`}</pre>
        <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('LISTEN_GOSSIP', 1);`}</pre>
        <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('ASK_ABOUT', 1);`}</pre>
        <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('INVESTIGATE_GOSSIP', 1);`}</pre>
      </details>
    </section>
  );
}

function StatusMeter({ icon, label, value, tone, suffix }) {
  return (
    <div className={`meter-status ${tone}`}>
      <div className="meter-top"><span>{icon}{label}</span><b>{value}{suffix}</b></div>
      <div className="meter-track"><i style={{ width: `${value}%` }} /></div>
    </div>
  );
}

function QueryTables({ tables }) {
  if (!tables.length || tables.every((table) => !table.columns.length)) {
    return <p className="output-empty">Query returned no rows.</p>;
  }
  return tables.map((table, tableIndex) => (
    <div className="result-table-wrap" key={tableIndex}>
      <table className="result-table">
        <thead><tr>{table.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>
          {table.values.map((row, rowIndex) => (
            <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell ?? "NULL"}</td>)}</tr>
          ))}
        </tbody>
      </table>
      <p className="row-count">{table.values.length} row{table.values.length === 1 ? "" : "s"}</p>
    </div>
  ));
}

function StorePanel({ inventory, money, minutes, products, result, error, storeInventory }) {
  const business = getBusinessStatus(2, minutes);
  const storeMessage = result?.type === "action" &&
    ["BUY_ITEM", "SELL_ITEM"].includes(result.actionType)
    ? result.message
    : error || "Inspect the stock below, then use SQL to buy or sell one item per action.";
  const ownedQuantity = (productId) =>
    inventory.find((item) => item.product_id === productId)?.quantity ?? 0;
  const stockFor = (productId) =>
    storeInventory.find((entry) => entry.productId === productId)?.stock;

  return (
    <section className="store-panel" aria-label="Aling Maria's Sari-Sari Store">
      <div className="store-heading">
        <div><div className="overline">BUSINESS · LOCATION 2</div><h3>Aling Maria's Store</h3></div>
        <div><strong>₱{money}</strong><small>{business.status} · {business.operatingHours}</small></div>
      </div>
      <p className="store-intro">Everyday essentials · Buyback is 50% of the listed price, rounded down.</p>
      <div className="store-table-wrap">
        <table className="store-table">
          <thead><tr><th>Product</th><th>Buy</th><th>Sell</th><th>Stock</th><th>Owned</th></tr></thead>
          <tbody>{products.map((product) => (
            <tr key={product.id}>
              <td>{product.name}</td>
              <td>₱{product.pricePesos}</td>
              <td>₱{product.sellPricePesos}</td>
              <td>{stockFor(product.id) ?? "Unavailable"}</td>
              <td>{ownedQuantity(product.id)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className={error ? "store-feedback error" : "store-feedback"} role="status">{storeMessage}</p>
      <details className="store-examples">
        <summary>SQL examples · one item per action</summary>
        <div className="store-examples-grid">
          <div><small>Browse products</small><pre>{`SELECT product_id, product_name, price, stock
FROM shop_inventory;`}</pre></div>
          <div><small>Check inventory</small><pre>{`SELECT item_name, quantity
FROM inventory;`}</pre></div>
          <div><small>Buy one item</small><pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('BUY_ITEM', 1);`}</pre></div>
          <div><small>Sell one item</small><pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('SELL_ITEM', 1);`}</pre></div>
        </div>
      </details>
    </section>
  );
}

function MedicalPanel({ money, health, energy, minutes, illness, treatmentHistory, treatments, result, error }) {
  const business = getBusinessStatus(10, minutes);
  const treatmentMessage = result?.type === "action" && result.actionType === "MEDICAL_TREATMENT"
    ? result.message
    : error || "Inspect treatment options, then use SQL to request care.";

  return (
    <section className="health-center-panel" aria-label="Barangay Health Center">
      <div className="health-center-heading">
        <div><div className="overline">COMMUNITY CARE · LOCATION 10</div><h3>Barangay Health Center</h3></div>
        <div><strong>₱{money}</strong><small>{business.status} · {business.operatingHours}</small></div>
      </div>
      <p className="health-center-status">
        Health {health}/100 · Energy {energy}/100 · {illness ? `${illness.type.replaceAll("_", " ")} (${illness.severity})` : "Healthy"}
      </p>
      <div className="health-center-table-wrap">
        <table className="health-center-table">
          <thead><tr><th>ID</th><th>Treatment</th><th>Cost</th><th>Care provided</th></tr></thead>
          <tbody>{treatments.map((treatment) => (
            <tr key={treatment.id}>
              <td>{treatment.id}</td>
              <td>{treatment.name}</td>
              <td>₱{treatment.costPesos}</td>
              <td>{treatment.description}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className={error ? "health-center-feedback error" : "health-center-feedback"} role="status">{treatmentMessage}</p>
      <details className="health-center-examples">
        <summary>Health services · SQL actions</summary>
        <pre>{`SELECT treatment_id, treatment_name, cost_pesos, description
FROM available_treatments;`}</pre>
        <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('MEDICAL_TREATMENT', 1);`}</pre>
      </details>
      <details className="treatment-history">
        <summary>Treatment history · {treatmentHistory.length}</summary>
        {treatmentHistory.length
          ? <ul>{[...treatmentHistory].reverse().map((entry) => (
            <li key={entry.id}>
              Day {entry.day} · {treatments.find((treatment) => treatment.id === entry.treatmentId)?.name}
              {" · "}₱{entry.costPesos}
            </li>
          ))}</ul>
          : <p>No treatments recorded for this life.</p>}
      </details>
    </section>
  );
}

function EmploymentPanel({ currentEmployment, employmentHistory, workSessions }) {
  const activeJob = jobs.find((job) => job.id === currentEmployment?.jobId);
  const totalWages = workSessions.reduce((total, session) => total + session.wagePesos, 0);
  const recentSessions = [...workSessions].slice(-8).reverse();

  return (
    <section className="employment-panel" aria-label="Employment and income">
      <div className="employment-heading">
        <div><div className="overline">WORK & INCOME</div><h3>Employment</h3></div>
        <span className={activeJob ? "employment-status active" : "employment-status"}>
          {activeJob ? "EMPLOYED" : "UNEMPLOYED"}
        </span>
      </div>
      <div className="employment-stats">
        <div><small>CURRENT JOB</small><strong>{activeJob?.name ?? "None"}</strong></div>
        <div><small>SESSIONS</small><strong>{workSessions.length}</strong></div>
        <div><small>WAGES EARNED</small><strong>₱{totalWages}</strong></div>
      </div>
      {activeJob && (
        <p className="current-job-location">
          {locations.find((location) => location.id === activeJob.locationId)?.name}
        </p>
      )}
      <p className="employment-rules">
        Sessions take {WORK_SESSION_MINUTES} minutes, cost {WORK_ENERGY_COST} energy, and hunger rises with in-game time.
        Shift: 6:00 AM–6:00 PM; up to {MAX_WORK_SESSIONS_PER_DAY} sessions per day.
      </p>
      <div className="jobs-table-wrap">
        <table className="jobs-table">
          <thead><tr><th>ID</th><th>Job</th><th>Workplace</th><th>Wage/session</th></tr></thead>
          <tbody>{jobs.map((job) => (
            <tr key={job.id}>
              <td>{job.id}</td>
              <td>{job.name}</td>
              <td>{locations.find((location) => location.id === job.locationId)?.name}</td>
              <td>₱{job.wagePesos}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <details className="employment-history">
        <summary>Employment and work history</summary>
        <ul className="employment-contracts">
          {employmentHistory.length ? employmentHistory.map((employment) => {
            const job = jobs.find((entry) => entry.id === employment.jobId);
            return (
              <li key={employment.id}>
                {job?.name} · started Day {employment.startDay}
                {employment.endDay === null ? " · current" : ` · left Day ${employment.endDay}`}
              </li>
            );
          }) : <li>No employment history yet.</li>}
        </ul>
        <div className="work-history-table-wrap">
          <table className="jobs-table work-history-table">
            <thead><tr><th>Day</th><th>Job</th><th>Time</th><th>Wage</th></tr></thead>
            <tbody>{recentSessions.length ? recentSessions.map((session) => (
              <tr key={session.id}>
                <td>{session.day}</td>
                <td>{jobs.find((job) => job.id === session.jobId)?.name}</td>
                <td>{formatTime(session.startMinutes)}–{formatTime(session.endMinutes)}</td>
                <td>₱{session.wagePesos}</td>
              </tr>
            )) : <tr><td colSpan="4">No completed work sessions yet.</td></tr>}</tbody>
          </table>
          {workSessions.length > recentSessions.length && (
            <small>Showing the {recentSessions.length} most recent of {workSessions.length} sessions.</small>
          )}
        </div>
      </details>
      <details className="employment-examples">
        <summary>SQL examples · one action per statement</summary>
        <div className="employment-examples-grid">
          <div><small>Browse available jobs</small><pre>{`SELECT job_id, job_name, location_name, wage_per_session
FROM available_jobs;`}</pre></div>
          <div><small>Accept job 1 at its workplace</small><pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('ACCEPT_JOB', 1);`}</pre></div>
          <div><small>Complete one work session</small><pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('WORK', 1);`}</pre></div>
          <div><small>Leave job 1</small><pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('LEAVE_JOB', 1);`}</pre></div>
        </div>
      </details>
    </section>
  );
}
