import {
  connections,
  clues,
  residents,
  syncPublicDatabase,
} from "./initialize.js";
import { locations } from "./worldData.js";
import { createInitialGameState } from "./gameState.js";
import { dialogueOptions, quest, storyText } from "./storyData.js";
import { shopProducts } from "./shopData.js";
import { getFoodItem, MAX_EAT_QUANTITY } from "./foodData.js";
import { getMedicalTreatment } from "./medicalData.js";
import {
  jobRequirements,
  jobs,
  WORK_SESSION_MINUTES,
} from "./jobData.js";
import {
  advanceSurvivalTime,
  getSleepLocation,
  restoreFromSleep,
  restoreHunger,
  SURVIVAL_ACTIVITIES,
  SURVIVAL_RULES,
} from "./survivalSystem.js";

export { createInitialGameState } from "./gameState.js";

const MAX_CONVERSATION_ENTRIES = 200;

export function addTime(state, minutes, activity) {
  if (!SURVIVAL_ACTIVITIES[activity]) throw new Error("Survival activity is not configured.");
  return advanceSurvivalTime(state, minutes, activity).state;
}

function deathDuringActivity(result, activityName) {
  return result.died
    ? {
      state: result.state,
      message: `Your life ended from ${result.state.survival.deathCause} during ${activityName}.`,
    }
    : null;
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

function resolveStoreAction(actionType, targetId, state) {
  if (state.character.locationId !== 2) {
    throw new Error("Buy and sell items only at Aling Maria's Sari-Sari Store.");
  }
  if (!Number.isSafeInteger(state.character.money) || state.character.money < 0) {
    throw new Error("Player money is invalid.");
  }
  const product = shopProducts.find((entry) => entry.id === targetId);
  if (!product) throw new Error(storyText.itemUnknownProduct);
  const stock = state.storeInventory.find((entry) => entry.productId === targetId);
  if (!stock) throw new Error("Store inventory is unavailable for that product.");
  if (!Number.isSafeInteger(stock.stock) || stock.stock < 0) {
    throw new Error("Store inventory is invalid for that product.");
  }
  const ownedItem = state.inventory.find((item) => item.product_id === targetId);
  let unitPricePesos;
  let moneyDelta;
  let inventory;
  let stockDelta;

  if (actionType === "BUY_ITEM") {
    if (stock.stock < 1) {
      throw new Error(storyText.itemOutOfStock.replace("{product}", product.name));
    }
    if (ownedItem && (!Number.isSafeInteger(ownedItem.quantity) || ownedItem.quantity < 1)) {
      throw new Error("Player inventory is invalid for that product.");
    }
    if (ownedItem?.quantity === Number.MAX_SAFE_INTEGER) {
      throw new Error("Player inventory cannot safely store another item.");
    }
    if (state.character.money < product.pricePesos) {
      throw new Error(storyText.itemInsufficientMoney
        .replace("{price}", String(product.pricePesos))
        .replace("{product}", product.name));
    }
    unitPricePesos = product.pricePesos;
    moneyDelta = -unitPricePesos;
    stockDelta = -1;
    inventory = ownedItem
      ? state.inventory.map((item) => item === ownedItem ? { ...item, quantity: item.quantity + 1 } : item)
      : [...state.inventory, { item_name: product.name, quantity: 1, product_id: product.id }];
  } else {
    if (!ownedItem || ownedItem.quantity < 1) {
      throw new Error(storyText.itemNotOwned.replace("{product}", product.name));
    }
    if (state.character.money > Number.MAX_SAFE_INTEGER - product.sellPricePesos) {
      throw new Error("Player money cannot safely store that sale.");
    }
    if (stock.stock === Number.MAX_SAFE_INTEGER) {
      throw new Error("Store stock cannot safely store that return.");
    }
    unitPricePesos = product.sellPricePesos;
    moneyDelta = unitPricePesos;
    stockDelta = 1;
    inventory = state.inventory.flatMap((item) => {
      if (item !== ownedItem) return [item];
      return item.quantity === 1 ? [] : [{ ...item, quantity: item.quantity - 1 }];
    });
  }

  const message = (actionType === "BUY_ITEM" ? storyText.itemPurchased : storyText.itemSold)
    .replace("{product}", product.name)
    .replace("{price}", String(unitPricePesos));
  const transaction = {
    id: state.storeTransactions.length + 1,
    actionType,
    productId: product.id,
    locationId: 2,
    quantity: 1,
    unitPricePesos,
    totalPricePesos: unitPricePesos,
    day: state.day,
    minutes: state.minutes,
  };
  const next = {
    ...state,
    activeConversation: 1,
    character: { ...state.character, money: state.character.money + moneyDelta },
    inventory,
    storeInventory: state.storeInventory.map((entry) =>
      entry.productId === product.id ? { ...entry, stock: entry.stock + stockDelta } : entry),
    storeTransactions: [...state.storeTransactions, transaction],
  };
  return {
    state: addConversationEntry(next, 1, "STORE", message),
    message,
    dialogue: true,
  };
}

function getJob(jobId) {
  return jobs.find((job) => job.id === jobId);
}

function resolveEatAction(targetId, quantity, state) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_EAT_QUANTITY) {
    throw new Error(`Food quantity must be a whole number between 1 and ${MAX_EAT_QUANTITY}.`);
  }
  const food = getFoodItem(targetId);
  if (!food) throw new Error("That item is not food.");
  const ownedItem = state.inventory.find((item) => item.product_id === food.productId);
  if (!ownedItem || !Number.isSafeInteger(ownedItem.quantity) || ownedItem.quantity < 1) {
    throw new Error(`You do not have ${food.name} to eat.`);
  }
  if (ownedItem.quantity < quantity) {
    throw new Error(`You only have ${ownedItem.quantity} ${food.name}; you cannot eat ${quantity}.`);
  }
  if (state.character.hunger === 0) throw new Error("You are not hungry enough to eat right now.");

  const advanced = advanceSurvivalTime(
    state,
    SURVIVAL_RULES.eatActionMinutes * quantity,
    "eat",
  );
  const death = deathDuringActivity(advanced, "eating");
  if (death) return death;

  const hungerBefore = advanced.state.character.hunger;
  const next = restoreHunger(advanced.state, food.hungerRestore * quantity);
  const hungerRestored = hungerBefore - next.character.hunger;
  const foodConsumptions = [...state.foodConsumptions, {
    id: state.foodConsumptions.length + 1,
    productId: food.productId,
    quantity,
    hungerBefore,
    hungerAfter: next.character.hunger,
    hungerRestored,
    day: state.day,
    minutes: state.minutes,
  }];
  const inventory = state.inventory.flatMap((item) => {
    if (item !== ownedItem) return [item];
    return item.quantity === quantity
      ? []
      : [{ ...item, quantity: item.quantity - quantity }];
  });
  return {
    state: { ...next, inventory, foodConsumptions },
    message: `You ate ${quantity} ${food.name} and restored ${hungerRestored} hunger.`,
  };
}

