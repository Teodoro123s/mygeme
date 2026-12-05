import {
  connections,
  clues,
  residents,
  syncPublicDatabase,
} from "./initialize.js";
import { locations } from "./worldData.js";
import { createInitialGameState } from "./gameState.js";
import { dialogueOptions, quest, storyText } from "./storyData.js";

export { createInitialGameState } from "./gameState.js";

const MAX_CONVERSATION_ENTRIES = 200;

export function addTime(state, minutes, energyCost, hungerGain) {
  const total = state.minutes + minutes;
  return {
    ...state,
    day: state.day + Math.floor(total / 1440),
    minutes: total % 1440,
    character: {
      ...state.character,
      energy: Math.max(0, state.character.energy - energyCost),
      hunger: Math.min(100, state.character.hunger + hungerGain),
    },
  };
}

function addConversationEntry(state, residentId, type, message) {
  const entry = {
    residentId,
    type,
    message,
    day: state.day,
    minutes: state.minutes,
  };
  return {
    ...state,
    conversationHistory: [...state.conversationHistory, entry].slice(-MAX_CONVERSATION_ENTRIES),
  };
}

function discoverAtLocation(state) {
  const clueId = state.quest.status !== "active"
    ? null
    : state.quest.stage === 1 && state.character.locationId === 5
      ? 1
      : state.quest.stage === 3 && state.character.locationId === 4
        ? 2
        : null;
  if (clueId === null || state.discoveries.clueIds.includes(clueId)) return state;
  return {
    ...state,
    discoveries: {
      ...state.discoveries,
      clueIds: [...state.discoveries.clueIds, clueId],
    },
  };
}

function objectiveUpdate(state, completedIndexes, stage) {
  return {
    ...state,
    quest: {
      ...state.quest,
      stage,
      objectives: state.quest.objectives.map((objective, index) => ({
        ...objective,
        complete: completedIndexes.includes(index) || objective.complete,
      })),
    },
  };
}

function getResident(id) {
  return residents.find((resident) => resident.id === id);
}

