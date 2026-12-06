import { getResidentWorldStatus } from "./npcScheduleData.js";
import { getGossip } from "./socialData.js";
import { getWeatherAt } from "./weatherSystem.js";
import { getWorldPeriod } from "./worldTime.js";
import { locations, residents } from "./worldData.js";

export const CHARACTER_STORY_HISTORY_LIMIT = 200;
export const CHARACTER_STORY_EVIDENCE = Object.freeze([
  {
    id: 5801,
    arcId: 501,
    name: "Canopy supply ledger",
    description: "A short ledger shows that Maria and Rosa shared tarp and stall supplies during a difficult season. It records no debt.",
    locationId: 6,
    lead: "Look through the old supply ledger beside Rosa's market stall during the day.",
    requiredObjectives: [5101],
    availablePeriods: ["morning", "afternoon"],
  },
  {
    id: 5802,
    arcId: 502,
    name: "The old irrigation groove",
    description: "The furrow is blocked by silt, not damaged. Clearing it together would restore the usual water flow without taking water from another plot.",
    locationId: 8,
    lead: "Inspect the furrow beside Nena's field in clear daytime weather.",
    requiredObjectives: [5201],
    availablePeriods: ["morning", "afternoon"],
    allowedWeather: ["SUNNY", "CLOUDY"],
  },
  {
    id: 5803,
    arcId: 503,
    name: "Sam's application draft",
    description: "The draft is complete except for a short account of Sam's community work. His obstacle is uncertainty about how to describe it, not a missing fee.",
    locationId: 4,
    lead: "Review Sam's application draft at the school during the day.",
    requiredObjectives: [5301],
    availablePeriods: ["morning", "afternoon"],
  },
  {
    id: 5804,
    arcId: 504,
    name: "Berto's route notes",
    description: "The notes show that Berto took a longer, safer route after a bridge repair. He marked the detour for passengers but did not explain why it mattered to him.",
    locationId: 9,
    lead: "Check Berto's route notebook at the terminal in the evening.",
    requiredObjectives: [5401],
    availablePeriods: ["evening"],
  },
]);

