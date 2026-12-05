import initSqlJs from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import privateSchema from "./schema.sql?raw";
import publicSchema from "./publicSchema.sql?raw";
import { dialogueOptions, quest } from "./storyData.js";
import { clues, connections, locations, residents } from "./worldData.js";
import { createInitialStoreInventory, shopProducts } from "./shopData.js";
import { jobRequirements, jobs } from "./jobData.js";
import { foodItems } from "./foodData.js";
import { medicalTreatments } from "./medicalData.js";
import { SLEEP_LOCATIONS } from "./survivalSystem.js";
import { BUSINESSES, getBusinessStatus } from "./businessData.js";
import { getResidentWorldStatus } from "./npcScheduleData.js";
import { formatClockTime, getWorldPeriod } from "./worldTime.js";
import {
  getNextWeatherChange,
  getWeatherAt,
  getWeatherById,
  listWeatherActivities,
} from "./weatherSystem.js";
import { GOSSIP_CATALOG } from "./socialData.js";
import { getAvailableGossip } from "./socialSystem.js";

export { dialogueOptions, quest } from "./storyData.js";
export { clues, connections, locations, residents } from "./worldData.js";

let databasesPromise;

function insertRows(db, sql, rows) {
  if (!rows.length) return;
  seedTable(db, sql, rows);
}

function seedTable(db, sql, rows) {
  const statement = db.prepare(sql);
  try {
    rows.forEach((row) => statement.run(row));
  } finally {
    statement.free();
  }
}

function staticWorldRows() {
  const locationRows = locations.map((location) => [
    location.id,
    location.name,
    location.type,
    location.description,
  ]);
  const connectionRows = connections.flatMap(([from, to]) => [
    [from, to],
    [to, from],
  ]);
  return { locationRows, connectionRows };
}

