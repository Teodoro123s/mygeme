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
import {
  getBusinessAtLocation,
  isBusinessActionAvailable,
} from "./businessData.js";
import { getResidentWorldStatus } from "./npcScheduleData.js";
import { getWeatherActivityAvailability, getWeatherAt } from "./weatherSystem.js";
import { getGossip } from "./socialData.js";
import {
  COMMUNITY_EVENT_HISTORY_LIMIT,
  getCommunityEvent,
  getCommunityEventActivity,
  getEventHistoryRecord,
  getEventOccurrenceStatus,
  isEventWeatherAllowed,
  settleCommunityEvents,
} from "./communityEventSystem.js";
import {
  appendSocialHistory,
  getAvailableGossip,
  getGossipStatus,
  getRelationship,
  recordRelationshipInteraction,
  updateGossipStatus,
  verifyGossipFromClue,
} from "./socialSystem.js";
import { formatClockTime, getWorldPeriod } from "./worldTime.js";
import { BALANCE } from "./balanceConfig.js";
import {
  DANGER_ENCOUNTER_DURATION_MINUTES,
  DANGER_EXPOSURE_ENERGY_COST,
  HIDE_MINUTES,
  NIGHT_ENCOUNTERS,
  STOP_HIDING_MINUTES,
  appendDangerHistory,
  chooseNightEncounter,
  getDangerStatus,
  getLocationSafety,
  isHidingAvailableAt,
} from "./dangerSystem.js";
import {
  MYSTERY_QUEST,
  activateMysteryConsequence,
  addMysteryEvidence,
  canRepairMysteryTrust,
  canInvestigateMysteryEvidence,
  canMakeMysteryDecision,
  canRevealMysteryRevelation,
  completeMysteryObjective,
  connectMysteryEvidence,
  getMysteryDecision,
  getMysteryEvidenceDefinition,
  getMysteryEvidenceRecord,
  getMysteryRevelation,
  makeMysteryDecision,
  recordMysteryRumorVerification,
  repairMysteryTrust,
  revealMysteryRevelation,
  setMysteryEvidenceStatus,
} from "./mysterySystem.js";
import {
  canChooseMysteryEnding,
  getMysteryEndingDefinition,
  getMysteryEndingDialogue,
  recordMysteryEnding,
  viewMysteryEpilogue,
} from "./mysteryEndingSystem.js";
import {
  CHARACTER_STORY_ARCS,
  abandonCharacterStoryArc,
  completeCharacterStoryArc,
  completeCharacterStoryObjective,
  examineCharacterStoryEvidence,
  getCharacterStoryDialogue,
  getCharacterStoryProjection,
  investigateCharacterStoryEvidence,
  makeCharacterStoryDecision,
  refreshCharacterStoryAvailability,
  startCharacterStoryArc,
} from "./characterStorySystem.js";
import { chooseLifeBackground, getLifeIntroductionDialogue } from "./lifeSystem.js";
import {
  appendErrandEvent,
  getCookingRecipe,
  getErrand,
  getErrandRecord,
  isFishingCatch,
  FISHING_RULES,
} from "./activitySystem.js";

export { createInitialGameState } from "./gameState.js";

const MAX_CONVERSATION_ENTRIES = 200;
const ACTION_DURATIONS = BALANCE.actionDurations;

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

function recordSocialAction(state, actionType, residentId, {
  gossipId = null,
  scoreChange = 0,
  trustChange = 0,
  dailyGainLimit = false,
  discoveredInfoId = null,
  outcome = actionType.toLowerCase(),
  interactionDay = state.day,
  interactionMinutes = state.minutes,
} = {}) {
  let next = state;
  let relationshipChange = 0;
  let trustChangeApplied = 0;
  if (residentId !== null) {
    const interaction = recordRelationshipInteraction(state, residentId, {
      scoreChange,
      trustChange,
      dailyGainLimit,
      discoveredInfoId,
      day: interactionDay,
    });
    next = interaction.state;
    relationshipChange = interaction.scoreDelta;
    trustChangeApplied = interaction.trustDelta;
  }
  return {
    state: appendSocialHistory(next, {
      actionType,
      residentId,
      gossipId,
      day: interactionDay,
      minutes: interactionMinutes,
      relationshipChange,
      trustChange: trustChangeApplied,
      outcome,
    }),
    relationshipChange,
    trustChange: trustChangeApplied,
  };
}

function completeDialogue(state, residentId, message, interactionDay, interactionMinutes) {
  const withConversation = addConversationEntry(state, residentId, "DIALOGUE", message);
  return recordSocialAction(withConversation, "DIALOGUE", residentId, {
    interactionDay,
    interactionMinutes,
  }).state;
}

function resolveListenGossip(targetId, state) {
  const gossip = getGossip(targetId);
  if (!gossip) throw new Error("That gossip item does not exist.");
  if (getGossipStatus(state, gossip.id)) throw new Error("You have already heard that rumor.");
  const source = getResident(gossip.sourceResidentId);
  if (state.activeConversation !== gossip.sourceResidentId) {
    throw new Error(`Talk to ${source.name} before listening to this rumor.`);
  }
  const presence = getResidentWorldStatus(source.id, state.minutes, state);
  if (
    !presence ||
    presence.locationId !== state.character.locationId ||
    !presence.isAvailable
  ) {
    throw new Error(`${source.name} is not available here right now.`);
  }
  if (!gossip.availablePeriods.includes(getWorldPeriod(state.minutes))) {
    throw new Error(`${source.name} only shares this topic during ${gossip.availablePeriods.join(" or ")}.`);
  }
  if (gossip.requiresQuestActive && state.quest.status !== "active") {
    throw new Error("Accept Aling Maria's request before asking about that rumor.");
  }
  const relationship = getRelationship(state, source.id);
  if (
    relationship.score < gossip.minimumRelationship ||
    relationship.trust < gossip.minimumTrust
  ) {
    throw new Error(`Build a closer relationship with ${source.name} before asking about this personal topic.`);
  }
  if (!getAvailableGossip(state).some((entry) => entry.id === gossip.id)) {
    throw new Error("That rumor is not available at your current location.");
  }

  const initialStatus = gossip.relatedClueId !== undefined &&
    state.discoveries.clueIds.includes(gossip.relatedClueId)
    ? "verified"
    : "heard";
  const discovery = {
    gossipId: gossip.id,
    sourceResidentId: gossip.sourceResidentId,
    status: initialStatus,
    heardDay: state.day,
    heardMinutes: state.minutes,
    lastUpdatedDay: state.day,
    lastUpdatedMinutes: state.minutes,
    questionedBy: [],
  };
  const social = recordSocialAction(state, "LISTEN_GOSSIP", source.id, {
    gossipId: gossip.id,
    scoreChange: 1,
    trustChange: gossip.reliability === "HIGH" ? 1 : 0,
    discoveredInfoId: gossip.personalInformation ? gossip.id : null,
    outcome: initialStatus,
  });
  const withDiscovery = {
    ...social.state,
    gossipDiscoveries: [...state.gossipDiscoveries, discovery],
  };
  const advanced = advanceSurvivalTime(withDiscovery, ACTION_DURATIONS.dialogueMinutes, "dialogue");
  const death = deathDuringActivity(advanced, "listening to gossip");
  if (death) return death;
  return {
    state: advanced.state,
    message: `${source.name}: "${gossip.content}" Reliability: ${gossip.reliability.toLowerCase()}. Rumor status: ${initialStatus}.`,
  };
}

function resolveAskAbout(targetId, state) {
  const gossip = getGossip(targetId);
  if (!gossip) throw new Error("That gossip item does not exist.");
  const discovery = getGossipStatus(state, gossip.id);
  if (!discovery) throw new Error("Listen to the rumor before asking another resident about it.");
  if (["verified", "disproven"].includes(discovery.status)) {
    throw new Error("That rumor has already been resolved.");
  }
  if (state.activeConversation === null) {
    throw new Error("Talk to a resident before asking about a rumor.");
  }
  const resident = getResident(state.activeConversation);
  const presence = getResidentWorldStatus(resident.id, state.minutes, state);
  if (
    !presence ||
    presence.locationId !== state.character.locationId ||
    !presence.isAvailable
  ) {
    throw new Error("That resident is no longer available here. Talk to them again when they return.");
  }
  const response = gossip.verificationSources.find((entry) =>
    entry.residentId === resident.id);
  if (!response) throw new Error(`${resident.name} has no information about that rumor.`);
  if (discovery.questionedBy.includes(resident.id)) {
    throw new Error(`You already asked ${resident.name} about this rumor.`);
  }

  const updated = updateGossipStatus(state, gossip.id, response.outcome, resident.id);
  const social = recordSocialAction(updated, "ASK_ABOUT", resident.id, {
    gossipId: gossip.id,
    outcome: response.outcome,
  });
  const verified = recordMysteryRumorVerification(social.state, gossip.id, response.outcome);
  const advanced = advanceSurvivalTime(verified, ACTION_DURATIONS.dialogueMinutes, "dialogue");
  const death = deathDuringActivity(advanced, "asking about a rumor");
  if (death) return death;
  return {
    state: advanced.state,
    message: `${response.response} Rumor status: ${response.outcome}.`,
  };
}