export const CHARACTER_STORY_ARCS = Object.freeze([
  {
    id: 501,
    title: "The Canopy Ledger",
    lead: "Rosa's old canopy ledger has resurfaced. Find out why a routine supply note matters before deciding what to do with it.",
    description: "A shared record of market supplies has left Maria and Rosa with different ideas about what should stay private.",
    gossipId: 12,
    residentIds: [1, 7],
    locationIds: [2, 6],
    objectives: [
      { id: 5101, description: "Ask Maria at her store why Rosa's canopy ledger matters.", residentId: 1, locationId: 2 },
      { id: 5102, description: "Investigate the old canopy ledger at Rosa's market stall.", evidenceId: 5801 },
      { id: 5103, description: "Optional: discuss the ledger with Rosa at the market.", residentId: 7, locationId: 6, optional: true },
    ],
    decisions: [
      {
        id: 5501,
        label: "Keep the old note private between Maria and Rosa",
        context: "Maria is ready to settle the matter privately at the store.",
        locationId: 2,
        residentId: 1,
        requiredObjectives: [5101, 5102],
        outcome: "KEEP_PRIVATE",
        effects: [
          { residentId: 1, scoreChange: 2, trustChange: 2 },
          { residentId: 7, scoreChange: 1, trustChange: 1 },
        ],
      },
      {
        id: 5502,
        label: "Share the note with Rosa and let her decide what to do",
        context: "Rosa has heard your account and can choose whether to discuss it with Maria.",
        locationId: 6,
        residentId: 7,
        requiredObjectives: [5101, 5102, 5103],
        outcome: "SHARE_WITH_ROSA",
        effects: [
          { residentId: 1, scoreChange: 0, trustChange: -1 },
          { residentId: 7, scoreChange: 2, trustChange: 2 },
        ],
      },
    ],
    outcomes: {
      KEEP_PRIVATE: "Maria and Rosa keep their old arrangement between themselves.",
      SHARE_WITH_ROSA: "Rosa gets to decide how the old note is discussed; the wider market is not told.",
    },
  },
  {
    id: 502,
    title: "The Furrow After Rain",
    lead: "Nena's planting schedule has slipped. Residents disagree about whether the old irrigation furrow needs private help or a shared workday.",
    description: "A blocked furrow, not a shortage of water, is behind Nena's delayed planting.",
    gossipId: 13,
    residentIds: [3, 7, 9],
    locationIds: [3, 6, 8],
    objectives: [
      { id: 5201, description: "Ask Nena at the farm what has delayed her planting.", residentId: 9, locationId: 8 },
      { id: 5202, description: "Investigate the old irrigation groove beside the field.", evidenceId: 5802 },
      { id: 5203, description: "Optional: help Rosa sort produce at Public Market Day.", eventId: 2, activityId: 201, optional: true },
    ],
    decisions: [
      {
        id: 5503,
        label: "Ask Ramon to coordinate a quiet repair",
        context: "Nena has a workable repair plan that can be handled without a public workday.",
        locationId: 3,
        residentId: 3,
        requiredObjectives: [5201, 5202],
        outcome: "PRIVATE_REPAIR",
        effects: [
          { residentId: 9, scoreChange: 2, trustChange: 2 },
          { residentId: 3, scoreChange: 1, trustChange: 1 },
        ],
      },
      {
        id: 5504,
        label: "Bring Nena's plan to the market gathering",
        context: "You helped at Market Day; the residents can organize the repair together.",
        locationId: 3,
        residentId: 3,
        requiredObjectives: [5201, 5202, 5203],
        outcome: "COMMUNITY_WORKDAY",
        effects: [
          { residentId: 9, scoreChange: 2, trustChange: 2 },
          { residentId: 3, scoreChange: 1, trustChange: 1 },
          { residentId: 7, scoreChange: 1, trustChange: 1 },
        ],
      },
    ],
    outcomes: {
      PRIVATE_REPAIR: "Ramon arranges a small repair with Nena, keeping the planting schedule private.",
      COMMUNITY_WORKDAY: "Rosa and Ramon help organize a shared workday; Nena keeps control of the field plan.",
    },
  },
  {
    id: 503,
    title: "Sam's Next Step",
    lead: "Emil says Sam has been studying after class. The visits are about an application Sam has not decided how to present.",
    description: "Sam is capable of applying for a study opportunity but wants support in explaining his community work.",
    gossipId: 3,
    residentIds: [14, 16, 17],
    locationIds: [4, 14],
    objectives: [
      { id: 5301, description: "Ask Sam at school what opportunity he is considering.", residentId: 17, locationId: 4 },
      { id: 5302, description: "Investigate Sam's application draft at the school.", evidenceId: 5803 },
      { id: 5303, description: "Optional: discuss Sam's goals with Teacher Mila.", residentId: 16, locationId: 4, optional: true },
    ],
    decisions: [
      {
        id: 5505,
        label: "Help Sam submit the application in his own words",
        context: "Sam is ready to send the draft without involving anyone else.",
        locationId: 4,
        residentId: 17,
        requiredObjectives: [5301, 5302],
        outcome: "SAM_SUBMITS",
        effects: [
          { residentId: 17, scoreChange: 2, trustChange: 2 },
        ],
      },
      {
        id: 5506,
        label: "Ask Teacher Mila to review the application with Sam",
        context: "Teacher Mila knows Sam's work and is ready to help him describe it.",
        locationId: 4,
        residentId: 16,
        requiredObjectives: [5301, 5302, 5303],
        outcome: "TEACHER_SUPPORT",
        effects: [
          { residentId: 17, scoreChange: 2, trustChange: 2 },
          { residentId: 16, scoreChange: 1, trustChange: 1 },
        ],
      },
    ],
    outcomes: {
      SAM_SUBMITS: "Sam submits the application in his own words and keeps control of his plans.",
      TEACHER_SUPPORT: "Teacher Mila reviews the application with Sam, who decides which advice to use.",
    },
  },
  {
    id: 504,
    title: "Berto's Longer Route",
    lead: "Jun heard that Berto has been taking a longer route. Passengers call it evasive, but the reason is not yet clear.",
    description: "Berto's detour followed a bridge repair and a personal promise to keep a passenger's trip predictable.",
    gossipId: 14,
    residentIds: [3, 5, 10],
    locationIds: [3, 5, 9],
    objectives: [
      { id: 5401, description: "Ask Berto at the terminal why his route changed.", residentId: 10, locationId: 9 },
      { id: 5402, description: "Investigate Berto's route notebook at the terminal.", evidenceId: 5804 },
      { id: 5403, description: "Optional: ask Jun at the plaza what passengers understood.", residentId: 5, locationId: 5, optional: true },
    ],
    decisions: [
      {
        id: 5507,
        label: "Let Berto explain the detour to his passengers himself",
        context: "Berto is ready to address the misunderstanding without sharing his passenger notes.",
        locationId: 9,
        residentId: 10,
        requiredObjectives: [5401, 5402],
        outcome: "BERTO_EXPLAINS",
        effects: [
          { residentId: 10, scoreChange: 2, trustChange: 2 },
          { residentId: 5, scoreChange: 1, trustChange: 1 },
        ],
      },
      {
        id: 5508,
        label: "Share the route correction with Ramon, without naming passengers",
        context: "Jun has confirmed what passengers were told; Ramon can post a nameless route notice.",
        locationId: 3,
        residentId: 3,
        requiredObjectives: [5401, 5402, 5403],
        outcome: "SHARED_ROUTE_NOTICE",
        effects: [
          { residentId: 10, scoreChange: 1, trustChange: -1 },
          { residentId: 3, scoreChange: 2, trustChange: 1 },
          { residentId: 5, scoreChange: 1, trustChange: 1 },
        ],
      },
    ],
    outcomes: {
      BERTO_EXPLAINS: "Berto explains the detour to passengers himself and keeps the notebook private.",
      SHARED_ROUTE_NOTICE: "Ramon posts a route correction without passenger names; Berto is uneasy but understands the intent.",
    },
  },
]);

