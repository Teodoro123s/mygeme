import { getWeatherAt } from "./weatherSystem.js";
import { getResidentWorldStatus } from "./npcScheduleData.js";

export const MYSTERY_QUEST_ID = 3;
export const MYSTERY_EVIDENCE_HISTORY_LIMIT = 500;

export const MYSTERY_QUEST = Object.freeze({
  id: MYSTERY_QUEST_ID,
  title: "The Barangay That Forgot",
  description: "Two dates in an old public record do not agree. Follow the discrepancy if you wish.",
});

export const MYSTERY_OBJECTIVES = Object.freeze([
  {
    id: 201,
    description: "Examine the altered entry in the Barangay Hall ledger.",
    optional: false,
    alternativeGroup: null,
  },
  {
    id: 202,
    description: "Compare it with a second account from the river or a resident.",
    optional: false,
    alternativeGroup: "independent_account",
  },
  {
    id: 203,
    description: "Connect the accounts and choose what should become known.",
    optional: false,
    alternativeGroup: null,
  },
  {
    id: 204,
    description: "Check the plaza notice board for a supporting note (optional).",
    optional: true,
    alternativeGroup: null,
  },
]);

export const MYSTERY_EVIDENCE_CATALOG = Object.freeze([
  {
    id: 101,
    name: "Ledger Copy with a Shifted Date",
    description: "A duplicate household tally is dated one day later than the public register. A small S.S. initial sits beside the correction.",
    locationId: 3,
    startMinutes: 480,
    endMinutes: 1020,
    weatherIds: null,
    lead: "Inspect the public ledger shelf.",
    requiresCompletedObjectiveId: null,
    requiresAnyEvidenceIds: [],
    requiresAnyGossipIds: [],
    requiresTrust: null,
    optional: false,
    sourceGossipId: null,
  },
  {
    id: 102,
    name: "Twin Marks Beneath the Riverside Rail",
    description: "Two close-set chalk marks sit at the same height. A short lantern tally is scratched beside them.",
    locationId: 11,
    startMinutes: 360,
    endMinutes: 1080,
    weatherIds: ["SUNNY", "CLOUDY"],
    lead: "Look along the safe, visible section of the river rail.",
    requiresCompletedObjectiveId: 201,
    requiresAnyEvidenceIds: [],
    requiresAnyGossipIds: [],
    requiresTrust: null,
    optional: false,
    sourceGossipId: null,
  },
  {
    id: 103,
    name: "Selya's Pencil Note",
    description: "A folded note says to count households rather than names and to avoid issuing a second relief claim.",
    locationId: 13,
    startMinutes: 480,
    endMinutes: 1020,
    weatherIds: null,
    lead: "Ask about the old correction, then inspect the sewing-room drawer.",
    requiresCompletedObjectiveId: 201,
    requiresAnyEvidenceIds: [],
    requiresAnyGossipIds: [],
    requiresTrust: 1,
    optional: false,
    sourceGossipId: null,
  },
  {
    id: 104,
    name: "Cross-Referenced Household Count",
    description: "The ledger dates, river tally, and handwritten note describe one short relocation recorded across two calendar days.",
    locationId: 3,
    startMinutes: 0,
    endMinutes: 1440,
    weatherIds: null,
    lead: null,
    requiresCompletedObjectiveId: 202,
    requiresAnyEvidenceIds: [],
    requiresAnyGossipIds: [],
    requiresTrust: null,
    optional: false,
    sourceGossipId: null,
  },
  {
    id: 105,
    name: "A Folded Notice Margin",
    description: "A penciled margin records a lantern count, but no names or reason for gathering.",
    locationId: 5,
    startMinutes: 1020,
    endMinutes: 1200,
    weatherIds: null,
    lead: "Check behind the plaza notice board after the day's activity.",
    requiresCompletedObjectiveId: 201,
    requiresAnyEvidenceIds: [],
    requiresAnyGossipIds: [],
    requiresTrust: null,
    optional: true,
    sourceGossipId: null,
  },
  {
    id: 106,
    name: "Mang Pilo's Witness Account",
    description: "Mang Pilo remembers helping a few households cross after midnight, then being asked to write the count beside the next day's date.",
    locationId: 5,
    startMinutes: 0,
    endMinutes: 1440,
    weatherIds: null,
    lead: null,
    requiresCompletedObjectiveId: 201,
    requiresAnyEvidenceIds: [],
    requiresAnyGossipIds: [7],
    requiresTrust: null,
    optional: false,
    sourceGossipId: 7,
  },
  {
    id: 107,
    name: "Carbon Slip with Niko's Initials",
    description: "The duplicate's carbon bears Niko's clerk initials beside the date Selya penciled on her note. The copy was made the following morning.",
    locationId: 3,
    startMinutes: 480,
    endMinutes: 1020,
    weatherIds: null,
    lead: "Check the loose carbon edge beneath the Hall ledger.",
    requiresCompletedObjectiveId: 201,
    requiresAnyEvidenceIds: [101],
    requiresAnyGossipIds: [],
    requiresTrust: null,
    optional: true,
    sourceGossipId: 10,
  },
]);