function resolveInvestigateGossip(targetId, state) {
  const gossip = getGossip(targetId);
  if (!gossip) throw new Error("That gossip item does not exist.");
  const discovery = getGossipStatus(state, gossip.id);
  if (!discovery) throw new Error("Listen to the rumor before investigating it.");
  if (["verified", "disproven"].includes(discovery.status)) {
    throw new Error("That rumor has already been resolved.");
  }
  if (!Number.isInteger(gossip.investigationLocationId)) {
    throw new Error("This rumor has no location-based evidence to investigate.");
  }
  const location = locations.find((entry) => entry.id === gossip.investigationLocationId);
  if (state.character.locationId !== gossip.investigationLocationId) {
    throw new Error(`Investigate this rumor at ${location.name}.`);
  }
  const weatherAvailability = getWeatherActivityAvailability(
    "INVESTIGATE",
    location.id,
    getWeatherAt(state.day, state.minutes).id,
  );
  if (weatherAvailability && !weatherAvailability.isAvailable) {
    throw new Error(weatherAvailability.reason);
  }
  if (state.character.energy < SURVIVAL_RULES.investigationMinimumEnergy) {
    throw new Error(`You need at least ${SURVIVAL_RULES.investigationMinimumEnergy} energy to investigate.`);
  }
  const advanced = advanceSurvivalTime(state, ACTION_DURATIONS.investigationMinutes, "investigation");
  const death = deathDuringActivity(advanced, "investigating a rumor");
  if (death) return death;
  let next = updateGossipStatus(
    advanced.state,
    gossip.id,
    gossip.investigationOutcome,
    null,
    { day: state.day, minutes: state.minutes },
  );
  next = appendSocialHistory(next, {
    actionType: "INVESTIGATE_GOSSIP",
    residentId: null,
    gossipId: gossip.id,
    day: state.day,
    minutes: state.minutes,
    relationshipChange: 0,
    trustChange: 0,
    outcome: gossip.investigationOutcome,
  });
  return {
    state: next,
    message: `${gossip.investigationResponse} Rumor status: ${gossip.investigationOutcome}.`,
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

function endActiveEncounter(state, outcome, day = state.day, minutes = state.minutes) {
  const encounter = state.safety.activeEncounter;
  if (!encounter) return state;
  return {
    ...state,
    safety: {
      ...state.safety,
      activeEncounter: null,
      encounterHistory: state.safety.encounterHistory.map((entry) =>
        entry.id === encounter.id
          ? { ...entry, endedDay: day, endedMinutes: minutes, outcome }
          : entry),
    },
  };
}

function leaveCurrentSafetyState(state) {
  const next = endActiveEncounter(state, "left_area");
  return {
    ...next,
    safety: {
      ...next.safety,
      isHiding: false,
      hidingLocationId: null,
    },
  };
}

function encounterOnArrival(state) {
  const safety = getLocationSafety(state.character.locationId);
  if (
    state.safety.isHiding ||
    state.safety.activeEncounter ||
    !safety ||
    safety.indoor ||
    getWorldPeriod(state.minutes) !== "night" ||
    state.safety.encounterHistory.some((entry) =>
      entry.locationId === state.character.locationId && entry.startedDay === state.day)
  ) return state;
  const danger = getDangerStatus(
    state.character.locationId,
    state.minutes,
    getWeatherAt(state.day, state.minutes).id,
  );
  if (!["MODERATE", "HIGH"].includes(danger.dangerLevel)) return state;
  const encounter = chooseNightEncounter(state.day, state.character.locationId);
  const historyId = (state.safety.encounterHistory.at(-1)?.id ?? 0) + 1;
  const activeEncounter = {
    id: historyId,
    locationId: state.character.locationId,
    type: encounter.type,
    title: encounter.title,
    startedDay: state.day,
    startedMinutes: state.minutes,
  };
  return appendDangerHistory({
    ...state,
    safety: {
      ...state.safety,
      activeEncounter,
    },
  }, {
    locationId: activeEncounter.locationId,
    type: activeEncounter.type,
    title: activeEncounter.title,
    startedDay: activeEncounter.startedDay,
    startedMinutes: activeEncounter.startedMinutes,
    endedDay: null,
    endedMinutes: null,
    outcome: "active",
  });
}

function settleDangerAfterAction(previousState, result, actionType) {
  if (actionType === "TRAVEL") return result;
  const encounter = previousState.safety.activeEncounter;
  if (!encounter || result.state.safety.activeEncounter?.id !== encounter.id) return result;
  const now = result.state.day * 1440 + result.state.minutes;
  const started = encounter.startedDay * 1440 + encounter.startedMinutes;
  if (now - started < DANGER_ENCOUNTER_DURATION_MINUTES) return result;

  const remainedHidden = (
    previousState.safety.isHiding &&
    previousState.safety.hidingLocationId === encounter.locationId
  ) || (
    result.state.safety.isHiding &&
    result.state.safety.hidingLocationId === encounter.locationId
  );
  const next = endActiveEncounter(
    result.state,
    remainedHidden ? "avoided" : "exposed",
  );
  if (remainedHidden) {
    return { ...result, state: next, message: `${result.message} You stayed concealed until the nearby activity passed.` };
  }
  const energyLost = Math.min(next.character.energy, DANGER_EXPOSURE_ENERGY_COST);
  next.character.energy -= energyLost;
  return {
    ...result,
    state: next,
    message: `${result.message} You remained exposed for ${DANGER_ENCOUNTER_DURATION_MINUTES} minutes and lost ${energyLost} energy. Move to a lit area or hide to reduce exposure.`,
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

function normalizeActiveConversation(state) {
  if (state.activeConversation === null) return state;
  const presence = getResidentWorldStatus(
    state.activeConversation,
    state.minutes,
    state,
  );
  if (presence.locationId === state.character.locationId && presence.isAvailable) return state;
  return { ...state, activeConversation: null };
}

function resolveStoreAction(actionType, targetId, state) {
  if (state.character.locationId !== 2) {
    throw new Error("Buy and sell items only at Aling Maria's Sari-Sari Store.");
  }
  if (!isBusinessActionAvailable(2, actionType, state.minutes)) {
    const business = getBusinessAtLocation(2);
    throw new Error(`${business.name} is closed. Open hours: ${business.operatingHours}.`);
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
  const ownedItem = state.inventory.find((item) => item.item_name === food.name);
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

function changeInventoryQuantity(inventory, itemName, productId, quantityDelta) {
  const index = inventory.findIndex((item) => item.item_name === itemName);
  if (index === -1) {
    if (quantityDelta < 0) throw new Error(`You do not have ${itemName}.`);
    return [...inventory, {
      item_name: itemName,
      quantity: quantityDelta,
      product_id: productId,
    }];
  }
  const item = inventory[index];
  if (productId !== null && item.product_id !== productId) {
    throw new Error(`${itemName} has an invalid inventory record.`);
  }
  const quantity = item.quantity + quantityDelta;
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new Error(`You do not have enough ${itemName}.`);
  }
  if (quantity === 0) return inventory.filter((_, itemIndex) => itemIndex !== index);
  return inventory.map((entry, itemIndex) =>
    itemIndex === index ? { ...entry, quantity } : entry);
}

function resolveFishingAction(targetId, state) {
  if (targetId !== FISHING_RULES.locationId) throw new Error("That fishing spot does not exist.");
  if (state.character.locationId !== FISHING_RULES.locationId) {
    throw new Error("You can only fish at the Riverside.");
  }
  if (
    state.minutes < FISHING_RULES.minimumStartMinute ||
    state.minutes > FISHING_RULES.latestStartMinute
  ) {
    throw new Error(`Fishing is available from ${formatClockTime(FISHING_RULES.minimumStartMinute)} through ${formatClockTime(FISHING_RULES.latestStartMinute)}.`);
  }
  const weather = getWeatherAt(state.day, state.minutes);
  const weatherAvailability = getWeatherActivityAvailability("FISH", targetId, weather.id);
  if (weatherAvailability && !weatherAvailability.isAvailable) {
    throw new Error(weatherAvailability.reason);
  }
  if (state.character.energy < FISHING_RULES.energyCost) {
    throw new Error(`You need at least ${FISHING_RULES.energyCost} energy to fish.`);
  }
  if (!Array.isArray(state.fishingHistory)) {
    throw new Error("Fishing history is unavailable.");
  }
  const attemptsToday = state.fishingHistory.filter((entry) =>
    entry.startDay === state.day).length;
  if (attemptsToday >= FISHING_RULES.dailyAttemptLimit) {
    throw new Error(`You have reached today's limit of ${FISHING_RULES.dailyAttemptLimit} fishing attempts.`);
  }

  const attemptNumber = state.fishingHistory.length + 1;
  const caught = isFishingCatch(state.life.seed, attemptNumber, state.day);
  const advanced = advanceSurvivalTime(state, FISHING_RULES.durationMinutes, "fishing");
  const death = deathDuringActivity(advanced, "fishing");
  if (death) return death;
  const start = state.day * 1440 + state.minutes;
  const end = start + FISHING_RULES.durationMinutes;
  const history = {
    id: attemptNumber,
    locationId: FISHING_RULES.locationId,
    startDay: state.day,
    startMinutes: state.minutes,
    endDay: Math.floor(end / 1440),
    endMinutes: end % 1440,
    weatherId: weather.id,
    outcome: caught ? "CAUGHT" : "NO_CATCH",
  };
  const inventory = caught
    ? changeInventoryQuantity(advanced.state.inventory, "Fresh Fish", null, 1)
    : advanced.state.inventory;
  return {
    state: {
      ...advanced.state,
      inventory,
      fishingHistory: [...state.fishingHistory, history],
    },
    message: caught
      ? `You caught a Fresh Fish. Fishing took ${FISHING_RULES.durationMinutes} minutes and ${FISHING_RULES.energyCost} energy.`
      : `No fish took the bait this time. Fishing took ${FISHING_RULES.durationMinutes} minutes and ${FISHING_RULES.energyCost} energy.`,
  };
}

function resolveCookingAction(targetId, state) {
  const recipe = getCookingRecipe(targetId);
  if (!recipe) throw new Error("That recipe does not exist.");
  if (![1, 7].includes(state.character.locationId)) {
    throw new Error("You can only cook at Player's House or the Carinderia.");
  }
  if (
    state.character.locationId === 7 &&
    !isBusinessActionAvailable(7, "WORK", state.minutes, recipe.durationMinutes)
  ) {
    const business = getBusinessAtLocation(7);
    throw new Error(`${business.name} is not operating for the full cooking time. Open hours: ${business.operatingHours}.`);
  }
  if (state.character.energy < recipe.energyCost) {
    throw new Error(`You need at least ${recipe.energyCost} energy to cook.`);
  }
  if (!Array.isArray(state.cookingHistory)) {
    throw new Error("Cooking history is unavailable.");
  }
  for (const ingredient of recipe.ingredients) {
    const item = state.inventory.find((entry) =>
      entry.item_name === ingredient.itemName &&
      (ingredient.productId === null || entry.product_id === ingredient.productId));
    if (!item || item.quantity < ingredient.quantity) {
      throw new Error(`You need ${ingredient.quantity} ${ingredient.itemName} to cook ${recipe.name}.`);
    }
  }

  const advanced = advanceSurvivalTime(state, recipe.durationMinutes, "cooking");
  const death = deathDuringActivity(advanced, "cooking");
  if (death) return death;
  let inventory = advanced.state.inventory;
  for (const ingredient of recipe.ingredients) {
    inventory = changeInventoryQuantity(
      inventory,
      ingredient.itemName,
      ingredient.productId,
      -ingredient.quantity,
    );
  }
  inventory = changeInventoryQuantity(inventory, recipe.outputName, recipe.outputProductId, 1);
  const history = {
    id: state.cookingHistory.length + 1,
    recipeId: recipe.id,
    locationId: state.character.locationId,
    day: state.day,
    minutes: state.minutes,
    outputName: recipe.outputName,
  };
  return {
    state: {
      ...advanced.state,
      inventory,
      cookingHistory: [...state.cookingHistory, history],
    },
    message: `You cooked ${recipe.outputName}. It is ready to eat with EAT_ITEM.`,
  };
}

function resolveErrandAction(actionType, targetId, state) {
  const errand = getErrand(targetId);
  if (!errand) throw new Error("That errand does not exist.");
  const record = getErrandRecord(state, errand.id);
  if (!record) throw new Error("Errand progress is unavailable.");

  if (actionType === "ACCEPT_ERRAND") {
    if (record.status !== "AVAILABLE") {
      throw new Error("Discover this errand first; active or completed errands cannot be accepted again.");
    }
    if (state.character.locationId !== errand.acceptLocationId) {
      throw new Error(`Accept this errand at ${locations.find((entry) => entry.id === errand.acceptLocationId).name}.`);
    }
    const giver = getResidentWorldStatus(errand.giverResidentId, state.minutes, state);
    if (giver.locationId !== state.character.locationId || !giver.isAvailable) {
      throw new Error("The resident who offered this errand is not available here right now.");
    }
    const advanced = advanceSurvivalTime(state, ACTION_DURATIONS.errandAcceptMinutes, "errand");
    const death = deathDuringActivity(advanced, "accepting an errand");
    if (death) return death;
    const accepted = appendErrandEvent({
      ...record,
      status: "ACTIVE",
      acceptedDay: state.day,
      acceptedMinutes: state.minutes,
    }, "ACCEPTED", errand.id, state.day, state.minutes);
    return {
      state: {
        ...advanced.state,
        errands: state.errands.map((entry) =>
          entry.errandId === errand.id ? accepted : entry),
      },
      message: `Errand accepted: ${errand.title}. Bring ${errand.itemName} to ${locations.find((entry) => entry.id === errand.deliveryLocationId).name}.`,
    };
  }

  if (record.status !== "ACTIVE" || record.completionApplied) {
    throw new Error("Accept this active errand before completing it; rewards are granted only once.");
  }
  if (state.character.locationId !== errand.deliveryLocationId) {
    throw new Error(`Deliver ${errand.itemName} at ${locations.find((entry) => entry.id === errand.deliveryLocationId).name}.`);
  }
  const receiver = getResidentWorldStatus(errand.receiverResidentId, state.minutes, state);
  if (receiver.locationId !== state.character.locationId || !receiver.isAvailable) {
    throw new Error("The intended recipient is not available here right now.");
  }
  const item = state.inventory.find((entry) =>
    entry.item_name === errand.itemName && entry.product_id === errand.productId);
  if (!item || item.quantity < 1) {
    throw new Error(`Bring one ${errand.itemName} before completing this errand.`);
  }
  if (!Number.isSafeInteger(state.character.money + errand.rewardPesos)) {
    throw new Error("The errand reward cannot safely be added to your money.");
  }

  const advanced = advanceSurvivalTime(state, ACTION_DURATIONS.errandCompleteMinutes, "errand");
  const death = deathDuringActivity(advanced, "delivering an errand");
  if (death) return death;
  let next = {
    ...advanced.state,
    inventory: changeInventoryQuantity(
      advanced.state.inventory,
      errand.itemName,
      errand.productId,
      -1,
    ),
    character: {
      ...advanced.state.character,
      money: advanced.state.character.money + errand.rewardPesos,
    },
  };
  const completed = appendErrandEvent({
    ...record,
    status: "COMPLETED",
    completedDay: state.day,
    completedMinutes: state.minutes,
    completionApplied: true,
  }, "COMPLETED", errand.id, state.day, state.minutes);
  next.errands = state.errands.map((entry) =>
    entry.errandId === errand.id ? completed : entry);
  for (const residentId of [errand.giverResidentId, errand.receiverResidentId]) {
    next = recordSocialAction(next, "ERRAND_COMPLETE", residentId, {
      scoreChange: errand.relationshipReward,
      dailyGainLimit: true,
      outcome: `ERRAND_${errand.id}`,
    }).state;
  }
  return {
    state: next,
    message: `Errand complete: ${errand.title}. ${errand.itemName} delivered; ₱${errand.rewardPesos} earned.`,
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
  if (!isBusinessActionAvailable(treatment.locationId, "MEDICAL_TREATMENT", state.minutes)) {
    const business = getBusinessAtLocation(treatment.locationId);
    throw new Error(`${business.name} is closed. Open hours: ${business.operatingHours}.`);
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
  const weatherAvailability = getWeatherActivityAvailability(
    "WORK",
    job.locationId,
    getWeatherAt(state.day, state.minutes).id,
  );
  if (weatherAvailability && !weatherAvailability.isAvailable) {
    throw new Error(weatherAvailability.reason);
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
  if (!isBusinessActionAvailable(job.locationId, "WORK", state.minutes, WORK_SESSION_MINUTES)) {
    const business = getBusinessAtLocation(job.locationId);
    throw new Error(`${business.name} is not operating for the full work session. Open hours: ${business.operatingHours}.`);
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

function getEventLocationName(event) {
  return locations.find((location) => location.id === event.locationId)?.name ??
    "the event location";
}

function resolveCommunityEventAction(actionType, targetId, state) {
  if (actionType === "PARTICIPATE_ACTIVITY") {
    const activity = getCommunityEventActivity(targetId);
    if (!activity) throw new Error("That community event activity does not exist.");
    const event = getCommunityEvent(activity.eventId);
    const occurrenceStatus = getEventOccurrenceStatus(event, state.day, state);
    if (state.character.locationId !== event.locationId) {
      throw new Error(`${event.name} is at ${getEventLocationName(event)}.`);
    }
    if (occurrenceStatus !== "ACTIVE") {
      throw new Error(`${event.name} is ${occurrenceStatus.toLowerCase()} and cannot be joined now.`);
    }
    const participation = getEventHistoryRecord(state, event.id, state.day);
    if (!participation?.isParticipating) {
      throw new Error(`Join ${event.name} before participating in its activities.`);
    }
    if (participation.completedActivityIds.includes(activity.id)) {
      throw new Error("You already completed this activity for the current event.");
    }
    const targetResident = residents.find((resident) =>
      resident.id === activity.relationshipResidentId);
    const presence = getResidentWorldStatus(targetResident.id, state.minutes, state);
    if (
      presence.locationId !== event.locationId ||
      !presence.isAvailable ||
      presence.isSheltering
    ) {
      throw new Error(`${targetResident.name} is not available at this event right now.`);
    }
    const requiredEnergy = activity.energyCost +
      (state.illness ? SURVIVAL_RULES.illnessEnergyPenalty : 0);
    if (state.character.energy < requiredEnergy) {
      throw new Error(`You need at least ${requiredEnergy} energy for this activity.`);
    }
    const activityEnd = state.minutes + activity.durationMinutes;
    if (activityEnd > event.endMinutes) {
      throw new Error("There is not enough time left in this event to finish the activity.");
    }
    if (!isEventWeatherAllowed(event, state.day, state.minutes, activityEnd)) {
      throw new Error("The weather will not allow this activity to finish safely.");
    }
    if (state.character.money > Number.MAX_SAFE_INTEGER - activity.moneyReward) {
      throw new Error("Player money cannot safely store this event reward.");
    }

    const advanced = advanceSurvivalTime(state, activity.durationMinutes, "event");
    const death = deathDuringActivity(advanced, "participating in a community event");
    if (death) return death;

    const social = recordSocialAction(advanced.state, "EVENT_ACTIVITY", targetResident.id, {
      scoreChange: BALANCE.social.conversationScoreGain,
      trustChange: BALANCE.social.conversationTrustGain,
      dailyGainLimit: true,
      outcome: activity.name,
      interactionDay: state.day,
      interactionMinutes: state.minutes,
    });
    const next = social.state;
    next.character.energy = Math.max(0, next.character.energy - activity.energyCost);
    next.character.money += activity.moneyReward;
    const completedRecord = {
      ...participation,
      status: "COMPLETED",
      isParticipating: false,
      completedAtMinutes: next.minutes,
      completedActivityIds: [...participation.completedActivityIds, activity.id],
      moneyReward: activity.moneyReward,
      relationshipReward: social.relationshipChange,
    };
    next.eventHistory = state.eventHistory.map((entry) =>
      entry.eventId === event.id && entry.occurrenceDay === state.day
        ? completedRecord
        : entry);
    if (!state.eventHistory.some((entry) =>
      entry.eventId === event.id && entry.occurrenceDay === state.day)) {
      next.eventHistory = [...state.eventHistory, completedRecord];
    }
    return {
      state: next,
      message: `Completed ${activity.name}. Earned ₱${activity.moneyReward} and gained ${social.relationshipChange} relationship point${social.relationshipChange === 1 ? "" : "s"} with ${targetResident.name}. This event activity cannot be repeated for the same occurrence.`,
    };
  }

  const event = getCommunityEvent(targetId);
  if (!event) throw new Error("That community event does not exist.");
  if (state.character.locationId !== event.locationId) {
    throw new Error(`${event.name} is at ${getEventLocationName(event)}.`);
  }
  const occurrenceStatus = getEventOccurrenceStatus(event, state.day, state);
  if (occurrenceStatus !== "ACTIVE") {
    throw new Error(`${event.name} is ${occurrenceStatus.toLowerCase()} and cannot be joined now.`);
  }

  const existing = getEventHistoryRecord(state, event.id, state.day);
  if (existing?.status === "COMPLETED") {
    throw new Error(`You already completed ${event.name} for this occurrence.`);
  }
  if (actionType === "JOIN_EVENT" && existing?.isParticipating) {
    throw new Error(`You have already joined ${event.name}.`);
  }
  if (actionType === "JOIN_EVENT") {
    if (!existing && state.eventHistory.length >= COMMUNITY_EVENT_HISTORY_LIMIT) {
      throw new Error("Your event history is full; this life cannot record another event participation.");
    }
    if (state.character.energy < event.minimumEnergy) {
      throw new Error(`${event.name} requires at least ${event.minimumEnergy} energy to join.`);
    }
    const participation = {
      eventId: event.id,
      occurrenceDay: state.day,
      status: "ACTIVE",
      isParticipating: true,
      joinedAtMinutes: existing?.joinedAtMinutes ?? state.minutes,
      completedAtMinutes: null,
      completedActivityIds: existing?.completedActivityIds ?? [],
      moneyReward: 0,
      relationshipReward: 0,
    };
    return {
      state: {
        ...state,
        eventHistory: [
          ...state.eventHistory.filter((entry) =>
            entry.eventId !== event.id || entry.occurrenceDay !== state.day),
          participation,
        ],
      },
      message: `Joined ${event.name}. You can participate in its available activity while the event is active.`,
    };
  }

  if (!existing?.isParticipating || existing.status !== "ACTIVE") {
    throw new Error(`You have not joined ${event.name}.`);
  }
  return {
    state: {
      ...state,
      eventHistory: state.eventHistory.map((entry) =>
        entry.eventId === event.id && entry.occurrenceDay === state.day
          ? { ...entry, isParticipating: false }
          : entry),
    },
    message: `You left ${event.name}. You can rejoin before it ends; completed rewards remain unavailable.`,
  };
}

function resolveMysteryAction(actionType, targetId, state) {
  if (actionType === "START_MYSTERY") {
    if (targetId !== MYSTERY_QUEST.id || state.mystery.status !== "AVAILABLE") {
      throw new Error("That investigation is not available to start.");
    }
    if (state.character.locationId !== 3 || state.activeConversation !== 18) {
      throw new Error("Talk to Niko at the Barangay Hall before starting the investigation.");
    }
    const presence = getResidentWorldStatus(18, state.minutes, state);
    if (!presence?.isAvailable || presence.locationId !== 3) {
      throw new Error("Niko is not available at the Barangay Hall right now.");
    }
    const advanced = advanceSurvivalTime(state, ACTION_DURATIONS.questMinutes, "quest");
    const death = deathDuringActivity(advanced, "starting the investigation");
    if (death) return death;
    return {
      state: {
        ...advanced.state,
        mystery: {
          ...advanced.state.mystery,
          status: "ACTIVE",
          revealedObjectiveIds: [201],
          ending: {
            ...advanced.state.mystery.ending,
            status: "AVAILABLE",
          },
        },
      },
      message: "Investigation started. The public ledger discrepancy is now a lead; the rest of the account remains unknown.",
    };
  }

  if (actionType === "INVESTIGATE") {
    const evidence = getMysteryEvidenceDefinition(targetId);
    if (!evidence) throw new Error("That mystery lead does not exist.");
    if (targetId === 104 || targetId === 106 || !canInvestigateMysteryEvidence(evidence, state)) {
      throw new Error("That mystery lead is not available here, at this time, or under the current conditions.");
    }
    const weatherAvailability = getWeatherActivityAvailability(
      "INVESTIGATE",
      evidence.locationId,
      getWeatherAt(state.day, state.minutes).id,
    );
    if (weatherAvailability && !weatherAvailability.isAvailable) {
      throw new Error(weatherAvailability.reason);
    }
    if (state.character.energy < SURVIVAL_RULES.investigationMinimumEnergy) {
      throw new Error(`You need at least ${SURVIVAL_RULES.investigationMinimumEnergy} energy to investigate.`);
    }
    const discovered = addMysteryEvidence(state, evidence.id, "DISCOVERED");
    const advanced = advanceSurvivalTime(discovered, ACTION_DURATIONS.investigationMinutes, "investigation");
    const death = deathDuringActivity(advanced, "investigating");
    if (death) return death;
    return {
      state: advanced.state,
      message: `You found ${evidence.name}. Use EXAMINE_EVIDENCE to study what it records.`,
    };
  }

  if (actionType === "EXAMINE_EVIDENCE") {
    const record = getMysteryEvidenceRecord(state.mystery, targetId);
    if (!record || record.status !== "DISCOVERED") {
      throw new Error("Only discovered, unexamined evidence can be examined.");
    }
    const advanced = advanceSurvivalTime(state, ACTION_DURATIONS.evidenceReviewMinutes, "investigation");
    const death = deathDuringActivity(advanced, "examining evidence");
    if (death) return death;
    return {
      state: setMysteryEvidenceStatus(advanced.state, targetId, "EXAMINED"),
      message: `You examined ${getMysteryEvidenceDefinition(targetId).name}.`,
    };
  }

  if (actionType === "CONNECT_EVIDENCE") {
    const connection = connectMysteryEvidence(state, targetId);
    const advanced = advanceSurvivalTime(state, ACTION_DURATIONS.evidenceReviewMinutes, "investigation");
    const death = deathDuringActivity(advanced, "cross-referencing evidence");
    if (death) return death;
    return {
      state: {
        ...advanced.state,
        mystery: connection.state.mystery,
      },
      message: `${connection.connection.description} The cross-reference reveals a new objective.`,
    };
  }

  if (actionType === "MAKE_DECISION") {
    const choice = getMysteryDecision(targetId);
    if (!canMakeMysteryDecision(choice, state)) {
      throw new Error("That story choice is not available here yet.");
    }
    const decision = makeMysteryDecision(state, targetId);
    const residentId = targetId === 1 ? 3 : 13;
    const social = recordSocialAction(decision.state, "MYSTERY_DECISION", residentId, {
      scoreChange: 2,
      trustChange: 1,
      outcome: choice.outcome,
    });
    const advanced = advanceSurvivalTime(social.state, ACTION_DURATIONS.decisionMinutes, "dialogue");
    const death = deathDuringActivity(advanced, "making the investigation choice");
    if (death) return death;
    return {
      state: advanced.state,
      message: targetId === 1
        ? "You share the corrected account publicly without naming the households."
        : "You ask Selya to correct the record privately and keep the household names protected.",
    };
  }

  if (actionType === "COMPLETE_OBJECTIVE") {
    const completed = completeMysteryObjective(state, targetId);
    const advanced = advanceSurvivalTime(state, ACTION_DURATIONS.questMinutes, "quest");
    const death = deathDuringActivity(advanced, "completing an investigation objective");
    if (death) return death;
    return {
      state: {
        ...advanced.state,
        mystery: completed.mystery,
      },
      message: targetId === 203
        ? "The central account has been resolved. Optional leads remain available."
        : "Investigation objective completed.",
    };
  }

  if (actionType === "REVEAL_STORY") {
    const revelation = getMysteryRevelation(targetId);
    if (!canRevealMysteryRevelation(revelation, state)) {
      throw new Error("That revelation is not available from the discoveries you have made.");
    }
    const revealed = revealMysteryRevelation(state, targetId);
    const social = recordSocialAction(revealed, "MYSTERY_REVELATION", null, {
      outcome: `REVELATION_${targetId}`,
    });
    return {
      state: social.state,
      message: revelation.description,
    };
  }

  if (actionType === "REPAIR_TRUST") {
    if (targetId !== 18 || !canRepairMysteryTrust(state)) {
      throw new Error("Niko is not ready for this conversation yet.");
    }
    const social = recordSocialAction(state, "MYSTERY_TRUST_REPAIR", 18, {
      scoreChange: 1,
      trustChange: 2,
      outcome: "ACKNOWLEDGED_PRIVACY_CONCERN",
    });
    const repaired = repairMysteryTrust(social.state);
    const advanced = advanceSurvivalTime(repaired, ACTION_DURATIONS.dialogueMinutes, "dialogue");
    const death = deathDuringActivity(advanced, "repairing trust");
    if (death) return death;
    return {
      state: advanced.state,
      message: "You acknowledge why Niko kept the household names out of the record. He agrees to explain his part once you have reviewed the evidence together.",
    };
  }

  if (actionType === "CHOOSE_ENDING") {
    const ending = getMysteryEndingDefinition(targetId);
    if (!ending || !canChooseMysteryEnding(targetId, state)) {
      throw new Error("That ending decision is not available from the current investigation.");
    }
    let next = recordSocialAction(state, "ENDING_DECISION", null, {
      outcome: `ENDING_${targetId}`,
    }).state;
    for (const effect of ending.relationshipEffects) {
      const relationship = getRelationship(next, effect.residentId);
      next = recordSocialAction(next, "ENDING_CONSEQUENCE", effect.residentId, {
        scoreChange: Math.max(-relationship.score, effect.scoreChange),
        trustChange: Math.max(-relationship.trust, effect.trustChange),
        outcome: `ENDING_${targetId}`,
      }).state;
    }
    return {
      state: recordMysteryEnding(next, targetId),
      message: `Ending reached: ${ending.title}. Read its epilogue with VIEW_EPILOGUE when you are ready. Daily life continues.`,
    };
  }

  if (actionType === "VIEW_EPILOGUE") {
    const viewed = viewMysteryEpilogue(state, targetId);
    const social = recordSocialAction(viewed, "ENDING_EPILOGUE", null, {
      outcome: `EPILOGUE_${targetId}`,
    });
    return {
      state: social.state,
      message: viewed.mystery.ending.epilogueText,
    };
  }

  throw new Error("That mystery action is not supported.");
}

function resolveCharacterStoryAction(actionType, targetId, state) {
  if (actionType === "START_CHARACTER_STORY") {
    return {
      state: startCharacterStoryArc(state, targetId),
      message: "Optional character story started. Its discovered objectives are available in my_character_arc_objectives.",
    };
  }
  if (actionType === "COMPLETE_CHARACTER_STORY_OBJECTIVE") {
    return {
      state: completeCharacterStoryObjective(state, targetId),
      message: "Character-story objective completed. Check my_character_arc_objectives for the next step.",
    };
  }
  if (actionType === "INVESTIGATE_CHARACTER_STORY_EVIDENCE") {
    const result = investigateCharacterStoryEvidence(state, targetId);
    const advanced = advanceSurvivalTime(result.state, ACTION_DURATIONS.investigationMinutes, "investigation");
    const death = deathDuringActivity(advanced, "investigating");
    if (death) return death;
    return {
      state: advanced.state,
      message: `You found ${result.evidence.name}. Examine it here to understand what it means.`,
    };
  }
  if (actionType === "EXAMINE_CHARACTER_STORY_EVIDENCE") {
    const result = examineCharacterStoryEvidence(state, targetId);
    const advanced = advanceSurvivalTime(result.state, ACTION_DURATIONS.characterStoryEvidenceReviewMinutes, "investigation");
    const death = deathDuringActivity(advanced, "examining story evidence");
    if (death) return death;
    return {
      state: advanced.state,
      message: result.evidence.description,
    };
  }
  if (actionType === "MAKE_CHARACTER_STORY_DECISION") {
    const next = makeCharacterStoryDecision(state, targetId);
    return {
      state: recordSocialAction(next, "CHARACTER_ARC_DECISION", null, {
        outcome: `ARC_DECISION_${targetId}`,
      }).state,
      message: "Character-story decision recorded in your history. You may still complete or abandon the arc.",
    };
  }
  if (actionType === "COMPLETE_CHARACTER_STORY") {
    const result = completeCharacterStoryArc(state, targetId);
    let next = result.state;
    result.choice.effects.forEach((effect) => {
      next = recordSocialAction(next, "CHARACTER_ARC_CONSEQUENCE", effect.residentId, {
        scoreChange: effect.scoreChange,
        trustChange: effect.trustChange,
        outcome: `ARC_${result.arc.id}_${result.choice.id}`,
      }).state;
    });
    return {
      state: next,
      message: result.arc.outcomes[result.choice.outcome],
    };
  }
  if (actionType === "ABANDON_CHARACTER_STORY") {
    return {
      state: abandonCharacterStoryArc(state, targetId),
      message: "Character story abandoned. Your discovered history is preserved, and no completion consequences were applied.",
    };
  }
  throw new Error("That character-story action is not supported.");
}

function resolveActionCore(actionType, targetId, state, quantity = 1) {
  if (!Number.isSafeInteger(targetId) || targetId <= 0) {
    throw new Error("Action target must be a positive whole number.");
  }
  if (actionType !== "EAT_ITEM" && quantity !== 1) {
    throw new Error("Only EAT_ITEM supports a quantity.");
  }
  if (state.character.health <= 0) {
    throw new Error("This character's life has ended; start a new life before taking further actions.");
  }

  if (actionType === "CHOOSE_BACKGROUND") {
    return chooseLifeBackground(state, targetId);
  }

  if (actionType === "HIDE") {
    if (targetId !== state.character.locationId) {
      throw new Error("HIDE must target your current location.");
    }
    if (state.safety.isHiding) throw new Error("You are already hiding.");
    if (!isHidingAvailableAt(targetId, state.minutes)) {
      const locationSafety = getLocationSafety(targetId);
      throw new Error(locationSafety?.supportsHiding
        ? "The designated indoor hiding place is not open right now."
        : "There is no designated place to hide at this location.");
    }
    const locationSafety = getLocationSafety(targetId);
    const advanced = advanceSurvivalTime(state, HIDE_MINUTES, "hiding");
    const death = deathDuringActivity(advanced, "hiding");
    if (death) return death;
    return {
      state: {
        ...advanced.state,
        safety: {
          ...advanced.state.safety,
          isHiding: true,
          hidingLocationId: targetId,
        },
      },
      message: `You hide ${locationSafety.hidingPlace}. Your local danger level is reduced while you stay concealed.`,
    };
  }

  if (actionType === "STOP_HIDING") {
    if (targetId !== state.character.locationId) {
      throw new Error("STOP_HIDING must target your current location.");
    }
    if (!state.safety.isHiding || state.safety.hidingLocationId !== targetId) {
      throw new Error("You are not hiding at this location.");
    }
    const advanced = advanceSurvivalTime(state, STOP_HIDING_MINUTES, "hiding");
    const death = deathDuringActivity(advanced, "leaving your hiding place");
    if (death) return death;
    return {
      state: {
        ...advanced.state,
        safety: {
          ...advanced.state.safety,
          isHiding: false,
          hidingLocationId: null,
        },
      },
      message: "You leave your hiding place and return to the area.",
    };
  }

  if (actionType === "TRAVEL") {
    const destination = locations.find((location) => location.id === targetId);
    if (!destination) throw new Error("That destination does not exist.");
    if (!connections.some(([from, to]) =>
      (from === state.character.locationId && to === targetId) ||
      (to === state.character.locationId && from === targetId))) {
      throw new Error("That destination is not connected to your current location.");
    }
    const departureState = leaveCurrentSafetyState(state);
    const advanced = advanceSurvivalTime(departureState, ACTION_DURATIONS.travelMinutes, "travel");
    const death = deathDuringActivity(advanced, "traveling");
    if (death) return death;
    let next = advanced.state;
    next.character.locationId = targetId;
    next.activeConversation = null;
    next = discoverAtLocation(next);
    const newClueId = next.discoveries.clueIds.find((id) =>
      !state.discoveries.clueIds.includes(id));
    if (newClueId !== undefined) next = verifyGossipFromClue(next, newClueId);
    next = encounterOnArrival(next);
    const encounter = next.safety.activeEncounter;
    const message = encounter
      ? `You traveled to ${destination.name}. ${encounter.title}: ${NIGHT_ENCOUNTERS.find((entry) => entry.type === encounter.type).description} You can HIDE here or travel to a safer area. Remaining exposed for ${DANGER_ENCOUNTER_DURATION_MINUTES} minutes costs up to ${DANGER_EXPOSURE_ENERGY_COST} energy.`
      : `You traveled to ${destination.name}.`;
    return { state: next, message };
  }

  if (actionType === "BUY_ITEM" || actionType === "SELL_ITEM") {
    return resolveStoreAction(actionType, targetId, state);
  }

  if (actionType === "EAT_ITEM") return resolveEatAction(targetId, quantity, state);
  if (actionType === "FISH") return resolveFishingAction(targetId, state);
  if (actionType === "COOK") return resolveCookingAction(targetId, state);
  if (actionType === "ACCEPT_ERRAND" || actionType === "COMPLETE_ERRAND") {
    return resolveErrandAction(actionType, targetId, state);
  }
  if (actionType === "SLEEP") return resolveSleepAction(targetId, state);
  if (actionType === "MEDICAL_TREATMENT") return resolveMedicalTreatment(targetId, state);
  if (actionType === "LISTEN_GOSSIP") return resolveListenGossip(targetId, state);
  if (actionType === "ASK_ABOUT" || actionType === "VERIFY_RUMOR") {
    return resolveAskAbout(targetId, state);
  }
  if (actionType === "INVESTIGATE_GOSSIP") return resolveInvestigateGossip(targetId, state);
  if ([
    "START_CHARACTER_STORY",
    "COMPLETE_CHARACTER_STORY_OBJECTIVE",
    "INVESTIGATE_CHARACTER_STORY_EVIDENCE",
    "EXAMINE_CHARACTER_STORY_EVIDENCE",
    "MAKE_CHARACTER_STORY_DECISION",
    "COMPLETE_CHARACTER_STORY",
    "ABANDON_CHARACTER_STORY",
  ].includes(actionType)) {
    return resolveCharacterStoryAction(actionType, targetId, state);
  }
  if ([
    "START_MYSTERY",
    "EXAMINE_EVIDENCE",
    "CONNECT_EVIDENCE",
    "MAKE_DECISION",
    "COMPLETE_OBJECTIVE",
    "REVEAL_STORY",
    "REPAIR_TRUST",
    "CHOOSE_ENDING",
    "VIEW_EPILOGUE",
  ].includes(actionType)) {
    return resolveMysteryAction(actionType, targetId, state);
  }

  if (["ACCEPT_JOB", "WORK", "LEAVE_JOB"].includes(actionType)) {
    return resolveEmploymentAction(actionType, targetId, state);
  }

  if (["JOIN_EVENT", "PARTICIPATE_ACTIVITY", "LEAVE_EVENT"].includes(actionType)) {
    return resolveCommunityEventAction(actionType, targetId, state);
  }

  if (actionType === "TALK") {
    const resident = getResident(targetId);
    if (!resident) throw new Error("That resident does not exist.");
    const presence = getResidentWorldStatus(resident.id, state.minutes, state);
    if (presence.locationId !== state.character.locationId) {
      const currentLocation = locations.find((location) => location.id === presence.locationId);
      throw new Error(`${resident.name} is at ${currentLocation?.name ?? "another location"} right now.`);
    }
    if (!presence.isAvailable) {
      throw new Error(`${resident.name} is not available right now.`);
    }
    const social = recordSocialAction(state, "TALK", resident.id, {
      scoreChange: 1,
      trustChange: 1,
      dailyGainLimit: true,
      outcome: "conversation",
    });
    const advanced = advanceSurvivalTime(social.state, ACTION_DURATIONS.talkMinutes, "talk");
    const death = deathDuringActivity(advanced, "talking");
    if (death) return death;
    let next = advanced.state;
    next.activeConversation = resident.id;
    next.discoveries = {
      ...next.discoveries,
      residentIds: [...new Set([...next.discoveries.residentIds, resident.id])],
    };
    const consequence = activateMysteryConsequence(next, resident.id);
    next = consequence.state;
    const endingDialogue = getMysteryEndingDialogue(next, resident.id);
    const characterStoryDialogue = getCharacterStoryDialogue(next, resident.id);
    const openingDialogue = getLifeIntroductionDialogue(next, resident.id);
    const message = consequence.activated && consequence.consequenceId === "NIKO_GUARDED"
      ? 'Niko says: "I know you corrected the public account, but people are asking for the household list. I will not say more until you understand why we kept those names out."'
      : consequence.activated && consequence.consequenceId === "NIKO_FOLLOW_UP"
        ? 'Niko says: "I filed a nameless correction in the public register after you kept the households private. I owe you the part I left out."'
        : endingDialogue ?? characterStoryDialogue ?? openingDialogue ?? `${resident.name}: "${resident.basic_dialogue}"`;
    if (!consequence.activated && !endingDialogue && !characterStoryDialogue && openingDialogue) {
      next.life = { ...next.life, openingConversationHeard: true };
    }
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
    const maria = getResidentWorldStatus(1, state.minutes, state);
    if (state.character.locationId !== maria.locationId || state.activeConversation !== 1) {
      throw new Error("Talk to Aling Maria at her current location before accepting her request.");
    }
    const advanced = advanceSurvivalTime(state, ACTION_DURATIONS.questMinutes, "quest");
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
    const presence = getResidentWorldStatus(option.resident_id, state.minutes, state);
    if (presence.locationId !== state.character.locationId || !presence.isAvailable) {
      throw new Error("That resident is no longer available here. Talk to them again when they return.");
    }
    const relationship = getRelationship(state, option.resident_id);
    if (
      Number.isInteger(option.minimumRelationship) &&
      relationship.score < option.minimumRelationship
    ) {
      throw new Error("Build a closer relationship before asking about that personal topic.");
    }
    if (
      option.availablePeriods &&
      !option.availablePeriods.includes(getWorldPeriod(state.minutes))
    ) {
      throw new Error("That conversation topic is only available at certain times of day.");
    }
    if (option.requiresMysteryActive && state.mystery.status !== "ACTIVE") {
      throw new Error("Start the investigation before asking about that subject.");
    }
    if (
      option.requiresMysteryQuietLead &&
      !state.gossipDiscoveries.some((entry) => entry.gossipId === 6) &&
      (getRelationship(state, option.resident_id)?.trust ?? 0) < 1
    ) {
      throw new Error("Build trust with Selya or hear Niko's account before asking about the correction.");
    }
    if (option.requiresMysteryOutcome && state.mystery.outcome !== option.requiresMysteryOutcome) {
      throw new Error("That conversation follows a different investigation choice.");
    }
    if (
      Number.isInteger(option.requiresMysteryGossipId) &&
      !state.gossipDiscoveries.some((entry) => entry.gossipId === option.requiresMysteryGossipId)
    ) {
      throw new Error("Hear the related account before asking about this subject.");
    }
    if (
      Number.isInteger(option.requiresMysteryRevelationId) &&
      !state.mystery.revelations.some((entry) =>
        entry.revelationId === option.requiresMysteryRevelationId)
    ) {
      throw new Error("Make the related discovery before asking about this subject.");
    }
    if (
      option.requiresMysteryFollowup &&
      !canRevealMysteryRevelation(getMysteryRevelation(303), state)
    ) {
      throw new Error("Niko is not ready to discuss the follow-up yet.");
    }
    if (option.option_key === "MARIA_ERRAND" || option.option_key === "ISKO_ERRAND") {
      const errandId = option.option_key === "MARIA_ERRAND" ? 1 : 2;
      const record = getErrandRecord(state, errandId);
      if (!record || record.status !== "HIDDEN") {
        throw new Error("That resident has no new delivery to offer right now.");
      }
      const message = storyText.dialogueResponses[option.option_key];
      const advanced = advanceSurvivalTime(state, ACTION_DURATIONS.dialogueMinutes, "dialogue");
      const death = deathDuringActivity(advanced, "talking");
      if (death) return death;
      const available = appendErrandEvent({
        ...record,
        status: "AVAILABLE",
        discoveredDay: state.day,
        discoveredMinutes: state.minutes,
      }, "DISCOVERED", errandId, state.day, state.minutes);
      const next = {
        ...advanced.state,
        errands: state.errands.map((entry) =>
          entry.errandId === errandId ? available : entry),
      };
      return {
        state: completeDialogue(next, option.resident_id, message, state.day, state.minutes),
        message,
      };
    }
    if (option.option_key === "MARIA_PACKAGE") {
      if (state.quest.status !== "active") throw new Error("Accept Aling Maria's request before asking about the package.");
      if (state.quest.stage !== 0) throw new Error("You already asked Aling Maria about the package.");
      const advanced = advanceSurvivalTime(state, ACTION_DURATIONS.dialogueMinutes, "dialogue");
      const death = deathDuringActivity(advanced, "talking");
      if (death) return death;
      let next = advanced.state;
      next = objectiveUpdate(next, [0, 1], 1);
      next = completeDialogue(next, option.resident_id, storyText.mariaPackage, state.day, state.minutes);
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
      const advanced = advanceSurvivalTime(state, ACTION_DURATIONS.dialogueMinutes, "dialogue");
      const death = deathDuringActivity(advanced, "talking");
      if (death) return death;
      let next = advanced.state;
      next = objectiveUpdate(next, [0, 1, 2, 3], 3);
      next = completeDialogue(next, option.resident_id, storyText.junRoute, state.day, state.minutes);
      return {
        state: next,
        message: storyText.junRoute,
      };
    }
    const message = storyText.dialogueResponses[option.option_key];
    if (!message) throw new Error("That dialogue option has no response.");
    const withRevelation = option.requiresMysteryFollowup
      ? revealMysteryRevelation(state, 303)
      : state;
    const advanced = advanceSurvivalTime(withRevelation, ACTION_DURATIONS.dialogueMinutes, "dialogue");
    const death = deathDuringActivity(advanced, "talking");
    if (death) return death;
    let next = completeDialogue(advanced.state, option.resident_id, message, state.day, state.minutes);
    if (option.requiresMysteryFollowup) {
      next = recordSocialAction(next, "MYSTERY_REVELATION", null, {
        outcome: "REVELATION_303",
      }).state;
    }
    return { state: next, message };
  }

  if (actionType === "INVESTIGATE") {
    if (targetId >= 100) return resolveMysteryAction(actionType, targetId, state);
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
      const advanced = advanceSurvivalTime(state, ACTION_DURATIONS.investigationMinutes, "investigation");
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
      const advanced = advanceSurvivalTime(state, ACTION_DURATIONS.investigationMinutes, "investigation");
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

export function resolveAction(actionType, targetId, state, quantity = 1) {
  const result = resolveActionCore(actionType, targetId, state, quantity);
  const actionState = actionType !== "CHOOSE_BACKGROUND" && result.state.life.backgroundSelectionOpen
    ? {
      ...result.state,
      life: { ...result.state.life, backgroundSelectionOpen: false },
    }
    : result.state;
  const preparedResult = { ...result, state: actionState };
  let settled = settleDangerAfterAction(state, preparedResult, actionType);
  settled = {
    ...settled,
    state: settleCommunityEvents(state, settled.state),
  };
  settled = {
    ...settled,
    state: refreshCharacterStoryAvailability(settled.state),
  };
  const enteredNight = actionType !== "TRAVEL" &&
    getWorldPeriod(settled.state.minutes) === "night" &&
    (getWorldPeriod(state.minutes) !== "night" || settled.state.day > state.day);
  if (enteredNight) {
    const nextState = encounterOnArrival(settled.state);
    if (nextState !== settled.state) {
      const encounter = nextState.safety.activeEncounter;
      const details = NIGHT_ENCOUNTERS.find((entry) => entry.type === encounter.type);
      settled = {
        ...settled,
        state: nextState,
        message: `${settled.message} ${encounter.title}: ${details.description} You can HIDE here or travel to a safer area. Remaining exposed for ${DANGER_ENCOUNTER_DURATION_MINUTES} minutes costs up to ${DANGER_EXPOSURE_ENERGY_COST} energy.`,
      };
    }
  }
  return settled;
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
    db.run(`INSERT OR IGNORE INTO player_safety
      (player_id, is_hiding, hiding_location_id, active_encounter_id, active_location_id,
       active_encounter_type, active_encounter_title, active_started_day, active_started_minutes)
      VALUES (1, 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL)`);
    db.run(`UPDATE player_safety
      SET is_hiding = ?, hiding_location_id = ?, active_encounter_id = ?,
          active_location_id = ?, active_encounter_type = ?, active_encounter_title = ?,
          active_started_day = ?, active_started_minutes = ?
      WHERE player_id = 1`, [
      Number(state.safety.isHiding),
      state.safety.hidingLocationId,
      state.safety.activeEncounter?.id ?? null,
      state.safety.activeEncounter?.locationId ?? null,
      state.safety.activeEncounter?.type ?? null,
      state.safety.activeEncounter?.title ?? null,
      state.safety.activeEncounter?.startedDay ?? null,
      state.safety.activeEncounter?.startedMinutes ?? null,
    ]);
    if (db.getRowsModified() !== 1) throw new Error("Protected safety state is missing.");
    db.run("DELETE FROM danger_encounter_history WHERE player_id = 1");
    const addDangerEncounter = db.prepare(`INSERT INTO danger_encounter_history
      (player_id, encounter_id, location_id, encounter_type, title, started_day,
       started_minutes, ended_day, ended_minutes, outcome)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    try {
      state.safety.encounterHistory.forEach((entry) => addDangerEncounter.run([
        entry.id,
        entry.locationId,
        entry.type,
        entry.title,
        entry.startedDay,
        entry.startedMinutes,
        entry.endedDay,
        entry.endedMinutes,
        entry.outcome,
      ]));
    } finally {
      addDangerEncounter.free();
    }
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
    db.run("DELETE FROM gossip_questions WHERE player_id = 1");
    db.run("DELETE FROM social_history WHERE player_id = 1");
    db.run("DELETE FROM relationship_discoveries WHERE player_id = 1");
    db.run("DELETE FROM player_gossip WHERE player_id = 1");
    db.run("DELETE FROM player_relationships WHERE player_id = 1");
    const addRelationship = db.prepare(`INSERT INTO player_relationships
      (player_id, resident_id, relationship_score, trust, friendship_status,
       last_interaction_day, last_relationship_gain_day)
      VALUES (1, ?, ?, ?, ?, ?, ?)`);
    const addRelationshipDiscovery = db.prepare(`INSERT INTO relationship_discoveries
      (player_id, resident_id, gossip_id) VALUES (1, ?, ?)`);
    try {
      state.relationships.forEach((relationship) => {
        addRelationship.run([
          relationship.residentId,
          relationship.score,
          relationship.trust,
          relationship.friendshipStatus,
          relationship.lastInteractionDay,
          relationship.lastRelationshipGainDay,
        ]);
        relationship.discoveredInfoIds.forEach((gossipId) =>
          addRelationshipDiscovery.run([relationship.residentId, gossipId]));
      });
    } finally {
      addRelationship.free();
      addRelationshipDiscovery.free();
    }
    const addGossip = db.prepare(`INSERT INTO player_gossip
      (player_id, gossip_id, verification_status, heard_day, heard_minutes,
       last_updated_day, last_updated_minutes)
      VALUES (1, ?, ?, ?, ?, ?, ?)`);
    const addGossipQuestion = db.prepare(`INSERT INTO gossip_questions
      (player_id, gossip_id, resident_id, outcome, asked_day, asked_minutes)
      VALUES (1, ?, ?, ?, ?, ?)`);
    try {
      state.gossipDiscoveries.forEach((discovery) => {
        addGossip.run([
          discovery.gossipId,
          discovery.status,
          discovery.heardDay,
          discovery.heardMinutes,
          discovery.lastUpdatedDay,
          discovery.lastUpdatedMinutes,
        ]);
        const gossip = getGossip(discovery.gossipId);
        discovery.questionedBy.forEach((residentId) => {
          const response = gossip.verificationSources.find((entry) =>
            entry.residentId === residentId);
          if (response) {
            addGossipQuestion.run([
              discovery.gossipId,
              residentId,
              response.outcome,
              discovery.lastUpdatedDay,
              discovery.lastUpdatedMinutes,
            ]);
          }
        });
      });
    } finally {
      addGossip.free();
      addGossipQuestion.free();
    }
    const addSocialHistory = db.prepare(`INSERT INTO social_history
      (player_id, social_event_id, action_type, resident_id, gossip_id, day, minutes,
       relationship_change, trust_change, outcome)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    try {
      state.socialHistory.forEach((entry) => addSocialHistory.run([
        entry.id,
        entry.actionType,
        entry.residentId,
        entry.gossipId,
        entry.day,
        entry.minutes,
        entry.relationshipChange,
        entry.trustChange,
        entry.outcome,
      ]));
    } finally {
      addSocialHistory.free();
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
    db.run("DELETE FROM fishing_history");
    const addFishingRecord = db.prepare(`INSERT INTO fishing_history
      (fishing_id, location_id, start_day, start_minutes, end_day, end_minutes,
       weather_id, outcome) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    try {
      state.fishingHistory.forEach((entry) => addFishingRecord.run([
        entry.id,
        entry.locationId,
        entry.startDay,
        entry.startMinutes,
        entry.endDay,
        entry.endMinutes,
        entry.weatherId,
        entry.outcome,
      ]));
    } finally {
      addFishingRecord.free();
    }
    db.run("DELETE FROM cooking_history");
    const addCookingRecord = db.prepare(`INSERT INTO cooking_history
      (cooking_id, recipe_id, location_id, day, minutes, output_name)
      VALUES (?, ?, ?, ?, ?, ?)`);
    try {
      state.cookingHistory.forEach((entry) => addCookingRecord.run([
        entry.id,
        entry.recipeId,
        entry.locationId,
        entry.day,
        entry.minutes,
        entry.outputName,
      ]));
    } finally {
      addCookingRecord.free();
    }
    db.run("DELETE FROM errand_history");
    const addErrandRecord = db.prepare(`INSERT INTO errand_history
      (errand_id, event_id, event, target_id, day, minutes) VALUES (?, ?, ?, ?, ?, ?)`);
    try {
      state.errands.forEach((record) => record.history.forEach((entry) =>
        addErrandRecord.run([
          record.errandId,
          entry.id,
          entry.event,
          entry.targetId,
          entry.day,
          entry.minutes,
        ])));
    } finally {
      addErrandRecord.free();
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
      ["barangay_mystery_started", state.mystery.status !== "AVAILABLE"],
      ["barangay_mystery_completed", state.mystery.status === "COMPLETED"],
      ["barangay_mystery_public_disclosure", state.mystery.outcome === "PUBLIC_DISCLOSURE"],
      ["barangay_mystery_private_repair", state.mystery.outcome === "PRIVATE_REPAIR"],
      ["barangay_mystery_ending_reached", ["REACHED", "VIEWED"].includes(state.mystery.ending.status)],
      ["barangay_mystery_truth_revealed", state.mystery.ending.endingId === 401],
      ["barangay_mystery_quiet_resolution", state.mystery.ending.endingId === 402],
      ["barangay_mystery_wrong_conclusion", state.mystery.ending.endingId === 403],
      ["barangay_mystery_unfinished", state.mystery.ending.endingId === 404],
      ["barangay_mystery_epilogue_viewed", state.mystery.ending.status === "VIEWED"],
      ...CHARACTER_STORY_ARCS.map((arc) => [
        `character_story_${arc.id}_completed`,
        state.characterStories.arcs.find((record) => record.arcId === arc.id)?.status === "COMPLETED",
      ]),
    ];
    const addFlag = db.prepare("INSERT INTO story_flags VALUES (1, ?, ?)");
    try {
      flags.forEach(([name, value]) => addFlag.run([name, Number(value)]));
    } finally {
      addFlag.free();
    }
    db.run("DELETE FROM player_character_story_history WHERE player_id = 1");
    db.run("DELETE FROM player_character_story_evidence WHERE player_id = 1");
    db.run("DELETE FROM player_character_story_objectives WHERE player_id = 1");
    db.run("DELETE FROM player_character_story_arcs WHERE player_id = 1");
    const addCharacterArc = db.prepare(`INSERT INTO player_character_story_arcs
      (player_id, arc_id, status, discovered_day, discovered_minutes, started_day,
       started_minutes, finished_day, finished_minutes, decision_id, outcome, completion_applied)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const addCharacterObjective = db.prepare(`INSERT INTO player_character_story_objectives
      (player_id, arc_id, objective_id, is_complete) VALUES (1, ?, ?, ?)`);
    const addCharacterEvidence = db.prepare(`INSERT INTO player_character_story_evidence
      (player_id, arc_id, evidence_id, status, discovered_day, discovered_minutes,
       examined_day, examined_minutes) VALUES (1, ?, ?, ?, ?, ?, ?, ?)`);
    const addCharacterHistory = db.prepare(`INSERT INTO player_character_story_history
      (player_id, arc_id, event_id, event, target_id, day, minutes)
      VALUES (1, ?, ?, ?, ?, ?, ?)`);
    try {
      state.characterStories.arcs.forEach((record) => {
        addCharacterArc.run([
          record.arcId,
          record.status,
          record.discoveredDay,
          record.discoveredMinutes,
          record.startedDay,
          record.startedMinutes,
          record.finishedDay,
          record.finishedMinutes,
          record.decisionId,
          record.outcome,
          Number(record.completionApplied),
        ]);
        if (["ACTIVE", "COMPLETED", "FAILED", "ABANDONED"].includes(record.status)) {
          const arc = CHARACTER_STORY_ARCS.find((entry) => entry.id === record.arcId);
          arc.objectives.forEach((objective) => addCharacterObjective.run([
            record.arcId,
            objective.id,
            Number(record.completedObjectiveIds.includes(objective.id)),
          ]));
        }
        record.evidence.forEach((evidence) => addCharacterEvidence.run([
          record.arcId,
          evidence.evidenceId,
          evidence.status,
          evidence.discoveredDay,
          evidence.discoveredMinutes,
          evidence.examinedDay,
          evidence.examinedMinutes,
        ]));
        record.history.forEach((entry) => addCharacterHistory.run([
          record.arcId,
          entry.id,
          entry.event,
          entry.targetId,
          entry.day,
          entry.minutes,
        ]));
      });
    } finally {
      addCharacterArc.free();
      addCharacterObjective.free();
      addCharacterEvidence.free();
      addCharacterHistory.free();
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
  } catch {
    try {
      db.run("ROLLBACK");
    } catch {
      throw new Error("The action failed and the local database could not confirm rollback. Reload the page to restore saved progress.");
    }
    throw new Error("The action could not be saved; no changes were saved. Please try again.");
  }
}

export function applyAction(db, actionType, targetId, state, queryDb, quantity = 1) {
  const resolved = resolveAction(actionType, targetId, state, quantity);
  const result = {
    ...resolved,
    state: normalizeActiveConversation(resolved.state),
  };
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