const arcById = new Map(CHARACTER_STORY_ARCS.map((arc) => [arc.id, arc]));
const objectiveById = new Map(CHARACTER_STORY_ARCS.flatMap((arc) =>
  arc.objectives.map((objective) => [objective.id, { ...objective, arcId: arc.id }])));
const evidenceById = new Map(CHARACTER_STORY_EVIDENCE.map((entry) => [entry.id, entry]));
const choiceById = new Map(CHARACTER_STORY_ARCS.flatMap((arc) =>
  arc.decisions.map((choice) => [choice.id, { ...choice, arcId: arc.id }])));
const residentById = new Map(residents.map((resident) => [resident.id, resident]));
const locationById = new Map(locations.map((location) => [location.id, location]));
const VALID_ARC_STATUSES = new Set(["HIDDEN", "AVAILABLE", "ACTIVE", "COMPLETED", "FAILED", "ABANDONED"]);

function getArcRecord(state, arcId) {
  return state.characterStories?.arcs?.find((record) => record.arcId === arcId) ?? null;
}

function addHistory(record, event, targetId, day, minutes) {
  const previousId = record.history.at(-1)?.id ?? 0;
  return {
    ...record,
    history: [...record.history, { id: previousId + 1, event, targetId, day, minutes }]
      .slice(-CHARACTER_STORY_HISTORY_LIMIT),
  };
}

function updateArcRecord(state, record) {
  return {
    ...state,
    characterStories: {
      ...state.characterStories,
      arcs: state.characterStories.arcs.map((entry) =>
        entry.arcId === record.arcId ? record : entry),
    },
  };
}

export function createInitialCharacterStoryState() {
  return {
    arcs: CHARACTER_STORY_ARCS.map((arc) => ({
      arcId: arc.id,
      status: "HIDDEN",
      discoveredDay: null,
      discoveredMinutes: null,
      startedDay: null,
      startedMinutes: null,
      finishedDay: null,
      finishedMinutes: null,
      completedObjectiveIds: [],
      evidence: [],
      decisionId: null,
      outcome: null,
      completionApplied: false,
      history: [],
    })),
  };
}

export function refreshCharacterStoryAvailability(state) {
  let next = state;
  state.characterStories.arcs.forEach((currentRecord) => {
    const arc = arcById.get(currentRecord.arcId);
    if (
      currentRecord.status !== "HIDDEN" ||
      !state.gossipDiscoveries.some((entry) => entry.gossipId === arc.gossipId)
    ) return;
    const record = addHistory({
      ...currentRecord,
      status: "AVAILABLE",
      discoveredDay: state.day,
      discoveredMinutes: state.minutes,
    }, "DISCOVERED", arc.gossipId, state.day, state.minutes);
    next = updateArcRecord(next, record);
  });
  return next;
}

function isEventActivityCompleted(state, eventId, activityId) {
  return state.eventHistory.some((event) =>
    event.eventId === eventId &&
    event.status === "COMPLETED" &&
    event.completedActivityIds.includes(activityId));
}

function objectiveRequirementsMet(state, arcRecord, objective) {
  if (objective.eventId) {
    return isEventActivityCompleted(state, objective.eventId, objective.activityId);
  }
  if (objective.evidenceId) {
    return arcRecord.evidence.some((entry) =>
      entry.evidenceId === objective.evidenceId && entry.status === "EXAMINED");
  }
  if (objective.requiresCompletedArc &&
      getArcRecord(state, objective.requiresCompletedArc)?.status !== "COMPLETED") return false;
  const resident = residentById.get(objective.residentId);
  const presence = getResidentWorldStatus(objective.residentId, state.minutes, state);
  return Boolean(
    resident &&
    state.activeConversation === objective.residentId &&
    state.character.locationId === objective.locationId &&
    presence.locationId === objective.locationId &&
    presence.isAvailable,
  );
}

