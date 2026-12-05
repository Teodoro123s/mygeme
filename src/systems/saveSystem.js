import { locations, residents } from "../database/worldData.js";
import { createInitialStoreInventory, shopProducts } from "../database/shopData.js";
import {
  jobRequirements,
  jobs,
  MAX_WORK_SESSIONS_PER_DAY,
  WORK_ENERGY_COST,
  WORK_SESSION_MINUTES,
} from "../database/jobData.js";
import { quest } from "../database/storyData.js";
import { foodItems, MAX_EAT_QUANTITY } from "../database/foodData.js";
import { ILLNESS_TYPES, medicalTreatments } from "../database/medicalData.js";
import { getSleepLocation, SURVIVAL_RULES } from "../database/survivalSystem.js";
import { getWeatherAt } from "../database/weatherSystem.js";
import { GOSSIP_CATALOG } from "../database/socialData.js";
import { createInitialRelationships, getFriendshipStatus } from "../database/socialSystem.js";
import { ACTIVE_SAVE_ID, openSaveDatabase } from "./saveDatabase.js";
export const SAVE_FORMAT_VERSION = 8;

export async function loadGame() {
  const db = await openSaveDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction("saves", "readonly").objectStore("saves").get(ACTIVE_SAVE_ID);
    request.onsuccess = async () => {
      const record = request.result;
      db.close();
      if (!record) {
        resolve(null);
        return;
      }
      try {
        const needsUpgrade = record.version === undefined ||
          [1, 2, 3, 4, 5, 6, 7].includes(record.version);
        if (record.version !== undefined && !needsUpgrade && record.version !== SAVE_FORMAT_VERSION) {
          throw new Error("This save uses an unsupported version. It was kept and not overwritten.");
        }
        const state = needsUpgrade ? migrateLegacyState(record.state) : record.state;
        if (!validateSave(state)) {
          throw new Error("A damaged save was found; it was kept and not overwritten.");
        }
        if (needsUpgrade) await saveGame(state);
        resolve(state);
      } catch (error) {
        reject(error);
      }
    };
    request.onerror = () => {
      db.close();
      reject(new Error("Could not load the saved game."));
    };
  });
}

export async function saveGame(state) {
  if (!validateSave(state)) {
    throw new Error("The current game state failed validation; the existing save was not replaced.");
  }
  const db = await openSaveDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("saves", "readwrite");
    transaction.objectStore("saves").put({
      id: ACTIVE_SAVE_ID,
      version: SAVE_FORMAT_VERSION,
      state,
      updatedAt: new Date().toISOString(),
    });
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(new Error("Could not save your game."));
    };
    transaction.onabort = () => {
      db.close();
      reject(new Error("Saving your game was interrupted."));
    };
  });
}