function seedPublicDatabase(queryDb) {
  const { locationRows, connectionRows } = staticWorldRows();
  seedTable(queryDb, "INSERT INTO locations VALUES (?, ?, ?, ?)", locationRows);
  seedTable(queryDb, "INSERT INTO location_connections VALUES (?, ?)", connectionRows);
  seedTable(queryDb, "INSERT INTO quests VALUES (?, ?, ?, ?)", [[
    quest.id,
    quest.title,
    quest.description,
    quest.reward_money,
  ]]);
  const locationById = new Map(locations.map((location) => [location.id, location]));
  seedTable(queryDb, `INSERT INTO available_jobs
    (job_id, job_name, location_id, location_name, wage_per_session, minimum_energy,
     max_sessions_per_day, shift_start_minute, shift_end_minute)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, jobs.map((job) => {
    const requirement = jobRequirements.find((entry) => entry.jobId === job.id);
    return [
      job.id,
      job.name,
      job.locationId,
      locationById.get(job.locationId).name,
      job.wagePesos,
      requirement.minimumEnergy,
      requirement.maxSessionsPerDay,
      requirement.shiftStartMinute,
      requirement.shiftEndMinute,
    ];
  }));
  seedTable(queryDb, "INSERT INTO food_items VALUES (?, ?, ?)", foodItems.map((item) => [
    item.productId,
    item.name,
    item.hungerRestore,
  ]));
  seedTable(queryDb, `INSERT INTO available_treatments
    (treatment_id, treatment_name, location_id, location_name, cost_pesos, description)
    VALUES (?, ?, ?, ?, ?, ?)`, medicalTreatments.map((treatment) => [
    treatment.id,
    treatment.name,
    treatment.locationId,
    locationById.get(treatment.locationId).name,
    treatment.costPesos,
    treatment.description,
  ]));
  seedTable(queryDb, `INSERT INTO rest_locations
    (location_id, location_name, rest_type, cost_pesos) VALUES (?, ?, ?, ?)`,
  SLEEP_LOCATIONS.map((restLocation) => [
    restLocation.locationId,
    locationById.get(restLocation.locationId).name,
    restLocation.label,
    restLocation.costPesos,
  ]));
  queryDb.run("PRAGMA query_only = ON");
}

function availableDialogueOptions(state) {
  if (state.activeConversation === null) return [];
  const presence = getResidentWorldStatus(state.activeConversation, state.minutes);
  if (presence.locationId !== state.character.locationId || !presence.isAvailable) return [];
  return dialogueOptions.filter((option) => {
    if (option.resident_id !== state.activeConversation) return false;
    const relationship = state.relationships.find((entry) =>
      entry.residentId === option.resident_id);
    if (
      Number.isInteger(option.minimumRelationship) &&
      (relationship?.score ?? 0) < option.minimumRelationship
    ) return false;
    if (
      option.availablePeriods &&
      !option.availablePeriods.includes(getWorldPeriod(state.minutes))
    ) return false;
    if (option.option_key === "MARIA_PACKAGE") {
      return state.quest.status === "active" && state.quest.stage === 0;
    }
    if (option.option_key === "MARIA_SIGHTING") {
      return state.quest.status !== "available";
    }
    if (option.option_key === "JUN_ROUTE") {
      return state.quest.status === "active" && state.quest.stage === 2;
    }
    return true;
  });
}

export function syncPublicDatabase(queryDb, state) {
  queryDb.run("PRAGMA query_only = OFF");
  let transactionOpen = false;
  try {
    queryDb.run("BEGIN IMMEDIATE");
    transactionOpen = true;
    [
      "residents",
      "world_clock",
      "weather_status",
      "weather_activity_status",
      "resident_status",
      "business_status",
      "clues",
      "quest_objectives",
      "dialogue_options",
      "my_relationships",
      "available_gossip",
      "my_gossip",
      "player_status",
      "conversation_history",
      "shop_inventory",
      "inventory",
    ].forEach((table) => queryDb.run(`DELETE FROM ${table}`));

    const residentStatuses = residents.map((person) => ({
      person,
      presence: getResidentWorldStatus(person.id, state.minutes),
    }));
    insertRows(queryDb, "INSERT INTO residents VALUES (?, ?, ?, ?, ?, ?)",
      residentStatuses.filter(({ presence }) => presence.locationId === state.character.locationId).map(({ person, presence }) => [
        person.id,
        person.name,
        person.occupation,
        person.personality,
        presence.locationId,
        person.basic_dialogue,
      ]));
    seedTable(queryDb, `INSERT INTO world_clock (day, minutes, time_text, period)
      VALUES (?, ?, ?, ?)`, [[
      state.day,
      state.minutes,
      formatClockTime(state.minutes),
      getWorldPeriod(state.minutes),
    ]]);
    const weather = getWeatherAt(state.day, state.minutes);
    const nextWeatherChange = getNextWeatherChange(state.day, state.minutes);
    seedTable(queryDb, `INSERT INTO weather_status
      (weather_id, display_name, description, visual_effects, next_change_day, next_change_minutes)
      VALUES (?, ?, ?, ?, ?, ?)`, [[
      weather.id,
      weather.displayName,
      weather.description,
      weather.visualEffects,
      nextWeatherChange.day,
      nextWeatherChange.minutes,
    ]]);
    insertRows(queryDb, `INSERT INTO weather_activity_status
      (action_type, location_id, location_name, activity, weather_available, reason)
      VALUES (?, ?, ?, ?, ?, ?)`, listWeatherActivities(weather.id).map((activity) => [
      activity.actionType,
      activity.locationId,
      locations.find((location) => location.id === activity.locationId).name,
      activity.activity,
      Number(activity.isAvailable),
      activity.reason,
    ]));
    insertRows(queryDb, `INSERT INTO resident_status
      (resident_id, name, occupation, location_id, location_name, activity, is_available)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, residentStatuses.map(({ person, presence }) => [
      person.id,
      person.name,
      person.occupation,
      presence.locationId,
      locations.find((location) => location.id === presence.locationId).name,
      presence.activity,
      Number(presence.isAvailable),
    ]));
    insertRows(queryDb, `INSERT INTO business_status
      (location_id, business_name, operating_hours, is_open, status)
      VALUES (?, ?, ?, ?, ?)`, BUSINESSES.map((business) => {
      const current = getBusinessStatus(business.locationId, state.minutes);
      return [
        business.locationId,
        business.name,
        business.operatingHours,
        Number(current.isOpen),
        current.status,
      ];
    }));
    insertRows(queryDb, "INSERT INTO clues VALUES (?, ?, ?, ?)",
      clues.filter((clue) => state.discoveries.clueIds.includes(clue.id)).map((clue) => [
        clue.id,
        clue.name,
        clue.location_id,
        clue.description,
      ]));
    const visibleObjectives = state.quest.status === "available"
      ? []
      : state.quest.status === "completed"
        ? quest.objectives
        : quest.objectives.slice(0, Math.min(state.quest.stage + 2, quest.objectives.length));
    insertRows(queryDb, "INSERT INTO quest_objectives VALUES (?, ?, ?, ?)",
      visibleObjectives.map((description, index) => [index + 1, quest.id, index + 1, description]));
    insertRows(queryDb, "INSERT INTO dialogue_options VALUES (?, ?, ?, ?)",
      availableDialogueOptions(state).map((option) => [
        option.id,
        option.resident_id,
        option.prompt,
        option.option_key,
      ]));
    const residentById = new Map(residents.map((resident) => [resident.id, resident]));
    insertRows(queryDb, `INSERT INTO my_relationships
      (resident_id, name, relationship_score, trust, friendship_status,
       last_interaction_day, discovered_information_count)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, state.relationships
      .filter((relationship) => state.discoveries.residentIds.includes(relationship.residentId))
      .map((relationship) => [
      relationship.residentId,
      residentById.get(relationship.residentId).name,
      relationship.score,
      relationship.trust,
      relationship.friendshipStatus,
      relationship.lastInteractionDay,
      relationship.discoveredInfoIds.length,
    ]));
    insertRows(queryDb, `INSERT INTO available_gossip
      (gossip_id, source_resident_id, source_name, category, title,
       subject_resident_id, subject_name, reliability, discovery_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, getAvailableGossip(state).map((gossip) => [
      gossip.id,
      gossip.sourceResidentId,
      residentById.get(gossip.sourceResidentId).name,
      gossip.category,
      gossip.title,
      gossip.subjectResidentId,
      gossip.subjectResidentId === null
        ? null
        : residentById.get(gossip.subjectResidentId).name,
      gossip.reliability,
      "unknown",
    ]));
    insertRows(queryDb, `INSERT INTO my_gossip
      (gossip_id, source_resident_id, source_name, category, title,
       subject_resident_id, subject_name, content, reliability, verification_status,
       heard_day, heard_minutes, verification_hint, questioned_resident_count)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    state.gossipDiscoveries.map((discovery) => {
      const gossip = GOSSIP_CATALOG.find((entry) => entry.id === discovery.gossipId);
      return [
        gossip.id,
        gossip.sourceResidentId,
        residentById.get(gossip.sourceResidentId).name,
        gossip.category,
        gossip.title,
        gossip.subjectResidentId,
        gossip.subjectResidentId === null
          ? null
          : residentById.get(gossip.subjectResidentId).name,
        gossip.content,
        gossip.reliability,
        discovery.status,
        discovery.heardDay,
        discovery.heardMinutes,
        gossip.verificationHint,
        discovery.questionedBy.length,
      ];
    }));
    seedTable(queryDb, `INSERT INTO player_status
      (player_name, health, hunger, energy, money, location_id, day, minutes, weather,
       illness_type, illness_severity, illness_minutes_remaining)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [[
      state.character.name,
      state.character.health,
      state.character.hunger,
      state.character.energy,
      state.character.money,
      state.character.locationId,
      state.day,
      state.minutes,
      getWeatherById(weather.id).displayName,
      state.illness?.type ?? null,
      state.illness?.severity ?? null,
      state.illness?.remainingMinutes ?? 0,
    ]]);
    insertRows(queryDb, `INSERT INTO conversation_history
      (resident_id, entry_type, message, day, minutes) VALUES (?, ?, ?, ?, ?)`,
    state.conversationHistory.map((entry) => [
      entry.residentId,
      entry.type,
      entry.message,
      entry.day,
      entry.minutes,
    ]));
    const stockByProduct = new Map(state.storeInventory.map((entry) => [entry.productId, entry.stock]));
    insertRows(queryDb, `INSERT INTO shop_inventory
      (product_id, product_name, price, sell_price, stock) VALUES (?, ?, ?, ?, ?)`,
    shopProducts.map((product) => [
      product.id,
      product.name,
      product.pricePesos,
      product.sellPricePesos,
      stockByProduct.get(product.id),
    ]));
    insertRows(queryDb, "INSERT INTO inventory (item_name, quantity) VALUES (?, ?)",
      state.inventory.map((item) => [item.item_name, item.quantity]));
    queryDb.run("COMMIT");
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) queryDb.run("ROLLBACK");
    throw error;
  } finally {
    queryDb.run("PRAGMA query_only = ON");
  }
}