export const MYSTERY_CONNECTIONS = Object.freeze([
  {
    id: 1,
    route: "RIVERSIDE_MARKS",
    evidenceIds: [101, 102],
    description: "Cross-reference the ledger against the marks at the Riverside.",
  },
  {
    id: 2,
    route: "QUIET_RESIDENT_NOTE",
    evidenceIds: [101, 103],
    description: "Cross-reference the ledger against Selya's note.",
  },
  {
    id: 3,
    route: "WITNESS_ACCOUNT",
    evidenceIds: [101, 106],
    description: "Cross-reference the ledger against Mang Pilo's account.",
  },
]);

export const MYSTERY_DECISION_CHOICES = Object.freeze([
  {
    id: 1,
    outcome: "PUBLIC_DISCLOSURE",
    label: "Share the corrected account publicly without household names; Niko may become guarded.",
    locationId: 5,
  },
  {
    id: 2,
    outcome: "PRIVATE_REPAIR",
    label: "Keep household names private and speak with Selya.",
    locationId: 13,
  },
]);

export const MYSTERY_REVELATIONS = Object.freeze([
  {
    id: 301,
    title: "The Carbon Copy's Other Author",
    description: "Selya did move the date, but the carbon shows Niko prepared the duplicate. Her initials mark a correction, not a second household count. The evidence clears her of acting alone without yet explaining why Niko stayed silent.",
    discoveryRequirements: {
      evidence: [101, 107],
      revelations: [],
      anyEvidence: [],
      decisions: [],
      anyDecisions: [],
      delayDays: 0,
    },
    relatedEvidenceIds: [101, 107],
    relatedResidentIds: [3, 13, 18],
    relatedDecisionIds: [],
    triggerConditions: { locationId: 3, residentConversationId: null },
    consequences: ["Selya is no longer the only person connected to the duplicate."],
    optional: false,
  },
  {
    id: 302,
    title: "A Quiet Agreement",
    description: "Selya and Niko coordinated the nameless household count. Selya supplied the correction; Niko used his clerk's authority to copy it. They agreed to omit names, but never agreed that Selya should carry all the suspicion.",
    discoveryRequirements: {
      evidence: [107],
      revelations: [301],
      anyEvidence: [102, 103, 106],
      decisions: [],
      anyDecisions: [],
      delayDays: 0,
    },
    relatedEvidenceIds: [101, 107, 102, 103, 106],
    relatedResidentIds: [11, 13, 18],
    relatedDecisionIds: [],
    interpretationsByRoute: {
      RIVERSIDE_MARKS: "The ledger and physical marks support the date sequence; they do not prove who first asked for the correction.",
      QUIET_RESIDENT_NOTE: "Selya's note supports the privacy motive; it does not excuse Niko's omission.",
      WITNESS_ACCOUNT: "Pilo's verified memory supports the crossing time; it cannot establish who authored every line.",
    },
    triggerConditions: { locationId: 3, residentConversationId: null },
    consequences: ["The investigation records the Niko–Selya connection without treating suspicion as proof."],
    optional: false,
  },
  {
    id: 303,
    title: "The Clerk's Quiet Betrayal",
    description: "Niko admits he let people infer that Selya alone altered the record. He feared that naming his own role would invite a roster audit and expose the households they had tried to protect. The fear was understandable; leaving Selya to absorb the blame was still his choice.",
    discoveryRequirements: {
      evidence: [],
      revelations: [302],
      anyEvidence: [],
      decisions: [],
      anyDecisions: [1, 2],
      delayDays: 1,
    },
    relatedEvidenceIds: [101, 107],
    relatedResidentIds: [3, 13, 18],
    relatedDecisionIds: [1],
    triggerConditions: { locationId: 3, residentConversationId: 18 },
    consequences: [
      "A public disclosure makes Niko guarded until the player acknowledges his concern and repairs trust.",
      "A private repair lets Niko file a nameless correction before he gives his full account.",
    ],
    optional: false,
  },
]);

const evidenceById = new Map(
  MYSTERY_EVIDENCE_CATALOG.map((entry) => [entry.id, entry]),
);
const objectiveById = new Map(
  MYSTERY_OBJECTIVES.map((entry) => [entry.id, entry]),
);
const connectionById = new Map(
  MYSTERY_CONNECTIONS.map((entry) => [entry.id, entry]),
);
const decisionById = new Map(
  MYSTERY_DECISION_CHOICES.map((entry) => [entry.id, entry]),
);
const revelationById = new Map(
  MYSTERY_REVELATIONS.map((entry) => [entry.id, entry]),
);
const VALID_QUEST_STATES = new Set([
  "LOCKED",
  "AVAILABLE",
  "ACTIVE",
  "COMPLETED",
  "FAILED",
  "ABANDONED",
]);
const EVIDENCE_STATES = new Set([
  "DISCOVERED",
  "EXAMINED",
  "VERIFIED",
  "CONNECTED",
]);

export function createInitialMysteryState() {
  return {
    questId: MYSTERY_QUEST_ID,
    status: "AVAILABLE",
    outcome: null,
    route: null,
    revealedObjectiveIds: [],
    completedObjectiveIds: [],
    evidence: [],
    decisions: [],
    revelations: [],
    delayedConsequences: [],
    ending: {
      status: "LOCKED",
      endingId: null,
      finalChoiceId: null,
      reachedDay: null,
      reachedMinutes: null,
      viewedDay: null,
      viewedMinutes: null,
      epilogueText: null,
      snapshot: null,
    },
  };
}