export function validateSave(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { character, day, minutes, quest, weather } = value;
  const validCharacter = Boolean(
    character &&
    typeof character.name === "string" && character.name.trim().length > 0 &&
    Number.isInteger(character.health) && character.health >= 0 && character.health <= 100 &&
    Number.isInteger(character.hunger) && character.hunger >= 0 && character.hunger <= 100 &&
    Number.isInteger(character.energy) && character.energy >= 0 && character.energy <= 100 &&
    Number.isSafeInteger(character.money) && character.money >= 0 &&
    Number.isInteger(character.locationId) && character.locationId >= 1 && character.locationId <= locations.length,
  );
  const validQuestShape = Boolean(
    quest &&
    quest.id === 1 &&
    quest.title === "The Missing Package" &&
    typeof quest.description === "string" &&
    ["available", "active", "completed"].includes(quest.status) &&
    Number.isInteger(quest.stage) && quest.stage >= 0 && quest.stage <= 5 &&
    Array.isArray(quest.objectives) &&
    quest.objectives.length === 5 &&
    quest.objectives.every((objective) =>
      typeof objective.description === "string" && typeof objective.complete === "boolean"),
  );
  const expectedCompletedObjectives = quest?.status === "available"
    ? 0
    : quest?.status === "completed"
      ? 5
      : quest?.stage === 0
        ? 1
        : quest?.stage === 1
          ? 2
          : quest?.stage === 2
            ? 3
            : quest?.stage === 3
              ? 4
              : -1;
  const validQuestProgress = Boolean(
    validQuestShape &&
    ((quest.status === "available" && quest.stage === 0) ||
      (quest.status === "active" && [0, 1, 2, 3].includes(quest.stage)) ||
      (quest.status === "completed" && quest.stage === 5)) &&
    quest.objectives.every((objective, index) =>
      objective.complete === (index < expectedCompletedObjectives)),
  );
  const discoveries = value.discoveries;
  const validClock = Number.isInteger(day) && day >= 1 &&
    Number.isInteger(minutes) && minutes >= 0 && minutes < 1440;
  const validWeather = validClock && weather === getWeatherAt(day, minutes).id;
  const validDiscoveries = Boolean(
    discoveries &&
    Array.isArray(discoveries.residentIds) &&
    discoveries.residentIds.every((id) => residents.some((resident) => resident.id === id)) &&
    new Set(discoveries.residentIds).size === discoveries.residentIds.length &&
    Array.isArray(discoveries.clueIds) &&
    discoveries.clueIds.every((id) => Number.isInteger(id) && id >= 1 && id <= 2) &&
    new Set(discoveries.clueIds).size === discoveries.clueIds.length &&
    (quest.status !== "completed" ||
      (discoveries.clueIds.includes(1) && discoveries.clueIds.includes(2))),
  );
  const validConversationHistory = Array.isArray(value.conversationHistory) &&
    value.conversationHistory.length <= 200 &&
    value.conversationHistory.every((entry) =>
      entry &&
      residents.some((resident) => resident.id === entry.residentId) &&
      ["TALK", "DIALOGUE", "STORE"].includes(entry.type) &&
      typeof entry.message === "string" && entry.message.length <= 2000 &&
      Number.isInteger(entry.day) && entry.day >= 1 &&
      Number.isInteger(entry.minutes) && entry.minutes >= 0 && entry.minutes < 1440);
  const validSocialState = validateSocialState(value, day, minutes);
  const earnedWages = validateEmployment(value, day, minutes);
  const validSurvival = validateSurvival(value);
  const validIllness = validateIllness(value.illness, day, minutes);
  const validSurvivalHistory = validateSurvivalHistory(value, day, minutes);
  const validTreatmentHistory = validateTreatmentHistory(value, day, minutes);
  const validEconomy = earnedWages !== null &&
    validateEconomy(value, day, quest?.status === "completed", earnedWages);
  return Boolean(
    validCharacter &&
    validClock &&
    validWeather &&
    validQuestProgress &&
    validDiscoveries &&
    validConversationHistory &&
    validSocialState &&
    validSurvival &&
    validIllness &&
    validSurvivalHistory &&
    validTreatmentHistory &&
    validEconomy &&
    (value.activeConversation === null ||
      residents.some((resident) => resident.id === value.activeConversation)),
  );
}

