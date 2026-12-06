import { useCallback, useEffect, useRef, useState } from "react";
import packageMetadata from "../package.json";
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
import {
  getSleepLocation,
  getSurvivalStatus,
  SURVIVAL_RULES,
} from "./database/survivalSystem.js";
import { getBusinessStatus } from "./database/businessData.js";
import { getResidentWorldStatus } from "./database/npcScheduleData.js";
import { getWorldPeriodLabel } from "./database/worldTime.js";
import { getWeatherById } from "./database/weatherSystem.js";
import { GOSSIP_CATALOG } from "./database/socialData.js";
import {
  DANGER_ENCOUNTER_DURATION_MINUTES,
  DANGER_EXPOSURE_ENERGY_COST,
  getDangerStatus,
  getLocationSafety,
  NIGHT_ENCOUNTERS,
} from "./database/dangerSystem.js";
import {
  getMysteryObjectivesProjection,
  getMysteryRevelation,
} from "./database/mysterySystem.js";
import { getMysteryEndingDefinition } from "./database/mysteryEndingSystem.js";
import { getCharacterStoryProjection } from "./database/characterStorySystem.js";
import {
  jobs,
  MAX_WORK_SESSIONS_PER_DAY,
  WORKDAY_END_MINUTES,
  WORKDAY_START_MINUTES,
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
import { getArchivedLifeSummary } from "./database/legacySystem.js";
import { getLifeBackground, getLifeOpportunity, LIFE_BACKGROUNDS } from "./database/lifeSystem.js";

const initialQuery = "SELECT * FROM current_life;";
const weatherIcons = {
  SUNNY: Sun,
  CLOUDY: CloudSun,
  RAINY: CloudRain,
  STORMY: CloudLightning,
};
const releaseBuildId = import.meta.env.VITE_BUILD_ID || "local";

function formatTime(minutes) {
  const hour = Math.floor(minutes / 60) % 24;
  const minute = minutes % 60;
  return `${String(hour % 12 || 12).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

function objectiveState(quest) {
  if (quest.status === "available") return "Talk to Aling Maria at the Sari-Sari Store.";
  if (quest.status === "completed") return "The package was delivered to Ana.";
  return quest.objectives.find((objective) => !objective.complete)?.description ?? "Follow the clues.";
}

function getQuestCoaching(quest) {
  if (quest.status === "available") {
    return {
      label: "Your next step",
      tip: "Go to the Sari-Sari Store and talk to Aling Maria.",
      query: "SELECT id, name, occupation\nFROM residents\nWHERE location_id = 2;",
    };
  }
  if (quest.status === "completed") {
    return {
      label: "Quest completed",
      tip: "You can continue exploring, work, shop, or start another story.",
      query: "SELECT * FROM quests;",
    };
  }
  const stageTips = [
    { tip: "Ask Aling Maria about the missing package.", query: "SELECT id, prompt\nFROM dialogue_options\nWHERE resident_id = 1;" },
    { tip: "Travel to the Plaza and investigate the muddy receipt.", query: "SELECT id, name, location_type\nFROM locations;" },
    { tip: "Talk to Jun at the Plaza, then ask about the package route.", query: "SELECT id, name, occupation\nFROM residents\nWHERE location_id = 5;" },
    { tip: "Travel to the School and investigate the delivery.", query: "SELECT id, name, location_type\nFROM locations;" },
  ];
  const stage = stageTips[quest.stage] ?? stageTips[0];
  return { label: "Quest clue", tip: stage.tip, query: stage.query };
}

function getFriendlyQueryError(error) {
  if (!error) return null;
  if (/Talk to Aling Maria/i.test(error)) {
    return "First use TALK with resident ID 1 while Maria is at the store.";
  }
  if (/dialogue option|Talk to the resident/i.test(error)) {
    return "Run DIALOGUE only after TALK, and use an ID shown in dialogue_options.";
  }
  if (/investigat/i.test(error) && /location|correct location/i.test(error)) {
    return "Travel to the clue's location before using INVESTIGATE.";
  }
  if (/Ask Aling Maria|muddy receipt|Jun|Ask Jun/i.test(error)) {
    return "Finish the quest in order: Maria's clue, the Plaza receipt, Jun, then the School.";
  }
  if (/current location|no longer available|resident/i.test(error)) {
    return "The resident may follow a schedule. Check resident_status, then travel to their current location.";
  }
  if (/energy/i.test(error)) {
    return "You need more energy. Eat food or sleep before trying this action.";
  }
  if (/money|pesos|price/i.test(error)) {
    return "Check your balance and shop_inventory, or choose an activity that earns money.";
  }
  if (/business|open/i.test(error)) {
    return "Check business_status or world_clock. The place may be closed at this time.";
  }
  if (/target ID|action type|one supported action|player_actions/i.test(error)) {
    return "Use an INSERT statement, a quoted action name, and a numeric target ID from a matching public table.";
  }
  if (/Only SELECT/i.test(error)) {
    return "Try a SELECT query to inspect public records, or an INSERT INTO player_actions statement to act.";
  }
  return "Check the required location, schedule, target ID, and resources, then try the action again.";
}

export default function App() {
  const mountRef = useRef(null);
  const gameRef = useRef(null);
  const locationIdRef = useRef(null);
  const editorLoadRef = useRef(null);
  const sqlEditorViewRef = useRef(null);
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
  const currentBackground = getLifeBackground(gameState.life.backgroundId);
  const lifeOpportunity = getLifeOpportunity(gameState);
  const localResidents = residents.filter((person) =>
    getResidentWorldStatus(person.id, gameState.minutes, gameState).locationId === gameState.character.locationId);
  const survivalStatus = getSurvivalStatus(gameState.character, gameState.illness);
  const weather = getWeatherById(gameState.weather);
  const WeatherIcon = weatherIcons[weather?.id] ?? CloudSun;
  const danger = getDangerStatus(
    gameState.character.locationId,
    gameState.minutes,
    gameState.weather,
    gameState.safety.isHiding,
  );
  const currentSafety = getLocationSafety(gameState.character.locationId);
  const mysteryObjectives = getMysteryObjectivesProjection(gameState);
  const characterStories = getCharacterStoryProjection(gameState);
  const questCoaching = getQuestCoaching(gameState.quest);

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

  function clearQuery() {
    const view = sqlEditorViewRef.current;
    if (view) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: "" },
      });
    }
    setQuery("");
    setResult(null);
    setError("");
  }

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
      terminateSqlWorker();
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
                {life.state?.character?.name ?? "Unknown life"} · {getLifeBackground(life.state?.life?.backgroundId)?.name ?? "Legacy life"} · Day {life.state?.day ?? "?"}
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
              {(() => {
                const summary = getArchivedLifeSummary(selectedArchive);
                return (
                  <>
                    <p>Character ID: {summary.characterId}</p>
                    <p>Background: {summary.backgroundName} · {summary.outcome} · {summary.daysLived} in-game days</p>
                    <p>Earned ₱{summary.moneyEarned} · {summary.workSessions} work sessions · {summary.questsCompleted} quests · {summary.eventsAttended} community events</p>
                    {summary.endingTitle && <p>Mystery ending: {summary.endingTitle}</p>}
                    <p>{summary.majorDiscoveries} major discoveries · {summary.importantDecisions} important decisions</p>
                  </>
                );
              })()}
              <p>Day {selectedArchive.state?.day ?? "?"} · {locations.find((location) => location.id === selectedArchive.state?.character?.locationId)?.name ?? "Unknown location"}</p>
              <p>Weather: {getWeatherById(selectedArchive.state?.weather)?.displayName ?? selectedArchive.state?.weather ?? "Unknown"}</p>
              <p>Money: ₱{selectedArchive.state?.character?.money ?? "?"} · Quest: {selectedArchive.state?.quest?.status ?? "unknown"}</p>
              {selectedArchive.outcome === "death" && (
                <p>Life ended from {selectedArchive.deathCause ?? "unknown causes"} · Final health {selectedArchive.state?.character?.health ?? "?"}/100</p>
              )}
              {selectedArchive.outcome === "retirement" && <p>This character retired voluntarily; the life was not recorded as a death.</p>}
              {selectedArchive.state?.character && (
                <p>Final needs: hunger {selectedArchive.state.character.hunger}/100 · energy {selectedArchive.state.character.energy}/100</p>
              )}
              {selectedArchive.state?.illness && (
                <p>Final illness: {selectedArchive.state.illness.type.replaceAll("_", " ")} ({selectedArchive.state.illness.severity})</p>
              )}
              <p>Treatments received: {selectedArchive.state?.treatmentHistory?.length ?? 0}</p>
              <p>Social records: {selectedArchive.state?.relationships?.filter((entry) => entry.score > 0).length ?? 0} relationships developed · {selectedArchive.state?.gossipDiscoveries?.length ?? 0} rumors heard</p>
              <p>Activities: {selectedArchive.state?.fishingHistory?.length ?? 0} fishing attempts · {selectedArchive.state?.cookingHistory?.length ?? 0} meals cooked · {selectedArchive.state?.errands?.filter((entry) => entry.status === "COMPLETED").length ?? 0} errands completed</p>
              {(selectedArchive.state?.fishingHistory ?? []).length > 0 && (
                <details>
                  <summary>Archived fishing history</summary>
                  <ol>{selectedArchive.state.fishingHistory.map((entry) => (
                    <li key={entry.id}>Day {entry.startDay}: {entry.outcome.toLowerCase().replace("_", " ")}</li>
                  ))}</ol>
                </details>
              )}
              {(selectedArchive.state?.cookingHistory ?? []).length > 0 && (
                <details>
                  <summary>Archived cooking history</summary>
                  <ol>{selectedArchive.state.cookingHistory.map((entry) => (
                    <li key={entry.id}>Day {entry.day}: {entry.outputName}</li>
                  ))}</ol>
                </details>
              )}
              {(selectedArchive.state?.errands ?? []).some((entry) => entry.history.length > 0) && (
                <details>
                  <summary>Archived errand history</summary>
                  <ol>{selectedArchive.state.errands.flatMap((record) => record.history.map((entry) => (
                    <li key={`${record.errandId}-${entry.id}`}>Day {entry.day}: Errand {record.errandId} {entry.event.toLowerCase()}</li>
                  )))}</ol>
                </details>
              )}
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
            <div
              ref={mountRef}
              className="phaser-mount"
              role="img"
              aria-label="Interactive isometric map of Purok San Isidro"
            />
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
              <p>
                Eating quantity is optional and capped at 10 per action. Sleep lasts {SURVIVAL_RULES.sleepDurationMinutes / 60} in-game hours.
                Home is free; the Boarding House costs ₱{getSleepLocation(15).costPesos}.
              </p>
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
            <details className="survival-examples">
              <summary>Fishing, cooking, and errands · SQL actions</summary>
              <p>Fish at Riverside 11 in daylight during sunny or cloudy weather. Cook at home 1 or at the Carinderia 7 during its operating hours. Errands are optional and discovered through resident dialogue.</p>
              <pre>{`SELECT spot_id, is_available, reason
FROM available_fishing_spots;`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('FISH', 11);`}</pre>
              <pre>{`SELECT recipe_id, recipe_name, ingredients, output_name,
       food_id, hunger_restore, location_ids
FROM available_recipes;`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('COOK', 1);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('EAT_ITEM', 6);`}</pre>
              <p>To discover errands, talk to Maria at the store or Mang Isko at the Carinderia, then inspect the currently available dialogue_options and choose the matching DIALOGUE action.</p>
              <pre>{`SELECT id, prompt
FROM dialogue_options;`}</pre>
              <pre>{`SELECT * FROM available_errands;`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('ACCEPT_ERRAND', 1);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('COMPLETE_ERRAND', 1);`}</pre>
              <p>Replace target IDs with currently listed rows. Deliveries require the requested item and the recipient's availability.</p>
            </details>
          </section>
        </section>

        <aside className="right-rail">
          <details className="rail-disclosure rail-life">
            <summary>Current life · background and opportunity</summary>
            <section className="quest-panel">
            <div className="quest-heading">
              <div><div className="overline">CURRENT LIFE</div><h3>{currentBackground?.name ?? "Unknown background"}</h3></div>
            </div>
            <p className="quest-description">Character ID: {gameState.life.id}</p>
            <p className="quest-description">Seed: {gameState.life.seed} · Community focus: {lifeOpportunity.event.name}</p>
            <p className="quest-description">
              {gameState.life.backgroundSelectionOpen
                ? "Choose an optional background before your first gameplay action, or keep New Resident by acting first. Background choices do not change starting resources or main-story facts."
                : `Starting contact: ${lifeOpportunity.resident.name} at ${lifeOpportunity.location.name}. The selected background is fixed for this life.`}
            </p>
            {gameState.life.backgroundSelectionOpen && LIFE_BACKGROUNDS.map((background) => (
              <div className="quest-description" key={background.id}>
                <strong>{background.name}</strong>
                <p>{background.description}</p>
                <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('CHOOSE_BACKGROUND', ${background.id});`}</pre>
              </div>
            ))}
            </section>
          </details>

          <details className="rail-disclosure rail-main-quest" open>
            <summary>Main quest · {gameState.quest.status}</summary>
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
          </details>

          <details className="rail-disclosure">
            <summary>Optional mystery · {gameState.mystery.status}</summary>
            <section className="quest-panel mystery-panel">
            <div className="quest-heading">
              <div><div className="overline">OPTIONAL INVESTIGATION</div><h3>The Barangay That Forgot</h3></div>
              <span className={`quest-badge ${gameState.mystery.status.toLowerCase()}`}>
                {gameState.mystery.status}
              </span>
            </div>
            {mysteryObjectives.length > 0 ? (
              <ol className="objective-list">
                {mysteryObjectives.map((objective) => (
                  <li className={objective.isComplete ? "complete" : ""} key={objective.id}>
                    <span>{objective.isComplete ? "✓" : objective.optional ? "OPTIONAL" : "•"}</span>
                    {objective.description}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="quest-description">A discrepancy in an old public record can be investigated through SQL when you choose.</p>
            )}
            {gameState.mystery.outcome && (
              <p className="quest-description">Outcome: {gameState.mystery.outcome.replaceAll("_", " ").toLowerCase()}.</p>
            )}
            {gameState.mystery.revelations.map((record) => {
              const revelation = getMysteryRevelation(record.revelationId);
              return (
                <div className="quest-description" key={record.revelationId}>
                  <strong>{revelation.title}</strong>
                  <p>{revelation.description}</p>
                  {record.interpretation && <p>{record.interpretation}</p>}
                </div>
              );
            })}
            {gameState.mystery.ending.status === "AVAILABLE" && (
              <p className="quest-description">
                Final decisions, when supported by your discoveries, are listed in available_mystery_endings. Choosing an ending does not stop daily gameplay.
              </p>
            )}
            {["REACHED", "VIEWED"].includes(gameState.mystery.ending.status) && (() => {
              const ending = getMysteryEndingDefinition(gameState.mystery.ending.endingId);
              return (
                <div className="quest-description mystery-ending">
                  <strong>{ending.title}</strong>
                  <span className="quest-badge">{gameState.mystery.ending.status}</span>
                  <p>{ending.description}</p>
                  {gameState.mystery.ending.status === "REACHED"
                    ? <p>Use the SQL action VIEW_EPILOGUE to read your journey-specific epilogue. Optional investigations and sandbox activities remain available.</p>
                    : <p className="mystery-epilogue">{gameState.mystery.ending.epilogueText}</p>}
                </div>
              );
            })()}
            </section>
          </details>

          <details className="rail-disclosure">
            <summary>Character stories · {characterStories.arcs.filter((arc) => arc.status === "ACTIVE").length} active</summary>
            <section className="quest-panel character-story-panel">
            <div className="quest-heading">
              <div><div className="overline">OPTIONAL CHARACTER STORIES</div><h3>Residents' own paths</h3></div>
            </div>
            <p className="quest-description">
              Personal stories are discovered through gossip and investigation. They do not block the main mystery, and you can leave any active story unfinished.
            </p>
            {characterStories.arcs.map((arc) => (
              <div className="quest-description" key={arc.arcId}>
                <strong>{arc.title}</strong>
                <span className="quest-badge">{arc.status}</span>
                <p>{arc.status === "AVAILABLE"
                  ? characterStories.availableArcs.find((entry) => entry.id === arc.arcId)?.lead
                  : arc.description}</p>
                {arc.status === "AVAILABLE" && (
                  <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('START_CHARACTER_STORY', ${arc.arcId});`}</pre>
                )}
              </div>
            ))}
            {characterStories.arcs
              .filter((arc) => ["ACTIVE", "COMPLETED"].includes(arc.status))
              .map((arc) => (
                <ol className="objective-list" key={`objectives-${arc.arcId}`}>
                  {characterStories.objectives
                    .filter((objective) => objective.arcId === arc.arcId)
                    .map((objective) => (
                      <li className={objective.status === "COMPLETED" ? "complete" : ""} key={objective.objectiveId}>
                        <span>{objective.status === "COMPLETED" ? "✓" : objective.optional ? "OPTIONAL" : "•"}</span>
                        {objective.description}
                      </li>
                    ))}
                </ol>
              ))}
            {characterStories.availableObjectives.map((objective) => (
              <div className="quest-description" key={`next-${objective.id}`}>
                <p>{objective.description}</p>
                <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('COMPLETE_CHARACTER_STORY_OBJECTIVE', ${objective.id});`}</pre>
              </div>
            ))}
            {characterStories.availableEvidence.length > 0 && (
              <div className="quest-description">
                <strong>Current investigation leads</strong>
                {characterStories.availableEvidence.map((evidence) => (
                  <div key={evidence.id}>
                    <p>{evidence.lead}</p>
                    <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('INVESTIGATE_CHARACTER_STORY_EVIDENCE', ${evidence.id});`}</pre>
                  </div>
                ))}
              </div>
            )}
            {characterStories.availableEvidenceExaminations.map((evidence) => (
              <div className="quest-description" key={`examine-${evidence.evidenceId}`}>
                <p>Examine the discovered story evidence to understand it.</p>
                <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('EXAMINE_CHARACTER_STORY_EVIDENCE', ${evidence.evidenceId});`}</pre>
              </div>
            ))}
            {characterStories.availableDecisions.map((decision) => (
              <div className="quest-description" key={decision.id}>
                <strong>{decision.label}</strong>
                <p>{decision.context}</p>
                <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('MAKE_CHARACTER_STORY_DECISION', ${decision.id});`}</pre>
              </div>
            ))}
            {characterStories.availableCompletions.map(({ arcId }) => (
              <pre key={`complete-${arcId}`}>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('COMPLETE_CHARACTER_STORY', ${arcId});`}</pre>
            ))}
            {characterStories.arcs
              .filter((arc) => arc.status === "ACTIVE")
              .map((arc) => (
<pre key={`abandon-${arc.arcId}`}>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('ABANDON_CHARACTER_STORY', ${arc.arcId});`}</pre>
              ))}
            {characterStories.arcs.length === 0 && (
              <p className="quest-description">Listen to residents' gossip to discover personal stories. Hidden story details are not shown here or in public SQL.</p>
            )}
            </section>
          </details>

          <details className="rail-disclosure">
            <summary>Safety · {danger.dangerLevel}</summary>
            <DangerPanel
              danger={danger}
              locationSafety={currentSafety}
              safetyState={gameState.safety}
              weatherId={gameState.weather}
            />
          </details>

          <details className="rail-disclosure">
            <summary>Relationships · {gameState.gossipDiscoveries.length} gossip discovered</summary>
            <SocialPanel
              relationships={gameState.relationships}
              residentIds={gameState.discoveries.residentIds}
              gossipDiscoveries={gameState.gossipDiscoveries}
            />
          </details>

          {gameState.character.locationId === 2 && (
            <details className="rail-disclosure">
              <summary>Sari-Sari Store · trading</summary>
              <StorePanel
                inventory={gameState.inventory}
                money={gameState.character.money}
                minutes={gameState.minutes}
                products={shopProducts}
                result={result}
                error={error}
                storeInventory={gameState.storeInventory}
              />
            </details>
          )}

          {gameState.character.locationId === 10 && (
            <details className="rail-disclosure">
              <summary>Health Center · treatments</summary>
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
            </details>
          )}

          <details className="rail-disclosure">
            <summary>Employment · income</summary>
            <EmploymentPanel
              currentEmployment={gameState.currentEmployment}
              employmentHistory={gameState.employmentHistory}
              workSessions={gameState.workSessions}
            />
          </details>

          <section className="terminal-panel">
            <div className="terminal-title">
              <div className="terminal-icon"><Database size={16} /></div>
              <div><div className="overline">QUERY CONSOLE</div><h3>SQL Terminal</h3></div>
              <span className="engine-pill">SQLite · WASM</span>
            </div>
            <p className="terminal-hint">Read public records or submit a validated action. SQL is the only way to play.</p>
            <section className="query-coach" aria-label="Query tip">
              <div>
                <span>{questCoaching.label}</span>
                <strong>{questCoaching.tip}</strong>
              </div>
              <button type="button" onClick={() => insertQuery(questCoaching.query)}>Try this query</button>
            </section>
            <div className="table-tags">
              {["locations", "residents", "resident_status", "world_clock", "weather_status", "weather_activity_status", "business_status", "location_safety", "available_hiding_places", "encounter_status", "encounter_history", "community_events", "community_event_activities", "community_event_roster", "my_event_history", "dialogue_options", "my_relationships", "available_gossip", "my_gossip", "clues", "quests", "quest_objectives", "mystery_status", "mystery_objectives", "my_mystery_evidence", "available_mystery_leads", "available_mystery_revelation_leads", "my_mystery_revelations", "my_mystery_consequences", "available_mystery_trust_actions", "available_mystery_connections", "available_mystery_decisions", "my_mystery_decisions", "available_mystery_endings", "my_mystery_ending", "available_mystery_epilogue", "my_mystery_epilogue", "available_character_arcs", "my_character_arcs", "my_character_arc_objectives", "available_character_arc_objectives", "my_character_arc_evidence", "available_character_arc_evidence", "available_character_arc_decisions", "my_character_arc_history", "available_fishing_spots", "my_fishing_history", "available_recipes", "my_cooking_history", "available_errands", "my_errand_history", "player_status", "conversation_history", "shop_inventory", "inventory", "available_jobs", "food_items", "available_treatments", "rest_locations", "life_backgrounds", "available_life_backgrounds", "current_life", "life_opportunities", "my_life_statistics", "my_archived_lives", "my_archived_life_decisions", "lifetime_statistics"].map((name) => <span key={name}>{name}</span>)}
            </div>
            <details className="world-status-examples">
              <summary>World status · public SQL</summary>
              <h4>Life background and legacy · read-only history</h4>
              <pre>{`SELECT * FROM current_life;`}</pre>
              <pre>{`SELECT opportunity_type, title, description, location_name
FROM life_opportunities;`}</pre>
              <pre>{`SELECT * FROM my_life_statistics;`}</pre>
              <pre>{`SELECT * FROM my_archived_lives
ORDER BY archived_at DESC;`}</pre>
              <pre>{`SELECT * FROM lifetime_statistics;`}</pre>
              <p>Archived records and lifetime totals are projections only. They cannot be restored or changed through SQL.</p>
              <pre>{`SELECT day, time_text, period FROM world_clock;`}</pre>
              <pre>{`SELECT weather_id, display_name, description, next_change_day, next_change_minutes
FROM weather_status;`}</pre>
              <pre>{`SELECT action_type, location_name, activity, weather_available, reason
FROM weather_activity_status
ORDER BY location_id;`}</pre>
              <pre>{`SELECT resident_id, name, location_name, activity,
       environmental_state, is_available, is_activity_available,
       is_sheltering, community_event
FROM resident_status
ORDER BY resident_id;`}</pre>
              <pre>{`SELECT business_name, operating_hours, status
FROM business_status
ORDER BY location_id;`}</pre>
              <pre>{`SELECT location_name, danger_level, safe_to_enter, is_illuminated,
       hiding_available, hiding_place, weather_effect
FROM location_safety
ORDER BY location_id;`}</pre>
              <pre>{`SELECT location_name, hiding_place
FROM available_hiding_places;`}</pre>
              <pre>{`SELECT title, description, time_to_resolution_minutes
FROM encounter_status;`}</pre>
              <h4>Community events · scheduled by the in-game calendar</h4>
              <pre>{`SELECT event_id, name, location_name, occurrence_day,
       start_minutes, end_minutes, status, minimum_energy,
       participation_requirements, allowed_weather
FROM community_events
ORDER BY occurrence_day, start_minutes;`}</pre>
              <pre>{`SELECT activity_id, event_id, name, duration_minutes,
       energy_cost, money_reward, relationship_resident_name
FROM community_event_activities
ORDER BY event_id, activity_id;`}</pre>
              <pre>{`SELECT event_id, occurrence_day, resident_name, location_name
FROM community_event_roster
ORDER BY event_id, resident_id;`}</pre>
              <pre>{`SELECT event_name, occurrence_day, status, is_participating,
       completed_activity_ids, money_reward, relationship_reward
FROM my_event_history
ORDER BY occurrence_day, event_id;`}</pre>
              <p>Join or leave an active event at its location. Complete each activity at most once per occurrence.</p>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('JOIN_EVENT', 2);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('PARTICIPATE_ACTIVITY', 201);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('LEAVE_EVENT', 2);`}</pre>
              <h4>Optional investigation · discovered information only</h4>
              <pre>{`SELECT quest_id, title, status, outcome, chosen_route