export function getMysteryEvidenceRecord(mystery, evidenceId) {
  return mystery?.evidence?.find((entry) => entry.evidenceId === evidenceId) ?? null;
}

export function getMysteryEvidenceDefinition(evidenceId) {
  return evidenceById.get(evidenceId) ?? null;
}

export function getMysteryObjective(objectiveId) {
  return objectiveById.get(objectiveId) ?? null;
}

export function getMysteryConnection(connectionId) {
  return connectionById.get(connectionId) ?? null;
}

export function getMysteryDecision(choiceId) {
  return decisionById.get(choiceId) ?? null;
}

export function getMysteryRevelation(revelationId) {
  return revelationById.get(revelationId) ?? null;
}

export function getMysteryRevelationRecord(mystery, revelationId) {
  return mystery?.revelations?.find((entry) => entry.revelationId === revelationId) ?? null;
}

function hasEvidenceAtLeast(mystery, evidenceId, requiredStates) {
  const record = getMysteryEvidenceRecord(mystery, evidenceId);
  return Boolean(record && requiredStates.includes(record.status));
}

function hasRequiredGossip(state, gossipIds) {
  return gossipIds.some((gossipId) =>
    state.gossipDiscoveries.some((entry) => entry.gossipId === gossipId));
}

function hasRequiredEvidence(state, evidenceIds) {
  return evidenceIds.some((evidenceId) =>
    hasEvidenceAtLeast(state.mystery, evidenceId, ["DISCOVERED", "EXAMINED", "VERIFIED", "CONNECTED"]));
}

export function canInvestigateMysteryEvidence(definition, state) {
  if (!definition || !state.mystery) return false;
  const endingReached = ["REACHED", "VIEWED"].includes(state.mystery.ending?.status);
  const active = state.mystery.status === "ACTIVE" && !endingReached;
  const optionalAfterCompletion = definition.optional &&
    (state.mystery.status === "COMPLETED" || endingReached);
  if (!active && !optionalAfterCompletion) return false;
  if (definition.id === 104 || definition.id === 106) return false;
  if (getMysteryEvidenceRecord(state.mystery, definition.id)) return false;
  if (state.character.locationId !== definition.locationId) return false;
  if (state.minutes < definition.startMinutes || state.minutes >= definition.endMinutes) return false;
  if (definition.weatherIds && !definition.weatherIds.includes(getWeatherAt(state.day, state.minutes).id)) {
    return false;
  }
  if (
    definition.requiresCompletedObjectiveId !== null &&
    !state.mystery.completedObjectiveIds.includes(definition.requiresCompletedObjectiveId)
  ) return false;
  if (
    definition.requiresAnyEvidenceIds.length > 0 &&
    !hasRequiredEvidence(state, definition.requiresAnyEvidenceIds)
  ) return false;
  if (
    definition.requiresAnyGossipIds.length > 0 &&
    !hasRequiredGossip(state, definition.requiresAnyGossipIds)
  ) return false;
  if (definition.requiresTrust !== null) {
    const trust = state.relationships.find((entry) => entry.residentId === 13)?.trust ?? 0;
    if (trust < definition.requiresTrust && !hasRequiredGossip(state, [6])) return false;
  }
  return true;
}

export function getAvailableMysteryLeads(state) {
  if (!state.mystery || !["ACTIVE", "COMPLETED"].includes(state.mystery.status)) return [];
  return MYSTERY_EVIDENCE_CATALOG
    .filter((entry) => canInvestigateMysteryEvidence(entry, state))
    .map((entry) => ({ targetId: entry.id, lead: entry.lead }));
}

export function canConnectMysteryEvidence(connection, state) {
  if (
    !connection ||
    state.mystery?.status !== "ACTIVE" ||
    ["REACHED", "VIEWED"].includes(state.mystery.ending?.status) ||
    state.character.locationId !== 3 ||
    !state.mystery.completedObjectiveIds.includes(202)
  ) return false;
  return connection.evidenceIds.every((evidenceId) =>
    hasEvidenceAtLeast(state.mystery, evidenceId, ["EXAMINED", "VERIFIED", "CONNECTED"]));
}

export function getAvailableMysteryConnections(state) {
  if (!state.mystery) return [];
  if (getMysteryEvidenceRecord(state.mystery, 104)) return [];
  return MYSTERY_CONNECTIONS
    .filter((connection) => canConnectMysteryEvidence(connection, state))
    .map(({ id, description }) => ({ id, description }));
}

export function canMakeMysteryDecision(choice, state) {
  if (
    !choice ||
    state.mystery?.status !== "ACTIVE" ||
    ["REACHED", "VIEWED"].includes(state.mystery.ending?.status) ||
    state.mystery.decisions.length > 0 ||
    !getMysteryEvidenceRecord(state.mystery, 104) ||
    state.character.locationId !== choice.locationId
  ) return false;
  if (choice.id === 2) {
    const relationship = state.relationships.find((entry) => entry.residentId === 13);
    const presence = getResidentWorldStatus(13, state.minutes, state);
    return state.activeConversation === 13 &&
      presence?.locationId === choice.locationId &&
      presence.isAvailable &&
      (relationship?.trust ?? 0) >= 1;
  }
  return true;
}

export function getAvailableMysteryDecisions(state) {
  if (!state.mystery) return [];
  return MYSTERY_DECISION_CHOICES
    .filter((choice) => canMakeMysteryDecision(choice, state))
    .map(({ id, label, locationId }) => ({ id, label, locationId }));
}