function validateSocialState(state, day, minutes) {
  const { relationships, gossipDiscoveries, socialHistory, discoveries } = state;
  if (
    !discoveries ||
    !Array.isArray(discoveries.clueIds) ||
    !Array.isArray(relationships) ||
    relationships.length !== residents.length ||
    !Array.isArray(gossipDiscoveries) ||
    gossipDiscoveries.length > GOSSIP_CATALOG.length ||
    !Array.isArray(socialHistory) ||
    socialHistory.length > 200
  ) return false;

  const knownResidents = new Set(residents.map((resident) => resident.id));
  const knownGossip = new Map(GOSSIP_CATALOG.map((gossip) => [gossip.id, gossip]));
  const relationshipByResident = new Map();
  for (const relationship of relationships) {
    if (
      !relationship ||
      !knownResidents.has(relationship.residentId) ||
      relationshipByResident.has(relationship.residentId) ||
      !Number.isInteger(relationship.score) ||
      relationship.score < 0 || relationship.score > 100 ||
      !Number.isInteger(relationship.trust) ||
      relationship.trust < 0 || relationship.trust > 100 ||
      relationship.friendshipStatus !== getFriendshipStatus(relationship.score) ||
      !Array.isArray(relationship.discoveredInfoIds) ||
      new Set(relationship.discoveredInfoIds).size !== relationship.discoveredInfoIds.length
    ) return false;
    const validInteractionDay = relationship.lastInteractionDay === null ||
      (Number.isInteger(relationship.lastInteractionDay) &&
        relationship.lastInteractionDay >= 1 && relationship.lastInteractionDay <= day);
    const validGainDay = relationship.lastRelationshipGainDay === null ||
      (Number.isInteger(relationship.lastRelationshipGainDay) &&
        relationship.lastRelationshipGainDay >= 1 &&
        relationship.lastRelationshipGainDay <= day &&
        validInteractionDay &&
        relationship.lastRelationshipGainDay <= relationship.lastInteractionDay);
    if (!validInteractionDay || !validGainDay) return false;
    relationshipByResident.set(relationship.residentId, relationship);
  }
  if (relationshipByResident.size !== knownResidents.size) return false;

  const gossipById = new Map();
  const now = day * 1440 + minutes;
  const historyTruncated = socialHistory.length === 200 && socialHistory[0]?.id > 1;
  for (const discovery of gossipDiscoveries) {
    const gossip = knownGossip.get(discovery?.gossipId);
    if (
      !discovery ||
      !gossip ||
      gossipById.has(discovery.gossipId) ||
      discovery.sourceResidentId !== gossip.sourceResidentId ||
      !["heard", "questioned", "verified", "disproven"].includes(discovery.status) ||
      !Array.isArray(discovery.questionedBy) ||
      new Set(discovery.questionedBy).size !== discovery.questionedBy.length ||
      discovery.questionedBy.some((residentId) =>
        !gossip.verificationSources.some((source) => source.residentId === residentId)) ||
      !Number.isInteger(discovery.heardDay) || discovery.heardDay < 1 ||
      !Number.isInteger(discovery.heardMinutes) || discovery.heardMinutes < 0 ||
      discovery.heardMinutes >= 1440 ||
      !Number.isInteger(discovery.lastUpdatedDay) || discovery.lastUpdatedDay < 1 ||
      !Number.isInteger(discovery.lastUpdatedMinutes) || discovery.lastUpdatedMinutes < 0 ||
      discovery.lastUpdatedMinutes >= 1440
    ) return false;
    const heardAt = discovery.heardDay * 1440 + discovery.heardMinutes;
    const updatedAt = discovery.lastUpdatedDay * 1440 + discovery.lastUpdatedMinutes;
    if (heardAt > updatedAt || updatedAt > now) return false;
    const askedResponses = gossip.verificationSources.filter((source) =>
      discovery.questionedBy.includes(source.residentId));
    if (
      (discovery.status === "heard" && askedResponses.length > 0) ||
      (discovery.status === "questioned" &&
        !askedResponses.some((source) => source.outcome === "questioned"))
    ) return false;
    if (discovery.status === "verified") {
      const sourceVerified = askedResponses.some((source) => source.outcome === "verified");
      const clueVerified = Number.isInteger(gossip.relatedClueId) &&
        discoveries.clueIds.includes(gossip.relatedClueId);
      const investigated = socialHistory.some((entry) =>
        entry.gossipId === gossip.id &&
        entry.actionType === "INVESTIGATE_GOSSIP" &&
        entry.outcome === "verified");
      if (!sourceVerified && !clueVerified && !investigated && !historyTruncated) return false;
    }
    if (discovery.status === "disproven") {
      const sourceDisproved = askedResponses.some((source) => source.outcome === "disproven");
      const investigated = socialHistory.some((entry) =>
        entry.gossipId === gossip.id &&
        entry.actionType === "INVESTIGATE_GOSSIP" &&
        entry.outcome === "disproven");
      if (!sourceDisproved && !investigated && !historyTruncated) return false;
    }
    gossipById.set(discovery.gossipId, discovery);
  }

  for (const relationship of relationships) {
    if (relationship.discoveredInfoIds.some((gossipId) => {
      const gossip = knownGossip.get(gossipId);
      return !gossip ||
        !gossip.personalInformation ||
        gossip.sourceResidentId !== relationship.residentId ||
        !gossipById.has(gossipId);
    })) return false;
  }

  let previousId = 0;
  let previousTime = 0;
  for (const entry of socialHistory) {
    const gossip = entry?.gossipId === null ? null : knownGossip.get(entry?.gossipId);
    const eventTime = entry?.day * 1440 + entry?.minutes;
    const validAction = {
      TALK: entry?.residentId !== null && entry?.gossipId === null,
      DIALOGUE: entry?.residentId !== null && entry?.gossipId === null,
      LISTEN_GOSSIP: entry?.residentId !== null && gossip?.sourceResidentId === entry?.residentId,
      ASK_ABOUT: entry?.residentId !== null && gossip !== undefined,
      INVESTIGATE_GOSSIP: entry?.residentId === null && gossip !== undefined,
    }[entry?.actionType] === true;
    const allowedOutcomes = {
      TALK: ["conversation"],
      DIALOGUE: ["dialogue"],
      LISTEN_GOSSIP: ["heard", "verified"],
      ASK_ABOUT: ["questioned", "verified", "disproven"],
      INVESTIGATE_GOSSIP: ["verified", "disproven"],
    }[entry?.actionType] ?? [];
    if (
      !entry ||
      !Number.isSafeInteger(entry.id) || entry.id <= previousId ||
      !validAction ||
      (entry.residentId !== null && !knownResidents.has(entry.residentId)) ||
      (entry.gossipId !== null && !gossip) ||
      !Number.isInteger(entry.day) || entry.day < 1 ||
      !Number.isInteger(entry.minutes) || entry.minutes < 0 || entry.minutes >= 1440 ||
      eventTime > now || eventTime < previousTime ||
      !Number.isInteger(entry.relationshipChange) ||
      entry.relationshipChange < -100 || entry.relationshipChange > 100 ||
      !Number.isInteger(entry.trustChange) ||
      entry.trustChange < -100 || entry.trustChange > 100 ||
      !allowedOutcomes.includes(entry.outcome)
    ) return false;
    previousId = entry.id;
    previousTime = eventTime;
  }

  return true;
}