function canInvestigateEvidence(state, arcRecord, evidence) {
  return Boolean(
    arcRecord?.status === "ACTIVE" &&
    evidence &&
    arcRecord.arcId === evidence.arcId &&
    !arcRecord.evidence.some((entry) => entry.evidenceId === evidence.id) &&
    evidence.requiredObjectives.every((id) => arcRecord.completedObjectiveIds.includes(id)) &&
    state.character.locationId === evidence.locationId &&
    evidence.availablePeriods.includes(getWorldPeriod(state.minutes)) &&
    (!evidence.allowedWeather ||
      evidence.allowedWeather.includes(getWeatherAt(state.day, state.minutes).id)) &&
    state.character.energy >= 10,
  );
}

function canChooseDecision(state, arcRecord, choice) {
  if (
    arcRecord?.status !== "ACTIVE" ||
    arcRecord.arcId !== choice.arcId ||
    arcRecord.decisionId !== null ||
    !choice.requiredObjectives.every((id) => arcRecord.completedObjectiveIds.includes(id)) ||
    state.character.locationId !== choice.locationId ||
    state.activeConversation !== choice.residentId
  ) return false;
  const presence = getResidentWorldStatus(choice.residentId, state.minutes, state);
  return presence.locationId === choice.locationId && presence.isAvailable;
}

export function getCharacterStoryArc(arcId) {
  return arcById.get(arcId) ?? null;
}

export function getAvailableCharacterStoryArcs(state) {
  return CHARACTER_STORY_ARCS.filter((arc) =>
    getArcRecord(state, arc.id)?.status === "AVAILABLE");
}

export function getAvailableCharacterStoryObjectives(state) {
  return CHARACTER_STORY_ARCS.flatMap((arc) => {
    const record = getArcRecord(state, arc.id);
    if (record?.status !== "ACTIVE") return [];
    return arc.objectives.filter((objective) =>
      !record.completedObjectiveIds.includes(objective.id) &&
      objectiveRequirementsMet(state, record, objective))
      .map((objective) => ({ ...objective, arcId: arc.id }));
  });
}

export function getAvailableCharacterStoryEvidence(state) {
  return CHARACTER_STORY_EVIDENCE.filter((evidence) =>
    canInvestigateEvidence(state, getArcRecord(state, evidence.arcId), evidence));
}

export function getAvailableCharacterStoryDecisions(state) {
  return CHARACTER_STORY_ARCS.flatMap((arc) => {
    const record = getArcRecord(state, arc.id);
    if (record?.status !== "ACTIVE") return [];
    return arc.decisions
      .filter((choice) => canChooseDecision(state, record, { ...choice, arcId: arc.id }))
      .map((choice) => ({ ...choice, arcId: arc.id }));
  });
}

export function getCharacterStoryProjection(state) {
  const records = state.characterStories.arcs.filter((record) => record.status !== "HIDDEN");
  const discoveredArcIds = new Set(records.map((record) => record.arcId));
  const activeObjectives = records
    .filter((record) => ["ACTIVE", "COMPLETED"].includes(record.status))
    .flatMap((record) => {
      const arc = arcById.get(record.arcId);
      return arc.objectives.map((objective) => ({
        arcId: arc.id,
        objectiveId: objective.id,
        description: objective.description,
        optional: Boolean(objective.optional),
        status: record.completedObjectiveIds.includes(objective.id) ? "COMPLETED" : "PENDING",
      }));
    });
  const evidence = records.flatMap((record) =>
    record.evidence.map((entry) => {
      const definition = evidenceById.get(entry.evidenceId);
      return {
        ...entry,
        arcId: record.arcId,
        name: definition.name,
        description: definition.description,
        locationId: definition.locationId,
      };
    }));
  const history = records.flatMap((record) => record.history.map((entry) => ({
    ...entry,
    arcId: record.arcId,
    title: arcById.get(record.arcId).title,
  })));
  const availableEvidenceExaminations = records
    .filter((record) => record.status === "ACTIVE")
    .flatMap((record) => record.evidence
      .filter((entry) => entry.status === "DISCOVERED")
      .map((entry) => ({ arcId: record.arcId, evidenceId: entry.evidenceId })));
  const availableCompletions = records
    .filter((record) => {
      const arc = arcById.get(record.arcId);
      return record.status === "ACTIVE" &&
        record.decisionId !== null &&
        arc.objectives.filter((objective) => !objective.optional)
          .every((objective) => record.completedObjectiveIds.includes(objective.id));
    })
    .map((record) => ({ arcId: record.arcId }));
  return {
    availableArcs: getAvailableCharacterStoryArcs(state),
    arcs: records.map((record) => ({
      ...record,
      title: arcById.get(record.arcId).title,
      decisionLabel: choiceById.get(record.decisionId)?.label ?? null,
      outcome: record.decisionId === null
        ? null
        : arcById.get(record.arcId).outcomes[record.outcome],
      description: record.status === "COMPLETED"
        ? arcById.get(record.arcId).outcomes[record.outcome]
        : arcById.get(record.arcId).description,
    })),
    objectives: activeObjectives.filter((objective) => discoveredArcIds.has(objective.arcId)),
    evidence,
    history,
    availableObjectives: getAvailableCharacterStoryObjectives(state),
    availableEvidence: getAvailableCharacterStoryEvidence(state),
    availableEvidenceExaminations,
    availableDecisions: getAvailableCharacterStoryDecisions(state),
    availableCompletions,
  };
}

