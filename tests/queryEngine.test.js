import initSqlJs from "sql.js";
import { resolve } from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { parseSingleStatement, parseValidatedAction, runPlayerSql } from "../src/database/queryEngine.js";
import {
  applyAction,
  createInitialGameState,
  resetProtectedState,
  resolveAction,
  syncProtectedDatabase,
} from "../src/database/actionProcessor.js";
import privateSchema from "../src/database/schema.sql?raw";
import publicSchema from "../src/database/publicSchema.sql?raw";
import {
  clues,
  connections,
  dialogueOptions,
  locations,
  residents,
  syncPublicDatabase,
} from "../src/database/initialize.js";
import { quest } from "../src/database/storyData.js";
import { createInitialStoreInventory, shopProducts } from "../src/database/shopData.js";
import { jobRequirements, jobs } from "../src/database/jobData.js";
import { foodItems, MAX_EAT_QUANTITY } from "../src/database/foodData.js";
import { medicalTreatments } from "../src/database/medicalData.js";
import { SLEEP_LOCATIONS } from "../src/database/survivalSystem.js";
import {
  getBusinessStatus,
  isBusinessActionAvailable,
  isBusinessOpenAt,
} from "../src/database/businessData.js";
import {
  COMMUNITY_EVENTS,
  getResidentWorldStatus,
  hasResidentRoute,
  NPC_ENVIRONMENT_RULES,
  NPC_SCHEDULES,
} from "../src/database/npcScheduleData.js";
import { getWorldPeriod, getWorldPeriodLabel } from "../src/database/worldTime.js";
import { GOSSIP_CATALOG } from "../src/database/socialData.js";
import { getDangerStatus } from "../src/database/dangerSystem.js";
import { getWeatherAt } from "../src/database/weatherSystem.js";
import { getCommunityEvent, getEventOccurrenceStatus } from "../src/database/communityEventSystem.js";
import { MYSTERY_QUEST } from "../src/database/mysterySystem.js";
import { validateSave } from "../src/systems/saveSystem.js";
import { syncLegacyPublicDatabase } from "../src/database/legacySystem.js";

let SQL;
const openDatabases = [];

beforeAll(async () => {
  SQL = await initSqlJs({
    locateFile: (filename) => resolve("node_modules", "sql.js", "dist", filename),
  });
});

afterEach(() => {
  openDatabases.splice(0).forEach((database) => database.close());
});

function seed(db, sql, rows) {
  if (!rows.length) return;
  const statement = db.prepare(sql);
  try {
    rows.forEach((row) => statement.run(row));
  } finally {
    statement.free();
  }
}