function getDelayedConsequence(mystery) {
  return mystery?.delayedConsequences?.[0] ?? null;
}

function hasRevelationEvidence(mystery, evidenceIds) {
  return evidenceIds.every((evidenceId) =>
    hasEvidenceAtLeast(mystery, evidenceId, ["EXAMINED", "VERIFIED", "CONNECTED"]));
}

export function canRevealMysteryRevelation(revelation, state) {
  const mystery = state.mystery;
  const requirements = revelation?.discoveryRequirements;
  const trigger = revelation?.triggerConditions;
  if (
    !revelation ||
    !requirements ||
    !trigger ||
    !["ACTIVE", "COMPLETED"].includes(mystery?.status) ||
    getMysteryRevelationRecord(mystery, revelation.id) ||
    state.character.locationId !== trigger.locationId ||
    !hasRevelationEvidence(mystery, requirements.evidence) ||
    !requirements.revelations.every((id) => getMysteryRevelationRecord(mystery, id)) ||
    !requirements.decisions.every((choiceId) =>
      mystery.decisions.some((entry) => entry.choiceId === choiceId)) ||
    (requirements.anyDecisions.length > 0 && !requirements.anyDecisions.some((choiceId) =>
      mystery.decisions.some((entry) => entry.choiceId === choiceId))) ||
    (requirements.anyEvidence.length > 0 && !requirements.anyEvidence.some((evidenceId) =>
      hasEvidenceAtLeast(mystery, evidenceId, ["EXAMINED", "VERIFIED", "CONNECTED"])))
  ) return false;

  if (revelation.id === 302 && mystery.route === null) return false;

  if (revelation.id === 303) {
    const decision = mystery.decisions[0];
    const consequence = getDelayedConsequence(mystery);
    const presence = getResidentWorldStatus(
      trigger.residentConversationId,
      state.minutes,
      state,
    );
    if (
      state.activeConversation !== trigger.residentConversationId ||
      !presence?.isAvailable ||
      presence.locationId !== trigger.locationId ||
      state.day < decision.day + requirements.delayDays ||
      !consequence ||
      consequence.status !== (decision.choiceId === 1 ? "RESOLVED" : "ACTIVE")
    ) return false;
  }
  return true;
}

export function getAvailableMysteryRevelationLeads(state) {
  if (!state.mystery) return [];
  return MYSTERY_REVELATIONS
    .filter((revelation) => canRevealMysteryRevelation(revelation, state))
    .map(({ id }) => ({
      targetId: id,
      lead: id === 301
        ? "The carbon marks and the examined ledger now support a clearer account."
        : id === 302
          ? "Compare the duplicate with the independent account you examined."
          : "Niko may be ready to explain what he left unsaid.",
    }));
}

export function canRepairMysteryTrust(state) {
  const mystery = state.mystery;
  const consequence = getDelayedConsequence(mystery);
  const presence = getResidentWorldStatus(18, state.minutes, state);
  return mystery?.outcome === "PUBLIC_DISCLOSURE" &&
    consequence?.consequenceId === "NIKO_GUARDED" &&
    consequence.status === "ACTIVE" &&
    state.character.locationId === 3 &&
    state.activeConversation === 18 &&
    presence?.locationId === 3 &&
    presence.isAvailable &&
    getMysteryRevelationRecord(mystery, 302) !== null;
}

export function getAvailableMysteryTrustActions(state) {
  return canRepairMysteryTrust(state)
    ? [{
      actionType: "REPAIR_TRUST",
      targetId: 18,
      lead: "Acknowledge Niko's concern about exposing the households, then ask him to speak plainly.",
    }]
    : [];
}

export function activateMysteryConsequence(state, residentId) {
  const mystery = state.mystery;
  const consequence = getDelayedConsequence(mystery);
  const presence = getResidentWorldStatus(18, state.minutes, state);
  if (
    residentId !== 18 ||
    !consequence ||
    consequence.status !== "PENDING" ||
    state.day < consequence.scheduledDay ||
    state.character.locationId !== 3 ||
    presence?.locationId !== 3 ||
    !presence.isAvailable
  ) return { state, activated: false };

  return {
    state: {
      ...state,
      mystery: {
        ...mystery,
        delayedConsequences: [{
          ...consequence,
          status: "ACTIVE",
          activatedDay: state.day,
          activatedMinutes: state.minutes,
        }],
      },
    },
    activated: true,
    consequenceId: consequence.consequenceId,
  };
}

export function repairMysteryTrust(state) {
  if (!canRepairMysteryTrust(state)) {
    throw new Error("Niko is not ready for this conversation yet.");
  }
  const [consequence] = state.mystery.delayedConsequences;
  return {
    ...state,
    mystery: {
      ...state.mystery,
      delayedConsequences: [{
        ...consequence,
        status: "RESOLVED",
        resolvedDay: state.day,
        resolvedMinutes: state.minutes,
      }],
    },
  };
}