function validateSurvival(state) {
  const survival = state.survival;
  if (
    !state.character ||
    !survival ||
    !Number.isInteger(survival.hungerRemainderMinutes) ||
    survival.hungerRemainderMinutes < 0 ||
    survival.hungerRemainderMinutes >= 60 ||
    !Number.isInteger(survival.severeHungerMinutes) ||
    survival.severeHungerMinutes < 0 ||
    survival.severeHungerMinutes >= SURVIVAL_RULES.hungerDamageIntervalMinutes ||
    !Number.isInteger(survival.severeExhaustionMinutes) ||
    survival.severeExhaustionMinutes < 0 ||
    survival.severeExhaustionMinutes >= SURVIVAL_RULES.exhaustionDamageIntervalMinutes ||
    !Number.isInteger(survival.illnessRiskMinutes) ||
    survival.illnessRiskMinutes < 0 ||
    survival.illnessRiskMinutes >= SURVIVAL_RULES.illnessTriggerMinutes ||
    ![null, "severe hunger", "severe exhaustion"].includes(survival.deathCause)
  ) return false;
  if (survival.severeHungerMinutes > 0 &&
      state.character.hunger < SURVIVAL_RULES.severeHungerThreshold) return false;
  if (survival.severeExhaustionMinutes > 0 &&
      state.character.energy > SURVIVAL_RULES.severeExhaustionThreshold) return false;
  return state.character.health === 0
    ? survival.deathCause !== null
    : survival.deathCause === null;
}

function validateIllness(illness, day, minutes) {
  if (illness === null) return true;
  const definition = Object.values(ILLNESS_TYPES).find((entry) => entry.type === illness?.type);
  if (
    !definition ||
    illness.severity !== definition.severity ||
    !Number.isInteger(illness.startedDay) || illness.startedDay < 1 ||
    !Number.isInteger(illness.startedMinutes) || illness.startedMinutes < 0 || illness.startedMinutes >= 1440 ||
    illness.durationMinutes !== SURVIVAL_RULES.illnessDurationMinutes ||
    !Number.isInteger(illness.remainingMinutes) ||
    illness.remainingMinutes < 1 || illness.remainingMinutes > illness.durationMinutes
  ) return false;
  return illness.startedDay * 1440 + illness.startedMinutes <= day * 1440 + minutes;
}