FROM mystery_status;`}</pre>
              <pre>{`SELECT objective_id, description, is_optional, is_complete
FROM mystery_objectives
ORDER BY objective_id;`}</pre>
              <pre>{`SELECT evidence_id, name, status, discovery_location_id,
       discovered_day, discovered_minutes
FROM my_mystery_evidence
ORDER BY evidence_id;`}</pre>
              <pre>{`SELECT evidence_id, lead
FROM available_mystery_leads;`}</pre>
              <pre>{`SELECT revelation_id, lead
FROM available_mystery_revelation_leads;`}</pre>
              <pre>{`SELECT revelation_id, title, description, related_evidence_ids,
       related_resident_ids, related_decision_ids, consequences, interpretation
FROM my_mystery_revelations
ORDER BY revelation_id;`}</pre>
              <pre>{`SELECT consequence_id, status, scheduled_day, activated_day, resolved_day
FROM my_mystery_consequences;`}</pre>
              <pre>{`SELECT connection_id, description
FROM available_mystery_connections;`}</pre>
              <pre>{`SELECT choice_id, label, location_id
FROM available_mystery_decisions;`}</pre>
              <pre>{`SELECT decision_id, choice_id, outcome, day, minutes
FROM my_mystery_decisions;`}</pre>
              <pre>{`SELECT ending_id, choice_label, decision_context