export function startCharacterStoryArc(state, arcId) {
  const arc = arcById.get(arcId);
  const record = getArcRecord(state, arcId);
  if (!arc || !record || record.status !== "AVAILABLE") {
    throw new Error("That optional character story is not available to start.");
  }
  const gossip = getGossip(arc.gossipId);
  const presence = getResidentWorldStatus(gossip.sourceResidentId, state.minutes, state);
  if (
    state.activeConversation !== gossip.sourceResidentId ||
    state.character.locationId !== presence.locationId ||
    !presence.isAvailable
  ) {
    throw new Error("Start this story after hearing its lead from the resident who shared it.");
  }
  const nextRecord = addHistory({
    ...record,
    status: "ACTIVE",
    startedDay: state.day,
    startedMinutes: state.minutes,
  }, "STARTED", arcId, state.day, state.minutes);
  return updateArcRecord(state, nextRecord);
}

export function completeCharacterStoryObjective(state, objectiveId) {
  const objective = objectiveById.get(objectiveId);
  const arcRecord = objective ? getArcRecord(state, objective.arcId) : null;
  if (!objective || !arcRecord || arcRecord.status !== "ACTIVE") {
    throw new Error("That character-story objective is not active.");
  }
  if (arcRecord.completedObjectiveIds.includes(objectiveId)) {
    throw new Error("That character-story objective is already complete.");
  }
  if (!objectiveRequirementsMet(state, arcRecord, objective)) {
    if (objective.evidenceId) {
      throw new Error("Find and examine the related story evidence before completing this objective.");
    }
    if (objective.eventId) {
      throw new Error("Complete the related community-event activity before completing this objective.");
    }
    if (objective.requiresCompletedArc) {
      throw new Error("Complete the related character story before pursuing this optional objective.");
    }
    const resident = residentById.get(objective.residentId);
    const location = locationById.get(objective.locationId);
    throw new Error(`Talk to ${resident.name} at ${location.name} before completing this objective.`);
  }
  const record = addHistory({
    ...arcRecord,
    completedObjectiveIds: [...arcRecord.completedObjectiveIds, objectiveId],
  }, "OBJECTIVE_COMPLETED", objectiveId, state.day, state.minutes);
  return updateArcRecord(state, record);
}

export function investigateCharacterStoryEvidence(state, evidenceId) {
  const evidence = evidenceById.get(evidenceId);
  const record = evidence ? getArcRecord(state, evidence.arcId) : null;
  if (!evidence || !record || record.status !== "ACTIVE") {
    throw new Error("That character-story evidence is not available.");
  }
  if (record.evidence.some((entry) => entry.evidenceId === evidenceId)) {
    throw new Error("You have already found that character-story evidence.");
  }
  if (!canInvestigateEvidence(state, record, evidence)) {
    const location = locationById.get(evidence.locationId);
    throw new Error(`Follow the available lead and investigate at ${location.name} during the listed time and conditions.`);
  }
  const advanced = addHistory({
    ...record,
    evidence: [...record.evidence, {
      evidenceId,
      status: "DISCOVERED",
      discoveredDay: state.day,
      discoveredMinutes: state.minutes,
      examinedDay: null,
      examinedMinutes: null,
    }],
  }, "EVIDENCE_DISCOVERED", evidenceId, state.day, state.minutes);
  return {
    state: updateArcRecord(state, advanced),
    evidence,
  };
}