function validateSurvivalHistory(state, day, minutes) {
  if (!Array.isArray(state.foodConsumptions) || !Array.isArray(state.sleepSessions)) return false;
  const now = day * 1440 + minutes;
  const knownFoods = new Map(foodItems.map((item) => [item.productId, item]));
  let previousConsumptionTime = 0;
  for (const [index, consumption] of state.foodConsumptions.entries()) {
    const food = knownFoods.get(consumption?.productId);
    if (
      !consumption ||
      consumption.id !== index + 1 ||
      !food ||
      !Number.isInteger(consumption.quantity) ||
      consumption.quantity < 1 || consumption.quantity > MAX_EAT_QUANTITY ||
      !Number.isInteger(consumption.day) || consumption.day < 1 ||
      !Number.isInteger(consumption.minutes) || consumption.minutes < 0 || consumption.minutes >= 1440 ||
      !Number.isInteger(consumption.hungerBefore) || consumption.hungerBefore < 0 || consumption.hungerBefore > 100 ||
      !Number.isInteger(consumption.hungerAfter) || consumption.hungerAfter < 0 || consumption.hungerAfter > 100 ||
      !Number.isInteger(consumption.hungerRestored) ||
      consumption.hungerRestored !== consumption.hungerBefore - consumption.hungerAfter ||
      consumption.hungerRestored > food.hungerRestore * consumption.quantity
    ) return false;
    const time = consumption.day * 1440 + consumption.minutes;
    if (time > now || time < previousConsumptionTime) return false;
    previousConsumptionTime = time;
  }

  let previousSleepEnd = 0;
  for (const [index, session] of state.sleepSessions.entries()) {
    if (
      !session ||
      session.id !== index + 1 ||
      !getSleepLocation(session.locationId) ||
      session.costPesos !== getSleepLocation(session.locationId).costPesos ||
      !Number.isInteger(session.startDay) || session.startDay < 1 ||
      !Number.isInteger(session.startMinutes) || session.startMinutes < 0 || session.startMinutes >= 1440 ||
      !Number.isInteger(session.endDay) || session.endDay < session.startDay ||
      !Number.isInteger(session.endMinutes) || session.endMinutes < 0 || session.endMinutes >= 1440 ||
      session.durationMinutes !== SURVIVAL_RULES.sleepDurationMinutes ||
      !Number.isInteger(session.healthBefore) || session.healthBefore < 1 || session.healthBefore > 100 ||
      !Number.isInteger(session.healthAfter) || session.healthAfter < 1 || session.healthAfter > 100 ||
      !Number.isInteger(session.hungerBefore) || session.hungerBefore < 0 || session.hungerBefore > 100 ||
      !Number.isInteger(session.hungerAfter) || session.hungerAfter < 0 || session.hungerAfter > 100 ||
      !Number.isInteger(session.energyBefore) || session.energyBefore < 0 || session.energyBefore >= 100 ||
      ![null, ...Object.values(ILLNESS_TYPES).map((entry) => entry.type)].includes(session.illnessTypeBefore) ||
      ![null, ...Object.values(ILLNESS_TYPES).map((entry) => entry.type)].includes(session.illnessTypeAfter) ||
      session.energyAfter !== Math.max(
        session.energyBefore,
        Math.min(
          session.illnessTypeAfter ? SURVIVAL_RULES.illnessSleepEnergyCap : 100,
          session.energyBefore + SURVIVAL_RULES.sleepEnergyRestore,
        ),
      ) ||
      session.hungerAfter !== Math.min(100, session.hungerBefore + SURVIVAL_RULES.hungerPointsPerHour * 8) ||
      session.healthAfter !== Math.min(
        100,
        session.healthBefore + (session.hungerAfter < SURVIVAL_RULES.sleepHealthRecoveryMaximumHunger
          ? SURVIVAL_RULES.sleepHealthRestore
          : 0),
      )
    ) return false;
    const start = session.startDay * 1440 + session.startMinutes;
    const end = session.endDay * 1440 + session.endMinutes;
    if (end - start !== session.durationMinutes || end > now || start < previousSleepEnd) return false;
    previousSleepEnd = end;
  }
  return true;
}