export function revealMysteryRevelation(state, revelationId) {
  const revelation = revelationById.get(revelationId);
  if (!canRevealMysteryRevelation(revelation, state)) {
    throw new Error("That revelation is not available from the discoveries you have made.");
  }
  const record = {
    revelationId,
    discoveredDay: state.day,
    discoveredMinutes: state.minutes,
    discoveryLocationId: state.character.locationId,
    discoveryResidentId: revelation.triggerConditions.residentConversationId,
    relatedEvidenceIds: revelation.relatedEvidenceIds.filter((evidenceId) =>
      getMysteryEvidenceRecord(state.mystery, evidenceId)),
    interpretation: revelation.interpretationsByRoute?.[state.mystery.route] ?? null,
  };
  let delayedConsequences = state.mystery.delayedConsequences;
  if (
    revelationId === 303 &&
    state.mystery.outcome === "PRIVATE_REPAIR" &&
    delayedConsequences[0]?.status === "ACTIVE"
  ) {
    delayedConsequences = [{
      ...delayedConsequences[0],
      status: "RESOLVED",
      resolvedDay: state.day,
      resolvedMinutes: state.minutes,
    }];
  }
  return {
    ...state,
    mystery: {
      ...state.mystery,
      revelations: [...state.mystery.revelations, record],
      delayedConsequences,
    },
  };
}

export function getMysteryRevelationsProjection(state) {
  return (state.mystery?.revelations ?? []).map((record) => {
    const definition = revelationById.get(record.revelationId);
    return {
      revelationId: record.revelationId,
      title: definition.title,
      description: definition.description,
      discoveredDay: record.discoveredDay,
      discoveredMinutes: record.discoveredMinutes,
      relatedEvidenceIds: record.relatedEvidenceIds.join(","),
      relatedResidentIds: definition.relatedResidentIds.join(","),
      relatedDecisionIds: definition.relatedDecisionIds.join(","),
      consequences: definition.consequences.join(" "),
      interpretation: record.interpretation,
    };
  });
}

export function getMysteryConsequencesProjection(state) {
  return (state.mystery?.delayedConsequences ?? []).map((record) => ({
    consequenceId: record.consequenceId,
    status: record.status,
    scheduledDay: record.scheduledDay,
    activatedDay: record.activatedDay,
    resolvedDay: record.resolvedDay,
  }));
}

export function getMysteryEvidenceProjection(state) {
  return (state.mystery?.evidence ?? []).map((record) => {
    const definition = evidenceById.get(record.evidenceId);
    return {
      ...record,
      name: definition.name,
      description: definition.description,
      locationId: definition.locationId,
    };
  });
}

export function getMysteryObjectivesProjection(state) {
  const mystery = state.mystery;
  if (!mystery) return [];
  return MYSTERY_OBJECTIVES
    .filter((objective) => mystery.revealedObjectiveIds.includes(objective.id))
    .map((objective) => ({
      ...objective,
      isComplete: mystery.completedObjectiveIds.includes(objective.id),
    }));
}

export function completeMysteryObjective(state, objectiveId) {
  const mystery = state.mystery;
  const objective = objectiveById.get(objectiveId);
  if (
    !objective ||
    !mystery?.revealedObjectiveIds.includes(objectiveId) ||
    (["REACHED", "VIEWED"].includes(mystery.ending?.status) && objectiveId !== 204)
  ) {
    throw new Error("That investigation objective is not available.");
  }
  if (mystery.completedObjectiveIds.includes(objectiveId)) {
    throw new Error("That investigation objective is already complete.");
  }
  const examinedEvidence = (evidenceId) =>
    hasEvidenceAtLeast(mystery, evidenceId, ["EXAMINED", "VERIFIED", "CONNECTED"]);
  const requirementsMet = objectiveId === 201
    ? examinedEvidence(101)
    : objectiveId === 202
      ? mystery.completedObjectiveIds.includes(201) &&
        [102, 103, 106].some(examinedEvidence)
      : objectiveId === 203
        ? Boolean(getMysteryEvidenceRecord(mystery, 104)) && mystery.decisions.length === 1
        : objectiveId === 204
          ? examinedEvidence(105)
          : false;
  if (!requirementsMet) {
    throw new Error("The evidence required for this objective is not complete yet.");
  }

  const completedObjectiveIds = [...mystery.completedObjectiveIds, objectiveId];
  const revealedObjectiveIds = [...mystery.revealedObjectiveIds];
  if (objectiveId === 201 && !revealedObjectiveIds.includes(202)) revealedObjectiveIds.push(202);
  return {
    ...state,
    mystery: {
      ...mystery,
      status: objectiveId === 203 ? "COMPLETED" : mystery.status,
      completedObjectiveIds,
      revealedObjectiveIds,
    },
  };
}

function createEvidenceRecord(evidenceId, state, status, {
  locationId = state.character.locationId,
  sourceGossipId = null,
  relatedEvidenceIds = [],
} = {}) {
  return {
    evidenceId,
    status,
    discoveredDay: state.day,
    discoveredMinutes: state.minutes,
    discoveryLocationId: locationId,
    sourceGossipId,
    relatedEvidenceIds,
  };
}

export function addMysteryEvidence(state, evidenceId, status = "DISCOVERED", options = {}) {
  if (!evidenceById.has(evidenceId) || !EVIDENCE_STATES.has(status)) {
    throw new Error("The investigation evidence record is invalid.");
  }
  if (getMysteryEvidenceRecord(state.mystery, evidenceId)) return state;
  return {
    ...state,
    mystery: {
      ...state.mystery,
      evidence: [...state.mystery.evidence, createEvidenceRecord(evidenceId, state, status, options)],
      revealedObjectiveIds: evidenceId === 105 &&
        !state.mystery.revealedObjectiveIds.includes(204)
        ? [...state.mystery.revealedObjectiveIds, 204]
        : state.mystery.revealedObjectiveIds,
    },
  };
}