export function resolveAction(actionType, targetId, state) {
  if (!Number.isSafeInteger(targetId) || targetId <= 0) {
    throw new Error("Action target must be a positive whole number.");
  }

  if (actionType === "TRAVEL") {
    const destination = locations.find((location) => location.id === targetId);
    if (!destination) throw new Error("That destination does not exist.");
    if (!connections.some(([from, to]) =>
      (from === state.character.locationId && to === targetId) ||
      (to === state.character.locationId && from === targetId))) {
      throw new Error("That destination is not connected to your current location.");
    }
    let next = addTime(state, 20, 5, 4);
    next.character.locationId = targetId;
    next.activeConversation = null;
    next = discoverAtLocation(next);
    return { state: next, message: `You traveled to ${destination.name}.` };
  }

  if (actionType === "TALK") {
    const resident = getResident(targetId);
    if (!resident) throw new Error("That resident does not exist.");
    if (resident.location_id !== state.character.locationId) {
      throw new Error(`${resident.name} is not at your current location.`);
    }
    let next = addTime(state, 5, 1, 1);
    next.activeConversation = resident.id;
    next.discoveries = {
      ...next.discoveries,
      residentIds: [...new Set([...next.discoveries.residentIds, resident.id])],
    };
    const message = `${resident.name}: "${resident.basic_dialogue}"`;
    next = addConversationEntry(next, resident.id, "TALK", message);
    return {
      state: next,
      message,
      dialogue: true,
    };
  }

  if (actionType === "ACCEPT_QUEST") {
    if (targetId !== quest.id) throw new Error("That quest does not exist.");
    if (state.quest.status !== "available") throw new Error("This quest has already been accepted or completed.");
    if (state.character.locationId !== 2 || state.activeConversation !== 1) {
      throw new Error("Talk to Aling Maria at the sari-sari store before accepting her request.");
    }
    let next = addTime(state, 2, 0, 0);
    next.quest = { ...next.quest, status: "active" };
    next = objectiveUpdate(next, [0], 0);
    return { state: next, message: storyText.questAccepted };
  }

  if (actionType === "DIALOGUE") {
    const option = dialogueOptions.find((entry) => entry.id === targetId);
    if (!option) throw new Error("That dialogue option does not exist.");
    if (option.resident_id !== state.activeConversation) {
      throw new Error("Talk to the resident who offers that dialogue option first.");
    }
    if (getResident(option.resident_id)?.location_id !== state.character.locationId) {
      throw new Error("That resident is no longer at your current location. Talk to them again first.");
    }
    if (option.option_key === "MARIA_PACKAGE") {
      if (state.quest.status !== "active") throw new Error("Accept Aling Maria's request before asking about the package.");
      if (state.quest.stage !== 0) throw new Error("You already asked Aling Maria about the package.");
      let next = addTime(state, 3, 1, 1);
      next = objectiveUpdate(next, [0, 1], 1);
      next = addConversationEntry(next, option.resident_id, "DIALOGUE", storyText.mariaPackage);
      return {
        state: next,
        message: storyText.mariaPackage,
      };
    }
    if (option.option_key === "JUN_ROUTE") {
      if (state.quest.status !== "active" || state.quest.stage < 2) {
        throw new Error("Investigate the muddy receipt at the plaza before asking Jun about the route.");
      }
      if (state.quest.stage !== 2) throw new Error("You already asked Jun about the package route.");
      let next = addTime(state, 3, 1, 1);
      next = objectiveUpdate(next, [0, 1, 2, 3], 3);
      next = addConversationEntry(next, option.resident_id, "DIALOGUE", storyText.junRoute);
      return {
        state: next,
        message: storyText.junRoute,
      };
    }
    const message = storyText.dialogueResponses[option.option_key];
    if (!message) throw new Error("That dialogue option has no response.");
    const next = addConversationEntry(addTime(state, 3, 1, 1), option.resident_id, "DIALOGUE", message);
    return { state: next, message };
  }

  if (actionType === "INVESTIGATE") {
    if (state.quest.status !== "active") throw new Error("Accept The Missing Package quest before investigating its clues.");
    const clue = clues.find((entry) => entry.id === targetId);
    if (!clue) throw new Error("That clue does not exist.");
    const location = locations.find((entry) => entry.id === clue.location_id);
    if (state.character.locationId !== clue.location_id) {
      throw new Error(`Investigate ${clue.name} at the ${location?.name ?? "correct location"}.`);
    }
    if (!state.discoveries.clueIds.includes(clue.id)) {
      throw new Error(`Discover ${clue.name} at the ${location?.name ?? "correct location"} first.`);
    }
    if (targetId === 1) {
      if (state.quest.stage < 1) throw new Error("Ask Aling Maria about the missing package first.");
      if (state.quest.stage !== 1) throw new Error("You already investigated the muddy receipt.");
      let next = addTime(state, 10, 4, 2);
      next = objectiveUpdate(next, [0, 1, 2], 2);
      return {
        state: next,
        message: storyText.receiptFound.replace("{clue}", clue.name),
      };
    }
    if (targetId === 2) {
      if (state.quest.stage < 3) throw new Error("Ask Jun about the package route before investigating at school.");
      let next = addTime(state, 10, 4, 2);
      next.quest = {
        ...next.quest,
        status: "completed",
        stage: 5,
        objectives: next.quest.objectives.map((objective) => ({ ...objective, complete: true })),
      };
      next.character.money += quest.reward_money;
      next.inventory = [...next.inventory, { item_name: "Delivered Package", quantity: 1 }];
      return {
        state: next,
        message: storyText.packageFound.replace("{reward}", String(quest.reward_money)),
      };
    }
  }

  throw new Error("That gameplay action is not supported.");
}