function validateTreatmentHistory(state, day, minutes) {
  if (!Array.isArray(state.treatmentHistory)) return false;
  const knownIllnesses = new Set(Object.values(ILLNESS_TYPES).map((entry) => entry.type));
  const now = day * 1440 + minutes;
  let previousTreatmentTime = 0;
  for (const [index, entry] of state.treatmentHistory.entries()) {
    const treatment = medicalTreatments.find((item) => item.id === entry?.treatmentId);
    const hadNeed = entry?.healthBefore < 100 ||
      entry?.energyBefore < 100 ||
      entry?.illnessTypeBefore !== null;
    if (
      !entry ||
      !hadNeed ||
      entry.id !== index + 1 ||
      !treatment ||
      entry.locationId !== treatment.locationId ||
      entry.costPesos !== treatment.costPesos ||
      !Number.isInteger(entry.healthBefore) || entry.healthBefore < 1 || entry.healthBefore > 100 ||
      !Number.isInteger(entry.healthAfter) ||
      entry.healthAfter !== Math.min(100, entry.healthBefore + treatment.healthRestore) ||
      !Number.isInteger(entry.energyBefore) || entry.energyBefore < 0 || entry.energyBefore > 100 ||
      !Number.isInteger(entry.energyAfter) ||
      entry.energyAfter !== Math.min(100, entry.energyBefore + treatment.energyRestore) ||
      !(entry.illnessTypeBefore === null || knownIllnesses.has(entry.illnessTypeBefore)) ||
      !Number.isInteger(entry.day) || entry.day < 1 ||
      !Number.isInteger(entry.minutes) || entry.minutes < 0 || entry.minutes >= 1440
    ) return false;
    const time = entry.day * 1440 + entry.minutes;
    if (time > now || time < previousTreatmentTime) return false;
    previousTreatmentTime = time;
  }
  return true;
}

function validateEmployment(state, day, minutes) {
  if (
    !Array.isArray(state.employmentHistory) ||
    !Array.isArray(state.workSessions) ||
    (state.currentEmployment !== null &&
      (!state.currentEmployment || typeof state.currentEmployment !== "object"))
  ) return null;

  const now = day * 1440 + minutes;
  const contracts = new Map();
  let activeContractCount = 0;
  let previousContractEnd = 0;
  for (const [index, employment] of state.employmentHistory.entries()) {
    const job = jobs.find((entry) => entry.id === employment?.jobId);
    if (
      !employment ||
      employment.id !== index + 1 ||
      !job ||
      !Number.isInteger(employment.startDay) || employment.startDay < 1 ||
      !Number.isInteger(employment.startMinutes) || employment.startMinutes < 0 || employment.startMinutes >= 1440
    ) return null;

    const start = employment.startDay * 1440 + employment.startMinutes;
    if (start > now || start < previousContractEnd) return null;
    const hasEndDay = employment.endDay !== null;
    const hasEndMinutes = employment.endMinutes !== null;
    if (hasEndDay !== hasEndMinutes) return null;
    if (hasEndDay) {
      if (
        !Number.isInteger(employment.endDay) ||
        !Number.isInteger(employment.endMinutes) ||
        employment.endMinutes < 0 || employment.endMinutes >= 1440
      ) return null;
      const end = employment.endDay * 1440 + employment.endMinutes;
      if (end < start || end > now) return null;
      previousContractEnd = end;
    } else {
      activeContractCount += 1;
      if (index !== state.employmentHistory.length - 1) return null;
    }
    contracts.set(employment.id, employment);
  }

  if (state.currentEmployment === null) {
    if (activeContractCount !== 0) return null;
  } else {
    const active = contracts.get(state.currentEmployment.employmentId);
    if (
      activeContractCount !== 1 ||
      !active ||
      active.endDay !== null ||
      active.jobId !== state.currentEmployment.jobId
    ) return null;
  }

  const sessionsPerDay = new Map();
  const uniqueSessions = new Set();
  let totalWages = 0;
  let previousSessionEnd = 0;
  for (const [index, session] of state.workSessions.entries()) {
    const employment = contracts.get(session?.employmentId);
    const job = jobs.find((entry) => entry.id === session?.jobId);
    const requirements = jobRequirements.find((entry) => entry.jobId === session?.jobId);
    if (
      !session ||
      session.id !== index + 1 ||
      !employment ||
      !job ||
      !requirements ||
      employment.jobId !== job.id ||
      !Number.isInteger(session.day) || session.day < 1 ||
      !Number.isInteger(session.startMinutes) ||
      !Number.isInteger(session.endMinutes) ||
      session.endMinutes - session.startMinutes !== WORK_SESSION_MINUTES ||
      session.startMinutes < requirements.shiftStartMinute ||
      session.endMinutes > requirements.shiftEndMinute ||
      !Number.isInteger(session.energyBefore) ||
      session.energyBefore < requirements.minimumEnergy ||
      session.energyBefore > 100 ||
      session.wagePesos !== job.wagePesos
    ) return null;

    const start = session.day * 1440 + session.startMinutes;
    const end = session.day * 1440 + session.endMinutes;
    const employmentStart = employment.startDay * 1440 + employment.startMinutes;
    const employmentEnd = employment.endDay === null
      ? now
      : employment.endDay * 1440 + employment.endMinutes;
    if (
      start < employmentStart ||
      end > employmentEnd ||
      end > now ||
      start < previousSessionEnd
    ) return null;
    const sessionKey = `${session.day}:${session.startMinutes}`;
    if (uniqueSessions.has(sessionKey)) return null;
    uniqueSessions.add(sessionKey);
    const dailyCount = (sessionsPerDay.get(session.day) ?? 0) + 1;
    if (dailyCount > Math.min(requirements.maxSessionsPerDay, MAX_WORK_SESSIONS_PER_DAY)) return null;
    sessionsPerDay.set(session.day, dailyCount);
    previousSessionEnd = end;
    totalWages += session.wagePesos;
    if (!Number.isSafeInteger(totalWages)) return null;
  }
  return totalWages;
}