function resolveSleepAction(targetId, state) {
  const restLocation = getSleepLocation(targetId);
  const location = locations.find((entry) => entry.id === targetId);
  if (!restLocation || !location) throw new Error("That location is not an approved place to sleep.");
  if (state.character.locationId !== targetId) {
    throw new Error(`You can only sleep at ${location.name}.`);
  }
  if (state.character.energy >= 100) throw new Error("You are already fully rested.");
  if (state.character.money < restLocation.costPesos) {
    throw new Error(`You need ₱${restLocation.costPesos} to sleep at ${location.name}.`);
  }

  const advanced = advanceSurvivalTime(
    state,
    SURVIVAL_RULES.sleepDurationMinutes,
    "sleep",
    { resting: true },
  );
  const death = deathDuringActivity(advanced, "sleeping");
  if (death) return death;

  const rested = restoreFromSleep(advanced.state);
  const next = {
    ...rested,
    character: {
      ...rested.character,
      money: rested.character.money - restLocation.costPesos,
    },
  };
  const sleepSessions = [...state.sleepSessions, {
    id: state.sleepSessions.length + 1,
    locationId: targetId,
    costPesos: restLocation.costPesos,
    startDay: state.day,
    startMinutes: state.minutes,
    endDay: next.day,
    endMinutes: next.minutes,
    durationMinutes: advanced.elapsedMinutes,
    healthBefore: state.character.health,
    healthAfter: next.character.health,
    hungerBefore: state.character.hunger,
    hungerAfter: next.character.hunger,
    energyBefore: state.character.energy,
    energyAfter: next.character.energy,
    illnessTypeBefore: state.illness?.type ?? null,
    illnessTypeAfter: next.illness?.type ?? null,
  }];
  return {
    state: { ...next, sleepSessions },
    message: `You slept for ${SURVIVAL_RULES.sleepDurationMinutes / 60} hours and restored energy.`,
  };
}

