import { useCallback, useEffect, useRef, useState } from "react";
import {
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
  deleteArchivedLife,
  getArchivedLife,
  listArchivedLives,
} from "./systems/archiveSystem.js";

const initialQuery = "SELECT name, location_type, description\nFROM locations;";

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
  const localResidents = residents.filter((person) => person.location_id === gameState.character.locationId);

  locationIdRef.current = gameState.character.locationId;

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
    if (!databaseReady || operationRef.current) return;
    operationRef.current = true;
    setBusy(true);
    setError("");
    setResult(null);
    setHistory((previous) => [query, ...previous.filter((entry) => entry !== query)].slice(0, 8));
    try {
      const response = await runPlayerSqlInWorker(query, gameState);
      if (response?.kind === "action") {
        setGameState(response.state);
        setResult({
          type: "action",
          message: response.message,
          affectedRows: response.affectedRows,
        });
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
        if (active) scene.movePlayer(locationIdRef.current, false);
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
        const nextState = saved ?? createInitialGameState();
        setGameState(nextState);
        setDatabaseReady(true);
        setSaveState(saved ? "Life restored from this browser." : "A new life is ready.");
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
    if (scene?.sys.isActive()) scene.movePlayer(gameState.character.locationId);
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
          <span className="weather-chip"><Sun size={15} /> {gameState.weather}</span>
        </div>
        <div className="header-actions">
          <button className="save-button" onClick={saveNow} disabled={!saveWritable || busy} title="Save now"><Save size={15} /> Save</button>
          <button className="history-button" onClick={() => setShowHistory((visible) => !visible)} title="Life history">
            <History size={15} /><span>{archivedLives.length}</span>
          </button>
          <button className="new-life-button" onClick={startNewLife} disabled={!databaseReady || busy}>New Life</button>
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
              <p>Money: ₱{selectedArchive.state?.character?.money ?? "?"} · Quest: {selectedArchive.state?.quest?.status ?? "unknown"}</p>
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
            <div className="location-indicator"><MapPin size={14} /> LOCATION {gameState.character.locationId} / 5</div>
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
            <div className="inventory-row">
              <span><Database size={14} /> INVENTORY</span>
              {gameState.inventory.length
                ? gameState.inventory.map((item) => <b key={item.item_name}>{item.item_name} × {item.quantity}</b>)
                : <i>Your pockets are empty.</i>}
            </div>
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

          <section className="terminal-panel">
            <div className="terminal-title">
              <div className="terminal-icon"><Database size={16} /></div>
              <div><div className="overline">QUERY CONSOLE</div><h3>SQL Terminal</h3></div>
              <span className="engine-pill">SQLite · WASM</span>
            </div>
            <p className="terminal-hint">Read public records or submit a validated action. SQL is the only way to play.</p>
            <div className="table-tags">
              {["locations", "residents", "dialogue_options", "clues", "quests", "quest_objectives", "player_status", "conversation_history"].map((name) => <span key={name}>{name}</span>)}
            </div>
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
              <button className="execute-button" type="submit" disabled={busy || !databaseReady}>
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