function validateEconomy(state, day, questCompleted, earnedWages) {
  if (
    !Array.isArray(state.storeTransactions) ||
    !Array.isArray(state.storeInventory) ||
    !Array.isArray(state.inventory) ||
    !Array.isArray(state.foodConsumptions) ||
    !Array.isArray(state.sleepSessions) ||
    !Array.isArray(state.treatmentHistory)
  ) {
    return false;
  }
  const expectedStock = new Map(shopProducts.map((product) => [product.id, product.initialStock]));
  const expectedInventory = new Map();
  let expectedMoney = 500 + (questCompleted ? quest.reward_money : 0) + earnedWages;

  for (const [index, transaction] of state.storeTransactions.entries()) {
    if (
      !transaction ||
      transaction.id !== index + 1 ||
      !["BUY_ITEM", "SELL_ITEM"].includes(transaction.actionType) ||
      !Number.isInteger(transaction.productId) ||
      transaction.locationId !== 2 ||
      transaction.quantity !== 1 ||
      !Number.isInteger(transaction.day) || transaction.day < 1 || transaction.day > day ||
      !Number.isInteger(transaction.minutes) || transaction.minutes < 0 || transaction.minutes >= 1440
    ) return false;

    const product = shopProducts.find((entry) => entry.id === transaction.productId);
    if (!product) return false;
    const buy = transaction.actionType === "BUY_ITEM";
    const expectedUnitPrice = buy ? product.pricePesos : product.sellPricePesos;
    if (
      transaction.unitPricePesos !== expectedUnitPrice ||
      transaction.totalPricePesos !== expectedUnitPrice * transaction.quantity
    ) return false;

    const stock = expectedStock.get(product.id);
    const quantity = expectedInventory.get(product.id) ?? 0;
    if (buy) {
      if (stock < transaction.quantity || expectedMoney < transaction.totalPricePesos) return false;
      expectedStock.set(product.id, stock - transaction.quantity);
      expectedInventory.set(product.id, quantity + transaction.quantity);
      expectedMoney -= transaction.totalPricePesos;
    } else {
      if (quantity < transaction.quantity) return false;
      expectedStock.set(product.id, stock + transaction.quantity);
      expectedInventory.set(product.id, quantity - transaction.quantity);
      expectedMoney += transaction.totalPricePesos;
    }
    if (!Number.isSafeInteger(expectedMoney)) return false;
  }

  for (const consumption of state.foodConsumptions) {
    const food = foodItems.find((item) => item.productId === consumption.productId);
    const quantity = expectedInventory.get(consumption.productId) ?? 0;
    if (!food || quantity < consumption.quantity) return false;
    expectedInventory.set(consumption.productId, quantity - consumption.quantity);
  }

  const careCosts = state.sleepSessions.reduce((total, session) => total + session.costPesos, 0) +
    state.treatmentHistory.reduce((total, treatment) => total + treatment.costPesos, 0);
  if (!Number.isSafeInteger(careCosts)) return false;
  expectedMoney -= careCosts;
  if (expectedMoney < 0) return false;

  const actualStock = new Map();
  for (const entry of state.storeInventory) {
    if (
      !entry ||
      !Number.isInteger(entry.productId) ||
      !Number.isSafeInteger(entry.stock) ||
      entry.stock < 0 ||
      actualStock.has(entry.productId)
    ) return false;
    actualStock.set(entry.productId, entry.stock);
  }
  if (
    actualStock.size !== shopProducts.length ||
    shopProducts.some((product) => actualStock.get(product.id) !== expectedStock.get(product.id))
  ) return false;

  const expectedItems = new Map();
  if (questCompleted) expectedItems.set("Delivered Package", { quantity: 1, productId: null });
  shopProducts.forEach((product) => {
    const quantity = expectedInventory.get(product.id) ?? 0;
    if (quantity > 0) {
      expectedItems.set(product.name, { quantity, productId: product.id });
    }
  });
  const actualItems = new Map();
  for (const item of state.inventory) {
    if (
      !item ||
      typeof item.item_name !== "string" ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity <= 0 ||
      actualItems.has(item.item_name)
    ) return false;
    actualItems.set(item.item_name, {
      quantity: item.quantity,
      productId: item.product_id ?? null,
    });
  }
  if (actualItems.size !== expectedItems.size) return false;
  for (const [name, expected] of expectedItems) {
    const actual = actualItems.get(name);
    if (
      !actual ||
      actual.quantity !== expected.quantity ||
      actual.productId !== expected.productId
    ) return false;
  }
  return state.character.money === expectedMoney;
}