FROM available_mystery_endings;`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('CHOOSE_ENDING', 401);`}</pre>
              <pre>{`SELECT ending_id, title, outcome, consequences, status,
       reached_day, reached_minutes
FROM my_mystery_ending;`}</pre>
              <pre>{`SELECT ending_id, lead FROM available_mystery_epilogue;`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('VIEW_EPILOGUE', 401);`}</pre>
              <pre>{`SELECT epilogue FROM my_mystery_epilogue;`}</pre>
              <p>Replace 401 with an ending_id currently listed as available. An ending is a story milestone, not a new game or a stop to sandbox play.</p>
              <h4>Optional character stories · discovery and progress</h4>
              <pre>{`SELECT arc_id, title, lead, discovered_day
FROM available_character_arcs;`}</pre>
              <pre>{`SELECT arc_id, title, status, description, decision_label, outcome
FROM my_character_arcs;`}</pre>
              <pre>{`SELECT arc_id, objective_id, description, is_optional, status
FROM my_character_arc_objectives
ORDER BY arc_id, objective_id;`}</pre>
              <pre>{`SELECT evidence_id, arc_id, name, status, description
FROM my_character_arc_evidence;`}</pre>
              <pre>{`SELECT evidence_id, arc_id, lead
FROM available_character_arc_evidence;`}</pre>
              <pre>{`SELECT decision_id, arc_id, label, context, location_id
FROM available_character_arc_decisions;`}</pre>
              <pre>{`SELECT arc_id, title, event, target_id, day, minutes
FROM my_character_arc_history
ORDER BY day, minutes, event_id;`}</pre>
              <p>Listen to an available resident's gossip first. Start a discovered story with START_CHARACTER_STORY, then use its currently available objectives, evidence, and decisions. Finish or abandon it explicitly; completed history stays with this life.</p>
              <p>For each action, use only a target ID currently present in the matching available-character-story table. The UI displays SQL examples only after their targets are legitimately discovered.</p>
              <p>Talk to Niko at the Barangay Hall, then use validated SQL actions to start and follow the optional investigation.</p>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('START_MYSTERY', 3);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('INVESTIGATE', 101);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('EXAMINE_EVIDENCE', 101);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('INVESTIGATE', 107);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('EXAMINE_EVIDENCE', 107);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('REVEAL_STORY', 301);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('REPAIR_TRUST', 18);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('COMPLETE_OBJECTIVE', 201);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('INVESTIGATE', 102);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('EXAMINE_EVIDENCE', 102);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('COMPLETE_OBJECTIVE', 202);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('CONNECT_EVIDENCE', 1);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('MAKE_DECISION', 1);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('COMPLETE_OBJECTIVE', 203);`}</pre>
              <p>Alternative route: hear rumor 6 from Niko, ask Selya to verify it with VERIFY_RUMOR, then use connection 2.</p>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('LISTEN_GOSSIP', 6);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('TALK', 13);`}</pre>
              <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('VERIFY_RUMOR', 6);`}</pre>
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
                  onCreateEditor={(view) => {
                    sqlEditorViewRef.current = view;
                    view.focus();
                  }}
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
                <button type="button" onClick={clearQuery}>Clear</button>
                <button type="button" onClick={() => insertQuery(`SELECT day, time_text, period\nFROM world_clock;`)}>World time</button>
                <button type="button" onClick={() => insertQuery(`SELECT * FROM quests;\n`)}>Quests</button>
                <button type="button" onClick={() => insertQuery(`SELECT * FROM inventory;`)}>My inventory</button>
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
                {result && <b className="success-indicator" role="status">{result.type === "action" ? `${result.affectedRows} ACTION APPLIED` : "QUERY COMPLETE"}</b>}
                {error && <b className="error-indicator" role="alert">ERROR</b>}
              </div>
              <div className="output-body">
                {error ? (
                  <div className="output-error" role="alert">
                    <strong>What to try next</strong>
                    <p>{getFriendlyQueryError(error)}</p>
                    <small>{error}</small>
                  </div>
                ) : result?.type === "action" ? (
                  <p className="dialogue-output" role="status">{result.message}</p>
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
        <span>SQL BARANGAY: LIFE BY QUERY · v{packageMetadata.version} · BUILD {releaseBuildId}</span>
        <span>Every query shapes your life. Every decision changes your world.</span>
        <span><Save size={12} /> INDEXEDDB SAVE · {saveState}</span>
      </footer>
    </main>
  );
}