function resolveMedicalTreatment(targetId, state) {
  const treatment = getMedicalTreatment(targetId);
  if (!treatment) throw new Error("That medical treatment is not available.");
  if (state.character.locationId !== treatment.locationId) {
    const location = locations.find((entry) => entry.id === treatment.locationId);
    throw new Error(`Medical treatment is available at the ${location?.name ?? "Health Center"}.`);
  }
  if (!Number.isSafeInteger(state.character.money) || state.character.money < 0) {
    throw new Error("Player money is invalid.");
  }
  if (state.character.money < treatment.costPesos) {
    throw new Error(`You need ₱${treatment.costPesos} for ${treatment.name}.`);
  }
  if (!state.illness && state.character.health === 100 && state.character.energy === 100) {
    throw new Error("You do not need medical treatment right now.");
  }

  const illnessTypeBefore = state.illness?.type ?? null;
  const healthAfter = Math.min(100, state.character.health + treatment.healthRestore);
  const energyAfter = Math.min(100, state.character.energy + treatment.energyRestore);
  const treatmentHistory = [...state.treatmentHistory, {
    id: state.treatmentHistory.length + 1,
    treatmentId: treatment.id,
    locationId: treatment.locationId,
    costPesos: treatment.costPesos,
    healthBefore: state.character.health,
    healthAfter,
    energyBefore: state.character.energy,
    energyAfter,
    illnessTypeBefore,
    day: state.day,
    minutes: state.minutes,
  }];
  const next = {
    ...state,
    character: {
      ...state.character,
      health: healthAfter,
      energy: energyAfter,
      money: state.character.money - treatment.costPesos,
    },
    illness: treatment.clearsIllness ? null : state.illness,
    survival: {
      ...state.survival,
      severeExhaustionMinutes: 0,
      illnessRiskMinutes: 0,
    },
    treatmentHistory,
  };
  const recovery = [
    `health +${healthAfter - state.character.health}`,
    `energy +${energyAfter - state.character.energy}`,
    illnessTypeBefore ? "illness cleared" : null,
  ].filter(Boolean).join(", ");
  return {
    state: next,
    message: `${treatment.name} complete: ₱${treatment.costPesos} paid; ${recovery}.`,
  };
}

function resolveEmploymentAction(actionType, targetId, state) {
  const job = getJob(targetId);
  if (!job) throw new Error("That job does not exist.");

  if (actionType === "ACCEPT_JOB") {
    if (state.currentEmployment) throw new Error("Leave your current job before accepting another.");
    if (state.character.locationId !== job.locationId) {
      throw new Error(`Accept ${job.name} at its workplace: ${locations.find((entry) => entry.id === job.locationId).name}.`);
    }
    const employmentId = state.employmentHistory.length + 1;
    const employment = {
      id: employmentId,
      jobId: job.id,
      startDay: state.day,
      startMinutes: state.minutes,
      endDay: null,
      endMinutes: null,
    };
    return {
      state: {
        ...state,
        currentEmployment: { employmentId, jobId: job.id },
        employmentHistory: [...state.employmentHistory, employment],
      },
      message: storyText.jobAccepted
        .replace("{job}", job.name)
        .replace("{location}", locations.find((entry) => entry.id === job.locationId).name),
    };
  }

  if (!state.currentEmployment) throw new Error("Accept a job before working or leaving employment.");
  if (state.currentEmployment.jobId !== targetId) {
    throw new Error("That job does not match your current employment.");
  }
  const employment = state.employmentHistory.find((entry) => entry.id === state.currentEmployment.employmentId);
  if (!employment || employment.jobId !== job.id || employment.endDay !== null) {
    throw new Error("Your active employment record is unavailable.");
  }

  if (actionType === "LEAVE_JOB") {
    const endedEmployment = {
      ...employment,
      endDay: state.day,
      endMinutes: state.minutes,
    };
    return {
      state: {
        ...state,
        currentEmployment: null,
        employmentHistory: state.employmentHistory.map((entry) =>
          entry.id === employment.id ? endedEmployment : entry),
      },
      message: storyText.jobLeft.replace("{job}", job.name),
    };
  }

  if (state.character.locationId !== job.locationId) {
    throw new Error(`Work at your assigned workplace: ${locations.find((entry) => entry.id === job.locationId).name}.`);
  }
  const requirements = jobRequirements.find((entry) => entry.jobId === job.id);
  if (!requirements) throw new Error("Work requirements are unavailable for that job.");
  if (state.workSessions.filter((session) => session.day === state.day).length >= requirements.maxSessionsPerDay) {
    throw new Error("You have reached the daily work-session limit.");
  }
  const endMinutes = state.minutes + WORK_SESSION_MINUTES;
  if (state.minutes < requirements.shiftStartMinute || endMinutes > requirements.shiftEndMinute) {
    throw new Error("A work session must finish within the 6:00 AM–6:00 PM shift.");
  }
  if (!Number.isInteger(state.character.energy) || state.character.energy < requirements.minimumEnergy) {
    throw new Error(`You need at least ${requirements.minimumEnergy} energy to start a work session.`);
  }
  if (!Number.isSafeInteger(state.character.money) ||
      state.character.money > Number.MAX_SAFE_INTEGER - job.wagePesos) {
    throw new Error("Player money cannot safely store that wage payment.");
  }

  const session = {
    id: state.workSessions.length + 1,
    employmentId: employment.id,
    jobId: job.id,
    day: state.day,
    startMinutes: state.minutes,
    endMinutes,
    energyBefore: state.character.energy,
    wagePesos: job.wagePesos,
  };
  const advanced = advanceSurvivalTime(state, WORK_SESSION_MINUTES, "work");
  const death = deathDuringActivity(advanced, "working");
  if (death) return death;
  const next = advanced.state;
  next.character.money += job.wagePesos;
  next.workSessions = [...state.workSessions, session];
  return {
    state: next,
    message: storyText.workCompleted
      .replace("{job}", job.name)
      .replace("{wage}", String(job.wagePesos)),
  };
}