function migrateLegacyState(state) {
  if (!state || typeof state !== "object" || Array.isArray(state)) return state;
  const day = Number.isInteger(state.day) && state.day >= 1 ? state.day : 1;
  const minutes = Number.isInteger(state.minutes) && state.minutes >= 0 && state.minutes < 1440
    ? state.minutes
    : 480;
  const stage = state.quest?.stage ?? 0;
  const locationId = state.character?.locationId;
  const inferredClueIds = [];
  if (state.quest?.status === "completed" || stage >= 2 || (stage === 1 && locationId === 5)) inferredClueIds.push(1);
  if (state.quest?.status === "completed" || (state.quest?.status === "active" && stage === 3 && locationId === 4)) {
    inferredClueIds.push(2);
  }
  const existingDiscoveries = state.discoveries && typeof state.discoveries === "object"
    ? state.discoveries
    : {};
  const storeTransactions = Array.isArray(state.storeTransactions) ? state.storeTransactions : [];
  return {
    ...state,
    day,
    minutes,
    weather: getWeatherAt(day, minutes).id,
    discoveries: {
      residentIds: Array.isArray(existingDiscoveries.residentIds)
        ? existingDiscoveries.residentIds
        : Number.isInteger(state.activeConversation) ? [state.activeConversation] : [],
      clueIds: Array.isArray(existingDiscoveries.clueIds)
        ? existingDiscoveries.clueIds
        : inferredClueIds,
    },
    conversationHistory: Array.isArray(state.conversationHistory) ? state.conversationHistory : [],
    storeInventory: Array.isArray(state.storeInventory)
      ? state.storeInventory
      : createInitialStoreInventory(),
    storeTransactions: storeTransactions.map((transaction) => ({ ...transaction })),
    survival: {
      hungerRemainderMinutes: 0,
      severeHungerMinutes: 0,
      severeExhaustionMinutes: 0,
      illnessRiskMinutes: 0,
      deathCause: null,
      ...(state.survival && typeof state.survival === "object" ? state.survival : {}),
      illnessRiskMinutes: Number.isInteger(state.survival?.illnessRiskMinutes)
        ? state.survival.illnessRiskMinutes
        : 0,
    },
    foodConsumptions: Array.isArray(state.foodConsumptions) ? state.foodConsumptions : [],
    sleepSessions: Array.isArray(state.sleepSessions)
      ? state.sleepSessions.map((session) => ({
        ...session,
        locationId: session.locationId ?? 1,
        costPesos: session.costPesos ?? 0,
        illnessTypeBefore: session.illnessTypeBefore ?? null,
        illnessTypeAfter: session.illnessTypeAfter ?? null,
      }))
      : [],
    illness: state.illness ?? null,
    treatmentHistory: Array.isArray(state.treatmentHistory) ? state.treatmentHistory : [],
    currentEmployment: state.currentEmployment ?? null,
    employmentHistory: Array.isArray(state.employmentHistory) ? state.employmentHistory : [],
    workSessions: Array.isArray(state.workSessions) ? state.workSessions : [],
    relationships: Array.isArray(state.relationships)
      ? state.relationships
      : createInitialRelationships(),
    gossipDiscoveries: Array.isArray(state.gossipDiscoveries)
      ? state.gossipDiscoveries
      : [],
    socialHistory: Array.isArray(state.socialHistory) ? state.socialHistory : [],
  };
}