function DangerPanel({ danger, locationSafety, safetyState, weatherId }) {
  const encounter = safetyState.activeEncounter;
  const encounterDetails = encounter
    ? NIGHT_ENCOUNTERS.find((entry) => entry.type === encounter.type)
    : null;
  const stateLabel = safetyState.isHiding
    ? `Hiding ${locationSafety.hidingPlace ?? "in a designated place"}`
    : encounter
      ? "Encounter nearby · choose to hide or leave"
      : danger.safeToEnter
        ? "No immediate safety warning"
        : "High danger · consider a safer route";

  return (
    <section className="danger-panel" aria-label="Night safety">
      <div className="danger-heading">
        <div><div className="overline">NIGHT SAFETY · WEATHER-AWARE</div><h3>Area Safety</h3></div>
        <span className={`danger-level ${danger.dangerLevel.toLowerCase()}`}>{danger.dangerLevel}</span>
      </div>
      <p className={danger.safeToEnter ? "danger-status" : "danger-status warning"}>{stateLabel}</p>
      <div className="danger-facts">
        <span>{locationSafety.indoor ? "Indoor" : "Outdoor"}</span>
        <span>{locationSafety.illuminated ? "Illuminated" : "Unlit"}</span>
        <span>{weatherId}{!locationSafety.indoor && ["RAINY", "STORMY"].includes(weatherId) ? " · reduced visibility" : ""}</span>
      </div>
      {encounter && (
        <article className="encounter-notice">
          <strong>{encounter.title}</strong>
          <p>{encounterDetails?.description}</p>
          <small>Remaining exposed for {DANGER_ENCOUNTER_DURATION_MINUTES} minutes can cost up to {DANGER_EXPOSURE_ENERGY_COST} energy. Hiding or leaving avoids this fixed consequence.</small>
        </article>
      )}
      {!safetyState.isHiding && danger.hidingAvailable && (
        <p className="hiding-place-note">Designated hiding place: {locationSafety.hidingPlace}</p>
      )}
      <details className="danger-examples">
        <summary>Safety actions · SQL only</summary>
        <pre>{`SELECT location_name, danger_level, safe_to_enter, hiding_available
FROM location_safety
WHERE location_id = ${locationSafety.locationId};`}</pre>
        {danger.hidingAvailable && !safetyState.isHiding && (
          <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('HIDE', ${locationSafety.locationId});`}</pre>
        )}
        {safetyState.isHiding && (
          <pre>{`INSERT INTO player_actions (action_type, target_id)
VALUES ('STOP_HIDING', ${locationSafety.locationId});`}</pre>
        )}
      </details>
    </section>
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
        Shift: {formatTime(WORKDAY_START_MINUTES)}–{formatTime(WORKDAY_END_MINUTES)}; up to {MAX_WORK_SESSIONS_PER_DAY} sessions per day.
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