export async function initializeGameDatabase() {
  if (!databasesPromise) {
    databasesPromise = initSqlJs({ locateFile: () => wasmUrl }).then((SQL) => {
      const privateDb = new SQL.Database();
      const queryDb = new SQL.Database();
      privateDb.run(privateSchema);
      queryDb.run(publicSchema);

      const { locationRows, connectionRows } = staticWorldRows();
      seedTable(privateDb, "INSERT INTO locations VALUES (?, ?, ?, ?)", locationRows);
      seedPublicDatabase(queryDb);
      seedTable(privateDb, "INSERT INTO location_connections VALUES (?, ?)", connectionRows);

      const residentRows = residents.map((person) => [
        person.id,
        person.name,
        person.occupation,
        person.personality,
        person.usual_location_id,
        person.basic_dialogue,
      ]);
      seedTable(privateDb, "INSERT INTO residents VALUES (?, ?, ?, ?, ?, ?)", residentRows);
      seedTable(privateDb, `INSERT INTO gossip_catalog
        (gossip_id, source_resident_id, subject_resident_id, category, title, content,
         reliability, minimum_relationship, minimum_trust)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, GOSSIP_CATALOG.map((gossip) => [
        gossip.id,
        gossip.sourceResidentId,
        gossip.subjectResidentId,
        gossip.category,
        gossip.title,
        gossip.content,
        gossip.reliability,
        gossip.minimumRelationship,
        gossip.minimumTrust,
      ]));
      const clueRows = clues.map((clue) => [clue.id, clue.name, clue.location_id, clue.description]);
      seedTable(privateDb, "INSERT INTO clues VALUES (?, ?, ?, ?)", clueRows);

      seedTable(privateDb, "INSERT INTO players VALUES (?, ?)", [[1, "Bayan"]]);
      seedTable(privateDb, "INSERT INTO player_status VALUES (?, ?, ?, ?, ?, ?)", [[1, 100, 0, 100, 500, 1]]);
      seedTable(privateDb, "INSERT INTO game_clock VALUES (?, ?, ?, ?)", [[1, 1, 480, "Sunny"]]);
      seedTable(privateDb, `INSERT INTO player_illness
        (player_id, illness_type, severity, started_day, started_minutes, duration_minutes,
         remaining_minutes, illness_risk_minutes)
        VALUES (?, NULL, NULL, NULL, NULL, NULL, 0, 0)`, [[1]]);
      seedTable(privateDb, "INSERT INTO store_products VALUES (?, ?, ?, ?)", shopProducts.map((product) => [
        product.id,
        product.name,
        product.pricePesos,
        product.sellPricePesos,
      ]));
      seedTable(privateDb, "INSERT INTO store_inventory VALUES (?, ?)", createInitialStoreInventory().map((entry) => [
        entry.productId,
        entry.stock,
      ]));
      seedTable(privateDb, `INSERT INTO medical_treatments
        (treatment_id, treatment_name, location_id, cost_pesos, health_restore, energy_restore, clears_illness)
        VALUES (?, ?, ?, ?, ?, ?, ?)`, medicalTreatments.map((treatment) => [
        treatment.id,
        treatment.name,
        treatment.locationId,
        treatment.costPesos,
        treatment.healthRestore,
        treatment.energyRestore,
        Number(treatment.clearsIllness),
      ]));
      seedTable(privateDb, "INSERT INTO jobs VALUES (?, ?, ?, ?)", jobs.map((job) => [
        job.id,
        job.name,
        job.locationId,
        job.wagePesos,
      ]));
      seedTable(privateDb, `INSERT INTO job_requirements
        (job_id, minimum_energy, max_sessions_per_day, shift_start_minute, shift_end_minute)
        VALUES (?, ?, ?, ?, ?)`, jobRequirements.map((requirement) => [
        requirement.jobId,
        requirement.minimumEnergy,
        requirement.maxSessionsPerDay,
        requirement.shiftStartMinute,
        requirement.shiftEndMinute,
      ]));
      seedTable(privateDb, "INSERT INTO quests VALUES (?, ?, ?, ?)", [[quest.id, quest.title, quest.description, quest.reward_money]]);
      seedTable(privateDb, "INSERT INTO player_quests VALUES (?, ?, ?, ?)", [[1, 1, "available", 0]]);
      const objectiveRows = quest.objectives.map((description, index) => [index + 1, quest.id, index + 1, description]);
      seedTable(privateDb, "INSERT INTO quest_objectives VALUES (?, ?, ?, ?)", objectiveRows);
      const optionRows = dialogueOptions.map((option) => [
        option.id,
        option.resident_id,
        option.prompt,
        option.option_key,
      ]);
      seedTable(privateDb, "INSERT INTO dialogue_options VALUES (?, ?, ?, ?)", optionRows);
      seedTable(privateDb, "INSERT INTO player_quest_objectives VALUES (?, ?, ?)",
        quest.objectives.map((_, index) => [1, index + 1, 0]));
      return { privateDb, queryDb };
    }).catch((error) => {
      databasesPromise = undefined;
      throw error;
    });
  }
  return databasesPromise;
}