export function resolveAction(actionType, targetId, state, quantity = 1) {
  if (!Number.isSafeInteger(targetId) || targetId <= 0) {
    throw new Error("Action target must be a positive whole number.");
  }
  if (actionType !== "EAT_ITEM" && quantity !== 1) {
    throw new Error("Only EAT_ITEM supports a quantity.");
  }
  if (state.character.health <= 0) {
    throw new Error("This character's life has ended; start a new life before taking further actions.");
  }

  if (actionType === "TRAVEL") {
    const destination = locations.find((location) => location.id === targetId);
    if (!destination) throw new Error("That destination does not exist.");
    if (!connections.some(([from, to]) =>
      (from === state.character.locationId && to === targetId) ||
      (to === state.character.locationId && from === targetId))) {
      throw new Error("That destination is not connected to your current location.");
    }
    const advanced = advanceSurvivalTime(state, 20, "travel");
    const death = deathDuringActivity(advanced, "traveling");
    if (death) return death;
    let next = advanced.state;
    next.character.locationId = targetId;
    next.activeConversation = null;
    next = discoverAtLocation(next);
    return { state: next, message: `You traveled to ${destination.name}.` };
  }

  if (actionType === "BUY_ITEM" || actionType === "SELL_ITEM") {
    return resolveStoreAction(actionType, targetId, state);
  }

  if (actionType === "EAT_ITEM") return resolveEatAction(targetId, quantity, state);
  if (actionType === "SLEEP") return resolveSleepAction(targetId, state);
  if (actionType === "MEDICAL_TREATMENT") return resolveMedicalTreatment(targetId, state);

  if (["ACCEPT_JOB", "WORK", "LEAVE_JOB"].includes(actionType)) {
    return resolveEmploymentAction(actionType, targetId, state);
  }

  if (actionType === "TALK") {
    const resident = getResident(targetId);
    if (!resident) throw new Error("That resident does not exist.");
    if (resident.location_id !== state.character.locationId) {
      throw new Error(`${resident.name} is not at your current location.`);
    }
    const advanced = advanceSurvivalTime(state, 5, "talk");
    const death = deathDuringActivity(advanced, "talking");
    if (death) return death;
    let next = advanced.state;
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
    const advanced = advanceSurvivalTime(state, 2, "quest");
    const death = deathDuringActivity(advanced, "accepting the quest");
    if (death) return death;
    let next = advanced.state;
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
      const advanced = advanceSurvivalTime(state, 3, "dialogue");
      const death = deathDuringActivity(advanced, "talking");
      if (death) return death;
      let next = advanced.state;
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
      const advanced = advanceSurvivalTime(state, 3, "dialogue");
      const death = deathDuringActivity(advanced, "talking");
      if (death) return death;
      let next = advanced.state;
      next = objectiveUpdate(next, [0, 1, 2, 3], 3);
      next = addConversationEntry(next, option.resident_id, "DIALOGUE", storyText.junRoute);
      return {
        state: next,
        message: storyText.junRoute,
      };
    }
    const message = storyText.dialogueResponses[option.option_key];
    if (!message) throw new Error("That dialogue option has no response.");
    const advanced = advanceSurvivalTime(state, 3, "dialogue");
    const death = deathDuringActivity(advanced, "talking");
    if (death) return death;
    const next = addConversationEntry(advanced.state, option.resident_id, "DIALOGUE", message);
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
    if (state.character.energy < SURVIVAL_RULES.investigationMinimumEnergy) {
      throw new Error(`You need at least ${SURVIVAL_RULES.investigationMinimumEnergy} energy to investigate.`);
    }
    if (targetId === 1) {
      if (state.quest.stage < 1) throw new Error("Ask Aling Maria about the missing package first.");
      if (state.quest.stage !== 1) throw new Error("You already investigated the muddy receipt.");
      const advanced = advanceSurvivalTime(state, 10, "investigation");
      const death = deathDuringActivity(advanced, "investigating");
      if (death) return death;
      let next = advanced.state;
      next = objectiveUpdate(next, [0, 1, 2], 2);
      return {
        state: next,
        message: storyText.receiptFound.replace("{clue}", clue.name),
      };
    }
    if (targetId === 2) {
      if (state.quest.stage < 3) throw new Error("Ask Jun about the package route before investigating at school.");
      const advanced = advanceSurvivalTime(state, 10, "investigation");
      const death = deathDuringActivity(advanced, "investigating");
      if (death) return death;
      let next = advanced.state;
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
    db.run(`UPDATE player_illness
      SET illness_type = ?, severity = ?, started_day = ?, started_minutes = ?,
          duration_minutes = ?, remaining_minutes = ?, illness_risk_minutes = ?
      WHERE player_id = 1`, [
      state.illness?.type ?? null,
      state.illness?.severity ?? null,
      state.illness?.startedDay ?? null,
      state.illness?.startedMinutes ?? null,
      state.illness?.durationMinutes ?? null,
      state.illness?.remainingMinutes ?? 0,
      state.survival.illnessRiskMinutes,
    ]);
    if (db.getRowsModified() !== 1) throw new Error("Protected illness state is missing.");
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
    const addItem = db.prepare(
      "INSERT INTO inventory (player_id, item_name, quantity, product_id) VALUES (1, ?, ?, ?)",
    );
    try {
      state.inventory.forEach((item) => addItem.run([item.item_name, item.quantity, item.product_id ?? null]));
    } finally {
      addItem.free();
    }
    const updateStoreStock = db.prepare("UPDATE store_inventory SET stock = ? WHERE product_id = ?");
    try {
      state.storeInventory.forEach((entry) => {
        updateStoreStock.run([entry.stock, entry.productId]);
        if (db.getRowsModified() !== 1) throw new Error("Protected store inventory is missing.");
      });
    } finally {
      updateStoreStock.free();
    }
    db.run("DELETE FROM purchase_history");
    db.run("DELETE FROM selling_history");
    const addPurchase = db.prepare(`INSERT INTO purchase_history
      (id, product_id, quantity, unit_price_pesos, total_price_pesos, day, minutes)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    const addSale = db.prepare(`INSERT INTO selling_history
      (id, product_id, quantity, unit_price_pesos, total_price_pesos, day, minutes)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    try {
      state.storeTransactions.forEach((transaction) => {
        const statement = transaction.actionType === "BUY_ITEM" ? addPurchase : addSale;
        statement.run([
          transaction.id,
          transaction.productId,
          transaction.quantity,
          transaction.unitPricePesos,
          transaction.totalPricePesos,
          transaction.day,
          transaction.minutes,
        ]);
      });
    } finally {
      addPurchase.free();
      addSale.free();
    }
    db.run("DELETE FROM food_consumption_history");
    const addFoodConsumption = db.prepare(`INSERT INTO food_consumption_history
      (consumption_id, product_id, quantity, hunger_before, hunger_after, hunger_restored, day, minutes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    try {
      state.foodConsumptions.forEach((consumption) => addFoodConsumption.run([
        consumption.id,
        consumption.productId,
        consumption.quantity,
        consumption.hungerBefore,
        consumption.hungerAfter,
        consumption.hungerRestored,
        consumption.day,
        consumption.minutes,
      ]));
    } finally {
      addFoodConsumption.free();
    }
    db.run("DELETE FROM sleep_history");
    const addSleepSession = db.prepare(`INSERT INTO sleep_history
      (sleep_id, location_id, cost_pesos, start_day, start_minutes, end_day, end_minutes,
       duration_minutes, health_before, health_after, hunger_before, hunger_after, energy_before, energy_after)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    try {
      state.sleepSessions.forEach((session) => addSleepSession.run([
        session.id,
        session.locationId,
        session.costPesos,
        session.startDay,
        session.startMinutes,
        session.endDay,
        session.endMinutes,
        session.durationMinutes,
        session.healthBefore,
        session.healthAfter,
        session.hungerBefore,
        session.hungerAfter,
        session.energyBefore,
        session.energyAfter,
      ]));
    } finally {
      addSleepSession.free();
    }
    db.run("DELETE FROM treatment_history");
    const addTreatment = db.prepare(`INSERT INTO treatment_history
      (treatment_id, treatment_number, location_id, cost_pesos, health_before, health_after,
       energy_before, energy_after, illness_type_before, day, minutes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    try {
      state.treatmentHistory.forEach((treatment) => addTreatment.run([
        treatment.treatmentId,
        treatment.id,
        treatment.locationId,
        treatment.costPesos,
        treatment.healthBefore,
        treatment.healthAfter,
        treatment.energyBefore,
        treatment.energyAfter,
        treatment.illnessTypeBefore,
        treatment.day,
        treatment.minutes,
      ]));
    } finally {
      addTreatment.free();
    }
    db.run("DELETE FROM player_employment WHERE player_id = 1");
    db.run("DELETE FROM wage_payments");
    db.run("DELETE FROM work_sessions");
    db.run("DELETE FROM employment_history WHERE player_id = 1");
    const addEmployment = db.prepare(`INSERT INTO employment_history
      (employment_id, player_id, job_id, started_day, started_minutes, ended_day, ended_minutes)
      VALUES (?, 1, ?, ?, ?, ?, ?)`);
    try {
      state.employmentHistory.forEach((employment) => addEmployment.run([
        employment.id,
        employment.jobId,
        employment.startDay,
        employment.startMinutes,
        employment.endDay,
        employment.endMinutes,
      ]));
    } finally {
      addEmployment.free();
    }
    if (state.currentEmployment) {
      db.run("INSERT INTO player_employment (player_id, employment_id) VALUES (1, ?)", [
        state.currentEmployment.employmentId,
      ]);
    }
    const addWorkSession = db.prepare(`INSERT INTO work_sessions
      (work_session_id, employment_id, job_id, work_day, start_minute, end_minute, energy_before, wage_pesos)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    const addWagePayment = db.prepare(`INSERT INTO wage_payments
      (work_session_id, amount_pesos, paid_day, paid_minutes) VALUES (?, ?, ?, ?)`);
    try {
      state.workSessions.forEach((session) => {
        addWorkSession.run([
          session.id,
          session.employmentId,
          session.jobId,
          session.day,
          session.startMinutes,
          session.endMinutes,
          session.energyBefore,
          session.wagePesos,
        ]);
        addWagePayment.run([
          session.id,
          session.wagePesos,
          session.day,
          session.endMinutes,
        ]);
      });
    } finally {
      addWorkSession.free();
      addWagePayment.free();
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
      db.run("INSERT INTO player_actions (action_type, target_id, day, minutes, quantity) VALUES (?, ?, ?, ?, ?)", [
        action.type,
        action.targetId,
        state.day,
        state.minutes,
        action.quantity ?? 1,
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

export function applyAction(db, actionType, targetId, state, queryDb, quantity = 1) {
  const result = resolveAction(actionType, targetId, state, quantity);
  let publicSynced = false;
  if (queryDb) {
    syncPublicDatabase(queryDb, result.state);
    publicSynced = true;
  }
  try {
    syncProtectedDatabase(db, result.state, { type: actionType, targetId, quantity });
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