export function setMysteryEvidenceStatus(state, evidenceId, status) {
  if (!EVIDENCE_STATES.has(status)) throw new Error("That evidence state is not supported.");
  return {
    ...state,
    mystery: {
      ...state.mystery,
      evidence: state.mystery.evidence.map((entry) =>
        entry.evidenceId === evidenceId ? { ...entry, status } : entry),
    },
  };
}

export function recordMysteryRumorVerification(state, gossipId, outcome) {
  if (outcome !== "verified") return state;
  if (gossipId === 6) {
    return getMysteryEvidenceRecord(state.mystery, 103)
      ? setMysteryEvidenceStatus(state, 103, "VERIFIED")
      : addMysteryEvidence(state, 103, "VERIFIED");
  }
  if (gossipId === 7 && !getMysteryEvidenceRecord(state.mystery, 106)) {
    return addMysteryEvidence(state, 106, "VERIFIED", {
      locationId: state.character.locationId,
      sourceGossipId: 7,
    });
  }
  if (gossipId === 10) {
    return getMysteryEvidenceRecord(state.mystery, 107)
      ? {
        ...state,
        mystery: {
          ...state.mystery,
          evidence: state.mystery.evidence.map((entry) =>
            entry.evidenceId === 107
              ? { ...entry, status: "VERIFIED", sourceGossipId: 10 }
              : entry),
        },
      }
      : addMysteryEvidence(state, 107, "VERIFIED", {
        locationId: state.character.locationId,
        sourceGossipId: 10,
      });
  }
  return state;
}

export function connectMysteryEvidence(state, connectionId) {
  const connection = connectionById.get(connectionId);
  if (!canConnectMysteryEvidence(connection, state)) {
    throw new Error("Those accounts cannot be connected here yet.");
  }
  let next = addMysteryEvidence(state, 104, "CONNECTED", {
    locationId: 3,
    relatedEvidenceIds: connection.evidenceIds,
  });
  next = {
    ...next,
    mystery: {
      ...next.mystery,
      route: connection.route,
      revealedObjectiveIds: next.mystery.revealedObjectiveIds.includes(203)
        ? next.mystery.revealedObjectiveIds
        : [...next.mystery.revealedObjectiveIds, 203],
    },
  };
  return { state: next, connection };
}

export function makeMysteryDecision(state, choiceId) {
  const choice = decisionById.get(choiceId);
  if (!canMakeMysteryDecision(choice, state)) {
    throw new Error("That story choice is not available here yet.");
  }
  const decision = {
    decisionId: 1,
    choiceId,
    outcome: choice.outcome,
    day: state.day,
    minutes: state.minutes,
  };
  const delayedConsequence = {
    consequenceId: choiceId === 1 ? "NIKO_GUARDED" : "NIKO_FOLLOW_UP",
    status: "PENDING",
    scheduledDay: state.day + 1,
    activatedDay: null,
    activatedMinutes: null,
    resolvedDay: null,
    resolvedMinutes: null,
  };
  return {
    state: {
      ...state,
      mystery: {
        ...state.mystery,
        outcome: choice.outcome,
        decisions: [decision],
        delayedConsequences: [delayedConsequence],
      },
    },
    choice,
  };
}