function createDatabases(state = createInitialGameState()) {
  const privateDb = new SQL.Database();
  const queryDb = new SQL.Database();
  openDatabases.push(privateDb, queryDb);
  privateDb.run(privateSchema);
  queryDb.run(publicSchema);
  const locationRows = locations.map((location) => [
    location.id,
    location.name,
    location.type,
    location.description,
  ]);
  const connectionRows = connections.flatMap(([from, to]) => [[from, to], [to, from]]);
  seed(privateDb, "INSERT INTO locations VALUES (?, ?, ?, ?)", locationRows);
  seed(privateDb, "INSERT INTO location_connections VALUES (?, ?)", connectionRows);
  seed(privateDb, "INSERT INTO residents VALUES (?, ?, ?, ?, ?, ?)", residents.map((person) => [
    person.id, person.name, person.occupation, person.personality, person.usual_location_id, person.basic_dialogue,
  ]));
  seed(privateDb, `INSERT INTO gossip_catalog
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
  seed(privateDb, "INSERT INTO clues VALUES (?, ?, ?, ?)", clues.map((clue) => [
    clue.id, clue.name, clue.location_id, clue.description,
  ]));
  privateDb.run("INSERT INTO players VALUES (1, 'Bayan')");
  privateDb.run("INSERT INTO player_status VALUES (1, 100, 0, 100, 500, 1)");
  privateDb.run("INSERT INTO game_clock VALUES (1, 1, 480, 'Sunny')");
  seed(privateDb, `INSERT INTO player_illness
    (player_id, illness_type, severity, started_day, started_minutes, duration_minutes,
     remaining_minutes, illness_risk_minutes)
    VALUES (?, NULL, NULL, NULL, NULL, NULL, 0, 0)`, [[1]]);
  privateDb.run("INSERT INTO quests VALUES (?, ?, ?, ?)", [quest.id, quest.title, quest.description, quest.reward_money]);
  privateDb.run("INSERT INTO player_quests VALUES (1, 1, 'available', 0)");
  seed(privateDb, "INSERT INTO quest_objectives VALUES (?, ?, ?, ?)",
    quest.objectives.map((description, index) => [index + 1, quest.id, index + 1, description]));
  seed(privateDb, "INSERT INTO player_quest_objectives VALUES (?, ?, ?)",
    quest.objectives.map((_, index) => [1, index + 1, 0]));
  seed(privateDb, "INSERT INTO dialogue_options VALUES (?, ?, ?, ?)", dialogueOptions.map((option) => [
    option.id, option.resident_id, option.prompt, option.option_key,
  ]));
  seed(privateDb, "INSERT INTO store_products VALUES (?, ?, ?, ?)", shopProducts.map((product) => [
    product.id, product.name, product.pricePesos, product.sellPricePesos,
  ]));
  seed(privateDb, "INSERT INTO store_inventory VALUES (?, ?)", createInitialStoreInventory().map((entry) => [
    entry.productId, entry.stock,
  ]));
  seed(privateDb, `INSERT INTO medical_treatments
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
  seed(privateDb, "INSERT INTO jobs VALUES (?, ?, ?, ?)", jobs.map((job) => [
    job.id, job.name, job.locationId, job.wagePesos,
  ]));
  seed(privateDb, `INSERT INTO job_requirements
    (job_id, minimum_energy, max_sessions_per_day, shift_start_minute, shift_end_minute)
    VALUES (?, ?, ?, ?, ?)`, jobRequirements.map((requirement) => [
    requirement.jobId,
    requirement.minimumEnergy,
    requirement.maxSessionsPerDay,
    requirement.shiftStartMinute,
    requirement.shiftEndMinute,
  ]));
  seed(queryDb, "INSERT INTO locations VALUES (?, ?, ?, ?)", locationRows);
  seed(queryDb, "INSERT INTO location_connections VALUES (?, ?)", connectionRows);
  seed(queryDb, "INSERT INTO quests VALUES (?, ?, ?, ?)", [[
    quest.id, quest.title, quest.description, quest.reward_money,
  ], [
    MYSTERY_QUEST.id, MYSTERY_QUEST.title, MYSTERY_QUEST.description, 0,
  ]]);
  const locationById = new Map(locations.map((location) => [location.id, location]));
  seed(queryDb, `INSERT INTO available_jobs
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
  seed(queryDb, "INSERT INTO food_items VALUES (?, ?, ?)", foodItems.map((item) => [
    item.productId, item.name, item.hungerRestore,
  ]));
  seed(queryDb, `INSERT INTO available_treatments
    (treatment_id, treatment_name, location_id, location_name, cost_pesos, description)
    VALUES (?, ?, ?, ?, ?, ?)`, medicalTreatments.map((treatment) => [
    treatment.id,
    treatment.name,
    treatment.locationId,
    locations.find((location) => location.id === treatment.locationId).name,
    treatment.costPesos,
    treatment.description,
  ]));
  seed(queryDb, `INSERT INTO rest_locations
    (location_id, location_name, rest_type, cost_pesos) VALUES (?, ?, ?, ?)`,
  SLEEP_LOCATIONS.map((restLocation) => [
    restLocation.locationId,
    locations.find((location) => location.id === restLocation.locationId).name,
    restLocation.label,
    restLocation.costPesos,
  ]));
  queryDb.run("PRAGMA query_only = ON");
  syncProtectedDatabase(privateDb, state);
  syncPublicDatabase(queryDb, state);
  return { privateDb, queryDb };
}

async function submitAction(state, actionType, targetId, databases) {
  const result = await runPlayerSql(
    `INSERT INTO player_actions (action_type, target_id) VALUES ('${actionType}', ${targetId})`,
    state,
    databases,
  );
  return result.state;
}

async function submitActions(state, actions, databases) {
  for (const [actionType, targetId] of actions) {
    state = await submitAction(state, actionType, targetId, databases);
  }
  return state;
}

function placeAtNextStoryWindow(state, locationId, {
  periods = ["morning", "afternoon", "evening"],
  residentIds = [],
  allowedWeather = null,
} = {}) {
  const now = state.day * 1440 + state.minutes;
  for (let day = state.day; day <= state.day + 28; day += 1) {
    for (let minutes = 0; minutes < 1440; minutes += 15) {
      if (day * 1440 + minutes < now || !periods.includes(getWorldPeriod(minutes))) continue;
      const weather = getWeatherAt(day, minutes).id;
      if (allowedWeather && !allowedWeather.includes(weather)) continue;
      const candidate = {
        ...state,
        day,
        minutes,
        weather,
        activeConversation: null,
        character: { ...state.character, locationId },
      };
      if (residentIds.some((residentId) => {
        const status = getResidentWorldStatus(residentId, minutes, candidate);
        return status.locationId !== locationId || !status.isAvailable;
      })) continue;
      return candidate;
    }
  }
  throw new Error(`Could not find a valid story window at location ${locationId}.`);
}

function placeAtNextMarketDay(state) {
  const event = getCommunityEvent(2);
  const now = state.day * 1440 + state.minutes;
  for (let day = state.day; day <= state.day + 28; day += 1) {
    if (((day - 1) % 7) + 1 !== event.dayOfWeek || day * 1440 + event.startMinutes < now) continue;
    const candidate = {
      ...state,
      day,
      minutes: event.startMinutes,
      weather: getWeatherAt(day, event.startMinutes).id,
      activeConversation: null,
      character: { ...state.character, locationId: event.locationId },
    };
    if (
      getEventOccurrenceStatus(event, day, candidate) === "ACTIVE" &&
      getResidentWorldStatus(7, candidate.minutes, candidate).isAvailable
    ) return candidate;
  }
  throw new Error("Could not find a valid Public Market Day for the farmer story test.");
}

async function discoverCharacterStory(state, {
  arcId,
  gossipId,
  sourceResidentId,
  sourceLocationId,
  periods,
}, databases) {
  state = placeAtNextStoryWindow(state, sourceLocationId, {
    periods,
    residentIds: [sourceResidentId],
  });
  state = await submitAction(state, "TALK", sourceResidentId, databases);
  state = await submitAction(state, "LISTEN_GOSSIP", gossipId, databases);
  expect(databases.queryDb.exec(
    "SELECT arc_id FROM available_character_arcs WHERE arc_id = " + arcId,
  )[0]?.values).toEqual([[arcId]]);
  return submitAction(state, "START_CHARACTER_STORY", arcId, databases);
}

async function buildFullyRevealedPrivateMystery(databases) {
  let state = await submitActions(createInitialGameState(), [
    ["TRAVEL", 2],
    ["TRAVEL", 3],
    ["TALK", 18],
    ["START_MYSTERY", 3],
    ["INVESTIGATE", 101],
    ["EXAMINE_EVIDENCE", 101],
    ["COMPLETE_OBJECTIVE", 201],
    ["LISTEN_GOSSIP", 6],
    ["TRAVEL", 2],
    ["TRAVEL", 1],
    ["TRAVEL", 13],
    ["TALK", 13],
    ["VERIFY_RUMOR", 6],
    ["COMPLETE_OBJECTIVE", 202],
    ["TRAVEL", 1],
    ["TRAVEL", 2],
    ["TRAVEL", 3],
    ["TALK", 3],
    ["LISTEN_GOSSIP", 10],
    ["DIALOGUE", 28],
    ["TALK", 18],
    ["VERIFY_RUMOR", 10],
    ["REVEAL_STORY", 301],
    ["CONNECT_EVIDENCE", 2],
    ["REVEAL_STORY", 302],
    ["TRAVEL", 2],
    ["TRAVEL", 1],
    ["TRAVEL", 13],
    ["TALK", 13],
    ["MAKE_DECISION", 2],
    ["COMPLETE_OBJECTIVE", 203],
    ["TRAVEL", 1],
    ["SLEEP", 1],
  ], databases);
  state = advanceToNextMorning(state);
  state = await submitActions(state, [
    ["TRAVEL", 2],
    ["TRAVEL", 3],
    ["TALK", 18],
    ["DIALOGUE", 29],
  ], databases);
  return state;
}

function advanceToNextMorning(state) {
  const day = state.day + 1;
  return {
    ...state,
    day,
    minutes: 480,
    weather: getWeatherAt(day, 480).id,
    activeConversation: null,
  };
}

describe("expanded barangay world", () => {
  it("preserves original locations and provides a connected, non-duplicated 15-place graph", () => {
    expect(locations.slice(0, 10).map(({ id }) => id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(locations.slice(10).map(({ id, name }) => [id, name])).toEqual([
      [11, "Riverside"],
      [12, "Church"],
      [13, "Residential Area"],
      [14, "Internet Café"],
      [15, "Boarding House"],
    ]);

    const ids = new Set(locations.map(({ id }) => id));
    const adjacency = new Map([...ids].map((id) => [id, new Set()]));
    const uniqueEdges = new Set();
    for (const [from, to] of connections) {
      expect(ids.has(from)).toBe(true);
      expect(ids.has(to)).toBe(true);
      expect(from).not.toBe(to);
      const key = `${Math.min(from, to)}:${Math.max(from, to)}`;
      expect(uniqueEdges.has(key)).toBe(false);
      uniqueEdges.add(key);
      adjacency.get(from).add(to);
      adjacency.get(to).add(from);
    }

    const reached = new Set([1]);
    const queue = [1];
    while (queue.length) {
      for (const neighbor of adjacency.get(queue.shift())) {
        if (reached.has(neighbor)) continue;
        reached.add(neighbor);
        queue.push(neighbor);
      }
    }
    expect(reached).toEqual(ids);
  });

  it("keeps all map anchors in bounds and separated for readable rendering", () => {
    for (const location of locations) {
      expect(location.description.trim().length).toBeGreaterThan(0);
      expect(location.x * 800).toBeGreaterThanOrEqual(50);
      expect(location.x * 800).toBeLessThanOrEqual(750);
      expect(location.y * 550).toBeGreaterThanOrEqual(45);
      expect(location.y * 550).toBeLessThanOrEqual(490);
    }
    for (let first = 0; first < locations.length; first += 1) {
      for (let second = first + 1; second < locations.length; second += 1) {
        const dx = (locations[first].x - locations[second].x) * 800;
        const dy = (locations[first].y - locations[second].y) * 550;
        expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(125);
      }
    }
  });

  it("gives all 18 residents a unique identity, valid usual location, and dialogue option", () => {
    expect(residents).toHaveLength(18);
    expect(new Set(residents.map(({ id }) => id)).size).toBe(residents.length);
    expect(new Set(residents.map(({ name }) => name)).size).toBe(residents.length);
    const locationIds = new Set(locations.map(({ id }) => id));
    for (const resident of residents) {
      expect(resident.name.trim().length).toBeGreaterThan(0);
      expect(resident.occupation.trim().length).toBeGreaterThan(0);
      expect(resident.personality.trim().length).toBeGreaterThan(0);
      expect(resident.basic_dialogue.trim().length).toBeGreaterThan(0);
      expect(locationIds.has(resident.usual_location_id)).toBe(true);
      expect(dialogueOptions.some((option) => option.resident_id === resident.id)).toBe(true);
    }
    expect(new Set(dialogueOptions.map(({ id }) => id)).size).toBe(dialogueOptions.length);
  });
});

describe("dynamic world clock, schedules, and public status", () => {
  it.each([
    [0, "night"],
    [299, "night"],
    [300, "morning"],
    [719, "morning"],
    [720, "afternoon"],
    [1019, "afternoon"],
    [1020, "evening"],
    [1259, "evening"],
    [1260, "night"],
    [1439, "night"],
  ])("maps minute %i to the %s period", (minutes, period) => {
    expect(getWorldPeriod(minutes)).toBe(period);
  });

  it("schedules every resident by period and moves them deterministically", () => {
    expect(NPC_SCHEDULES).toHaveLength(residents.length);
    expect(getResidentWorldStatus(7, 600)).toMatchObject({
      residentId: 7,
      period: "morning",
      locationId: 6,
      isAvailable: true,
    });
    expect(getResidentWorldStatus(7, 1080)).toMatchObject({
      residentId: 7,
      period: "evening",
      locationId: 5,
      isAvailable: true,
    });
    expect(getResidentWorldStatus(6, 300)).toMatchObject({
      locationId: 10,
      isAvailable: false,
    });
    expect(getResidentWorldStatus(6, 480)).toMatchObject({
      locationId: 10,
      isAvailable: true,
    });
    for (const schedule of NPC_SCHEDULES) {
      expect(Object.keys(schedule.periods)).toEqual(["morning", "afternoon", "evening", "night"]);
      Object.values(schedule.periods).forEach((entry) => {
        expect(locations.some((location) => location.id === entry.locationId)).toBe(true);
        expect(typeof entry.activity).toBe("string");
        expect(typeof entry.isAvailable).toBe("boolean");
      });
    }
  });

  it("applies distinct deterministic weather, night, danger, and community reactions", () => {
    expect(NPC_ENVIRONMENT_RULES).toHaveLength(residents.length);
    expect(new Set(NPC_ENVIRONMENT_RULES.map(({ residentId }) => residentId)).size)
      .toBe(residents.length);
    for (const rule of NPC_ENVIRONMENT_RULES) {
      expect(locations.some(({ id }) => id === rule.homeLocationId)).toBe(true);
      expect(locations.some(({ id }) => id === rule.shelterLocationId)).toBe(true);
      expect(hasResidentRoute(rule.homeLocationId, rule.shelterLocationId)).toBe(true);
      const schedule = NPC_SCHEDULES.find(({ residentId }) => residentId === rule.residentId);
      for (const entry of Object.values(schedule.periods)) {
        expect(hasResidentRoute(entry.locationId, rule.shelterLocationId)).toBe(true);
      }
    }

    expect(getResidentWorldStatus(7, 600, { weather: "SUNNY" })).toMatchObject({
      locationId: 6,
      environmentalState: "WORKING",
      isActivityAvailable: true,
      isSheltering: false,
    });
    expect(getResidentWorldStatus(7, 600, { weather: "CLOUDY" }).locationId).toBe(6);
    expect(getResidentWorldStatus(7, 600, { weather: "RAINY" })).toMatchObject({
      locationId: 6,
      environmentalState: "SHELTERING",
      isAvailable: true,
      isActivityAvailable: false,
      isSheltering: true,
    });
    expect(getResidentWorldStatus(7, 600, { weather: "STORMY" }).environmentalState)
      .toBe("SHELTERING");

    expect(getResidentWorldStatus(5, 1080, { weather: "STORMY" })).toMatchObject({
      locationId: 3,
      environmentalState: "SHELTERING",
      isSheltering: true,
    });
    expect(getResidentWorldStatus(11, 600, {
      weather: "SUNNY",
      safety: { activeEncounter: { locationId: 11 } },
    })).toMatchObject({
      environmentalState: "SHELTERING",
      activity: "sheltering during a nearby encounter",
    });

    expect(getResidentWorldStatus(1, 1260, { weather: "SUNNY" })).toMatchObject({
      locationId: 13,
      environmentalState: "RETURNING_HOME",
    });
    expect(getResidentWorldStatus(1, 1290, { weather: "SUNNY" }).environmentalState)
      .toBe("RESTING");

    const gathering = getResidentWorldStatus(7, 1080, { weather: "SUNNY" });
    expect(COMMUNITY_EVENTS[0].name).toBe("Evening plaza gathering");
    expect(gathering).toMatchObject({
      locationId: 5,
      communityEvent: "Evening plaza gathering",
      environmentalState: "NORMAL",
    });
    expect(getResidentWorldStatus(7, 1080, { weather: "RAINY" }).communityEvent).toBeNull();
    expect(getResidentWorldStatus(8, 900, { weather: "SUNNY" })).toMatchObject({
      locationId: 7,
      environmentalState: "UNAVAILABLE",
      isAvailable: false,
      isActivityAvailable: false,
    });
  });

  it("exposes only current clock, resident presence, and business status through SQL", async () => {
    const state = createInitialGameState();
    state.day = 3;
    state.minutes = 1430;
    const databases = createDatabases(state);
    const clockBefore = await runPlayerSql(
      "SELECT day, minutes, time_text, period FROM world_clock",
      state,
      databases,
    );
    expect(clockBefore.result[0].values).toEqual([[3, 1430, "11:50 PM", "night"]]);
    const weatherBefore = await runPlayerSql(
      "SELECT weather_id, display_name, next_change_day, next_change_minutes FROM weather_status",
      state,
      databases,
    );
    expect(weatherBefore.result[0].values).toEqual([["SUNNY", "Sunny", 4, 0]]);
    const weatherActivities = await runPlayerSql(
      `SELECT location_name, weather_available
       FROM weather_activity_status
       ORDER BY location_id`,
      state,
      databases,
    );
    expect(weatherActivities.result[0].values).toEqual([
      ["Public Market", 1],
      ["Carinderia", 1],
      ["Rice Farm", 1],
      ["Barangay Health Center", 1],
      ["Riverside", 1],
    ]);

    const publicResidents = await runPlayerSql(
      "SELECT resident_id, name, location_name, activity, is_available FROM resident_status ORDER BY resident_id",
      state,
      databases,
    );
    expect(publicResidents.result[0].values).toHaveLength(18);
    expect(publicResidents.result[0].columns).toEqual([
      "resident_id", "name", "location_name", "activity", "is_available",
    ]);
    const residentEnvironment = await runPlayerSql(
      `SELECT environmental_state, is_activity_available, is_sheltering
       FROM resident_status
       WHERE resident_id = 1`,
      state,
      databases,
    );
    expect(residentEnvironment.result[0].values).toEqual([["RESTING", 1, 0]]);
    await expect(runPlayerSql(
      "SELECT home_location_id FROM resident_status",
      state,
      databases,
    )).rejects.toThrow("no such column: home_location_id");
    await expect(runPlayerSql(
      "UPDATE resident_status SET environmental_state = 'WORKING'",
      state,
      databases,
    )).rejects.toThrow("Only SELECT");
    expect(await runPlayerSql(
      "SELECT business_name, operating_hours, status FROM business_status WHERE location_id = 10",
      state,
      databases,
    )).toMatchObject({ result: [{ values: [["Barangay Health Center", "08:00-17:00", "Closed"]] }] });
    await expect(runPlayerSql("SELECT illness_type FROM resident_status", state, databases))
      .rejects.toThrow("no such column: illness_type");
    await expect(runPlayerSql("SELECT * FROM npc_schedules", state, databases))
      .rejects.toThrow("no such table: npc_schedules");
    await expect(runPlayerSql(
      "UPDATE resident_status SET location_id = 1",
      state,
      databases,
    )).rejects.toThrow("Only SELECT");

    const traveled = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2)",
      state,
      databases,
    );
    expect(traveled.state).toMatchObject({ day: 4, minutes: 10 });
    expect(databases.queryDb.exec("SELECT day, minutes, time_text, period FROM world_clock")[0].values)
      .toEqual([[4, 10, "12:10 AM", "night"]]);
    expect(databases.queryDb.exec(
      "SELECT location_id FROM resident_status WHERE resident_id = 1",
    )[0].values).toEqual([[13]]);
    expect(getWorldPeriodLabel(300)).toBe("Morning");
  });

  it("blocks only Rice Farm work in rain or storms and preserves indoor work and care", async () => {
    let farmState = createInitialGameState();
    farmState.day = 3;
    farmState.minutes = 720;
    farmState.weather = "STORMY";
    farmState.character.locationId = 8;
    farmState = resolveAction("ACCEPT_JOB", 3, farmState).state;
    const farmDatabases = createDatabases(farmState);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('WORK', 3)",
      farmState,
      farmDatabases,
    )).rejects.toThrow("Rice Farm field work is paused during rain and storms");
    expect(farmState).toMatchObject({
      day: 3,
      minutes: 720,
      character: { money: 500, energy: 100 },
      workSessions: [],
    });
    expect(farmDatabases.privateDb.exec("SELECT money FROM player_status")[0].values).toEqual([[500]]);
    expect(farmDatabases.privateDb.exec("SELECT COUNT(*) FROM wage_payments")[0].values).toEqual([[0]]);
    expect(farmDatabases.queryDb.exec(
      "SELECT weather_available FROM weather_activity_status WHERE location_id = 8",
    )[0].values).toEqual([[0]]);

    let carinderiaState = createInitialGameState();
    carinderiaState.day = 3;
    carinderiaState.minutes = 720;
    carinderiaState.weather = "STORMY";
    carinderiaState.character.locationId = 7;
    carinderiaState = resolveAction("ACCEPT_JOB", 2, carinderiaState).state;
    const carinderiaDatabases = createDatabases(carinderiaState);
    const work = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('WORK', 2)",
      carinderiaState,
      carinderiaDatabases,
    );
    expect(work.state.character.money).toBe(600);
    expect(work.state.weather).toBe("STORMY");

    let healthState = createInitialGameState();
    healthState.day = 3;
    healthState.minutes = 720;
    healthState.weather = "STORMY";
    healthState.character.locationId = 10;
    healthState.character.health = 60;
    const healthDatabases = createDatabases(healthState);
    const treatment = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      healthState,
      healthDatabases,
    );
    expect(treatment.state.character.health).toBeGreaterThan(60);
    expect(treatment.state.treatmentHistory).toHaveLength(1);
  });

  it("enforces business boundaries and requires a complete work session within hours", async () => {
    expect(isBusinessOpenAt(2, 299)).toBe(false);
    expect(isBusinessOpenAt(2, 300)).toBe(true);
    expect(isBusinessOpenAt(2, 1259)).toBe(true);
    expect(isBusinessOpenAt(2, 1260)).toBe(false);
    expect(isBusinessOpenAt(7, 600)).toBe(false);
    expect(isBusinessOpenAt(7, 660)).toBe(true);
    expect(isBusinessOpenAt(7, 840)).toBe(false);
    expect(isBusinessActionAvailable(6, "WORK", 900, 120)).toBe(true);
    expect(isBusinessActionAvailable(6, "WORK", 930, 120)).toBe(false);
    expect(getBusinessStatus(10, 480)).toMatchObject({ isOpen: true, status: "Open" });
    expect(getBusinessStatus(10, 1020)).toMatchObject({ isOpen: false, status: "Closed" });

    let state = createInitialGameState();
    for (const locationId of [2, 5, 6]) state = resolveAction("TRAVEL", locationId, state).state;
    state = resolveAction("ACCEPT_JOB", 1, state).state;
    state.minutes = 930;
    const databases = createDatabases(state);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('WORK', 1)",
      state,
      databases,
    )).rejects.toThrow("not operating for the full work session");
    expect(state.character.money).toBe(500);
    expect(state.workSessions).toHaveLength(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM wage_payments")[0].values[0][0]).toBe(0);
  });

  it("rejects store and treatment actions while their businesses are closed without changing state", async () => {
    let storeState = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    storeState.minutes = 1260;
    const storeDatabases = createDatabases(storeState);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('BUY_ITEM', 1)",
      storeState,
      storeDatabases,
    )).rejects.toThrow("Sari-Sari Store is closed");
    expect(storeState.character.money).toBe(500);
    expect(storeState.inventory).toEqual([]);
    expect(storeDatabases.privateDb.exec("SELECT stock FROM store_inventory WHERE product_id = 1")[0].values)
      .toEqual([[30]]);

    let healthState = createInitialGameState();
    for (const locationId of [2, 3, 10]) {
      healthState = resolveAction("TRAVEL", locationId, healthState).state;
    }
    healthState.minutes = 1020;
    healthState.character.health = 60;
    const healthDatabases = createDatabases(healthState);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      healthState,
      healthDatabases,
    )).rejects.toThrow("Barangay Health Center is closed");
    expect(healthState.character).toMatchObject({ health: 60, money: 500 });
    expect(healthState.treatmentHistory).toEqual([]);
    expect(healthDatabases.privateDb.exec("SELECT COUNT(*) FROM treatment_history")[0].values[0][0]).toBe(0);
  });

  it("requires the scheduled resident to be present and closes a conversation when they leave", async () => {
    const staleMaria = createInitialGameState();
    staleMaria.character.locationId = 2;
    staleMaria.minutes = 1260;
    staleMaria.activeConversation = 1;
    const staleDatabases = createDatabases(staleMaria);
    expect((await runPlayerSql("SELECT id FROM dialogue_options", staleMaria, staleDatabases))
      .result[0].values).toEqual([]);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('DIALOGUE', 7)",
      staleMaria,
      staleDatabases,
    )).rejects.toThrow("no longer available here");

    const state = createInitialGameState();
    state.character.locationId = 6;
    state.minutes = 1015;
    const databases = createDatabases(state);
    const talk = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TALK', 7)",
      state,
      databases,
    );
    expect(talk.state.minutes).toBe(1020);
    expect(talk.state.activeConversation).toBeNull();
    expect(databases.queryDb.exec("SELECT COUNT(*) FROM dialogue_options")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec(
      "SELECT location_id FROM resident_status WHERE resident_id = 7",
    )[0].values).toEqual([[5]]);

    const wrongLocation = { ...state, minutes: 1080 };
    expect(() => resolveAction("TALK", 7, wrongLocation)).toThrow("Rosa is at Barangay Plaza right now");
  });
});

describe("scheduled community events", () => {
  function marketDayState() {
    const state = createInitialGameState();
    state.character.locationId = 6;
    state.day = 6;
    state.minutes = 480;
    state.weather = getWeatherAt(state.day, state.minutes).id;
    return state;
  }

  it("publishes the in-game calendar, activity details, scheduled roster, and read-only history", async () => {
    const state = marketDayState();
    const databases = createDatabases(state);
    const events = await runPlayerSql(
      `SELECT event_id, name, location_name, occurrence_day, status
       FROM community_events
       WHERE event_id = 2`,
      state,
      databases,
    );
    expect(events.result[0].values).toEqual([
      [2, "Public Market Day", "Public Market", 6, "ACTIVE"],
    ]);
    expect((await runPlayerSql(
      `SELECT activity_id, name, duration_minutes, energy_cost, money_reward
       FROM community_event_activities WHERE event_id = 2`,
      state,
      databases,
    )).result[0].values).toEqual([
      [201, "Help sort the produce display", 45, 8, 60],
    ]);
    expect((await runPlayerSql(
      `SELECT resident_id, resident_name
       FROM community_event_roster
       WHERE event_id = 2`,
      state,
      databases,
    )).result[0].values).toEqual([[7, "Rosa"]]);
    expect((await runPlayerSql(
      "SELECT event_id, status FROM my_event_history",
      state,
      databases,
    )).result[0].values).toEqual([]);
    await expect(runPlayerSql(
      "UPDATE community_events SET status = 'COMPLETED'",
      state,
      databases,
    )).rejects.toThrow("Only SELECT");
  });

  it("validates SQL participation and grants event rewards only once", async () => {
    const state = marketDayState();
    const databases = createDatabases(state);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('PARTICIPATE_ACTIVITY', 201)",
      state,
      databases,
    )).rejects.toThrow("Join Public Market Day");
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('JOIN_EVENT', 2)",
      { ...state, character: { ...state.character, locationId: 1 } },
      createDatabases({ ...state, character: { ...state.character, locationId: 1 } }),
    )).rejects.toThrow("is at Public Market");

    const joined = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('JOIN_EVENT', 2)",
      state,
      databases,
    );
    expect(joined.state.eventHistory).toMatchObject([{
      eventId: 2,
      occurrenceDay: 6,
      status: "ACTIVE",
      isParticipating: true,
    }]);
    const completed = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('PARTICIPATE_ACTIVITY', 201)",
      joined.state,
      databases,
    );
    expect(completed.state).toMatchObject({
      minutes: 525,
      character: { energy: 92, money: 560 },
      eventHistory: [{
        eventId: 2,
        status: "COMPLETED",
        isParticipating: false,
        moneyReward: 60,
        relationshipReward: 1,
      }],
    });
    expect(completed.state.relationships.find((entry) => entry.residentId === 7).score).toBe(1);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('PARTICIPATE_ACTIVITY', 201)",
      completed.state,
      databases,
    )).rejects.toThrow("completed and cannot be joined now");
    expect((await runPlayerSql(
      "SELECT status, money_reward, relationship_reward FROM my_event_history",
      completed.state,
      databases,
    )).result[0].values).toEqual([["COMPLETED", 60, 1]]);
    expect(databases.privateDb.exec(
      "SELECT COUNT(*) FROM player_actions WHERE action_type = 'PARTICIPATE_ACTIVITY'",
    )[0].values[0][0]).toBe(1);
  });

  it("enforces minimum energy and enough remaining event time before participation", async () => {
    const tired = marketDayState();
    tired.character.energy = 7;
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('JOIN_EVENT', 2)",
      tired,
      createDatabases(tired),
    )).rejects.toThrow("at least 8 energy");
    expect(tired.eventHistory).toEqual([]);

    const late = marketDayState();
    late.minutes = 690;
    late.weather = getWeatherAt(late.day, late.minutes).id;
    const lateDatabases = createDatabases(late);
    const joined = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('JOIN_EVENT', 2)",
      late,
      lateDatabases,
    );
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('PARTICIPATE_ACTIVITY', 201)",
      joined.state,
      lateDatabases,
    )).rejects.toThrow("not enough time left");
    expect(joined.state.character.money).toBe(500);
    expect(joined.state.minutes).toBe(690);
  });

  it("supports leaving and rejoining, and records missed or weather-cancelled occurrences", async () => {
    const state = marketDayState();
    const databases = createDatabases(state);
    const joined = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('JOIN_EVENT', 2)",
      state,
      databases,
    );
    const left = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('LEAVE_EVENT', 2)",
      joined.state,
      databases,
    );
    expect(left.state.eventHistory[0].isParticipating).toBe(false);
    const rejoined = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('JOIN_EVENT', 2)",
      left.state,
      databases,
    );
    expect(rejoined.state.eventHistory[0].isParticipating).toBe(true);

    const missed = createInitialGameState();
    missed.day = 6;
    missed.minutes = 710;
    missed.weather = getWeatherAt(missed.day, missed.minutes).id;
    const afterMissed = resolveAction("TRAVEL", 2, missed).state;
    expect(getEventOccurrenceStatus(
      getCommunityEvent(2),
      6,
      afterMissed,
    )).toBe("MISSED");
    expect(afterMissed.eventHistory).toEqual([]);

    const stormy = createInitialGameState();
    stormy.day = 20;
    stormy.minutes = 470;
    stormy.weather = getWeatherAt(stormy.day, stormy.minutes).id;
    const afterStorm = resolveAction("TRAVEL", 2, stormy).state;
    expect(getEventOccurrenceStatus(
      getCommunityEvent(2),
      20,
      afterStorm,
    )).toBe("CANCELLED");
    expect(afterStorm.eventHistory).toEqual([]);
  });
});

describe("optional character story arcs", () => {
  it("supports the Maria and Rosa path with private resolution and no repeat consequences", async () => {
    const databases = createDatabases();
    let state = await discoverCharacterStory(createInitialGameState(), {
      arcId: 501,
      gossipId: 12,
      sourceResidentId: 7,
      sourceLocationId: 6,
      periods: ["morning", "afternoon"],
    }, databases);

    state = placeAtNextStoryWindow(state, 2, {
      periods: ["morning", "afternoon"],
      residentIds: [1],
    });
    state = await submitAction(state, "TALK", 1, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY_OBJECTIVE", 5101, databases);
    state = placeAtNextStoryWindow(state, 6, { periods: ["morning", "afternoon"] });
    state = await submitAction(state, "INVESTIGATE_CHARACTER_STORY_EVIDENCE", 5801, databases);
    state = await submitAction(state, "EXAMINE_CHARACTER_STORY_EVIDENCE", 5801, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY_OBJECTIVE", 5102, databases);
    state = placeAtNextStoryWindow(state, 2, {
      periods: ["morning", "afternoon"],
      residentIds: [1],
    });
    state = await submitAction(state, "TALK", 1, databases);
    expect(databases.queryDb.exec(
      "SELECT decision_id FROM available_character_arc_decisions WHERE arc_id = 501",
    )[0]?.values).toEqual([[5501]]);
    state = await submitAction(state, "MAKE_CHARACTER_STORY_DECISION", 5501, databases);
    expect(() => resolveAction("MAKE_CHARACTER_STORY_DECISION", 5502, state))
      .toThrow("already made");
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY", 501, databases);
    expect(state.characterStories.arcs.find((arc) => arc.arcId === 501)).toMatchObject({
      status: "COMPLETED",
      outcome: "KEEP_PRIVATE",
      completedObjectiveIds: [5101, 5102],
      completionApplied: true,
    });
    expect(() => resolveAction("COMPLETE_CHARACTER_STORY", 501, state))
      .toThrow("not active");
    expect(databases.queryDb.exec(
      "SELECT status, decision_label, outcome FROM my_character_arcs WHERE arc_id = 501",
    )[0]?.values[0]).toEqual([
      "COMPLETED",
      "Keep the old note private between Maria and Rosa",
      "Maria and Rosa keep their old arrangement between themselves.",
    ]);
    expect(validateSave(state)).toBe(true);
  });

  it("supports the farmer's market-day solution and uses existing event history", async () => {
    const databases = createDatabases();
    let state = await discoverCharacterStory(createInitialGameState(), {
      arcId: 502,
      gossipId: 13,
      sourceResidentId: 5,
      sourceLocationId: 5,
      periods: ["afternoon", "evening"],
    }, databases);
    state = placeAtNextStoryWindow(state, 8, {
      periods: ["morning", "afternoon"],
      residentIds: [9],
    });
    state = await submitAction(state, "TALK", 9, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY_OBJECTIVE", 5201, databases);
    state = placeAtNextStoryWindow(state, 8, {
      periods: ["morning", "afternoon"],
      residentIds: [9],
      allowedWeather: ["SUNNY", "CLOUDY"],
    });
    state = await submitAction(state, "INVESTIGATE_CHARACTER_STORY_EVIDENCE", 5802, databases);
    state = await submitAction(state, "EXAMINE_CHARACTER_STORY_EVIDENCE", 5802, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY_OBJECTIVE", 5202, databases);

    state = placeAtNextMarketDay(state);
    state = await submitAction(state, "JOIN_EVENT", 2, databases);
    state = await submitAction(state, "PARTICIPATE_ACTIVITY", 201, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY_OBJECTIVE", 5203, databases);
    expect(state.eventHistory.find((event) => event.eventId === 2).completedActivityIds)
      .toContain(201);

    state = placeAtNextStoryWindow(state, 3, {
      periods: ["morning", "afternoon"],
      residentIds: [3],
    });
    state = await submitAction(state, "TALK", 3, databases);
    expect(databases.queryDb.exec(
      "SELECT decision_id FROM available_character_arc_decisions WHERE arc_id = 502",
    )[0]?.values.map(([id]) => id)).toContain(5504);
    state = await submitAction(state, "MAKE_CHARACTER_STORY_DECISION", 5504, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY", 502, databases);
    expect(state.characterStories.arcs.find((arc) => arc.arcId === 502)).toMatchObject({
      status: "COMPLETED",
      outcome: "COMMUNITY_WORKDAY",
      completedObjectiveIds: [5201, 5202, 5203],
    });
    expect(validateSave(state)).toBe(true);
  });

  it("supports Sam's teacher-assisted application path", async () => {
    const databases = createDatabases();
    let state = await discoverCharacterStory(createInitialGameState(), {
      arcId: 503,
      gossipId: 3,
      sourceResidentId: 14,
      sourceLocationId: 14,
      periods: ["evening"],
    }, databases);
    state = placeAtNextStoryWindow(state, 4, {
      periods: ["morning", "afternoon"],
      residentIds: [17],
    });
    state = await submitAction(state, "TALK", 17, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY_OBJECTIVE", 5301, databases);
    state = placeAtNextStoryWindow(state, 4, {
      periods: ["morning", "afternoon"],
      residentIds: [17],
    });
    state = await submitAction(state, "INVESTIGATE_CHARACTER_STORY_EVIDENCE", 5803, databases);
    state = await submitAction(state, "EXAMINE_CHARACTER_STORY_EVIDENCE", 5803, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY_OBJECTIVE", 5302, databases);
    state = placeAtNextStoryWindow(state, 4, {
      periods: ["morning", "afternoon"],
      residentIds: [16],
    });
    state = await submitAction(state, "TALK", 16, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY_OBJECTIVE", 5303, databases);
    state = await submitAction(state, "MAKE_CHARACTER_STORY_DECISION", 5506, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY", 503, databases);

    expect(state.characterStories.arcs.find((arc) => arc.arcId === 503)).toMatchObject({
      status: "COMPLETED",
      outcome: "TEACHER_SUPPORT",
      completedObjectiveIds: [5301, 5302, 5303],
    });
    expect(state.relationships.find((entry) => entry.residentId === 16).score).toBeGreaterThan(0);
    expect(validateSave(state)).toBe(true);
  });

  it("supports Berto's nameless route notice and records the trust tradeoff", async () => {
    const databases = createDatabases();
    let state = await discoverCharacterStory(createInitialGameState(), {
      arcId: 504,
      gossipId: 14,
      sourceResidentId: 5,
      sourceLocationId: 5,
      periods: ["evening"],
    }, databases);
    state = placeAtNextStoryWindow(state, 9, {
      periods: ["evening"],
      residentIds: [10],
    });
    state = await submitAction(state, "TALK", 10, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY_OBJECTIVE", 5401, databases);
    state = await submitAction(state, "INVESTIGATE_CHARACTER_STORY_EVIDENCE", 5804, databases);
    state = await submitAction(state, "EXAMINE_CHARACTER_STORY_EVIDENCE", 5804, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY_OBJECTIVE", 5402, databases);
    state = placeAtNextStoryWindow(state, 5, {
      periods: ["evening"],
      residentIds: [5],
    });
    state = await submitAction(state, "TALK", 5, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY_OBJECTIVE", 5403, databases);
    state = placeAtNextStoryWindow(state, 3, {
      periods: ["morning", "afternoon"],
      residentIds: [3],
    });
    state = await submitAction(state, "TALK", 3, databases);
    state = await submitAction(state, "MAKE_CHARACTER_STORY_DECISION", 5508, databases);
    state = await submitAction(state, "COMPLETE_CHARACTER_STORY", 504, databases);

    expect(state.characterStories.arcs.find((arc) => arc.arcId === 504)).toMatchObject({
      status: "COMPLETED",
      outcome: "SHARED_ROUTE_NOTICE",
      completedObjectiveIds: [5401, 5402, 5403],
    });
    expect(state.relationships.find((entry) => entry.residentId === 10).trust).toBe(0);
    expect(state.relationships.find((entry) => entry.residentId === 3).score).toBeGreaterThan(0);
    state = {
      ...state,
      day: state.day + 1,
      minutes: 0,
      weather: getWeatherAt(state.day + 1, 0).id,
      activeConversation: null,
    };
    state = placeAtNextStoryWindow(state, 9, {
      periods: ["morning"],
      residentIds: [10],
    });
    state = await submitAction(state, "TALK", 10, databases);
    expect(state.relationships.find((entry) => entry.residentId === 10).trust).toBe(1);
    expect(validateSave(state)).toBe(true);
  });

  it("allows an optional story to be abandoned without applying completion effects", async () => {
    const databases = createDatabases();
    let state = await discoverCharacterStory(createInitialGameState(), {
      arcId: 501,
      gossipId: 12,
      sourceResidentId: 7,
      sourceLocationId: 6,
      periods: ["morning", "afternoon"],
    }, databases);
    state = await submitAction(state, "ABANDON_CHARACTER_STORY", 501, databases);
    expect(state.characterStories.arcs.find((arc) => arc.arcId === 501)).toMatchObject({
      status: "ABANDONED",
      completionApplied: false,
      history: expect.arrayContaining([expect.objectContaining({ event: "ABANDONED" })]),
    });
    expect(databases.queryDb.exec(
      "SELECT status FROM my_character_arcs WHERE arc_id = 501",
    )[0]?.values).toEqual([["ABANDONED"]]);
    expect(validateSave(state)).toBe(true);
    expect(() => resolveAction("ABANDON_CHARACTER_STORY", 501, state))
      .toThrow("Only an active");
  });

  it("keeps unrevealed arcs out of public SQL and only allows validated progression", async () => {
    const state = createInitialGameState();
    const databases = createDatabases(state);
    expect(databases.queryDb.exec("SELECT * FROM my_character_arcs")[0]?.values ?? []).toEqual([]);
    expect(databases.queryDb.exec("SELECT * FROM available_character_arcs")[0]?.values ?? []).toEqual([]);
    expect(databases.privateDb.exec(
      "SELECT COUNT(*) FROM player_character_story_arcs WHERE status = 'HIDDEN'",
    )[0]?.values[0][0]).toBe(4);
    await expect(submitAction(state, "INVESTIGATE_CHARACTER_STORY_EVIDENCE", 5801, databases))
      .rejects.toThrow("not available");
    await expect(runPlayerSql(
      "UPDATE my_character_arcs SET status = 'COMPLETED' WHERE arc_id = 501",
      state,
      databases,
    )).rejects.toThrow("Only SELECT queries and validated player_actions are allowed");
    await expect(submitAction(state, "START_CHARACTER_STORY", 501, databases))
      .rejects.toThrow("not available to start");
    expect(validateSave(state)).toBe(true);
  });
});

describe("SQL statement boundary", () => {
  it("parses a single real SQLite SELECT statement", async () => {
    await expect(parseSingleStatement("SELECT name FROM residents;")).resolves.toMatchObject({ type: "select" });
  });

  it("rejects multiple statements, including a write after a read", async () => {
    await expect(parseSingleStatement("SELECT 1; UPDATE players SET money = 0")).rejects.toThrow(
      "Only one SQL statement can be run at a time.",
    );
  });

  it("accepts only a single literal action request", async () => {
    const ast = await parseSingleStatement(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2);",
    );
    expect(parseValidatedAction(ast)).toEqual({ actionType: "TRAVEL", targetId: 2 });
  });

  it("accepts bounded quantities only for EAT_ITEM while retaining one-item syntax", async () => {
    const ast = await parseSingleStatement(
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('EAT_ITEM', 4, 2)",
    );
    expect(parseValidatedAction(ast)).toEqual({ actionType: "EAT_ITEM", targetId: 4, quantity: 2 });
    const oneItem = await parseSingleStatement(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('EAT_ITEM', 4)",
    );
    expect(parseValidatedAction(oneItem)).toEqual({ actionType: "EAT_ITEM", targetId: 4 });

    for (const statement of [
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('EAT_ITEM', 4, 0)",
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('EAT_ITEM', 4, 1.5)",
      `INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('EAT_ITEM', 4, ${MAX_EAT_QUANTITY + 1})`,
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('BUY_ITEM', 4, 2)",
    ]) {
      const invalid = await parseSingleStatement(statement);
      expect(() => parseValidatedAction(invalid)).toThrow();
    }
  });

  it("rejects arbitrary writes and injected action values", async () => {
    const update = await parseSingleStatement("UPDATE players SET money = 0");
    expect(() => parseValidatedAction(update)).toThrow();
    await expect(parseSingleStatement(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2); DELETE FROM players;",
    )).rejects.toThrow("Only one SQL statement can be run at a time.");
  });

  it.each([
    "INSERT OR REPLACE INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2)",
    "INSERT OR IGNORE INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2)",
    "INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2 + 1)",
    "INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', (SELECT 2))",
    "INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2) RETURNING target_id",
  ])("rejects non-literal or extended action SQL: %s", async (statement) => {
    const ast = await parseSingleStatement(statement);
    expect(() => parseValidatedAction(ast)).toThrow();
  });

  it("reports empty and malformed SQL clearly", async () => {
    await expect(runPlayerSql("  ", createInitialGameState())).rejects.toThrow("Enter a SQL statement first.");
    await expect(parseSingleStatement("SELEC FROM")).rejects.toThrow("SQL syntax error.");
  });

  it("returns rows from the public SQLite database and hides protected tables", async () => {
    const databases = createDatabases();
    const state = createInitialGameState();
    await expect(runPlayerSql("SELECT id, name FROM locations ORDER BY id;", state, databases))
      .resolves.toMatchObject({
        kind: "query",
        result: [{
          columns: ["id", "name"],
          values: [
            [1, "Player's House"],
            [2, "Sari-Sari Store"],
            [3, "Barangay Hall"],
            [4, "School"],
            [5, "Barangay Plaza"],
            [6, "Public Market"],
            [7, "Carinderia"],
            [8, "Rice Farm"],
            [9, "Transport Terminal"],
            [10, "Barangay Health Center"],
            [11, "Riverside"],
            [12, "Church"],
            [13, "Residential Area"],
            [14, "Internet Café"],
            [15, "Boarding House"],
          ],
        }],
      });
    await expect(runPlayerSql("SELECT money, location_id FROM player_status;", state, databases))
      .resolves.toMatchObject({ result: [{ values: [[500, 1]] }] });
    await expect(runPlayerSql("SELECT * FROM players;", state, databases))
      .rejects.toThrow("no such table: players");
    await expect(runPlayerSql("SELECT * FROM jobs;", state, databases))
      .rejects.toThrow("no such table: jobs");
    await expect(runPlayerSql("SELECT * FROM employment_history;", state, databases))
      .rejects.toThrow("no such table: employment_history");
    await expect(runPlayerSql("SELECT * FROM wage_payments;", state, databases))
      .rejects.toThrow("no such table: wage_payments");
    await expect(runPlayerSql("SELECT * FROM missing_table;", state, databases))
      .rejects.toThrow("no such table: missing_table");
    expect(databases.privateDb.exec("PRAGMA foreign_key_check")).toEqual([]);
    expect(databases.queryDb.exec("PRAGMA query_only")[0].values[0][0]).toBe(1);
  });

  it("supports SQL-only background selection and read-only legacy statistics", async () => {
    const state = createInitialGameState({ seed: 202 });
    const databases = createDatabases(state);
    const options = await runPlayerSql(
      "SELECT background_id, background_name FROM available_life_backgrounds ORDER BY background_id",
      state,
      databases,
    );
    expect(options.result[0].values).toHaveLength(4);
    const focus = await runPlayerSql(
      "SELECT community_focus_event_id FROM current_life",
      state,
      databases,
    );
    const repeatedSeed = createInitialGameState({ seed: 202 });
    expect(focus.result[0].values).toEqual([[repeatedSeed.life.communityFocusEventId]]);

    const selected = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('CHOOSE_BACKGROUND', 3)",
      state,
      databases,
    );
    expect(selected.state.life).toMatchObject({
      backgroundId: 3,
      backgroundSelectionOpen: false,
      backgroundChosenAt: { day: 1, minutes: 480 },
    });
    expect(selected.state.character.money).toBe(500);
    expect(selected.state.life.openingContactId).toBe(7);
    const introductionState = {
      ...selected.state,
      character: { ...selected.state.character, locationId: 6 },
    };
    const introduction = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TALK', 7)",
      introductionState,
      databases,
    );
    expect(introduction.message).toContain("The market is a good place to start");
    expect(introduction.state.life.openingConversationHeard).toBe(true);
    const closedOptions = await runPlayerSql(
      "SELECT COUNT(*) FROM available_life_backgrounds",
      selected.state,
      databases,
    );
    expect(closedOptions.result[0].values).toEqual([[0]]);
    const introductionStatus = await runPlayerSql(
      "SELECT status FROM life_opportunities WHERE opportunity_type = 'INTRODUCTION'",
      introduction.state,
      databases,
    );
    expect(introductionStatus.result[0].values).toEqual([["COMPLETED"]]);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('CHOOSE_BACKGROUND', 2)",
      selected.state,
      databases,
    )).rejects.toThrow("life has already begun");
    await expect(runPlayerSql("UPDATE current_life SET background_id = 4", selected.state, databases))
      .rejects.toThrow("Only SELECT queries and validated player_actions are allowed.");

    const archivedState = {
      ...selected.state,
      workSessions: [{ wagePesos: 120 }],
      eventHistory: [{ status: "COMPLETED", moneyReward: 30 }],
      quest: { ...selected.state.quest, status: "completed" },
      mystery: {
        ...selected.state.mystery,
        ending: {
          ...selected.state.mystery.ending,
          status: "REACHED",
          endingId: 402,
          reachedDay: 1,
          reachedMinutes: 480,
        },
      },
    };
    const archive = {
      id: "life-legacy-202",
      characterId: archivedState.life.id,
      recordType: "archived-life",
      outcome: "retirement",
      archivedAt: "2026-01-01T00:00:00.000Z",
      state: archivedState,
    };
    syncLegacyPublicDatabase(databases.queryDb, [archive]);
    const legacy = await runPlayerSql(
      "SELECT character_id, background_name, outcome, money_earned_pesos, work_sessions_completed, community_events_attended, ending_id, ending_title FROM my_archived_lives",
      selected.state,
      databases,
    );
    expect(legacy.result[0].values).toEqual([[
      archivedState.life.id, "Job Seeker", "retirement", 250, 1, 1, 402, "The Quiet Resolution",
    ]]);
    const totals = await runPlayerSql(
      "SELECT lives_created, archived_lives, money_earned_pesos, work_sessions_completed, mysteries_solved, different_endings_reached FROM lifetime_statistics",
      selected.state,
      databases,
    );
    expect(totals.result[0].values).toEqual([[2, 1, 250, 1, 1, 1]]);
    const decisions = await runPlayerSql(
      "SELECT decision_type, decision_id, decision_label FROM my_archived_life_decisions WHERE decision_type = 'ENDING'",
      selected.state,
      databases,
    );
    expect(decisions.result[0].values).toEqual([[
      "ENDING", 402, "Resolve the verified account privately",
    ]]);
    await expect(runPlayerSql(
      "DELETE FROM my_archived_lives",
      selected.state,
      databases,
    )).rejects.toThrow("Only SELECT queries and validated player_actions are allowed.");
    await expect(runPlayerSql(
      "SELECT * FROM archived_character_state",
      selected.state,
      databases,
    )).rejects.toThrow("no such table: archived_character_state");
  });

  it.each([
    "UPDATE player_status SET money = 0",
    "INSERT INTO residents VALUES (2, 'Intruder', 'None', 'None', 1, 'Hi')",
    "DELETE FROM locations",
    "UPDATE available_jobs SET wage_per_session = 1",
  ])("rejects unauthorized write: %s", async (statement) => {
    const databases = createDatabases();
    await expect(runPlayerSql(statement, createInitialGameState(), databases))
      .rejects.toThrow("Only SELECT queries and validated player_actions are allowed.");
    expect(databases.queryDb.exec("SELECT COUNT(*) FROM locations")[0].values[0][0]).toBe(15);
  });

  it("rejects PRAGMA, recursive CTEs, unsupported functions, and over-limit results", async () => {
    const databases = createDatabases();
    const state = createInitialGameState();
    await expect(runPlayerSql("PRAGMA query_only = OFF", state, databases)).rejects.toThrow("SQL syntax error");
    await expect(runPlayerSql("CREATE TABLE injected (value INTEGER)", state, databases))
      .rejects.toThrow("Only SELECT");
    await expect(runPlayerSql(
      "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n) SELECT x FROM n",
      state,
      databases,
    )).rejects.toThrow("Common table expressions");
    await expect(runPlayerSql("SELECT randomblob(1000)", state, databases))
      .rejects.toThrow("function is not supported");
    databases.queryDb.run("PRAGMA query_only = OFF");
    databases.queryDb.run("CREATE TABLE limit_test (value INTEGER)");
    seed(databases.queryDb, "INSERT INTO limit_test VALUES (?)", Array.from({ length: 201 }, (_, index) => [index]));
    databases.queryDb.run("CREATE TABLE byte_test (value TEXT)");
    seed(databases.queryDb, "INSERT INTO byte_test VALUES (?)",
      Array.from({ length: 40 }, () => ["x".repeat(2000)]));
    databases.queryDb.run("CREATE TABLE column_test (a,b,c,d,e,f,g,h,i,j,k,l,m,n,o,p,q,r,s,t,u)");
    databases.queryDb.run("PRAGMA query_only = ON");
    await expect(runPlayerSql("SELECT value FROM limit_test", state, databases))
      .rejects.toThrow("limited to 200 rows");
    await expect(runPlayerSql("SELECT value FROM byte_test", state, databases))
      .rejects.toThrow("limited to 65536 bytes");
    await expect(runPlayerSql("SELECT * FROM column_test", state, databases))
      .rejects.toThrow("limited to 20 columns");
    await expect(runPlayerSql(
      "SELECT 1 FROM locations a JOIN locations b ON 1=1 JOIN locations c ON 1=1 JOIN locations d ON 1=1 JOIN locations e ON 1=1 JOIN locations f ON 1=1",
      state,
      databases,
    )).rejects.toThrow("limited to 5 table references");
    await expect(runPlayerSql(`SELECT 1 -- ${"x".repeat(2049)}`, state, databases))
      .rejects.toThrow("limited to 2048 characters");
    expect(() => databases.queryDb.run("DELETE FROM locations")).toThrow();
  });

  it("projects only contextually discovered data and updates it with validated actions", async () => {
    const state = createInitialGameState();
    const databases = createDatabases(state);
    const query = (sql) => runPlayerSql(sql, state, databases);
    const action = async (type, id) => {
      const response = await runPlayerSql(
        `INSERT INTO player_actions (action_type, target_id) VALUES ('${type}', ${id})`,
        state,
        databases,
      );
      Object.assign(state, response.state);
    };

    expect((await query("SELECT * FROM residents")).result[0].values).toEqual([]);
    expect((await query("SELECT * FROM clues")).result[0].values).toEqual([]);
    expect((await query("SELECT * FROM dialogue_options")).result[0].values).toEqual([]);
    expect((await query("SELECT * FROM quest_objectives")).result[0].values).toEqual([]);

    await action("TRAVEL", 2);
    expect((await query("SELECT name FROM residents")).result[0].values).toEqual([["Aling Maria"]]);
    await action("TALK", 1);
    await action("ACCEPT_QUEST", 1);
    expect((await query("SELECT id FROM dialogue_options ORDER BY id")).result[0].values).toEqual([[1], [2], [7], [30]]);
    expect((await query("SELECT sequence FROM quest_objectives ORDER BY sequence")).result[0].values).toEqual([[1], [2]]);
    await action("DIALOGUE", 1);
    await action("TRAVEL", 5);
    expect((await query("SELECT id, name FROM clues")).result[0].values).toEqual([[1, "Muddy Receipt"]]);
    expect((await query("SELECT COUNT(*) FROM conversation_history")).result[0].values).toEqual([[2]]);
    expect(databases.privateDb.exec("PRAGMA foreign_key_check")).toEqual([]);
  });

  it("rejects attempts to smuggle protected writes through multiple statements", async () => {
    const databases = createDatabases();
    await expect(runPlayerSql(
      "SELECT name FROM locations; UPDATE player_status SET money = 0",
      createInitialGameState(),
      databases,
    )).rejects.toThrow("Only one SQL statement can be run at a time.");
  });

  it("exposes safe store stock and player inventory while keeping economic tables private", async () => {
    const state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    const databases = createDatabases(state);
    await expect(runPlayerSql(
      "SELECT product_id, product_name, price, stock FROM shop_inventory ORDER BY product_id",
      state,
      databases,
    )).resolves.toMatchObject({
      result: [{
        columns: ["product_id", "product_name", "price", "stock"],
        values: [
          [1, "Bottled Water", 15, 30],
          [2, "Canned Sardines", 25, 20],
          [3, "Rice (1 kg)", 55, 15],
          [4, "Bread", 12, 20],
          [5, "Instant Noodles", 18, 25],
        ],
      }],
    });
    await expect(runPlayerSql("SELECT item_name, quantity FROM inventory", state, databases))
      .resolves.toMatchObject({ result: [{ columns: ["item_name", "quantity"], values: [] }] });
    await expect(runPlayerSql("SELECT * FROM store_products", state, databases))
      .rejects.toThrow("no such table: store_products");
    await expect(runPlayerSql("SELECT * FROM purchase_history", state, databases))
      .rejects.toThrow("no such table: purchase_history");
    await expect(runPlayerSql("SELECT * FROM selling_history", state, databases))
      .rejects.toThrow("no such table: selling_history");
  });

  it("exposes the job board without exposing protected employment records", async () => {
    const state = createInitialGameState();
    const databases = createDatabases(state);
    await expect(runPlayerSql(
      "SELECT job_id, job_name, location_name, wage_per_session FROM available_jobs ORDER BY job_id",
      state,
      databases,
    )).resolves.toMatchObject({
      result: [{
        columns: ["job_id", "job_name", "location_name", "wage_per_session"],
        values: [
          [1, "Market Helper", "Public Market", 120],
          [2, "Carinderia Assistant", "Carinderia", 100],
          [3, "Farm Worker", "Rice Farm", 150],
          [4, "Tricycle Assistant", "Transport Terminal", 100],
        ],
      }],
    });
    for (const table of [
      "jobs",
      "job_requirements",
      "player_employment",
      "work_sessions",
      "wage_payments",
      "medical_treatments",
      "treatment_history",
      "player_illness",
    ]) {
      await expect(runPlayerSql(`SELECT * FROM ${table}`, state, databases))
        .rejects.toThrow(`no such table: ${table}`);
    }
  });

  it("shows food values and consumes one owned food item atomically", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    const databases = createDatabases(state);
    await expect(runPlayerSql(
      "SELECT product_id, product_name, hunger_restore FROM food_items ORDER BY product_id",
      state,
      databases,
    )).resolves.toMatchObject({
      result: [{
        values: [
          [2, "Canned Sardines", 40],
          [3, "Rice (1 kg)", 55],
          [4, "Bread", 24],
          [5, "Instant Noodles", 30],
          [6, "Cooked Fish", 35],
          [7, "Rice Meal", 45],
          [8, "Fish and Rice Meal", 65],
        ],
      }],
    });
    await expect(runPlayerSql("SELECT * FROM food_consumption_history", state, databases))
      .rejects.toThrow("no such table: food_consumption_history");

    const response = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('EAT_ITEM', 4)",
      state,
      databases,
    );
    expect(response).toMatchObject({
      kind: "action",
      actionType: "EAT_ITEM",
      state: {
        character: { money: 488, hunger: 0 },
        inventory: [],
        foodConsumptions: [{
          id: 1,
          productId: 4,
          quantity: 1,
          hungerBefore: 2,
          hungerAfter: 0,
          hungerRestored: 2,
        }],
      },
    });
    expect(databases.privateDb.exec("SELECT product_id, quantity FROM food_consumption_history")[0].values)
      .toEqual([[4, 1]]);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT hunger FROM player_status")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
  });

  it("consumes a validated quantity of food in one atomic action", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    state.character.hunger = 60;
    const databases = createDatabases(state);

    const response = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('EAT_ITEM', 4, 2)",
      state,
      databases,
    );

    expect(response.state).toMatchObject({
      character: { money: 476, hunger: 13 },
      inventory: [],
      foodConsumptions: [{
        id: 1,
        productId: 4,
        quantity: 2,
        hungerBefore: 61,
        hungerAfter: 13,
        hungerRestored: 48,
      }],
    });
    expect(databases.privateDb.exec("SELECT quantity FROM food_consumption_history")[0].values)
      .toEqual([[2]]);
    expect(databases.privateDb.exec("SELECT quantity FROM player_actions")[0].values).toEqual([[2]]);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT hunger FROM player_status")[0].values[0][0]).toBe(13);
  });

  it("rejects eating more than owned and rejects non-food without partial state changes", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    const databases = createDatabases(state);
    const before = structuredClone(state);

    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('EAT_ITEM', 4, 2)",
      state,
      databases,
    )).rejects.toThrow("cannot eat 2");
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('EAT_ITEM', 1)",
      state,
      databases,
    )).rejects.toThrow("not food");
    expect(state).toEqual(before);
    expect(databases.privateDb.exec("SELECT quantity FROM inventory WHERE product_id = 4")[0].values)
      .toEqual([[1]]);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM food_consumption_history")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
  });

  it("rejects unavailable food without changing state or projected data", async () => {
    const state = createInitialGameState();
    const databases = createDatabases(state);
    const before = structuredClone(state);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('EAT_ITEM', 4)",
      state,
      databases,
    )).rejects.toThrow("do not have Bread");
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('EAT_ITEM', 99)",
      state,
      databases,
    )).rejects.toThrow("not food");
    expect(state).toEqual(before);
    expect(databases.privateDb.exec("SELECT hunger FROM player_status")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM food_consumption_history")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT minutes FROM player_status")[0].values[0][0]).toBe(480);
  });

  it("rolls back eating and time when consumption history cannot commit", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    const databases = createDatabases(state);
    databases.privateDb.run(`CREATE TRIGGER reject_consumption BEFORE INSERT ON food_consumption_history
      BEGIN SELECT RAISE(ABORT, 'forced food-history failure'); END`);

    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('EAT_ITEM', 4)",
      state,
      databases,
    )).rejects.toThrow("no changes were saved");
    expect(databases.privateDb.exec("SELECT hunger, money FROM player_status")[0].values[0]).toEqual([2, 488]);
    expect(databases.privateDb.exec("SELECT quantity FROM inventory WHERE product_id = 4")[0].values[0][0]).toBe(1);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM food_consumption_history")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT hunger, minutes FROM player_status")[0].values[0]).toEqual([2, 500]);
    expect(state.character.hunger).toBe(2);
    expect(state.inventory[0].quantity).toBe(1);
  });

  it("sleeps at home, restores needs, and persists an overnight time transition", async () => {
    const state = createInitialGameState();
    state.day = 1;
    state.minutes = 1300;
    state.character.energy = 50;
    state.character.health = 96;
    state.character.hunger = 10;
    const databases = createDatabases(state);
    const response = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('SLEEP', 1)",
      state,
      databases,
    );
    expect(response).toMatchObject({
      state: {
        day: 2,
        minutes: 340,
        character: { energy: 100, hunger: 58, health: 100 },
        sleepSessions: [{
          id: 1,
          startDay: 1,
          startMinutes: 1300,
          endDay: 2,
          endMinutes: 340,
          durationMinutes: 480,
          energyBefore: 50,
          energyAfter: 100,
        }],
      },
    });
    expect(databases.privateDb.exec("SELECT duration_minutes FROM sleep_history")[0].values[0][0]).toBe(480);
    expect(databases.queryDb.exec("SELECT day, minutes, energy FROM player_status")[0].values[0])
      .toEqual([2, 340, 100]);
    expect(databases.queryDb.exec("SELECT location_id, location_name, cost_pesos FROM rest_locations")[0].values)
      .toEqual([
        [1, "Player's House", 0],
        [15, "Boarding House", 30],
      ]);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('SLEEP', 10)",
      response.state,
      databases,
    )).rejects.toThrow("not an approved place to sleep");
    expect(() => resolveAction("SLEEP", 1, response.state)).toThrow("fully rested");
  });

  it("supports paid boarding-house sleep and rejects it without money atomically", async () => {
    const state = createInitialGameState();
    state.character.locationId = 15;
    state.character.energy = 50;
    const databases = createDatabases(state);
    const response = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('SLEEP', 15)",
      state,
      databases,
    );
    expect(response.state).toMatchObject({
      character: { locationId: 15, money: 470, energy: 100 },
      sleepSessions: [{ locationId: 15, costPesos: 30 }],
    });
    expect(databases.privateDb.exec("SELECT location_id, cost_pesos FROM sleep_history")[0].values)
      .toEqual([[15, 30]]);
    expect(() => resolveAction("SLEEP", 15, response.state)).toThrow("fully rested");
    expect(response.state.character.money).toBe(470);

    const poorState = createInitialGameState();
    poorState.character.locationId = 15;
    poorState.character.energy = 50;
    poorState.character.money = 20;
    const poorDatabases = createDatabases(poorState);
    const before = structuredClone(poorState);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('SLEEP', 15)",
      poorState,
      poorDatabases,
    )).rejects.toThrow("need ₱30");
    expect(poorState).toEqual(before);
    expect(poorDatabases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(20);
  });

  it("integrates Nurse Liza and atomically pays for Health Center treatment", async () => {
    let state = createInitialGameState();
    for (const locationId of [2, 3, 10]) {
      state = resolveAction("TRAVEL", locationId, state).state;
    }
    state = resolveAction("TALK", 6, state).state;
    state.character.health = 70;
    state.character.energy = 68;
    state.illness = {
      type: "exhaustion_fever",
      severity: "mild",
      startedDay: 1,
      startedMinutes: 480,
      durationMinutes: 720,
      remainingMinutes: 600,
    };
    const databases = createDatabases(state);

    await expect(runPlayerSql(
      "SELECT treatment_id, treatment_name, cost_pesos FROM available_treatments",
      state,
      databases,
    )).resolves.toMatchObject({
      result: [{ values: [[1, "Health Center treatment", 55]] }],
    });
    await expect(runPlayerSql(
      "SELECT * FROM treatment_history",
      state,
      databases,
    )).rejects.toThrow("no such table: treatment_history");
    const dialogue = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('DIALOGUE', 8)",
      state,
      databases,
    );
    expect(dialogue.message).toContain("Nurse Liza");
    state = dialogue.state;

    const treatment = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      state,
      databases,
    );
    expect(treatment.state).toMatchObject({
      character: { health: 100, energy: 100, money: 445 },
      illness: null,
      treatmentHistory: [{
        id: 1,
        treatmentId: 1,
        locationId: 10,
        costPesos: 55,
        healthBefore: 70,
        healthAfter: 100,
        energyBefore: 65,
        energyAfter: 100,
        illnessTypeBefore: "exhaustion_fever",
      }],
    });
    expect(databases.privateDb.exec(
      "SELECT cost_pesos, illness_type_before FROM treatment_history",
    )[0].values).toEqual([[55, "exhaustion_fever"]]);
    expect(databases.queryDb.exec("SELECT money, health, energy, illness_type FROM player_status")[0].values[0])
      .toEqual([445, 100, 100, null]);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      treatment.state,
      databases,
    )).rejects.toThrow("do not need medical treatment");
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM treatment_history")[0].values[0][0]).toBe(1);
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(445);
  });

  it("rejects treatment away from the Health Center and when funds are insufficient", async () => {
    let state = createInitialGameState();
    state.character.health = 60;
    const databases = createDatabases(state);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      state,
      databases,
    )).rejects.toThrow("available at the Barangay Health Center");
    expect(state.character.money).toBe(500);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM treatment_history")[0].values[0][0]).toBe(0);

    state = resolveAction("TRAVEL", 2, state).state;
    state = resolveAction("TRAVEL", 3, state).state;
    state = resolveAction("TRAVEL", 10, state).state;
    state.character.money = 40;
    const poorDatabases = createDatabases(state);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      state,
      poorDatabases,
    )).rejects.toThrow("need ₱55");
    expect(state.character.money).toBe(40);
    expect(poorDatabases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(40);
    expect(poorDatabases.privateDb.exec("SELECT COUNT(*) FROM treatment_history")[0].values[0][0]).toBe(0);
    expect(poorDatabases.privateDb.exec("SELECT minutes FROM game_clock")[0].values[0][0]).toBe(state.minutes);
  });

  it("rolls back treatment money and recovery when the protected history cannot commit", async () => {
    let state = createInitialGameState();
    for (const locationId of [2, 3, 10]) {
      state = resolveAction("TRAVEL", locationId, state).state;
    }
    state.character.health = 70;
    state.character.energy = 40;
    state.illness = {
      type: "exhaustion_fever",
      severity: "mild",
      startedDay: 1,
      startedMinutes: 480,
      durationMinutes: 720,
      remainingMinutes: 660,
    };
    const databases = createDatabases(state);
    databases.privateDb.run(`CREATE TRIGGER reject_treatment BEFORE INSERT ON treatment_history
      BEGIN SELECT RAISE(ABORT, 'forced treatment-history failure'); END`);

    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      state,
      databases,
    )).rejects.toThrow("no changes were saved");
    expect(databases.privateDb.exec("SELECT health, energy, money FROM player_status")[0].values[0])
      .toEqual([70, 40, 500]);
    expect(databases.privateDb.exec("SELECT illness_type FROM player_illness")[0].values[0][0])
      .toBe("exhaustion_fever");
    expect(databases.queryDb.exec("SELECT health, energy, money, illness_type FROM player_status")[0].values[0])
      .toEqual([70, 40, 500, "exhaustion_fever"]);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM treatment_history")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
  });

  it("accepts a job and pays exactly once for each committed SQL work session", async () => {
    let state = createInitialGameState();
    const databases = createDatabases(state);
    const action = async (type, targetId) => {
      const response = await runPlayerSql(
        `INSERT INTO player_actions (action_type, target_id) VALUES ('${type}', ${targetId})`,
        state,
        databases,
      );
      state = response.state;
      return response;
    };

    await action("TRAVEL", 6);
    const accepted = await action("ACCEPT_JOB", 1);
    expect(accepted).toMatchObject({
      kind: "action",
      actionType: "ACCEPT_JOB",
      state: {
        currentEmployment: { employmentId: 1, jobId: 1 },
        employmentHistory: [{ id: 1, jobId: 1, endDay: null, endMinutes: null }],
      },
    });
    const firstSession = await action("WORK", 1);
    expect(firstSession).toMatchObject({
      kind: "action",
      actionType: "WORK",
      state: {
        character: { money: 620, energy: 75, hunger: 14, locationId: 6 },
        minutes: 620,
        workSessions: [{
          id: 1,
          employmentId: 1,
          jobId: 1,
          day: 1,
          startMinutes: 500,
          endMinutes: 620,
          wagePesos: 120,
        }],
      },
    });
    expect(databases.privateDb.exec("SELECT amount_pesos FROM wage_payments")[0].values).toEqual([[120]]);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM work_sessions")[0].values[0][0]).toBe(1);
    expect(databases.queryDb.exec("SELECT money, energy, hunger, minutes FROM player_status")[0].values[0])
      .toEqual([620, 75, 14, 620]);

    await action("WORK", 1);
    expect(state.character.money).toBe(740);
    expect(state.workSessions).toHaveLength(2);
    expect(databases.privateDb.exec(
      "SELECT work_session_id, amount_pesos FROM wage_payments ORDER BY work_session_id",
    )[0].values).toEqual([[1, 120], [2, 120]]);
  });

  it("rolls back a work session and wage when protected payment persistence fails", async () => {
    let state = resolveAction("TRAVEL", 6, createInitialGameState()).state;
    state = resolveAction("ACCEPT_JOB", 1, state).state;
    const databases = createDatabases(state);
    databases.privateDb.run(`CREATE TRIGGER reject_wage BEFORE INSERT ON wage_payments
      BEGIN SELECT RAISE(ABORT, 'forced wage failure'); END`);

    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('WORK', 1)",
      state,
      databases,
    )).rejects.toThrow("no changes were saved");
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(500);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM work_sessions")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM wage_payments")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT money, minutes FROM player_status")[0].values[0]).toEqual([500, 500]);
  });

  it("buys and sells one store product through the validated SQL action path", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    const databases = createDatabases(state);
    const buy = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('BUY_ITEM', 1)",
      state,
      databases,
    );
    expect(buy).toMatchObject({
      kind: "action",
      actionType: "BUY_ITEM",
      state: {
        character: { money: 485, locationId: 2 },
        inventory: [{ item_name: "Bottled Water", quantity: 1, product_id: 1 }],
      },
    });
    state = buy.state;
    expect(state.storeInventory.find((entry) => entry.productId === 1).stock).toBe(29);
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(485);
    expect(databases.privateDb.exec("SELECT stock FROM store_inventory WHERE product_id = 1")[0].values[0][0]).toBe(29);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM purchase_history")[0].values[0][0]).toBe(1);
    expect(databases.queryDb.exec("SELECT stock FROM shop_inventory WHERE product_id = 1")[0].values[0][0]).toBe(29);
    expect(databases.queryDb.exec("SELECT quantity FROM inventory WHERE item_name = 'Bottled Water'")[0].values[0][0]).toBe(1);

    const sale = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('SELL_ITEM', 1)",
      state,
      databases,
    );
    expect(sale).toMatchObject({
      kind: "action",
      actionType: "SELL_ITEM",
      state: {
        character: { money: 492, locationId: 2 },
        inventory: [],
      },
    });
    expect(sale.state.storeInventory.find((entry) => entry.productId === 1).stock).toBe(30);
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(492);
    expect(databases.privateDb.exec("SELECT stock FROM store_inventory WHERE product_id = 1")[0].values[0][0]).toBe(30);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM selling_history")[0].values[0][0]).toBe(1);
    expect(databases.queryDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT entry_type FROM conversation_history ORDER BY id")[0].values).toEqual([
      ["STORE"],
      ["STORE"],
    ]);
  });

  it("rejects quantity columns, unavailable products, and transactions outside the store", async () => {
    const state = createInitialGameState();
    const databases = createDatabases(state);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('BUY_ITEM', 1, 2)",
      state,
      databases,
    )).rejects.toThrow("Only EAT_ITEM supports a quantity.");
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('BUY_ITEM', 1)",
      state,
      databases,
    )).rejects.toThrow("only at Aling Maria");
    const atStore = resolveAction("TRAVEL", 2, state).state;
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('BUY_ITEM', 99)",
      atStore,
      databases,
    )).rejects.toThrow("product does not exist");
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(500);
    expect(databases.privateDb.exec("SELECT stock FROM store_inventory WHERE product_id = 1")[0].values[0][0]).toBe(30);
  });

  it.each([
    ["insufficient money", (state) => { state.character.money = 10; }, "BUY_ITEM", 4, "need ₱12"],
    ["out of stock", (state) => { state.storeInventory[0].stock = 0; }, "BUY_ITEM", 1, "out of stock"],
    ["missing inventory", () => {}, "SELL_ITEM", 1, "buy back"],
  ])("does not mutate economic state after %s", async (_name, prepare, actionType, targetId, message) => {
    const state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    prepare(state);
    const databases = createDatabases(state);
    const beforeMoney = databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0];
    const beforeStock = databases.privateDb.exec("SELECT stock FROM store_inventory ORDER BY product_id")[0].values;
    await expect(runPlayerSql(
      `INSERT INTO player_actions (action_type, target_id) VALUES ('${actionType}', ${targetId})`,
      state,
      databases,
    )).rejects.toThrow(message);
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(beforeMoney);
    expect(databases.privateDb.exec("SELECT stock FROM store_inventory ORDER BY product_id")[0].values).toEqual(beforeStock);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM purchase_history")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM selling_history")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
  });

  it("rolls back money, stock, inventory, and history when a purchase cannot commit", async () => {
    const state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    const databases = createDatabases(state);
    databases.privateDb.run(`CREATE TRIGGER reject_purchase BEFORE INSERT ON purchase_history
      BEGIN SELECT RAISE(ABORT, 'forced purchase failure'); END`);

    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('BUY_ITEM', 1)",
      state,
      databases,
    )).rejects.toThrow("no changes were saved");
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(500);
    expect(databases.privateDb.exec("SELECT stock FROM store_inventory WHERE product_id = 1")[0].values[0][0]).toBe(30);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM purchase_history")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(500);
    expect(databases.queryDb.exec("SELECT stock FROM shop_inventory WHERE product_id = 1")[0].values[0][0]).toBe(30);
    expect(databases.queryDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("PRAGMA query_only")[0].values[0][0]).toBe(1);
  });
});

describe("game action validation", () => {
  it("allows connected travel and rejects a disconnected destination", () => {
    const initial = createInitialGameState();
    expect(resolveAction("TRAVEL", 2, initial).state.character.locationId).toBe(2);
    expect(() => resolveAction("TRAVEL", 1, initial)).toThrow("not connected");
    const plaza = { ...initial, character: { ...initial.character, locationId: 5 } };
    expect(resolveAction("TRAVEL", 3, plaza).state.character.locationId).toBe(3);
    expect(() => resolveAction("TRAVEL", 4, initial)).toThrow("not connected");
    expect(() => resolveAction("TRAVEL", 99, initial)).toThrow("does not exist");
  });

  it("wraps time into the next day and clamps survival values", () => {
    const lateState = createInitialGameState();
    lateState.minutes = 1430;
    lateState.character.energy = 3;
    lateState.character.hunger = 98;
    const next = resolveAction("TRAVEL", 2, lateState).state;
    expect(next.day).toBe(2);
    expect(next.minutes).toBe(10);
    expect(next.character.energy).toBe(0);
    expect(next.character.hunger).toBe(100);
    expect(lateState.day).toBe(1);
    expect(lateState.minutes).toBe(1430);
  });

  it("requires the quest steps in order before awarding money", () => {
    let state = createInitialGameState();
    expect(() => resolveAction("ACCEPT_QUEST", 1, state)).toThrow("Talk to Aling Maria");
    state = resolveAction("TRAVEL", 2, state).state;
    state = resolveAction("TALK", 1, state).state;
    state = resolveAction("ACCEPT_QUEST", 1, state).state;
    expect(() => resolveAction("DIALOGUE", 1, state)).not.toThrow();
    const mariaClue = resolveAction("DIALOGUE", 1, state).state;
    expect(mariaClue.quest.stage).toBe(1);
    expect(() => resolveAction("DIALOGUE", 1, mariaClue)).toThrow("already asked");
    const traveled = resolveAction("TRAVEL", 5, state).state;
    expect(() => resolveAction("DIALOGUE", 1, traveled)).toThrow("Talk to the resident");
    state = resolveAction("DIALOGUE", 1, state).state;
    expect(() => resolveAction("INVESTIGATE", 1, state)).toThrow("Barangay Plaza");
    state = resolveAction("TRAVEL", 5, state).state;
    state = resolveAction("INVESTIGATE", 1, state).state;
    expect(() => resolveAction("INVESTIGATE", 1, state)).toThrow("already investigated");
    state = resolveAction("TALK", 5, state).state;
    state = resolveAction("DIALOGUE", 4, state).state;
    state = resolveAction("TRAVEL", 3, state).state;
    state = resolveAction("TRAVEL", 4, state).state;
    const completed = resolveAction("INVESTIGATE", 2, state).state;
    expect(completed.quest.status).toBe("completed");
    expect(completed.character.money).toBe(600);
    expect(completed.inventory).toEqual([{ item_name: "Delivered Package", quantity: 1 }]);
    expect(() => resolveAction("INVESTIGATE", 2, completed)).toThrow("Accept The Missing Package");
    expect(completed.character.money).toBe(600);
  });

  it("keeps the mystery optional, reveals only discovered SQL records, and resolves a riverside path", async () => {
    let state = createInitialGameState();
    const databases = createDatabases(state);
    const initialObjectives = await runPlayerSql(
      "SELECT objective_id FROM mystery_objectives",
      state,
      databases,
    );
    const initialEvidence = await runPlayerSql(
      "SELECT evidence_id FROM my_mystery_evidence",
      state,
      databases,
    );
    expect(initialObjectives.result[0].values).toEqual([]);
    expect(initialEvidence.result[0].values).toEqual([]);
    const initialRevelations = await runPlayerSql(
      "SELECT revelation_id FROM my_mystery_revelations",
      state,
      databases,
    );
    expect(initialRevelations.result[0].values).toEqual([]);
    const unrevealedLeads = await runPlayerSql(
      "SELECT revelation_id FROM available_mystery_revelation_leads",
      state,
      databases,
    );
    expect(unrevealedLeads.result[0].values).toEqual([]);
    await expect(runPlayerSql(
      "SELECT * FROM mystery_revelation_catalog",
      state,
      databases,
    )).rejects.toThrow("no such table");
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('START_MYSTERY', 3)",
      state,
      databases,
    )).rejects.toThrow("Talk to Niko");
    await expect(runPlayerSql(
      "SELECT * FROM mystery_evidence_catalog",
      state,
      databases,
    )).rejects.toThrow("no such table");

    state = await submitAction(state, "TRAVEL", 2, databases);
    state = await submitAction(state, "TRAVEL", 3, databases);
    state = await submitAction(state, "TALK", 18, databases);
    state = await submitAction(state, "START_MYSTERY", 3, databases);
    expect(state.mystery).toMatchObject({
      status: "ACTIVE",
      revealedObjectiveIds: [201],
      evidence: [],
    });

    expect(state.quest.status).toBe("available");
    const firstObjective = await runPlayerSql(
      "SELECT objective_id FROM mystery_objectives",
      state,
      databases,
    );
    expect(firstObjective.result[0].values).toEqual([[201]]);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('REVEAL_STORY', 301)",
      state,
      databases,
    )).rejects.toThrow("not available");
    await expect(runPlayerSql(
      "UPDATE my_mystery_revelations SET description = 'spoiler'",
      state,
      databases,
    )).rejects.toThrow("Only SELECT");

    state = await submitAction(state, "INVESTIGATE", 101, databases);
    const discoveredEvidence = await runPlayerSql(
      "SELECT evidence_id, status FROM my_mystery_evidence",
      state,
      databases,
    );
    expect(discoveredEvidence.result[0].values).toEqual([[101, "DISCOVERED"]]);
    state = await submitAction(state, "EXAMINE_EVIDENCE", 101, databases);
    state = await submitAction(state, "COMPLETE_OBJECTIVE", 201, databases);
    for (const locationId of [5, 6, 1, 11]) {
      state = await submitAction(state, "TRAVEL", locationId, databases);
    }
    state = await submitAction(state, "INVESTIGATE", 102, databases);
    state = await submitAction(state, "EXAMINE_EVIDENCE", 102, databases);
    state = await submitAction(state, "COMPLETE_OBJECTIVE", 202, databases);
    for (const locationId of [1, 2, 3]) {
      state = await submitAction(state, "TRAVEL", locationId, databases);
    }
    const connectionsAvailable = await runPlayerSql(
      "SELECT connection_id FROM available_mystery_connections",
      state,
      databases,
    );
    expect(connectionsAvailable.result[0].values).toEqual([[1]]);
    state = await submitAction(state, "CONNECT_EVIDENCE", 1, databases);
    state = await submitAction(state, "TRAVEL", 5, databases);
    state = await submitAction(state, "MAKE_DECISION", 1, databases);
    state = await submitAction(state, "COMPLETE_OBJECTIVE", 203, databases);

    expect(state.mystery).toMatchObject({
      status: "COMPLETED",
      outcome: "PUBLIC_DISCLOSURE",
      route: "RIVERSIDE_MARKS",
    });
    expect(state.mystery.completedObjectiveIds).toEqual([201, 202, 203]);
    expect(state.quest.status).toBe("available");
    expect(validateSave(state)).toBe(true);
    const decisions = await runPlayerSql(
      "SELECT outcome FROM my_mystery_decisions",
      state,
      databases,
    );
    expect(decisions.result[0].values).toEqual([["PUBLIC_DISCLOSURE"]]);
  });

  it("unlocks the documentary interpretation and a recoverable public-disclosure consequence", async () => {
    let state = createInitialGameState();
    const databases = createDatabases(state);
    state = await submitActions(state, [
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TALK", 18],
      ["START_MYSTERY", 3],
      ["INVESTIGATE", 101],
      ["EXAMINE_EVIDENCE", 101],
      ["COMPLETE_OBJECTIVE", 201],
      ["INVESTIGATE", 107],
      ["EXAMINE_EVIDENCE", 107],
      ["REVEAL_STORY", 301],
      ["TRAVEL", 5],
      ["TRAVEL", 6],
      ["TRAVEL", 1],
      ["TRAVEL", 11],
      ["INVESTIGATE", 102],
      ["EXAMINE_EVIDENCE", 102],
      ["COMPLETE_OBJECTIVE", 202],
      ["TRAVEL", 1],
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["CONNECT_EVIDENCE", 1],
      ["REVEAL_STORY", 302],
    ], databases);

    expect(state.mystery.revelations.map((entry) => entry.revelationId)).toEqual([301, 302]);
    expect(state.mystery.revelations[1].interpretation).toContain("ledger and physical marks");
    const publicRevelations = await runPlayerSql(
      "SELECT revelation_id, title, interpretation FROM my_mystery_revelations ORDER BY revelation_id",
      state,
      databases,
    );
    expect(publicRevelations.result[0].values).toEqual([
      [301, "The Carbon Copy's Other Author", null],
      [302, "A Quiet Agreement", state.mystery.revelations[1].interpretation],
    ]);

    state = await submitActions(state, [
      ["TRAVEL", 5],
      ["MAKE_DECISION", 1],
      ["COMPLETE_OBJECTIVE", 203],
      ["TRAVEL", 3],
      ["TRAVEL", 2],
      ["TRAVEL", 1],
    ], databases);
    state = advanceToNextMorning(state);
    state = await submitActions(state, [
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TALK", 18],
    ], databases);
    expect(state.mystery.delayedConsequences[0]).toMatchObject({
      consequenceId: "NIKO_GUARDED",
      status: "ACTIVE",
    });
    const repairLeads = await runPlayerSql(
      "SELECT action_type, target_id FROM available_mystery_trust_actions",
      state,
      databases,
    );
    expect(repairLeads.result[0].values).toEqual([["REPAIR_TRUST", 18]]);
    state = await submitAction(state, "REPAIR_TRUST", 18, databases);
    expect(state.relationships.find((entry) => entry.residentId === 18).trust).toBeGreaterThan(1);
    expect(state.mystery.delayedConsequences[0].status).toBe("RESOLVED");
    const followupOption = await runPlayerSql(
      "SELECT id FROM dialogue_options WHERE option_key = 'MYSTERY_NIKO_FOLLOWUP'",
      state,
      databases,
    );
    expect(followupOption.result[0].values).toEqual([[29]]);
    state = await submitAction(state, "DIALOGUE", 29, databases);
    expect(state.mystery.revelations.map((entry) => entry.revelationId)).toEqual([301, 302, 303]);
    expect(state.socialHistory.some((entry) =>
      entry.actionType === "MYSTERY_TRUST_REPAIR" &&
      entry.outcome === "ACKNOWLEDGED_PRIVACY_CONCERN")).toBe(true);
    expect(validateSave(state)).toBe(true);
  });

  it("uses the misleading account and Selya's route for the private delayed follow-up", async () => {
    let state = createInitialGameState();
    const databases = createDatabases(state);
    state = await submitActions(state, [
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TALK", 18],
      ["START_MYSTERY", 3],
      ["INVESTIGATE", 101],
      ["EXAMINE_EVIDENCE", 101],
      ["COMPLETE_OBJECTIVE", 201],
      ["LISTEN_GOSSIP", 6],
      ["TRAVEL", 2],
      ["TRAVEL", 1],
      ["TRAVEL", 13],
      ["TALK", 13],
      ["VERIFY_RUMOR", 6],
      ["COMPLETE_OBJECTIVE", 202],
      ["TRAVEL", 1],
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TALK", 3],
      ["LISTEN_GOSSIP", 10],
      ["DIALOGUE", 28],
      ["TALK", 18],
      ["VERIFY_RUMOR", 10],
    ], databases);
    expect(state.mystery.evidence.find((entry) => entry.evidenceId === 107)).toMatchObject({
      status: "VERIFIED",
      sourceGossipId: 10,
    });
    expect(state.gossipDiscoveries.find((entry) => entry.gossipId === 10).status).toBe("verified");

    state = await submitActions(state, [
      ["REVEAL_STORY", 301],
      ["CONNECT_EVIDENCE", 2],
      ["REVEAL_STORY", 302],
      ["TRAVEL", 2],
      ["TRAVEL", 1],
      ["TRAVEL", 13],
      ["TALK", 13],
      ["MAKE_DECISION", 2],
      ["COMPLETE_OBJECTIVE", 203],
      ["TRAVEL", 1],
      ["SLEEP", 1],
    ], databases);
    state = advanceToNextMorning(state);
    state = await submitActions(state, [
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TALK", 18],
    ], databases);
    expect(state.mystery.delayedConsequences[0]).toMatchObject({
      consequenceId: "NIKO_FOLLOW_UP",
      status: "ACTIVE",
    });
    expect(state.conversationHistory.at(-1).message).toContain("nameless correction");
    const followupOption = await runPlayerSql(
      "SELECT id FROM dialogue_options WHERE option_key = 'MYSTERY_NIKO_FOLLOWUP'",
      state,
      databases,
    );
    expect(followupOption.result[0].values).toEqual([[29]]);
    state = await submitAction(state, "DIALOGUE", 29, databases);
    expect(state.mystery.delayedConsequences[0].status).toBe("RESOLVED");
    expect(state.mystery.revelations[1].interpretation).toContain("Selya's note");
    const finalGossip = await runPlayerSql(
      "SELECT gossip_id FROM available_gossip",
      state,
      databases,
    );
    expect(finalGossip.result[0].values).toContainEqual([11]);
    expect(validateSave(state)).toBe(true);
  });

  it("supports the alternate verified-resident path and keeps its private decision in history", async () => {
    let state = createInitialGameState();
    const databases = createDatabases(state);
    for (const [actionType, targetId] of [
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TALK", 18],
      ["START_MYSTERY", 3],
      ["INVESTIGATE", 101],
      ["EXAMINE_EVIDENCE", 101],
      ["COMPLETE_OBJECTIVE", 201],
      ["LISTEN_GOSSIP", 6],
      ["TRAVEL", 2],
      ["TRAVEL", 1],
      ["TRAVEL", 13],
      ["TALK", 13],
      ["VERIFY_RUMOR", 6],
    ]) {
      state = await submitAction(state, actionType, targetId, databases);
    }
    expect(state.mystery.evidence.find((entry) => entry.evidenceId === 103).status).toBe("VERIFIED");
    expect(state.gossipDiscoveries.find((entry) => entry.gossipId === 6).status).toBe("verified");
    state = await submitAction(state, "COMPLETE_OBJECTIVE", 202, databases);
    for (const locationId of [1, 2, 3]) {
      state = await submitAction(state, "TRAVEL", locationId, databases);
    }
    state = await submitAction(state, "CONNECT_EVIDENCE", 2, databases);
    for (const locationId of [2, 1, 13]) {
      state = await submitAction(state, "TRAVEL", locationId, databases);
    }
    state = await submitAction(state, "TALK", 13, databases);
    state = await submitAction(state, "MAKE_DECISION", 2, databases);
    const branchGossip = await runPlayerSql(
      "SELECT gossip_id FROM available_gossip",
      state,
      databases,
    );
    expect(branchGossip.result[0].values).toContainEqual([9]);
    const privateResponse = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('DIALOGUE', 27)",
      state,
      databases,
    );
    expect(privateResponse.message).toContain("after midnight");
    state = privateResponse.state;
    state = await submitAction(state, "LISTEN_GOSSIP", 9, databases);
    state = await submitAction(state, "COMPLETE_OBJECTIVE", 203, databases);

    expect(state.mystery).toMatchObject({
      status: "COMPLETED",
      outcome: "PRIVATE_REPAIR",
      route: "QUIET_RESIDENT_NOTE",
    });
    expect(state.socialHistory.find((entry) => entry.actionType === "MYSTERY_DECISION")).toMatchObject({
      actionType: "MYSTERY_DECISION",
      residentId: 13,
      outcome: "PRIVATE_REPAIR",
    });
    expect(validateSave(state)).toBe(true);
  });

  it("supports the evening witness alternative without making the main quest a prerequisite", async () => {
    let state = createInitialGameState();
    const databases = createDatabases(state);
    for (const [actionType, targetId] of [
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TALK", 18],
      ["START_MYSTERY", 3],
      ["INVESTIGATE", 101],
      ["EXAMINE_EVIDENCE", 101],
      ["COMPLETE_OBJECTIVE", 201],
      ["INVESTIGATE", 107],
      ["EXAMINE_EVIDENCE", 107],
      ["REVEAL_STORY", 301],
      ["TRAVEL", 2],
      ["TRAVEL", 1],
      ["SLEEP", 1],
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TRAVEL", 9],
      ["TALK", 10],
      ["LISTEN_GOSSIP", 7],
      ["TRAVEL", 8],
      ["TRAVEL", 5],
      ["TALK", 11],
      ["VERIFY_RUMOR", 7],
    ]) {
      state = await submitAction(state, actionType, targetId, databases);
    }
    expect(state.mystery.evidence.find((entry) => entry.evidenceId === 106).status).toBe("VERIFIED");
    state = await submitAction(state, "COMPLETE_OBJECTIVE", 202, databases);
    state = await submitAction(state, "TRAVEL", 3, databases);
    state = await submitAction(state, "CONNECT_EVIDENCE", 3, databases);
    state = await submitAction(state, "REVEAL_STORY", 302, databases);
    expect(state.mystery.revelations[1].interpretation).toContain("Pilo's verified memory");
    state = await submitAction(state, "TRAVEL", 5, databases);
    state = await submitAction(state, "MAKE_DECISION", 1, databases);
    state = await submitAction(state, "COMPLETE_OBJECTIVE", 203, databases);

    expect(state.mystery).toMatchObject({
      status: "COMPLETED",
      outcome: "PUBLIC_DISCLOSURE",
      route: "WITNESS_ACCOUNT",
    });
    expect(state.quest.status).toBe("available");
    expect(validateSave(state)).toBe(true);
  });

  it("reaches and reads the evidence-backed public ending without stopping sandbox play", async () => {
    let state = createInitialGameState();
    const databases = createDatabases(state);
    expect((await runPlayerSql(
      "SELECT ending_id FROM available_mystery_endings",
      state,
      databases,
    )).result[0].values).toEqual([]);
    await expect(runPlayerSql(
      "SELECT * FROM mystery_ending_catalog",
      state,
      databases,
    )).rejects.toThrow("no such table");

    state = await buildFullyRevealedPrivateMystery(databases);
    const available = await runPlayerSql(
      "SELECT ending_id, choice_label FROM available_mystery_endings ORDER BY ending_id",
      state,
      databases,
    );
    expect(available.result[0].values).toEqual([
      [401, "Present the corroborated account publicly"],
      [402, "Resolve the verified account privately"],
    ]);

    const previousNikoTrust = state.relationships.find((entry) => entry.residentId === 18).trust;
    state = await submitAction(state, "CHOOSE_ENDING", 401, databases);
    expect(state.mystery.ending).toMatchObject({
      status: "REACHED",
      endingId: 401,
      finalChoiceId: 401,
      snapshot: {
        evidence: expect.arrayContaining([expect.objectContaining({ evidenceId: 107 })]),
        revelationIds: [301, 302, 303],
      },
    });
    expect(state.relationships.find((entry) => entry.residentId === 18).trust)
      .toBeGreaterThan(previousNikoTrust);
    expect(state.socialHistory.some((entry) =>
      entry.actionType === "ENDING_DECISION" && entry.outcome === "ENDING_401")).toBe(true);
    expect(validateSave(state)).toBe(true);
    await expect(submitAction(state, "CHOOSE_ENDING", 402, databases))
      .rejects.toThrow("not available");

    const reached = await runPlayerSql(
      "SELECT ending_id, title, outcome, status FROM my_mystery_ending",
      state,
      databases,
    );
    expect(reached.result[0].values).toEqual([[401, "The Truth Revealed", "PUBLIC_CORRECTION", "REACHED"]]);
    expect((await runPlayerSql(
      "SELECT ending_id FROM available_mystery_endings",
      state,
      databases,
    )).result[0].values).toEqual([]);
    await expect(runPlayerSql(
      "UPDATE my_mystery_ending SET status = 'VIEWED'",
      state,
      databases,
    )).rejects.toThrow("Only SELECT");
    await expect(submitAction(state, "VIEW_EPILOGUE", 402, databases))
      .rejects.toThrow("unread epilogue");

    state = await submitAction(state, "VIEW_EPILOGUE", 401, databases);
    expect(state.mystery.ending.status).toBe("VIEWED");
    expect(state.mystery.ending.epilogueText).toContain("Selya's note");
    expect(state.mystery.ending.epilogueText).toContain("Evidence recorded at the ending");
    const epilogue = await runPlayerSql(
      "SELECT epilogue FROM my_mystery_epilogue",
      state,
      databases,
    );
    expect(epilogue.result[0].values[0][0]).toBe(state.mystery.ending.epilogueText);
    expect(validateSave(state)).toBe(true);

    const reaction = await submitAction(state, "TALK", 18, databases);
    expect(reaction.conversationHistory.at(-1).message).toContain("public register now separates");
    state = await submitAction(reaction, "TRAVEL", 2, databases);
    state = await submitAction(state, "BUY_ITEM", 1, databases);
    expect(state.inventory.some((entry) => entry.quantity > 0)).toBe(true);
    expect(state.mystery.ending.status).toBe("VIEWED");
    expect(validateSave(state)).toBe(true);
  });

  it("offers the quiet resolution from the same verified journey and records its distinct outcome", async () => {
    const databases = createDatabases();
    let state = await buildFullyRevealedPrivateMystery(databases);
    state = await submitAction(state, "CHOOSE_ENDING", 402, databases);
    expect(state.mystery.ending).toMatchObject({
      status: "REACHED",
      endingId: 402,
    });
    expect(state.socialHistory.some((entry) =>
      entry.actionType === "ENDING_DECISION" && entry.outcome === "ENDING_402")).toBe(true);
    const ending = await runPlayerSql(
      "SELECT title, outcome, consequences FROM my_mystery_ending",
      state,
      databases,
    );
    expect(ending.result[0].values).toEqual([[
      "The Quiet Resolution",
      "PRIVATE_CORRECTION",
      expect.stringContaining("control over their private account"),
    ]]);
    expect(validateSave(state)).toBe(true);
  });

  it("reaches the public ending through the verified witness route and delayed trust repair", async () => {
    const databases = createDatabases();
    let state = await submitActions(createInitialGameState(), [
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TALK", 18],
      ["START_MYSTERY", 3],
      ["INVESTIGATE", 101],
      ["EXAMINE_EVIDENCE", 101],
      ["COMPLETE_OBJECTIVE", 201],
      ["INVESTIGATE", 107],
      ["EXAMINE_EVIDENCE", 107],
      ["REVEAL_STORY", 301],
      ["TRAVEL", 2],
      ["TRAVEL", 1],
      ["SLEEP", 1],
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TRAVEL", 9],
      ["TALK", 10],
      ["LISTEN_GOSSIP", 7],
      ["TRAVEL", 8],
      ["TRAVEL", 5],
      ["TALK", 11],
      ["VERIFY_RUMOR", 7],
      ["COMPLETE_OBJECTIVE", 202],
      ["TRAVEL", 3],
      ["CONNECT_EVIDENCE", 3],
      ["REVEAL_STORY", 302],
      ["TRAVEL", 5],
      ["MAKE_DECISION", 1],
      ["COMPLETE_OBJECTIVE", 203],
      ["TRAVEL", 3],
      ["TRAVEL", 2],
      ["TRAVEL", 1],
    ], databases);
    state = advanceToNextMorning(state);
    state = await submitActions(state, [
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TALK", 18],
      ["REPAIR_TRUST", 18],
      ["REVEAL_STORY", 303],
      ["CHOOSE_ENDING", 401],
    ], databases);

    expect(state.mystery.route).toBe("WITNESS_ACCOUNT");
    expect(state.mystery.ending).toMatchObject({
      status: "REACHED",
      endingId: 401,
      snapshot: {
        evidence: expect.arrayContaining([expect.objectContaining({ evidenceId: 106 })]),
        revelationIds: [301, 302, 303],
      },
    });
    expect(validateSave(state)).toBe(true);
  });

  it("records a plausible wrong conclusion and allows later evidence to challenge it", async () => {
    const databases = createDatabases();
    let state = await submitActions(createInitialGameState(), [
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TALK", 18],
      ["START_MYSTERY", 3],
      ["INVESTIGATE", 101],
      ["EXAMINE_EVIDENCE", 101],
      ["COMPLETE_OBJECTIVE", 201],
      ["TRAVEL", 5],
      ["TRAVEL", 6],
      ["TRAVEL", 1],
      ["TRAVEL", 11],
      ["INVESTIGATE", 102],
      ["EXAMINE_EVIDENCE", 102],
      ["COMPLETE_OBJECTIVE", 202],
      ["TRAVEL", 1],
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["CONNECT_EVIDENCE", 1],
      ["TRAVEL", 5],
      ["MAKE_DECISION", 1],
      ["COMPLETE_OBJECTIVE", 203],
    ], databases);
    const choices = await runPlayerSql(
      "SELECT ending_id FROM available_mystery_endings ORDER BY ending_id",
      state,
      databases,
    );
    expect(choices.result[0].values).toEqual([[403], [404]]);

    state = await submitAction(state, "CHOOSE_ENDING", 403, databases);
    state = await submitAction(state, "VIEW_EPILOGUE", 403, databases);
    expect(state.mystery.ending.epilogueText).toContain("did not prove who prepared the copy");
    expect(state.mystery.ending.epilogueText).not.toContain("Niko's initials");
    const endingSnapshot = state.mystery.ending.snapshot;
    state = await submitActions(state, [
      ["TRAVEL", 3],
      ["INVESTIGATE", 107],
      ["EXAMINE_EVIDENCE", 107],
    ], databases);
    expect(state.mystery.ending.snapshot).toEqual(endingSnapshot);
    expect(state.mystery.evidence.some((entry) => entry.evidenceId === 107)).toBe(true);
    expect((await runPlayerSql(
      "SELECT revelation_id FROM available_mystery_revelation_leads",
      state,
      databases,
    )).result[0].values).toContainEqual([301]);
    expect(validateSave(state)).toBe(true);
  });

  it("allows an unfinished ending early and keeps optional evidence and sandbox actions available", async () => {
    const databases = createDatabases();
    let state = await submitActions(createInitialGameState(), [
      ["TRAVEL", 2],
      ["TRAVEL", 3],
      ["TALK", 18],
      ["START_MYSTERY", 3],
    ], databases);
    const decisions = await runPlayerSql(
      "SELECT ending_id, choice_label FROM available_mystery_endings",
      state,
      databases,
    );
    expect(decisions.result[0].values).toEqual([[404, "Set the investigation aside"]]);
    state = await submitAction(state, "CHOOSE_ENDING", 404, databases);
    expect(state.mystery.ending.status).toBe("REACHED");
    expect(validateSave(state)).toBe(true);
    state = await submitAction(state, "TRAVEL", 2, databases);
    state = await submitAction(state, "BUY_ITEM", 1, databases);
    expect(state.inventory.some((entry) => entry.quantity > 0)).toBe(true);
    expect(state.mystery.ending.endingId).toBe(404);
  });

  it("rejects distant residents and dialogue options from another conversation", () => {
    const state = createInitialGameState();
    expect(() => resolveAction("TALK", 1, state)).toThrow("at Sari-Sari Store right now");
    const atStore = { ...state, character: { ...state.character, locationId: 2 } };
    const mariaTalk = resolveAction("TALK", 1, atStore).state;
    expect(() => resolveAction("DIALOGUE", 4, mariaTalk)).toThrow("offers that dialogue option");
    expect(() => resolveAction("DIALOGUE", 999, mariaTalk)).toThrow("does not exist");
  });

  it("travels through new places and exposes only the present resident's dialogue", async () => {
    let state = createInitialGameState();
    for (const locationId of [11, 12, 2, 1, 13, 6, 5, 8, 15, 14]) {
      state = resolveAction("TRAVEL", locationId, state).state;
    }
    expect(state.character.locationId).toBe(14);
    expect(() => resolveAction("TRAVEL", 9, state)).toThrow("not connected");
    const databases = createDatabases(state);
    const publicResidents = await runPlayerSql(
      "SELECT id, name, location_id FROM residents",
      state,
      databases,
    );
    expect(publicResidents.result[0].values).toEqual([[14, "Emil", 14]]);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TALK', 15)",
      state,
      databases,
    )).rejects.toThrow("at Boarding House right now");

    const greeting = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TALK', 14)",
      state,
      databases,
    );
    expect(greeting.message).toContain("Emil:");
    const options = await runPlayerSql("SELECT id, prompt FROM dialogue_options", greeting.state, databases);
    expect(options.result[0].values).toEqual([[16, "Ask Emil about the café"]]);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('DIALOGUE', 17)",
      greeting.state,
      databases,
    )).rejects.toThrow("offers that dialogue option");
    const response = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('DIALOGUE', 16)",
      greeting.state,
      databases,
    );
    expect(response.message).toContain("this café is a place to talk");
  });

  it("supports Maria's store information through her existing dialogue flow", () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    const welcome = resolveAction("TALK", 1, state);
    expect(welcome.message).toContain("everyday essentials for sale");
    state = welcome.state;
    const storeInformation = resolveAction("DIALOGUE", 7, state);
    expect(storeInformation.message).toContain("half price");
    expect(storeInformation.state.conversationHistory.at(-1).type).toBe("DIALOGUE");
  });

  it("limits ordinary relationship gains to once per day and enforces personal dialogue gates", () => {
    let state = createInitialGameState();
    state.character.locationId = 2;
    state = resolveAction("TALK", 1, state).state;
    expect(state.relationships[0]).toMatchObject({ score: 1, trust: 1, lastRelationshipGainDay: 1 });
    state = resolveAction("TALK", 1, state).state;
    expect(state.relationships[0]).toMatchObject({ score: 1, trust: 1 });
    expect(() => resolveAction("DIALOGUE", 21, state)).toThrow("closer relationship");

    state.day = 2;
    state = resolveAction("TALK", 1, state).state;
    expect(state.relationships[0]).toMatchObject({ score: 2, trust: 2, lastRelationshipGainDay: 2 });

    const trustedState = {
      ...state,
      relationships: state.relationships.map((relationship) => relationship.residentId === 1
        ? { ...relationship, score: 10, friendshipStatus: "Acquaintance" }
        : relationship),
    };
    expect(() => resolveAction("DIALOGUE", 21, trustedState)).not.toThrow();
  });

  it("uses validated SQL actions for gossip and exposes only safe discovered social data", async () => {
    let state = createInitialGameState();
    const databases = createDatabases(state);
    for (const locationId of [2, 3]) {
      const travel = await runPlayerSql(
        `INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', ${locationId})`,
        state,
        databases,
      );
      state = travel.state;
    }

    const available = await runPlayerSql(
      "SELECT gossip_id, title, source_name, reliability, discovery_status FROM available_gossip",
      state,
      databases,
    );
    expect(available.result[0].values).toContainEqual([
      4,
      "Niko's community notices",
      "Kapitan Ramon",
      "HIGH",
      "unknown",
    ]);
    expect(available.result[0].columns).not.toContain("content");
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('LISTEN_GOSSIP', 4)",
      state,
      databases,
    )).rejects.toThrow("Talk to Kapitan Ramon");

    const talk = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TALK', 3)",
      state,
      databases,
    );
    state = talk.state;
    const listen = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('LISTEN_GOSSIP', 4)",
      state,
      databases,
    );
    state = listen.state;
    expect(listen.message).toContain("duplicate copies of public community notices");
    expect(state.gossipDiscoveries).toMatchObject([{ gossipId: 4, status: "heard" }]);

    const heard = await runPlayerSql(
      "SELECT gossip_id, content, verification_status FROM my_gossip",
      state,
      databases,
    );
    expect(heard.result[0].values[0]).toEqual([
      4,
      GOSSIP_CATALOG.find((gossip) => gossip.id === 4).content,
      "heard",
    ]);
    const relationships = await runPlayerSql(
      "SELECT resident_id, name FROM my_relationships ORDER BY resident_id",
      state,
      databases,
    );
    expect(relationships.result[0].values.map(([id]) => id)).toEqual([3]);
    await expect(runPlayerSql("SELECT * FROM gossip_catalog", state, databases))
      .rejects.toThrow("no such table");
  });

  it("requires the rumor source, a present verifier, and configured evidence location", () => {
    let state = createInitialGameState();
    state.character.locationId = 9;
    state.minutes = 1080;
    state = resolveAction("TALK", 10, state).state;
    expect(() => resolveAction("LISTEN_GOSSIP", 3, state)).toThrow("Talk to Emil");
    state = resolveAction("LISTEN_GOSSIP", 1, state).state;
    expect(() => resolveAction("ASK_ABOUT", 1, state)).toThrow("has no information");
    state = resolveAction("TRAVEL", 8, state).state;
    state = resolveAction("TRAVEL", 5, state).state;
    state = resolveAction("TALK", 5, state).state;
    state = resolveAction("ASK_ABOUT", 1, state).state;
    expect(state.gossipDiscoveries[0]).toMatchObject({ status: "questioned", questionedBy: [5] });
    expect(() => resolveAction("INVESTIGATE_GOSSIP", 1, state)).toThrow("Riverside");
    state = resolveAction("TRAVEL", 2, state).state;
    state = resolveAction("TRAVEL", 1, state).state;
    state = resolveAction("TRAVEL", 11, state).state;
    state = resolveAction("INVESTIGATE_GOSSIP", 1, state).state;
    expect(state.gossipDiscoveries[0].status).toBe("disproven");
  });

  it("keeps quest-gated gossip hidden until accepted and verifies it from a discovered clue", () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("TALK", 1, state).state;
    expect(() => resolveAction("LISTEN_GOSSIP", 5, state)).toThrow("Accept Aling Maria's request");

    state = resolveAction("ACCEPT_QUEST", 1, state).state;
    state = resolveAction("DIALOGUE", 1, state).state;
    state = resolveAction("LISTEN_GOSSIP", 5, state).state;
    expect(state.gossipDiscoveries[0].status).toBe("heard");
    state = resolveAction("TRAVEL", 5, state).state;
    expect(state.discoveries.clueIds).toContain(1);
    expect(state.gossipDiscoveries[0].status).toBe("verified");
  });

  it("calculates centralized location danger from period, shelter, weather, and hiding", () => {
    expect(getDangerStatus(1, 1260, "STORMY").dangerLevel).toBe("SAFE");
    expect(getDangerStatus(5, 1260, "SUNNY").dangerLevel).toBe("LOW");
    expect(getDangerStatus(11, 1260, "SUNNY").dangerLevel).toBe("HIGH");
    expect(getDangerStatus(11, 1260, "STORMY").dangerLevel).toBe("HIGH");
    expect(getDangerStatus(11, 1260, "STORMY", true)).toMatchObject({
      dangerLevel: "MODERATE",
      hidingAvailable: true,
      safeToEnter: true,
    });
    expect(getDangerStatus(4, 1260, "SUNNY").hidingAvailable).toBe(false);
  });

  it("triggers deterministic nighttime encounters and validates hide/leave exposure outcomes", () => {
    let daytime = createInitialGameState();
    daytime.character.locationId = 1;
    daytime = resolveAction("TRAVEL", 11, daytime).state;
    expect(daytime.safety.activeEncounter).toBeNull();

    let state = createInitialGameState();
    state.minutes = 1260;
    state.weather = getWeatherAt(state.day, state.minutes).id;
    state = resolveAction("TRAVEL", 11, state).state;
    expect(state.safety.activeEncounter).toMatchObject({
      locationId: 11,
      type: "SUSPICIOUS_ACTIVITY",
      startedDay: 1,
    });
    expect(state.safety.encounterHistory).toHaveLength(1);
    expect(() => resolveAction("HIDE", 5, state)).toThrow("current location");

    state = resolveAction("HIDE", 11, state).state;
    expect(state.safety).toMatchObject({ isHiding: true, hidingLocationId: 11 });
    expect(getDangerStatus(11, state.minutes, state.weather, true).dangerLevel).toBe("MODERATE");
    expect(() => resolveAction("HIDE", 11, state)).toThrow("already hiding");
    state = resolveAction("STOP_HIDING", 11, state).state;
    expect(state.safety).toMatchObject({ isHiding: false, hidingLocationId: null });
    expect(() => resolveAction("STOP_HIDING", 11, state)).toThrow("not hiding");

    state.inventory = [{ item_name: "Bread", quantity: 8, product_id: 4 }];
    const energyBeforeEncounter = state.character.energy;
    for (let index = 0; index < 6; index += 1) {
      state.character.hunger = 50;
      state = resolveAction("EAT_ITEM", 4, state).state;
    }
    expect(state.safety.activeEncounter).toBeNull();
    expect(state.safety.encounterHistory[0]).toMatchObject({ outcome: "exposed" });
    expect(state.character.energy).toBe(energyBeforeEncounter - 3);
    expect(state.safety.encounterHistory[0].endedMinutes).toBeDefined();
  });

  it("lets a hidden character safely wait out a deterministic encounter", () => {
    let state = createInitialGameState();
    state.minutes = 1260;
    state.weather = getWeatherAt(state.day, state.minutes).id;
    state = resolveAction("TRAVEL", 11, state).state;
    const energyBeforeEncounter = state.character.energy;
    state = resolveAction("HIDE", 11, state).state;
    state.inventory = [{ item_name: "Bread", quantity: 8, product_id: 4 }];
    for (let index = 0; index < 6; index += 1) {
      state.character.hunger = 50;
      state = resolveAction("EAT_ITEM", 4, state).state;
    }
    expect(state.safety.activeEncounter).toBeNull();
    expect(state.safety.encounterHistory[0]).toMatchObject({ outcome: "avoided" });
    expect(state.character.energy).toBe(energyBeforeEncounter);
    expect(state.safety.isHiding).toBe(true);
  });

  it("exposes safe SQL danger projections and prevents repeat encounters in one location-day", async () => {
    let state = createInitialGameState();
    state.minutes = 1260;
    state.weather = getWeatherAt(state.day, state.minutes).id;
    state = resolveAction("TRAVEL", 11, state).state;
    const databases = createDatabases(state);
    const safety = await runPlayerSql(
      "SELECT location_name, danger_level, hiding_available FROM location_safety WHERE location_id = 11",
      state,
      databases,
    );
    expect(safety.result[0].values).toEqual([["Riverside", "HIGH", 1]]);
    const encounterRows = await runPlayerSql("SELECT title FROM encounter_status", state, databases);
    expect(encounterRows.result[0].values).toEqual([["Unfamiliar figures nearby"]]);
    await expect(runPlayerSql("SELECT * FROM player_safety", state, databases))
      .rejects.toThrow("no such table");
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('HIDE', 5)",
      state,
      databases,
    )).rejects.toThrow("current location");

    state = resolveAction("TRAVEL", 12, state).state;
    state = resolveAction("TRAVEL", 11, state).state;
    expect(state.safety.encounterHistory).toHaveLength(1);
    expect(state.safety.activeEncounter).toBeNull();
  });

  it("validates job acceptance, workplace, active employment, and leaving", () => {
    let state = createInitialGameState();
    expect(() => resolveAction("ACCEPT_JOB", 1, state)).toThrow("Accept Market Helper at its workplace");
    expect(() => resolveAction("ACCEPT_JOB", 99, state)).toThrow("job does not exist");
    expect(() => resolveAction("WORK", 1, state)).toThrow("Accept a job before working");
    expect(() => resolveAction("LEAVE_JOB", 1, state)).toThrow("Accept a job before working");

    state = resolveAction("TRAVEL", 6, state).state;
    state = resolveAction("ACCEPT_JOB", 1, state).state;
    expect(() => resolveAction("ACCEPT_JOB", 2, state)).toThrow("Leave your current job");
    expect(() => resolveAction("WORK", 2, state)).toThrow("does not match your current employment");
    state = resolveAction("TRAVEL", 1, state).state;
    expect(() => resolveAction("WORK", 1, state)).toThrow("assigned workplace");
    state = resolveAction("LEAVE_JOB", 1, state).state;
    expect(state.currentEmployment).toBeNull();
    expect(state.employmentHistory[0]).toMatchObject({ jobId: 1, endDay: 1 });
    expect(() => resolveAction("WORK", 1, state)).toThrow("Accept a job before working");
  });

  it("enforces work energy, shift, and daily session limits", () => {
    let state = resolveAction("TRAVEL", 6, createInitialGameState()).state;
    state = resolveAction("ACCEPT_JOB", 1, state).state;

    const tired = structuredClone(state);
    tired.character.energy = 19;
    expect(() => resolveAction("WORK", 1, tired)).toThrow("at least 20 energy");

    const late = structuredClone(state);
    late.minutes = 17 * 60;
    expect(() => resolveAction("WORK", 1, late)).toThrow("finish within");

    for (let index = 0; index < 4; index += 1) {
      state = resolveAction("WORK", 1, state).state;
    }
    expect(state.workSessions).toHaveLength(4);
    expect(state.character.money).toBe(980);
    expect(state.character.energy).toBe(15);
    expect(() => resolveAction("WORK", 1, state)).toThrow("daily work-session limit");
  });

  it("blocks demanding actions at severe exhaustion and archives no fatal travel", () => {
    let state = resolveAction("TRAVEL", 6, createInitialGameState()).state;
    state = resolveAction("ACCEPT_JOB", 1, state).state;
    state.character.energy = 5;
    const beforeWork = structuredClone(state);
    expect(() => resolveAction("WORK", 1, state)).toThrow("at least 20 energy");
    expect(state).toEqual(beforeWork);

    const endangered = createInitialGameState();
    endangered.character.health = 5;
    endangered.character.hunger = 90;
    endangered.survival.severeHungerMinutes = 119;
    const death = resolveAction("TRAVEL", 2, endangered);
    expect(death.state).toMatchObject({
      character: { health: 0, locationId: 1 },
      survival: { deathCause: "severe hunger" },
    });
    expect(death.message).toContain("life ended from severe hunger");
  });

  it.each([
    ["insufficient money", (state) => { state.character.money = 10; }, "need ₱12", "BUY_ITEM", 4],
    ["out of stock", (state) => { state.storeInventory[0].stock = 0; }, "out of stock", "BUY_ITEM", 1],
    ["missing inventory", () => {}, "only buy back Bottled Water", "SELL_ITEM", 1],
    ["unknown product", () => {}, "product does not exist", "BUY_ITEM", 99],
    ["sale outside store", (state) => {
      state.character.locationId = 1;
      state.inventory = [{ item_name: "Bottled Water", quantity: 1, product_id: 1 }];
      state.storeTransactions = [{
        id: 1, actionType: "BUY_ITEM", productId: 1, locationId: 2, quantity: 1,
        unitPricePesos: 15, totalPricePesos: 15, day: 1, minutes: 480,
      }];
      state.storeInventory[0].stock -= 1;
      state.character.money -= 15;
    }, "only at Aling Maria", "SELL_ITEM", 1],
  ])("rejects %s without mutating state", (_name, prepare, message, actionType, targetId) => {
    const state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    prepare(state);
    const before = structuredClone(state);
    expect(() => resolveAction(actionType, targetId, state)).toThrow(message);
    expect(state).toEqual(before);
  });
});