export function syncProtectedDatabase(db, state, action, resetHistory = false) {
  db.run("BEGIN IMMEDIATE");
  try {
    db.run(
      "UPDATE player_status SET health = ?, hunger = ?, energy = ?, money = ?, location_id = ? WHERE player_id = 1",
      [
        state.character.health,
        state.character.hunger,
        state.character.energy,
        state.character.money,
        state.character.locationId,
      ],
    );
    if (db.getRowsModified() !== 1) throw new Error("Protected player status is missing.");
    db.run("UPDATE game_clock SET day = ?, minutes = ?, weather = ? WHERE player_id = 1", [
      state.day,
      state.minutes,
      state.weather,
    ]);
    if (db.getRowsModified() !== 1) throw new Error("Protected game clock is missing.");
    db.run("UPDATE player_quests SET status = ?, stage = ? WHERE player_id = 1 AND quest_id = 1", [
      state.quest.status,
      state.quest.stage,
    ]);
    if (db.getRowsModified() !== 1) throw new Error("Protected quest state is missing.");
    const updateObjective = db.prepare(
      "UPDATE player_quest_objectives SET is_complete = ? WHERE player_id = 1 AND objective_id = ?",
    );
    try {
      state.quest.objectives.forEach((objective, index) => {
        updateObjective.run([Number(objective.complete), index + 1]);
        if (db.getRowsModified() !== 1) throw new Error("Protected quest objectives are missing.");
      });
    } finally {
      updateObjective.free();
    }
    if (resetHistory) {
      db.run("DELETE FROM player_actions");
    }
    db.run("DELETE FROM conversations WHERE player_id = 1");
    const addConversation = db.prepare(`INSERT INTO conversations
      (player_id, resident_id, entry_type, message, day, minutes) VALUES (1, ?, ?, ?, ?, ?)`);
    try {
      state.conversationHistory.forEach((entry) => addConversation.run([
        entry.residentId,
        entry.type,
        entry.message,
        entry.day,
        entry.minutes,
      ]));
    } finally {
      addConversation.free();
    }
    db.run("DELETE FROM discoveries WHERE player_id = 1");
    const addDiscovery = db.prepare(`INSERT INTO discoveries
      (player_id, discovery_type, record_id) VALUES (1, ?, ?)`);
    try {
      state.discoveries.residentIds.forEach((id) => addDiscovery.run(["resident", id]));
      state.discoveries.clueIds.forEach((id) => addDiscovery.run(["clue", id]));
    } finally {
      addDiscovery.free();
    }
    db.run("DELETE FROM inventory WHERE player_id = 1");
    const addItem = db.prepare("INSERT INTO inventory (player_id, item_name, quantity) VALUES (1, ?, ?)");
    try {
      state.inventory.forEach((item) => addItem.run([item.item_name, item.quantity]));
    } finally {
      addItem.free();
    }
    db.run("DELETE FROM story_flags WHERE player_id = 1");
    const flags = [
      ["package_quest_accepted", state.quest.status !== "available"],
      ["receipt_found", state.quest.stage >= 2],
      ["package_found", state.quest.status === "completed"],
    ];
    const addFlag = db.prepare("INSERT INTO story_flags VALUES (1, ?, ?)");
    try {
      flags.forEach(([name, value]) => addFlag.run([name, Number(value)]));
    } finally {
      addFlag.free();
    }
    if (action) {
      db.run("INSERT INTO player_actions (action_type, target_id, day, minutes) VALUES (?, ?, ?, ?)", [
        action.type,
        action.targetId,
        state.day,
        state.minutes,
      ]);
    }
    db.run("COMMIT");
  } catch (error) {
    try {
      db.run("ROLLBACK");
    } catch (rollbackError) {
      const cause = rollbackError instanceof Error ? rollbackError.message : "unknown rollback error";
      throw new Error(`The action failed and its database changes could not be rolled back (${cause}). Reload from saved progress.`);
    }
    const cause = error instanceof Error ? error.message : "unknown database error";
    throw new Error(`The action could not be committed; no changes were saved (${cause}).`);
  }
}

export function applyAction(db, actionType, targetId, state, queryDb) {
  const result = resolveAction(actionType, targetId, state);
  let publicSynced = false;
  if (queryDb) {
    syncPublicDatabase(queryDb, result.state);
    publicSynced = true;
  }
  try {
    syncProtectedDatabase(db, result.state, { type: actionType, targetId });
  } catch (error) {
    if (publicSynced) {
      try {
        syncPublicDatabase(queryDb, state);
      } catch {
        throw new Error("The action could not be committed and the public query data could not be restored.");
      }
    }
    throw error;
  }
  return result;
}

export function restoreProtectedState(db, state, queryDb) {
  syncProtectedDatabase(db, state);
  if (queryDb) syncPublicDatabase(queryDb, state);
}

export function resetProtectedState(db, state, queryDb) {
  syncProtectedDatabase(db, state, null, true);
  if (queryDb) syncPublicDatabase(queryDb, state);
}
