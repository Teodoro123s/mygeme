import initSqlJs from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import privateSchema from "./schema.sql?raw";
import publicSchema from "./publicSchema.sql?raw";
import { dialogueOptions, quest } from "./storyData.js";
import { clues, connections, locations, residents } from "./worldData.js";
import { createInitialStoreInventory, shopProducts } from "./shopData.js";
import { jobRequirements, jobs } from "./jobData.js";
import { foodItems } from "./foodData.js";
import {
  COOKING_RECIPES,
  ERRAND_CATALOG,
  FISHING_RULES,
  FISHING_SPOTS,
} from "./activitySystem.js";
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
import {
  COMMUNITY_EVENT_CATALOG,
  getCommunityEventCalendar,
  getCommunityEventRoster,
} from "./communityEventSystem.js";
import {
  DANGER_ENCOUNTER_DURATION_MINUTES,
  NIGHT_ENCOUNTERS,
  getDangerStatus,
  isHidingAvailableAt,
} from "./dangerSystem.js";
import {
  MYSTERY_QUEST,
  getAvailableMysteryConnections,
  getAvailableMysteryDecisions,
  getAvailableMysteryLeads,
  getAvailableMysteryRevelationLeads,
  getAvailableMysteryTrustActions,
  canRevealMysteryRevelation,
  getMysteryRevelation,
  getMysteryRevelationRecord,
  getMysteryEvidenceProjection,
  getMysteryRevelationsProjection,
  getMysteryConsequencesProjection,
  getMysteryObjectivesProjection,
} from "./mysterySystem.js";
import {
  getAvailableMysteryEndings,
  getAvailableMysteryEpilogue,
  getMysteryEndingProjection,
  getMysteryEpilogueProjection,
} from "./mysteryEndingSystem.js";
import { getCharacterStoryProjection } from "./characterStorySystem.js";
import { getLifeBackground, getLifeOpportunity, LIFE_BACKGROUNDS } from "./lifeSystem.js";
import { getLifeMetrics } from "./legacySystem.js";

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
  ], [
    MYSTERY_QUEST.id,
    MYSTERY_QUEST.title,
    MYSTERY_QUEST.description,
    0,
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
  const presence = getResidentWorldStatus(
    state.activeConversation,
    state.minutes,
    state,
  );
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
    if (option.requiresMysteryActive && state.mystery?.status !== "ACTIVE") return false;
    if (
      option.requiresMysteryQuietLead &&
      !state.gossipDiscoveries.some((entry) => entry.gossipId === 6) &&
      (state.relationships.find((entry) => entry.residentId === 13)?.trust ?? 0) < 1
    ) return false;
    if (option.requiresMysteryOutcome && state.mystery?.outcome !== option.requiresMysteryOutcome) {
      return false;
    }
    if (
      Number.isInteger(option.requiresMysteryGossipId) &&
      !state.gossipDiscoveries.some((entry) => entry.gossipId === option.requiresMysteryGossipId)
    ) return false;
    if (
      Number.isInteger(option.requiresMysteryRevelationId) &&
      !getMysteryRevelationRecord(state.mystery, option.requiresMysteryRevelationId)
    ) return false;
    if (
      option.requiresMysteryFollowup &&
      !canRevealMysteryRevelation(getMysteryRevelation(303), state)
    ) return false;
    if (option.option_key === "MARIA_PACKAGE") {
      return state.quest.status === "active" && state.quest.stage === 0;
    }
    if (option.option_key === "MARIA_SIGHTING") {
      return state.quest.status !== "available";
    }
    if (option.option_key === "MARIA_ERRAND") {
      return state.errands?.find((entry) => entry.errandId === 1)?.status === "HIDDEN";
    }
    if (option.option_key === "ISKO_ERRAND") {
      return state.errands?.find((entry) => entry.errandId === 2)?.status === "HIDDEN";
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
      "community_events",
      "community_event_activities",
      "community_event_roster",
      "my_event_history",
      "business_status",
      "location_safety",
      "available_hiding_places",
      "encounter_status",
      "encounter_history",
      "clues",
      "quest_objectives",
      "mystery_status",
      "mystery_objectives",
      "my_mystery_evidence",
      "available_mystery_leads",
      "available_mystery_revelation_leads",
      "my_mystery_revelations",
      "my_mystery_consequences",
      "available_mystery_trust_actions",
      "available_mystery_connections",
      "available_mystery_decisions",
      "my_mystery_decisions",
      "available_mystery_endings",
      "my_mystery_ending",
      "available_mystery_epilogue",
      "my_mystery_epilogue",
      "available_character_arcs",
      "my_character_arcs",
      "my_character_arc_objectives",
      "available_character_arc_objectives",
      "my_character_arc_evidence",
      "available_character_arc_evidence",
      "available_character_arc_decisions",
      "my_character_arc_history",
      "dialogue_options",
      "my_relationships",
      "available_gossip",
      "my_gossip",
      "player_status",
      "conversation_history",
      "shop_inventory",
      "inventory",
      "available_fishing_spots",
      "my_fishing_history",
      "available_recipes",
      "my_cooking_history",
      "available_errands",
      "my_errand_history",
      "available_life_backgrounds",
      "life_backgrounds",
      "current_life",
      "life_opportunities",
      "my_life_statistics",
    ].forEach((table) => queryDb.run(`DELETE FROM ${table}`));

    const background = getLifeBackground(state.life.backgroundId);
    const lifeOpportunity = getLifeOpportunity(state);
    const focusLocation = locations.find((location) =>
      location.id === lifeOpportunity.event.locationId);
    const lifeMetrics = getLifeMetrics(state);
    insertRows(queryDb, `INSERT INTO life_backgrounds
      (background_id, background_name, description) VALUES (?, ?, ?)`,
    LIFE_BACKGROUNDS.map((entry) => [entry.id, entry.name, entry.description]));
    seedTable(queryDb, `INSERT INTO current_life
      (character_id, character_name, background_id, background_name, life_seed,
       started_day, current_day, background_selection_open, community_focus_event_id,
       community_focus_event, opening_contact_resident_id, opening_contact_name,
       opening_conversation_heard)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [[
      state.life.id,
      state.character.name,
      background.id,
      background.name,
      state.life.seed,
      state.life.startedDay,
      state.day,
      Number(state.life.backgroundSelectionOpen),
      state.life.communityFocusEventId,
      lifeOpportunity.event.name,
      lifeOpportunity.resident.id,
      lifeOpportunity.resident.name,
      Number(state.life.openingConversationHeard),
    ]]);
    if (state.life.backgroundSelectionOpen) {
      insertRows(queryDb, `INSERT INTO available_life_backgrounds
        (background_id, background_name, description) VALUES (?, ?, ?)`,
      LIFE_BACKGROUNDS.map((entry) => [entry.id, entry.name, entry.description]));
    }
    seedTable(queryDb, `INSERT INTO life_opportunities
      (opportunity_type, target_id, title, description, location_id, location_name, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, [
      [
        "INTRODUCTION",
        lifeOpportunity.resident.id,
        `Meet ${lifeOpportunity.resident.name}`,
        `Starting introduction for ${background.name}. Talk to ${lifeOpportunity.resident.name} for local guidance.`,
        lifeOpportunity.location.id,
        lifeOpportunity.location.name,
        state.life.openingConversationHeard ? "COMPLETED" : "AVAILABLE",
      ],
      [
        "COMMUNITY_EVENT",
        lifeOpportunity.event.id,
        lifeOpportunity.event.name,
        "A community focus selected for this life. Other community events remain available.",
        focusLocation.id,
        focusLocation.name,
        "FOCUS",
      ],
    ]);
    seedTable(queryDb, `INSERT INTO my_life_statistics
      (character_id, background_name, days_lived, money_earned_pesos, work_sessions_completed,
       quests_completed, community_events_attended, mysteries_solved, ending_id,
       ending_title, major_discoveries, important_decisions)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [[
      state.life.id,
      background.name,
      lifeMetrics.daysLived,
      lifeMetrics.moneyEarned,
      lifeMetrics.workSessions,
      lifeMetrics.questsCompleted,
      lifeMetrics.eventsAttended,
      lifeMetrics.mysteriesSolved,
      lifeMetrics.endingId,
      lifeMetrics.endingTitle,
      lifeMetrics.majorDiscoveries,
      lifeMetrics.importantDecisions,
    ]]);

    const residentStatuses = residents.map((person) => ({
      person,
      presence: getResidentWorldStatus(person.id, state.minutes, state),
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
      (resident_id, name, occupation, location_id, location_name, activity, environmental_state,
       is_available, is_activity_available, is_sheltering, community_event)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, residentStatuses.map(({ person, presence }) => [
      person.id,
      person.name,
      person.occupation,
      presence.locationId,
      locations.find((location) => location.id === presence.locationId).name,
      presence.activity,
      presence.environmentalState,
      Number(presence.isAvailable),
      Number(presence.isActivityAvailable),
      Number(presence.isSheltering),
      presence.communityEvent,
    ]));
    const locationById = new Map(locations.map((location) => [location.id, location]));
    const residentById = new Map(residents.map((resident) => [resident.id, resident]));
    const communityEvents = getCommunityEventCalendar(state);
    insertRows(queryDb, `INSERT INTO community_events
      (event_id, name, description, category, location_id, location_name,
       occurrence_day, day_of_week, start_minutes, end_minutes, status,
       minimum_energy, participation_requirements, allowed_weather, is_participating)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    communityEvents.map((event) => [
      event.id,
      event.name,
      event.description,
      event.category,
      event.locationId,
      event.locationName,
      event.occurrenceDay,
      event.dayOfWeek,
      event.startMinutes,
      event.endMinutes,
      event.status,
      event.minimumEnergy,
      event.participationRequirements,
      event.allowedWeatherIds.join(", "),
      Number(event.isParticipating),
    ]));
    insertRows(queryDb, `INSERT INTO community_event_activities
      (activity_id, event_id, name, description, duration_minutes, energy_cost,
       money_reward, relationship_resident_id, relationship_resident_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    COMMUNITY_EVENT_CATALOG.flatMap((event) => event.activities.map((activity) => [
      activity.id,
      event.id,
      activity.name,
      activity.description,
      activity.durationMinutes,
      activity.energyCost,
      activity.moneyReward,
      activity.relationshipResidentId,
      activity.relationshipResidentId === null
        ? null
        : residentById.get(activity.relationshipResidentId)?.name ?? null,
    ])));
    insertRows(queryDb, `INSERT INTO community_event_roster
      (event_id, occurrence_day, resident_id, resident_name, location_id, location_name)
      VALUES (?, ?, ?, ?, ?, ?)`, communityEvents.flatMap((event) => {
      const catalogEvent = COMMUNITY_EVENT_CATALOG.find((entry) => entry.id === event.id);
      return getCommunityEventRoster(
        catalogEvent,
        event.occurrenceDay,
        event.startMinutes,
      ).map((residentId) => [
        event.id,
        event.occurrenceDay,
        residentId,
        residentById.get(residentId).name,
        event.locationId,
        locationById.get(event.locationId).name,
      ]);
    }));
    insertRows(queryDb, `INSERT INTO my_event_history
      (event_id, event_name, occurrence_day, status, is_participating,
       joined_at_minutes, completed_at_minutes, completed_activity_ids,
       money_reward, relationship_reward)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, state.eventHistory.map((entry) => [
      entry.eventId,
      COMMUNITY_EVENT_CATALOG.find((event) => event.id === entry.eventId).name,
      entry.occurrenceDay,
      entry.status,
      Number(entry.isParticipating),
      entry.joinedAtMinutes,
      entry.completedAtMinutes,
      JSON.stringify(entry.completedActivityIds),
      entry.moneyReward,
      entry.relationshipReward,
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
    insertRows(queryDb, `INSERT INTO location_safety
      (location_id, location_name, period, danger_level, safe_to_enter, is_indoor,
       safe_at_night, is_illuminated, hiding_available, is_currently_hiding,
       hiding_place, weather, weather_effect)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, locations.map((location) => {
      const isCurrentLocation = location.id === state.character.locationId;
      const hiding = isCurrentLocation && state.safety.isHiding;
      const safety = getDangerStatus(location.id, state.minutes, weather.id, hiding);
      return [
        location.id,
        location.name,
        safety.period,
        safety.dangerLevel,
        Number(safety.safeToEnter),
        Number(safety.indoor),
        Number(safety.safeAtNight),
        Number(safety.illuminated),
        Number(isHidingAvailableAt(location.id, state.minutes)),
        Number(hiding),
        safety.hidingPlace,
        weather.id,
        safety.indoor
          ? "Sheltered from weather-related visibility changes."
          : weather.id === "STORMY"
            ? "Storms reduce visibility and raise outdoor danger."
            : weather.id === "RAINY"
              ? "Rain reduces visibility and raises outdoor danger."
              : "No additional weather visibility effect.",
      ];
    }));
    const currentHidingLocation = state.safety.isHiding
      ? locations.find((location) => location.id === state.safety.hidingLocationId)
      : null;
    if (currentHidingLocation) {
      const safety = getDangerStatus(
        currentHidingLocation.id,
        state.minutes,
        weather.id,
        true,
      );
      insertRows(queryDb, `INSERT INTO available_hiding_places
        (location_id, location_name, hiding_place, is_current_location)
        VALUES (?, ?, ?, 1)`, [[
        currentHidingLocation.id,
        currentHidingLocation.name,
        safety.hidingPlace,
      ]]);
    } else {
      const currentLocation = locations.find((location) =>
        location.id === state.character.locationId);
      if (isHidingAvailableAt(currentLocation.id, state.minutes)) {
        const safety = getDangerStatus(currentLocation.id, state.minutes, weather.id);
        insertRows(queryDb, `INSERT INTO available_hiding_places
          (location_id, location_name, hiding_place, is_current_location)
          VALUES (?, ?, ?, 1)`, [[
          currentLocation.id,
          currentLocation.name,
          safety.hidingPlace,
        ]]);
      }
    }
    if (state.safety.activeEncounter) {
      const encounter = state.safety.activeEncounter;
      const location = locations.find((entry) => entry.id === encounter.locationId);
      const description = NIGHT_ENCOUNTERS.find((entry) =>
        entry.type === encounter.type)?.description ?? "Something unusual is nearby.";
      const now = state.day * 1440 + state.minutes;
      const started = encounter.startedDay * 1440 + encounter.startedMinutes;
      insertRows(queryDb, `INSERT INTO encounter_status
        (encounter_id, location_id, location_name, encounter_type, title, description,
         started_day, started_minutes, hiding_reduces_exposure, time_to_resolution_minutes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [[
        encounter.id,
        encounter.locationId,
        location.name,
        encounter.type,
        encounter.title,
        description,
        encounter.startedDay,
        encounter.startedMinutes,
        1,
        Math.max(0, DANGER_ENCOUNTER_DURATION_MINUTES - (now - started)),
      ]]);
    }
    insertRows(queryDb, `INSERT INTO encounter_history
      (encounter_id, location_id, location_name, encounter_type, title,
       started_day, started_minutes, ended_day, ended_minutes, outcome)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, state.safety.encounterHistory.map((entry) => [
      entry.id,
      entry.locationId,
      locations.find((location) => location.id === entry.locationId).name,
      entry.type,
      entry.title,
      entry.startedDay,
      entry.startedMinutes,
      entry.endedDay,
      entry.endedMinutes,
      entry.outcome,
    ]));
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
    insertRows(queryDb, `INSERT INTO mystery_status
      (quest_id, title, status, outcome, chosen_route) VALUES (?, ?, ?, ?, ?)`, [[
      MYSTERY_QUEST.id,
      MYSTERY_QUEST.title,
      state.mystery.status,
      state.mystery.outcome,
      state.mystery.route,
    ]]);
    insertRows(queryDb, `INSERT INTO mystery_objectives
      (objective_id, quest_id, description, is_optional, is_complete) VALUES (?, ?, ?, ?, ?)`,
    getMysteryObjectivesProjection(state).map((objective) => [
      objective.id,
      MYSTERY_QUEST.id,
      objective.description,
      Number(objective.optional),
      Number(objective.isComplete),
    ]));
    insertRows(queryDb, `INSERT INTO my_mystery_evidence
      (evidence_id, name, description, status, discovery_location_id, discovered_day,
       discovered_minutes, related_evidence_ids) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    getMysteryEvidenceProjection(state).map((evidence) => [
      evidence.evidenceId,
      evidence.name,
      evidence.description,
      evidence.status,
      evidence.discoveryLocationId,
      evidence.discoveredDay,
      evidence.discoveredMinutes,
      JSON.stringify(evidence.relatedEvidenceIds),
    ]));
    insertRows(queryDb, `INSERT INTO available_mystery_leads
      (evidence_id, lead) VALUES (?, ?)`, getAvailableMysteryLeads(state).map((lead) => [
      lead.targetId,
      lead.lead,
    ]));
    insertRows(queryDb, `INSERT INTO available_mystery_revelation_leads
      (revelation_id, lead) VALUES (?, ?)`, getAvailableMysteryRevelationLeads(state).map((lead) => [
      lead.targetId,
      lead.lead,
    ]));
    insertRows(queryDb, `INSERT INTO my_mystery_revelations
      (revelation_id, title, description, discovered_day, discovered_minutes,
       related_evidence_ids, related_resident_ids, related_decision_ids,
       consequences, interpretation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    getMysteryRevelationsProjection(state).map((revelation) => [
      revelation.revelationId,
      revelation.title,
      revelation.description,
      revelation.discoveredDay,
      revelation.discoveredMinutes,
      revelation.relatedEvidenceIds,
      revelation.relatedResidentIds,
      revelation.relatedDecisionIds,
      revelation.consequences,
      revelation.interpretation,
    ]));
    insertRows(queryDb, `INSERT INTO my_mystery_consequences
      (consequence_id, status, scheduled_day, activated_day, resolved_day)
      VALUES (?, ?, ?, ?, ?)`, getMysteryConsequencesProjection(state).map((consequence) => [
      consequence.consequenceId,
      consequence.status,
      consequence.scheduledDay,
      consequence.activatedDay,
      consequence.resolvedDay,
    ]));
    insertRows(queryDb, `INSERT INTO available_mystery_trust_actions
      (action_type, target_id, lead) VALUES (?, ?, ?)`, getAvailableMysteryTrustActions(state).map((action) => [
      action.actionType,
      action.targetId,
      action.lead,
    ]));
    insertRows(queryDb, `INSERT INTO available_mystery_connections
      (connection_id, description) VALUES (?, ?)`, getAvailableMysteryConnections(state).map((connection) => [
      connection.id,
      connection.description,
    ]));
    insertRows(queryDb, `INSERT INTO available_mystery_decisions
      (choice_id, label, location_id) VALUES (?, ?, ?)`, getAvailableMysteryDecisions(state).map((choice) => [
      choice.id,
      choice.label,
        choice.locationId,
    ]));
    insertRows(queryDb, `INSERT INTO my_mystery_decisions
      (decision_id, choice_id, outcome, day, minutes) VALUES (?, ?, ?, ?, ?)`,
    state.mystery.decisions.map((decision) => [
      decision.decisionId,
      decision.choiceId,
      decision.outcome,
      decision.day,
      decision.minutes,
    ]));
    insertRows(queryDb, `INSERT INTO available_mystery_endings
      (ending_id, choice_label, decision_context) VALUES (?, ?, ?)`,
    getAvailableMysteryEndings(state).map((ending) => [
      ending.endingId,
      ending.choiceLabel,
      ending.decisionContext,
    ]));
    insertRows(queryDb, `INSERT INTO my_mystery_ending
      (ending_id, title, description, outcome, consequences, final_choice_id,
       reached_day, reached_minutes, status, viewed_day, viewed_minutes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    getMysteryEndingProjection(state).map((ending) => [
      ending.endingId,
      ending.title,
      ending.description,
      ending.outcome,
      ending.consequences,
      ending.finalChoiceId,
      ending.reachedDay,
      ending.reachedMinutes,
      ending.status,
      ending.viewedDay,
      ending.viewedMinutes,
    ]));
    insertRows(queryDb, `INSERT INTO available_mystery_epilogue
      (ending_id, lead) VALUES (?, ?)`, getAvailableMysteryEpilogue(state).map((entry) => [
      entry.endingId,
      entry.lead,
    ]));
    insertRows(queryDb, `INSERT INTO my_mystery_epilogue
      (ending_id, epilogue) VALUES (?, ?)`, getMysteryEpilogueProjection(state).map((entry) => [
      entry.endingId,
      entry.epilogue,
    ]));
    const characterStory = getCharacterStoryProjection(state);
    insertRows(queryDb, `INSERT INTO available_character_arcs
      (arc_id, title, lead, discovered_day, discovered_minutes)
      VALUES (?, ?, ?, ?, ?)`, characterStory.availableArcs.map((arc) => {
      const record = state.characterStories.arcs.find((entry) => entry.arcId === arc.id);
      return [arc.id, arc.title, arc.lead, record.discoveredDay, record.discoveredMinutes];
    }));
    insertRows(queryDb, `INSERT INTO my_character_arcs
      (arc_id, title, status, description, discovered_day, discovered_minutes,
       started_day, started_minutes, finished_day, finished_minutes, decision_id,
       decision_label, outcome)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, characterStory.arcs.map((arc) => [
      arc.arcId,
      arc.title,
      arc.status,
      arc.description,
      arc.discoveredDay,
      arc.discoveredMinutes,
      arc.startedDay,
      arc.startedMinutes,
      arc.finishedDay,
      arc.finishedMinutes,
      arc.decisionId,
      arc.decisionLabel,
      arc.outcome,
    ]));
    insertRows(queryDb, `INSERT INTO my_character_arc_objectives
      (arc_id, objective_id, description, is_optional, status)
      VALUES (?, ?, ?, ?, ?)`, characterStory.objectives.map((objective) => [
      objective.arcId,
      objective.objectiveId,
      objective.description,
      Number(objective.optional),
      objective.status,
    ]));
    insertRows(queryDb, `INSERT INTO available_character_arc_objectives
      (arc_id, objective_id, description, is_optional)
      VALUES (?, ?, ?, ?)`, characterStory.availableObjectives.map((objective) => [
      objective.arcId,
      objective.id,
      objective.description,
      Number(Boolean(objective.optional)),
    ]));
    insertRows(queryDb, `INSERT INTO my_character_arc_evidence
      (evidence_id, arc_id, name, description, status, location_id,
       discovered_day, discovered_minutes, examined_day, examined_minutes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, characterStory.evidence.map((entry) => [
      entry.evidenceId,
      entry.arcId,
      entry.name,
      entry.description,
      entry.status,
      entry.locationId,
      entry.discoveredDay,
      entry.discoveredMinutes,
      entry.examinedDay,
      entry.examinedMinutes,
    ]));
    insertRows(queryDb, `INSERT INTO available_character_arc_evidence
      (evidence_id, arc_id, lead) VALUES (?, ?, ?)`, characterStory.availableEvidence.map((entry) => [
      entry.id,
      entry.arcId,
      entry.lead,
    ]));
    insertRows(queryDb, `INSERT INTO available_character_arc_decisions
      (decision_id, arc_id, label, context, location_id) VALUES (?, ?, ?, ?, ?)`,
    characterStory.availableDecisions.map((choice) => [
      choice.id,
      choice.arcId,
      choice.label,
      choice.context,
      choice.locationId,
    ]));
    insertRows(queryDb, `INSERT INTO my_character_arc_history
      (arc_id, event_id, title, event, target_id, day, minutes)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, characterStory.history.map((entry) => [
      entry.arcId,
      entry.id,
      entry.title,
      entry.event,
      entry.targetId,
      entry.day,
      entry.minutes,
    ]));
    insertRows(queryDb, "INSERT INTO dialogue_options VALUES (?, ?, ?, ?)",
      availableDialogueOptions(state).map((option) => [
        option.id,
        option.resident_id,
        option.prompt,
        option.option_key,
      ]));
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
    const fishingWeather = getWeatherAt(state.day, state.minutes);
    const dailyFishingAttempts = state.fishingHistory.filter((entry) =>
      entry.startDay === state.day).length;
    const fishingReason = state.character.locationId !== FISHING_RULES.locationId
      ? "Travel to the Riverside to fish."
      : state.minutes < FISHING_RULES.minimumStartMinute ||
          state.minutes > FISHING_RULES.latestStartMinute
        ? "Fishing is available from 6:00 AM through 6:00 PM."
        : !["SUNNY", "CLOUDY"].includes(fishingWeather.id)
          ? "Fishing is paused during rain and storms."
          : state.character.energy < FISHING_RULES.energyCost
            ? `You need at least ${FISHING_RULES.energyCost} energy to fish.`
            : dailyFishingAttempts >= FISHING_RULES.dailyAttemptLimit
              ? "Today's fishing limit has been reached."
              : "Ready to fish.";
    insertRows(queryDb, `INSERT INTO available_fishing_spots
      (spot_id, location_id, location_name, description, is_current_location,
       is_available, reason) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    FISHING_SPOTS.map((spot) => [
      spot.id,
      spot.locationId,
      locationById.get(spot.locationId).name,
      spot.description,
      Number(state.character.locationId === spot.locationId),
      Number(fishingReason === "Ready to fish."),
      fishingReason,
    ]));
    insertRows(queryDb, `INSERT INTO my_fishing_history
      (fishing_id, location_id, location_name, start_day, start_minutes,
       end_day, end_minutes, weather_id, outcome) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    state.fishingHistory.map((entry) => [
      entry.id,
      entry.locationId,
      locationById.get(entry.locationId).name,
      entry.startDay,
      entry.startMinutes,
      entry.endDay,
      entry.endMinutes,
      entry.weatherId,
      entry.outcome,
    ]));
    insertRows(queryDb, `INSERT INTO available_recipes
      (recipe_id, recipe_name, ingredients, output_name, food_id, hunger_restore,
       location_ids, duration_minutes, energy_cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    COOKING_RECIPES.map((recipe) => [
      recipe.id,
      recipe.name,
      recipe.ingredients.map((item) => `${item.itemName} × ${item.quantity}`).join(" + "),
      recipe.outputName,
      recipe.foodId,
      foodItems.find((food) => food.productId === recipe.foodId).hungerRestore,
      "1, 7",
      recipe.durationMinutes,
      recipe.energyCost,
    ]));
    insertRows(queryDb, `INSERT INTO my_cooking_history
      (cooking_id, recipe_id, recipe_name, location_id, location_name, day, minutes, output_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, state.cookingHistory.map((entry) => [
      entry.id,
      entry.recipeId,
      COOKING_RECIPES.find((recipe) => recipe.id === entry.recipeId).name,
      entry.locationId,
      locationById.get(entry.locationId).name,
      entry.day,
      entry.minutes,
      entry.outputName,
    ]));
    insertRows(queryDb, `INSERT INTO available_errands
      (errand_id, title, status, giver_name, receiver_name, required_item,
       required_quantity, accept_location_id, delivery_location_id, delivery_location,
       reward_pesos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    state.errands.filter((entry) => ["AVAILABLE", "ACTIVE"].includes(entry.status)).map((entry) => {
      const errand = ERRAND_CATALOG.find((item) => item.id === entry.errandId);
      return [
        errand.id,
        errand.title,
        entry.status,
        residentById.get(errand.giverResidentId).name,
        residentById.get(errand.receiverResidentId).name,
        errand.itemName,
        1,
        errand.acceptLocationId,
        errand.deliveryLocationId,
        locationById.get(errand.deliveryLocationId).name,
        errand.rewardPesos,
      ];
    }));
    insertRows(queryDb, `INSERT INTO my_errand_history
      (errand_id, event_id, title, event, target_id, day, minutes)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, state.errands.flatMap((entry) =>
      entry.history.map((event) => [
        entry.errandId,
        event.id,
        ERRAND_CATALOG.find((errand) => errand.id === entry.errandId).title,
        event.event,
        event.targetId,
        event.day,
        event.minutes,
      ])));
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