describe("Phase 3.5 SQL activities", () => {
  it("fishes only at the Riverside, obeys weather and daily limits, and records deterministic costs", async () => {
    let state = createInitialGameState({ seed: 0 });
    const databases = createDatabases(state);
    await expect(submitAction(state, "FISH", 11, databases)).rejects.toThrow("only fish at the Riverside");
    state = await submitAction(state, "TRAVEL", 11, databases);
    const spot = await runPlayerSql(
      "SELECT is_current_location, is_available FROM available_fishing_spots WHERE spot_id = 11",
      state,
      databases,
    );
    expect(spot.result[0].values).toEqual([[1, 1]]);

    state = await submitAction(state, "FISH", 11, databases);
    expect(state.fishingHistory[0]).toMatchObject({
      locationId: 11,
      startDay: 1,
      startMinutes: 500,
      weatherId: "SUNNY",
      outcome: "CAUGHT",
    });
    expect(state.character.energy).toBe(87);
    expect(state.minutes).toBe(530);
    expect(state.inventory).toContainEqual({
      item_name: "Fresh Fish",
      quantity: 1,
      product_id: null,
    });
    expect(databases.privateDb.exec("SELECT outcome FROM fishing_history")[0].values)
      .toEqual([["CAUGHT"]]);
    expect((await runPlayerSql(
      "SELECT outcome FROM my_fishing_history",
      state,
      databases,
    )).result[0].values).toEqual([["CAUGHT"]]);
    await expect(runPlayerSql(
      "UPDATE my_fishing_history SET outcome = 'CAUGHT'",
      state,
      databases,
    )).rejects.toThrow("Only SELECT");
    state = await submitAction(state, "FISH", 11, databases);
    state = await submitAction(state, "FISH", 11, databases);
    await expect(submitAction(state, "FISH", 11, databases))
      .rejects.toThrow("limit of 3");
    expect(state.fishingHistory).toHaveLength(3);
    expect(validateSave(state)).toBe(true);

    const rainyState = {
      ...createInitialGameState({ seed: 0 }),
      day: 2,
      minutes: 720,
      weather: "RAINY",
      character: { ...createInitialGameState({ seed: 0 }).character, locationId: 11 },
    };
    const rainyDatabases = createDatabases(rainyState);
    await expect(submitAction(rainyState, "FISH", 11, rainyDatabases))
      .rejects.toThrow("paused during rain");

    let failedCatch = createInitialGameState({ seed: 2 });
    const failedCatchDatabases = createDatabases(failedCatch);
    failedCatch = await submitAction(failedCatch, "TRAVEL", 11, failedCatchDatabases);
    failedCatch = await submitAction(failedCatch, "FISH", 11, failedCatchDatabases);
    expect(failedCatch.fishingHistory[0].outcome).toBe("NO_CATCH");
    expect(failedCatch.inventory).toEqual([]);
    expect(failedCatch.character.health).toBe(100);
    expect(failedCatch.character.energy).toBe(87);
    expect(validateSave(failedCatch)).toBe(true);
  });

  it("cooks and eats a recipe through SQL, rejects missing ingredients, and rolls back failed commits", async () => {
    let state = createInitialGameState();
    const wrongLocation = {
      ...state,
      character: { ...state.character, locationId: 2 },
    };
    expect(() => resolveAction("COOK", 1, wrongLocation)).toThrow("only cook");
    state = await submitActions(state, [
      ["TRAVEL", 2],
      ["BUY_ITEM", 3],
      ["TRAVEL", 1],
    ], createDatabases(state));
    const databases = createDatabases(state);
    const recipes = await runPlayerSql(
      "SELECT recipe_id, output_name FROM available_recipes ORDER BY recipe_id",
      state,
      databases,
    );
    expect(recipes.result[0].values).toEqual([
      [1, "Cooked Fish"],
      [2, "Rice Meal"],
      [3, "Fish and Rice Meal"],
    ]);

    databases.privateDb.run(`CREATE TRIGGER reject_cooking
      BEFORE INSERT ON cooking_history
      BEGIN SELECT RAISE(ABORT, 'test cooking failure'); END;`);
    const failedCooking = submitAction(state, "COOK", 2, databases);
    await expect(failedCooking).rejects.toThrow("no changes were saved");
    await expect(failedCooking).rejects.not.toThrow("test cooking failure");
    expect(state.inventory).toContainEqual({
      item_name: "Rice (1 kg)",
      quantity: 1,
      product_id: 3,
    });
    expect(databases.privateDb.exec("SELECT item_name, quantity FROM inventory")[0].values)
      .toEqual([["Rice (1 kg)", 1]]);
    expect(databases.queryDb.exec("SELECT item_name, quantity FROM inventory")[0].values)
      .toEqual([["Rice (1 kg)", 1]]);
    databases.privateDb.run("DROP TRIGGER reject_cooking");

    state = await submitAction(state, "COOK", 2, databases);
    expect(state.inventory).toContainEqual({
      item_name: "Rice Meal",
      quantity: 1,
      product_id: null,
    });
    expect(state.cookingHistory[0].outputName).toBe("Rice Meal");
    expect(state.character.energy).toBe(85);
    state = await submitAction(state, "EAT_ITEM", 7, databases);
    expect(state.inventory).toEqual([]);
    expect(state.foodConsumptions[0].productId).toBe(7);
    expect(state.character.hunger).toBe(0);
    expect(validateSave(state)).toBe(true);

    const missingState = createInitialGameState();
    await expect(submitAction(missingState, "COOK", 1, createDatabases(missingState)))
      .rejects.toThrow("Fresh Fish");
  });

  it("cooks the combined fish-and-rice recipe and consumes both ingredients exactly once", async () => {
    let state = createInitialGameState({ seed: 0 });
    const databases = createDatabases(state);
    state = await submitActions(state, [
      ["TRAVEL", 11],
      ["FISH", 11],
      ["TRAVEL", 1],
      ["TRAVEL", 2],
      ["BUY_ITEM", 3],
      ["TRAVEL", 1],
      ["COOK", 3],
    ], databases);
    expect(state.inventory).toEqual([{
      item_name: "Fish and Rice Meal",
      quantity: 1,
      product_id: null,
    }]);
    expect(state.cookingHistory[0].recipeId).toBe(3);
    state = await submitAction(state, "EAT_ITEM", 8, databases);
    expect(state.inventory).toEqual([]);
    expect(state.foodConsumptions[0].productId).toBe(8);
    expect(validateSave(state)).toBe(true);
  });

  it("discovers, accepts, and completes an errand only with its item and available recipient", async () => {
    let state = createInitialGameState();
    const databases = createDatabases(state);
    expect((await runPlayerSql("SELECT errand_id FROM available_errands", state, databases))
      .result[0].values).toEqual([]);
    await expect(runPlayerSql("SELECT * FROM errand_catalog", state, databases))
      .rejects.toThrow("no such table");

    state = await submitActions(state, [
      ["TRAVEL", 2],
      ["TALK", 1],
    ], databases);
    expect((await runPlayerSql(
      "SELECT id, prompt FROM dialogue_options WHERE option_key = 'MARIA_ERRAND'",
      state,
      databases,
    )).result[0].values).toEqual([[30, "Ask Maria if anyone needs a small delivery"]]);
    state = await submitAction(state, "DIALOGUE", 30, databases);
    expect(state.errands[0].status).toBe("AVAILABLE");
    expect((await runPlayerSql(
      "SELECT errand_id, status, required_item FROM available_errands",
      state,
      databases,
    )).result[0].values).toEqual([[1, "AVAILABLE", "Bread"]]);

    state = await submitAction(state, "ACCEPT_ERRAND", 1, databases);
    await expect(submitAction(state, "COMPLETE_ERRAND", 1, databases))
      .rejects.toThrow("Deliver Bread at Residential Area");
    const afterHours = {
      ...state,
      minutes: 1100,
      weather: getWeatherAt(state.day, 1100).id,
      character: { ...state.character, locationId: 13 },
    };
    expect(() => resolveAction("COMPLETE_ERRAND", 1, afterHours))
      .toThrow("intended recipient is not available");
    state = await submitActions(state, [
      ["TRAVEL", 1],
      ["TRAVEL", 13],
    ], databases);
    await expect(submitAction(state, "COMPLETE_ERRAND", 1, databases))
      .rejects.toThrow("Bring one Bread");
    state = await submitActions(state, [
      ["TRAVEL", 1],
      ["TRAVEL", 2],
      ["BUY_ITEM", 4],
      ["TRAVEL", 1],
      ["TRAVEL", 13],
    ], databases);
    const previousMoney = state.character.money;
    state = await submitAction(state, "COMPLETE_ERRAND", 1, databases);
    expect(state.errands[0]).toMatchObject({
      status: "COMPLETED",
      completionApplied: true,
    });
    expect(state.character.money).toBe(previousMoney + 15);
    expect(state.inventory).toEqual([]);
    expect(state.relationships.find((entry) => entry.residentId === 1).score).toBe(1);
    expect(state.relationships.find((entry) => entry.residentId === 13).score).toBe(1);
    expect((await runPlayerSql(
      "SELECT event FROM my_errand_history WHERE errand_id = 1 ORDER BY event_id",
      state,
      databases,
    )).result[0].values).toEqual([["DISCOVERED"], ["ACCEPTED"], ["COMPLETED"]]);
    expect((await runPlayerSql(
      "SELECT errand_id FROM available_errands",
      state,
      databases,
    )).result[0].values).toEqual([]);
    await expect(submitAction(state, "COMPLETE_ERRAND", 1, databases))
      .rejects.toThrow("Accept this active errand");
    expect(validateSave(state)).toBe(true);
  });

  it("supports Mang Isko's distinct water delivery and preserves activity state for a fresh life", async () => {
    let state = createInitialGameState();
    const databases = createDatabases(state);
    state = await submitActions(state, [
      ["TRAVEL", 2],
      ["TRAVEL", 7],
      ["TALK", 8],
      ["DIALOGUE", 31],
      ["ACCEPT_ERRAND", 2],
      ["TRAVEL", 2],
      ["BUY_ITEM", 1],
      ["TRAVEL", 5],
      ["COMPLETE_ERRAND", 2],
    ], databases);
    expect(state.errands[1].status).toBe("COMPLETED");
    expect(state.character.money).toBe(503);
    expect(validateSave(state)).toBe(true);
    const newLife = createInitialGameState();
    expect(newLife.fishingHistory).toEqual([]);
    expect(newLife.cookingHistory).toEqual([]);
    expect(newLife.errands.every((entry) => entry.status === "HIDDEN")).toBe(true);
    expect(newLife.inventory).toEqual([]);
    expect(newLife.character.money).toBe(500);
  });
});