export function validateMysteryState(mystery, day, minutes, gossipDiscoveries = []) {
  if (
    !mystery ||
    mystery.questId !== MYSTERY_QUEST_ID ||
    !VALID_QUEST_STATES.has(mystery.status) ||
    !(mystery.outcome === null || MYSTERY_DECISION_CHOICES.some((choice) =>
      choice.outcome === mystery.outcome)) ||
    !(mystery.route === null || MYSTERY_CONNECTIONS.some((connection) =>
      connection.route === mystery.route)) ||
    !Array.isArray(mystery.revealedObjectiveIds) ||
    !Array.isArray(mystery.completedObjectiveIds) ||
    !Array.isArray(mystery.evidence) ||
    mystery.evidence.length > MYSTERY_EVIDENCE_HISTORY_LIMIT ||
    !Array.isArray(mystery.decisions) ||
    mystery.decisions.length > 1 ||
    !Array.isArray(mystery.revelations) ||
    mystery.revelations.length > MYSTERY_REVELATIONS.length ||
    !Array.isArray(mystery.delayedConsequences) ||
    mystery.delayedConsequences.length > 1
  ) return false;

  const revealed = new Set(mystery.revealedObjectiveIds);
  const completed = new Set(mystery.completedObjectiveIds);
  if (
    revealed.size !== mystery.revealedObjectiveIds.length ||
    completed.size !== mystery.completedObjectiveIds.length ||
    mystery.revealedObjectiveIds.some((id) => !objectiveById.has(id)) ||
    mystery.completedObjectiveIds.some((id) => !revealed.has(id))
  ) return false;

  const evidenceByRecordId = new Map();
  for (const record of mystery.evidence) {
    const definition = evidenceById.get(record?.evidenceId);
    if (
      !definition ||
      evidenceByRecordId.has(record.evidenceId) ||
      !EVIDENCE_STATES.has(record.status) ||
      !Number.isInteger(record.discoveredDay) || record.discoveredDay < 1 ||
      record.discoveredDay > day ||
      !Number.isInteger(record.discoveredMinutes) || record.discoveredMinutes < 0 ||
      record.discoveredMinutes >= 1440 ||
      record.discoveredDay * 1440 + record.discoveredMinutes > day * 1440 + minutes ||
      !Number.isInteger(record.discoveryLocationId) ||
      record.discoveryLocationId < 1 || record.discoveryLocationId > 15 ||
      record.discoveryLocationId !== definition.locationId ||
      !(record.sourceGossipId === null || definition.sourceGossipId === record.sourceGossipId) ||
      !Array.isArray(record.relatedEvidenceIds) ||
      record.relatedEvidenceIds.some((id) => !evidenceById.has(id)) ||
      new Set(record.relatedEvidenceIds).size !== record.relatedEvidenceIds.length
    ) return false;
    if (
      record.evidenceId === 104 &&
      (record.status !== "CONNECTED" ||
        !MYSTERY_CONNECTIONS.some((connection) =>
          connection.route === mystery.route &&
          JSON.stringify(connection.evidenceIds) === JSON.stringify(record.relatedEvidenceIds)))
    ) return false;
    if (record.evidenceId !== 104 && record.relatedEvidenceIds.length > 0) return false;
    if (record.evidenceId === 105 && mystery.status !== "COMPLETED") return false;
    if (record.evidenceId === 106 && (
      record.status !== "VERIFIED" ||
      record.sourceGossipId !== 7 ||
      !gossipDiscoveries.some((entry) => entry.gossipId === 7 && entry.status === "verified")
    )) return false;
    if (record.evidenceId === 107 && record.sourceGossipId === 10 &&
      !gossipDiscoveries.some((entry) => entry.gossipId === 10 && entry.status === "verified")) {
      return false;
    }
    evidenceByRecordId.set(record.evidenceId, record);
  }

  const decisions = new Set();
  for (const decision of mystery.decisions) {
    const choice = decisionById.get(decision?.choiceId);
    if (
      !choice ||
      decision.decisionId !== 1 ||
      decisions.has(decision.decisionId) ||
      decision.outcome !== choice.outcome ||
      mystery.outcome !== choice.outcome ||
      !Number.isInteger(decision.day) || decision.day < 1 || decision.day > day ||
      !Number.isInteger(decision.minutes) || decision.minutes < 0 || decision.minutes >= 1440 ||
      decision.day * 1440 + decision.minutes > day * 1440 + minutes
    ) return false;
    decisions.add(decision.decisionId);
  }
  if ((mystery.decisions.length === 0) !== (mystery.outcome === null)) return false;

  const revelationRecords = new Map();
  for (const record of mystery.revelations) {
    const definition = revelationById.get(record?.revelationId);
    const discoveredAt = record?.discoveredDay * 1440 + record?.discoveredMinutes;
    const evidenceKnownByDiscovery = (evidenceId) => {
      const evidence = evidenceByRecordId.get(evidenceId);
      return Boolean(
        evidence &&
        ["EXAMINED", "VERIFIED", "CONNECTED"].includes(evidence.status) &&
        evidence.discoveredDay * 1440 + evidence.discoveredMinutes <= discoveredAt
      );
    };
    if (
      !definition ||
      revelationRecords.has(record.revelationId) ||
      !Number.isInteger(record.discoveredDay) || record.discoveredDay < 1 ||
      record.discoveredDay > day ||
      !Number.isInteger(record.discoveredMinutes) || record.discoveredMinutes < 0 ||
      record.discoveredMinutes >= 1440 ||
      discoveredAt > day * 1440 + minutes ||
      record.discoveryLocationId !== definition.triggerConditions.locationId ||
      (definition.triggerConditions.residentConversationId === null
        ? record.discoveryResidentId !== null
        : record.discoveryResidentId !== definition.triggerConditions.residentConversationId) ||
      !Array.isArray(record.relatedEvidenceIds) ||
      record.relatedEvidenceIds.some((id) =>
        !definition.relatedEvidenceIds.includes(id) || !evidenceKnownByDiscovery(id)) ||
      new Set(record.relatedEvidenceIds).size !== record.relatedEvidenceIds.length ||
      (record.interpretation !== null &&
        record.interpretation !== definition.interpretationsByRoute?.[mystery.route])
    ) return false;
    if (
      definition.discoveryRequirements.evidence.some((id) =>
        !evidenceKnownByDiscovery(id)) ||
      definition.discoveryRequirements.revelations.some((id) =>
        !revelationRecords.has(id) ||
        revelationRecords.get(id).discoveredDay * 1440 +
          revelationRecords.get(id).discoveredMinutes > discoveredAt) ||
      definition.discoveryRequirements.decisions.some((choiceId) =>
        !mystery.decisions.some((entry) =>
          entry.choiceId === choiceId &&
          entry.day * 1440 + entry.minutes <= discoveredAt)) ||
      (definition.discoveryRequirements.anyDecisions.length > 0 &&
        !definition.discoveryRequirements.anyDecisions.some((choiceId) =>
          mystery.decisions.some((entry) =>
            entry.choiceId === choiceId &&
            entry.day * 1440 + entry.minutes <= discoveredAt))) ||
      (definition.discoveryRequirements.anyEvidence.length > 0 &&
        !definition.discoveryRequirements.anyEvidence.some((id) =>
          evidenceKnownByDiscovery(id)))
    ) return false;
    if (definition.triggerConditions.residentConversationId !== null) {
      const decision = mystery.decisions[0];
      const expectedStatus = decision?.choiceId === 1 ? "RESOLVED" : "ACTIVE";
      const privateRevelationResolved = definition.id === 303 &&
        decision?.choiceId === 2 &&
        mystery.revelations.some((entry) => entry.revelationId === 303) &&
        mystery.delayedConsequences[0]?.status === "RESOLVED";
      if (
        !decision ||
        record.discoveredDay < decision.day + definition.discoveryRequirements.delayDays ||
        mystery.delayedConsequences.length !== 1 ||
        (mystery.delayedConsequences[0].status !== expectedStatus &&
          !privateRevelationResolved)
      ) return false;
    }
    if (
      record.revelationId === 302 &&
      record.interpretation !== definition.interpretationsByRoute?.[mystery.route]
    ) return false;
    revelationRecords.set(record.revelationId, record);
  }

  if (mystery.decisions.length === 0) {
    if (mystery.delayedConsequences.length !== 0) return false;
  } else {
    const decision = mystery.decisions[0];
    const consequence = mystery.delayedConsequences[0];
    const expectedConsequenceId = decision.choiceId === 1 ? "NIKO_GUARDED" : "NIKO_FOLLOW_UP";
    if (
      !consequence ||
      consequence.consequenceId !== expectedConsequenceId ||
      !["PENDING", "ACTIVE", "RESOLVED"].includes(consequence.status) ||
      consequence.scheduledDay !== decision.day + 1 ||
      !Number.isInteger(consequence.scheduledDay) ||
      (consequence.status === "PENDING" &&
        (consequence.activatedDay !== null || consequence.activatedMinutes !== null ||
          consequence.resolvedDay !== null || consequence.resolvedMinutes !== null)) ||
      (consequence.status === "ACTIVE" &&
        (!Number.isInteger(consequence.activatedDay) ||
          consequence.activatedDay < consequence.scheduledDay ||
          consequence.activatedDay > day ||
          !Number.isInteger(consequence.activatedMinutes) ||
          consequence.activatedMinutes < 0 || consequence.activatedMinutes >= 1440 ||
          consequence.activatedDay * 1440 + consequence.activatedMinutes >
            day * 1440 + minutes ||
          consequence.resolvedDay !== null || consequence.resolvedMinutes !== null)) ||
      (consequence.status === "RESOLVED" &&
        (!Number.isInteger(consequence.activatedDay) ||
          consequence.activatedDay < consequence.scheduledDay ||
          consequence.activatedDay > day ||
          !Number.isInteger(consequence.activatedMinutes) ||
          consequence.activatedMinutes < 0 || consequence.activatedMinutes >= 1440 ||
          consequence.activatedDay * 1440 + consequence.activatedMinutes >
            day * 1440 + minutes ||
          !Number.isInteger(consequence.resolvedDay) ||
          consequence.resolvedDay < consequence.activatedDay ||
          consequence.resolvedDay > day ||
          !Number.isInteger(consequence.resolvedMinutes) ||
          consequence.resolvedMinutes < 0 || consequence.resolvedMinutes >= 1440 ||
          consequence.resolvedDay * 1440 + consequence.resolvedMinutes >
            day * 1440 + minutes ||
          (consequence.resolvedDay === consequence.activatedDay &&
            consequence.resolvedMinutes < consequence.activatedMinutes))) ||
      (decision.choiceId === 2 && consequence.status === "RESOLVED" &&
        !revelationRecords.has(303)) ||
      (decision.choiceId === 1 && consequence.status === "RESOLVED" &&
        !revelationRecords.has(302))
    ) return false;
  }

  const hasExamined = (id) => {
    const record = evidenceByRecordId.get(id);
    return record && ["EXAMINED", "VERIFIED", "CONNECTED"].includes(record.status);
  };
  const hasEvidence = (id) => evidenceByRecordId.has(id);
  if (
    (completed.has(201) && !hasExamined(101)) ||
    (completed.has(202) && (
      !completed.has(201) || ![102, 103, 106].some(hasExamined)
    )) ||
    (completed.has(203) && (
      !completed.has(202) || !evidenceByRecordId.has(104) || mystery.decisions.length !== 1
    )) ||
    (completed.has(204) && !hasExamined(105)) ||
    (revealed.has(202) !== completed.has(201)) ||
    (revealed.has(203) !== hasEvidence(104)) ||
    (revealed.has(204) !== hasEvidence(105)) ||
    ((mystery.route === null) !== !hasEvidence(104)) ||
    (mystery.status === "ACTIVE" && !revealed.has(201)) ||
    (mystery.status === "COMPLETED" && !completed.has(203)) ||
    (completed.has(203) && mystery.status !== "COMPLETED") ||
    (mystery.status === "AVAILABLE" &&
      (mystery.evidence.length > 0 || mystery.completedObjectiveIds.length > 0 ||
        mystery.decisions.length > 0 || revealed.size > 0 || mystery.route !== null ||
        mystery.revelations.length > 0 || mystery.delayedConsequences.length > 0))
  ) return false;
  return true;
}