export function examineCharacterStoryEvidence(state, evidenceId) {
  const evidence = evidenceById.get(evidenceId);
  const arcRecord = evidence ? getArcRecord(state, evidence.arcId) : null;
  const found = arcRecord?.evidence.find((entry) => entry.evidenceId === evidenceId);
  if (!evidence || !found || arcRecord.status !== "ACTIVE") {
    throw new Error("Find that character-story evidence before examining it.");
  }
  if (found.status === "EXAMINED") throw new Error("You have already examined that evidence.");
  if (state.character.locationId !== evidence.locationId) {
    throw new Error(`Examine that evidence at ${locationById.get(evidence.locationId).name}.`);
  }
  const record = addHistory({
    ...arcRecord,
    evidence: arcRecord.evidence.map((entry) =>
      entry.evidenceId === evidenceId
        ? { ...entry, status: "EXAMINED", examinedDay: state.day, examinedMinutes: state.minutes }
        : entry),
  }, "EVIDENCE_EXAMINED", evidenceId, state.day, state.minutes);
  return {
    state: updateArcRecord(state, record),
    evidence,
  };
}

export function makeCharacterStoryDecision(state, decisionId) {
  const choice = choiceById.get(decisionId);
  const record = choice ? getArcRecord(state, choice.arcId) : null;
  if (!choice || !record || record.status !== "ACTIVE") {
    throw new Error("That character-story decision is not available.");
  }
  if (record.decisionId !== null) {
    throw new Error("You have already made this character-story decision.");
  }
  if (!canChooseDecision(state, record, choice)) {
    throw new Error("Complete the listed objectives and talk with the named resident at the required location before deciding.");
  }
  const nextRecord = addHistory({
    ...record,
    decisionId,
    outcome: choice.outcome,
  }, "DECISION_MADE", decisionId, state.day, state.minutes);
  return updateArcRecord(state, nextRecord);
}

export function completeCharacterStoryArc(state, arcId) {
  const arc = arcById.get(arcId);
  const record = getArcRecord(state, arcId);
  if (!arc || !record || record.status !== "ACTIVE") {
    throw new Error("That character story is not active.");
  }
  if (record.completionApplied) {
    throw new Error("The completion consequences for this story have already been applied.");
  }
  const choice = choiceById.get(record.decisionId);
  if (
    !choice ||
    choice.arcId !== arcId ||
    !choice.requiredObjectives.every((id) => record.completedObjectiveIds.includes(id)) ||
    !arc.objectives.filter((objective) => !objective.optional)
      .every((objective) => record.completedObjectiveIds.includes(objective.id))
  ) {
    throw new Error("Complete the required objectives and make a final story decision first.");
  }
  const nextRecord = addHistory({
    ...record,
    status: "COMPLETED",
    finishedDay: state.day,
    finishedMinutes: state.minutes,
    completionApplied: true,
  }, "COMPLETED", choice.id, state.day, state.minutes);
  return {
    state: updateArcRecord(state, nextRecord),
    arc,
    choice,
  };
}

export function abandonCharacterStoryArc(state, arcId) {
  const record = getArcRecord(state, arcId);
  if (!record || record.status !== "ACTIVE") {
    throw new Error("Only an active character story can be abandoned.");
  }
  const nextRecord = addHistory({
    ...record,
    status: "ABANDONED",
    finishedDay: state.day,
    finishedMinutes: state.minutes,
  }, "ABANDONED", arcId, state.day, state.minutes);
  return updateArcRecord(state, nextRecord);
}

export function getCharacterStoryDialogue(state, residentId) {
  const matching = CHARACTER_STORY_ARCS
    .filter((arc) => arc.residentIds.includes(residentId))
    .map((arc) => ({ arc, record: getArcRecord(state, arc.id) }))
    .filter(({ record }) => record && ["ACTIVE", "COMPLETED", "ABANDONED"].includes(record.status));
  for (const { arc, record } of matching) {
    if (record.status === "COMPLETED") {
      return `${residentById.get(residentId).name}: "${arc.outcomes[record.outcome]}"`;
    }
    if (record.status === "ABANDONED") continue;
    const nextEvidence = CHARACTER_STORY_EVIDENCE.find((evidence) =>
      evidence.arcId === arc.id && !record.evidence.some((entry) => entry.evidenceId === evidence.id));
    const evidenceFound = record.evidence.some((entry) => entry.status === "EXAMINED");
    const pendingOptional = arc.objectives.find((objective) =>
      objective.optional && !record.completedObjectiveIds.includes(objective.id));
    const target = residentById.get(residentId);
    if (!record.completedObjectiveIds.some((id) =>
      arc.objectives.find((objective) => objective.id === id && objective.residentId === residentId))) {
      return `${target.name}: "${arc.description}"`;
    }
    if (!evidenceFound && nextEvidence) {
      return `${target.name}: "${nextEvidence.lead}"`;
    }
    if (pendingOptional) {
      const optionalResident = residentById.get(pendingOptional.residentId);
      return `${target.name}: "${optionalResident.name} may have another perspective before you decide."`;
    }
    if (record.decisionId === null) {
      return `${target.name}: "The evidence is clear enough to choose how we handle this. The choice is yours."`;
    }
  }
  return null;
}