describe("protected SQLite state", () => {
  it("commits valid actions and leaves invalid actions untouched", () => {
    const databases = createDatabases();
    const initial = createInitialGameState();
    const traveled = applyAction(databases.privateDb, "TRAVEL", 2, initial);
    expect(traveled.state.character.locationId).toBe(2);
    expect(databases.privateDb.exec("SELECT location_id FROM player_status")[0].values[0][0]).toBe(2);
    expect(databases.privateDb.exec("SELECT action_type FROM player_actions")[0].values[0][0]).toBe("TRAVEL");

    expect(() => applyAction(databases.privateDb, "TRAVEL", 99, traveled.state)).toThrow("does not exist");
    expect(databases.privateDb.exec("SELECT location_id FROM player_status")[0].values[0][0]).toBe(2);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(1);
  });

  it("rolls back all protected updates when a database constraint rejects an action", () => {
    const { privateDb } = createDatabases();
    const invalidState = createInitialGameState();
    invalidState.character.money = -1;
    expect(() => syncProtectedDatabase(privateDb, invalidState)).toThrow("could not be saved");
    expect(privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(500);
    expect(privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
  });

  it("restores the public projection when protected action persistence fails", () => {
    const databases = createDatabases();
    const state = createInitialGameState();
    databases.privateDb.run("DELETE FROM player_quest_objectives WHERE objective_id = 5");
    expect(() => applyAction(
      databases.privateDb,
      "TRAVEL",
      2,
      state,
      databases.queryDb,
    )).toThrow("could not be saved");
    expect(databases.privateDb.exec("SELECT location_id FROM player_status")[0].values[0][0]).toBe(1);
    expect(databases.queryDb.exec("SELECT money, location_id FROM player_status")[0].values[0]).toEqual([500, 1]);
    expect(databases.queryDb.exec("PRAGMA query_only")[0].values[0][0]).toBe(1);
  });

  it("resets protected state and action history for a new life", () => {
    const { privateDb, queryDb } = createDatabases();
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("TALK", 1, state).state;
    syncProtectedDatabase(privateDb, state, { type: "TALK", targetId: 1 });
    expect(privateDb.exec("SELECT COUNT(*) FROM conversations")[0].values[0][0]).toBe(1);
    resetProtectedState(privateDb, createInitialGameState(), queryDb);
    expect(privateDb.exec("SELECT location_id, money FROM player_status")[0].values[0]).toEqual([1, 500]);
    expect(privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
    expect(privateDb.exec("SELECT COUNT(*) FROM conversations")[0].values[0][0]).toBe(0);
    expect(queryDb.exec("SELECT location_id FROM player_status")[0].values[0][0]).toBe(1);
    expect(queryDb.exec("SELECT COUNT(*) FROM residents")[0].values[0][0]).toBe(0);
    expect(queryDb.exec("SELECT COUNT(*) FROM conversation_history")[0].values[0][0]).toBe(0);
  });
});