export function validateCharacterStoryState(value, day, minutes, gossipDiscoveries) {
  if (
    !value ||
    !Array.isArray(value.arcs) ||
    value.arcs.length !== CHARACTER_STORY_ARCS.length ||
    !Array.isArray(gossipDiscoveries)
  ) return false;
  const now = day * 1440 + minutes;
  const byId = new Map(value.arcs.map((record) => [record?.arcId, record]));
  if (
    byId.size !== CHARACTER_STORY_ARCS.length ||
    CHARACTER_STORY_ARCS.some((arc) => !byId.has(arc.id))
  ) return false;
  for (const arc of CHARACTER_STORY_ARCS) {
    const record = byId.get(arc.id);
    if (
      !record ||
      !VALID_ARC_STATUSES.has(record.status) ||
      !Array.isArray(record.completedObjectiveIds) ||
      new Set(record.completedObjectiveIds).size !== record.completedObjectiveIds.length ||
      record.completedObjectiveIds.some((id) =>
        objectiveById.get(id)?.arcId !== arc.id) ||
      !Array.isArray(record.evidence) ||
      !Array.isArray(record.history) ||
      record.history.length > CHARACTER_STORY_HISTORY_LIMIT ||
      typeof record.completionApplied !== "boolean"
    ) return false;
    const hasDiscovery = gossipDiscoveries.some((entry) => entry.gossipId === arc.gossipId);
    const validTimestamp = (entryDay, entryMinutes, nullable) =>
      nullable && entryDay === null && entryMinutes === null ||
      Number.isInteger(entryDay) && entryDay >= 1 && entryDay <= day &&
      Number.isInteger(entryMinutes) && entryMinutes >= 0 && entryMinutes < 1440 &&
      entryDay * 1440 + entryMinutes <= now;
    if (record.status === "HIDDEN") {
      if (
        hasDiscovery ||
        record.discoveredDay !== null ||
        record.discoveredMinutes !== null ||
        record.startedDay !== null ||
        record.startedMinutes !== null ||
        record.finishedDay !== null ||
        record.finishedMinutes !== null ||
        record.completedObjectiveIds.length > 0 ||
        record.evidence.length > 0 ||
        record.decisionId !== null ||
        record.outcome !== null ||
        record.completionApplied ||
        record.history.length > 0
      ) return false;
      continue;
    }
    if (
      !hasDiscovery ||
      !validTimestamp(record.discoveredDay, record.discoveredMinutes, false) ||
      !record.history.some((entry) =>
        entry.event === "DISCOVERED" &&
        entry.targetId === arc.gossipId &&
        entry.day === record.discoveredDay &&
        entry.minutes === record.discoveredMinutes)
    ) return false;
    if (["ACTIVE", "COMPLETED", "FAILED", "ABANDONED"].includes(record.status)) {
      if (!validTimestamp(record.startedDay, record.startedMinutes, false)) return false;
    } else if (record.startedDay !== null || record.startedMinutes !== null) return false;
    if (["COMPLETED", "FAILED", "ABANDONED"].includes(record.status)) {
      if (!validTimestamp(record.finishedDay, record.finishedMinutes, false)) return false;
    } else if (record.finishedDay !== null || record.finishedMinutes !== null) return false;
    if (
      record.decisionId !== null &&
      (choiceById.get(record.decisionId)?.arcId !== arc.id ||
        !record.history.some((entry) =>
          entry.event === "DECISION_MADE" &&
          entry.targetId === record.decisionId &&
          entry.day >= record.startedDay))
    ) return false;
    if (
      (record.decisionId === null && record.outcome !== null) ||
      (record.decisionId !== null &&
        record.outcome !== choiceById.get(record.decisionId).outcome)
    ) return false;
    if (
      record.status === "AVAILABLE" &&
      (record.completedObjectiveIds.length > 0 ||
        record.evidence.length > 0 ||
        record.decisionId !== null ||
        record.outcome !== null ||
        record.completionApplied)
    ) return false;
    if (
      record.status === "COMPLETED" &&
      (!record.decisionId ||
        !record.completionApplied ||
        record.outcome !== choiceById.get(record.decisionId).outcome ||
        !choiceById.get(record.decisionId).requiredObjectives
          .every((id) => record.completedObjectiveIds.includes(id)) ||
        !arc.objectives.filter((objective) => !objective.optional)
          .every((objective) => record.completedObjectiveIds.includes(objective.id)))
    ) return false;
    if (
      record.status !== "COMPLETED" &&
      record.completionApplied
    ) return false;
    const evidenceIds = new Set();
    for (const evidence of record.evidence) {
      const definition = evidenceById.get(evidence?.evidenceId);
      if (
        !definition ||
        definition.arcId !== arc.id ||
        evidenceIds.has(evidence.evidenceId) ||
        !["DISCOVERED", "EXAMINED"].includes(evidence.status) ||
        !validTimestamp(evidence.discoveredDay, evidence.discoveredMinutes, false) ||
        (evidence.status === "DISCOVERED" &&
          (evidence.examinedDay !== null || evidence.examinedMinutes !== null)) ||
        (evidence.status === "EXAMINED" &&
          !validTimestamp(evidence.examinedDay, evidence.examinedMinutes, false))
      ) return false;
      evidenceIds.add(evidence.evidenceId);
    }
    let previousHistoryId = 0;
    let previousHistoryTime = 0;
    const historyEvents = new Set();
    const objectiveEvents = new Set();
    for (const entry of record.history) {
      const eventTime = entry?.day * 1440 + entry?.minutes;
      const eventKey = `${entry?.event}:${entry?.targetId}`;
      const validEvent = {
        DISCOVERED: entry?.targetId === arc.gossipId,
        STARTED: entry?.targetId === arc.id,
        OBJECTIVE_COMPLETED: objectiveById.get(entry?.targetId)?.arcId === arc.id &&
          record.completedObjectiveIds.includes(entry.targetId),
        EVIDENCE_DISCOVERED: evidenceById.get(entry?.targetId)?.arcId === arc.id &&
          evidenceIds.has(entry.targetId),
        EVIDENCE_EXAMINED: evidenceById.get(entry?.targetId)?.arcId === arc.id &&
          record.evidence.some((evidence) =>
            evidence.evidenceId === entry.targetId && evidence.status === "EXAMINED"),
        DECISION_MADE: choiceById.get(entry?.targetId)?.arcId === arc.id &&
          record.decisionId === entry.targetId,
        COMPLETED: entry?.targetId === record.decisionId && record.status === "COMPLETED",
        ABANDONED: entry?.targetId === arc.id && record.status === "ABANDONED",
        FAILED: entry?.targetId === arc.id && record.status === "FAILED",
      }[entry?.event] === true;
      if (
        !entry ||
        !Number.isSafeInteger(entry.id) ||
        entry.id <= previousHistoryId ||
        historyEvents.has(eventKey) ||
        !validEvent ||
        !Number.isInteger(entry.day) ||
        !Number.isInteger(entry.minutes) ||
        entry.minutes < 0 ||
        entry.minutes >= 1440 ||
        eventTime > now ||
        eventTime < previousHistoryTime
      ) return false;
      previousHistoryId = entry.id;
      previousHistoryTime = eventTime;
      historyEvents.add(eventKey);
      if (entry.event === "OBJECTIVE_COMPLETED") objectiveEvents.add(entry.targetId);
    }
    if (
      objectiveEvents.size !== record.completedObjectiveIds.length ||
      record.completedObjectiveIds.some((id) => !objectiveEvents.has(id)) ||
      !historyEvents.has(`DISCOVERED:${arc.gossipId}`) ||
      (record.status === "AVAILABLE" && historyEvents.has(`STARTED:${arc.id}`)) ||
      (["ACTIVE", "COMPLETED", "FAILED", "ABANDONED"].includes(record.status) &&
        !historyEvents.has(`STARTED:${arc.id}`)) ||
      (record.status === "COMPLETED" && !historyEvents.has(`COMPLETED:${record.decisionId}`)) ||
      (record.status === "ABANDONED" && !historyEvents.has(`ABANDONED:${arc.id}`)) ||
      (record.status === "FAILED" && !historyEvents.has(`FAILED:${arc.id}`)) ||
      (record.decisionId !== null && !historyEvents.has(`DECISION_MADE:${record.decisionId}`))
    ) return false;
    for (const evidence of record.evidence) {
      const discovered = record.history.find((entry) =>
        entry.event === "EVIDENCE_DISCOVERED" && entry.targetId === evidence.evidenceId);
      const examined = record.history.find((entry) =>
        entry.event === "EVIDENCE_EXAMINED" && entry.targetId === evidence.evidenceId);
      if (
        !discovered ||
        discovered.day !== evidence.discoveredDay ||
        discovered.minutes !== evidence.discoveredMinutes ||
        (evidence.status === "DISCOVERED" && examined) ||
        (evidence.status === "EXAMINED" &&
          (!examined ||
            examined.day !== evidence.examinedDay ||
            examined.minutes !== evidence.examinedMinutes))
      ) return false;
    }
  }
  return true;
}
