import {
  getMysteryEvidenceDefinition,
  getMysteryRevelation,
  MYSTERY_CONNECTIONS,
  MYSTERY_DECISION_CHOICES,
} from "./mysterySystem.js";
import { residents } from "./worldData.js";

const ENDING_STATUSES = new Set(["LOCKED", "AVAILABLE", "REACHED", "VIEWED"]);
const VALID_EVIDENCE_STATES = new Set(["DISCOVERED", "EXAMINED", "VERIFIED", "CONNECTED"]);
const STORY_RESIDENT_IDS = new Set([3, 11, 13, 18]);

export const MYSTERY_ENDINGS = Object.freeze([
  {
    id: 401,
    title: "The Truth Revealed",
    choiceLabel: "Present the corroborated account publicly",
    decisionContext: "Your evidence identifies both roles in the correction. Publish the date and aggregate count, while keeping household names private.",
    description: "The corrected date and household total become public. The record distinguishes Selya's note from Niko's copy, without exposing the families they protected.",
    outcome: "PUBLIC_CORRECTION",
    consequences: "The barangay acknowledges the shared responsibility and can address duplicate relief records without publishing household identities.",
    epilogue: "You presented the corroborated account without turning the protected households into public evidence. The corrected date and aggregate count are available to the barangay, while the names remain private.",
    relationshipEffects: [
      { residentId: 3, scoreChange: 2, trustChange: 2 },
      { residentId: 13, scoreChange: 1, trustChange: 1 },
      { residentId: 18, scoreChange: 1, trustChange: 1 },
    ],
    requirements: {
      mysteryStatuses: ["COMPLETED"],
      evidence: [101, 104, 107],
      anyEvidence: [102, 103, 106],
      revelations: [301, 302, 303],
      decisionOutcomes: ["PUBLIC_DISCLOSURE", "PRIVATE_REPAIR"],
      consequenceStatus: "RESOLVED",
      absentEvidence: [],
      absentRevelations: [],
      requiresIncomplete: false,
    },
  },
  {
    id: 402,
    title: "The Quiet Resolution",
    choiceLabel: "Resolve the verified account privately",
    decisionContext: "The authorship and sequence are established. Keep the names and the personal account within the affected circle; public knowledge stays limited to the corrected count.",
    description: "Selya and Niko settle the record privately. The public register carries the corrected date and aggregate count, but not the households' identities or the full account.",
    outcome: "PRIVATE_CORRECTION",
    consequences: "The affected residents retain control over their private account. The barangay can use the corrected total, but wider discussion of the underlying problem remains limited.",
    epilogue: "You kept the full account within the affected circle. The register can use the corrected date and aggregate count without turning private names or testimony into public material.",
    relationshipEffects: [
      { residentId: 13, scoreChange: 2, trustChange: 2 },
      { residentId: 18, scoreChange: 2, trustChange: 2 },
    ],
    requirements: {
      mysteryStatuses: ["COMPLETED"],
      evidence: [101, 104, 107],
      anyEvidence: [102, 103, 106],
      revelations: [301, 302, 303],
      decisionOutcomes: ["PRIVATE_REPAIR"],
      consequenceStatus: "RESOLVED",
      absentEvidence: [],
      absentRevelations: [],
      requiresIncomplete: false,
    },
  },
  {
    id: 403,
    title: "The Wrong Conclusion",
    choiceLabel: "Publish that Selya acted alone",
    decisionContext: "The ledger's S.S. mark and another account support suspicion, but neither proves who prepared the duplicate. The carbon slip has not been discovered; this public attribution is incomplete and may damage trust.",
    description: "The public account names Selya as the sole author of the changed copy, although the evidence available at the time did not establish who prepared the duplicate.",
    outcome: "UNSUPPORTED_PUBLIC_ATTRIBUTION",
    consequences: "Some neighbors repeat the accusation. Selya's trust falls where a relationship existed; later evidence can challenge the public account.",
    epilogue: "You named Selya as the sole author in public. The initials and second account available at the time did not prove who prepared the copy, so the accusation leaves a question the barangay has not settled.",
    relationshipEffects: [
      { residentId: 13, scoreChange: -3, trustChange: -4 },
    ],
    requirements: {
      mysteryStatuses: ["COMPLETED"],
      evidence: [101],
      anyEvidence: [102, 103, 106],
      revelations: [],
      decisionOutcomes: ["PUBLIC_DISCLOSURE", "PRIVATE_REPAIR"],
      consequenceStatus: null,
      absentEvidence: [107],
      absentRevelations: [301, 302, 303],
      requiresIncomplete: false,
    },
  },
  {
    id: 404,
    title: "The Unfinished Mystery",
    choiceLabel: "Set the investigation aside",
    decisionContext: "Stop the inquiry without a final attribution. The evidence already found remains available, and the barangay's daily life continues.",
    description: "You leave the inquiry without a final public or private attribution. Discovered records remain in your case history, and any optional leads already unlocked remain available.",
    outcome: "UNRESOLVED",
    consequences: "No resident is named as responsible. The barangay continues its routines while the unresolved record remains open to optional investigation.",
    epilogue: "You set the inquiry aside before reaching a supported conclusion. Residents return to their routines; the records you collected remain available, and the open-world life continues.",
    relationshipEffects: [],
    requirements: {
      mysteryStatuses: ["ACTIVE", "COMPLETED"],
      evidence: [],
      anyEvidence: [],
      revelations: [],
      decisionOutcomes: [],
      consequenceStatus: null,
      absentEvidence: [],
      absentRevelations: [],
      requiresIncomplete: true,
    },
  },
]);

const endingById = new Map(MYSTERY_ENDINGS.map((ending) => [ending.id, ending]));

export function createInitialMysteryEndingState() {
  return {
    status: "LOCKED",
    endingId: null,
    finalChoiceId: null,
    reachedDay: null,
    reachedMinutes: null,
    viewedDay: null,
    viewedMinutes: null,
    epilogueText: null,
    snapshot: null,
  };
}

export function getMysteryEndingDefinition(endingId) {
  return endingById.get(endingId) ?? null;
}

function hasExaminedEvidence(mystery, evidenceId) {
  const record = mystery.evidence?.find((entry) => entry.evidenceId === evidenceId);
  return Boolean(record && ["EXAMINED", "VERIFIED", "CONNECTED"].includes(record.status));
}

function hasRevelation(mystery, revelationId) {
  return Boolean(mystery.revelations?.some((entry) => entry.revelationId === revelationId));
}

function isEndingIncomplete(mystery) {
  return !mystery.completedObjectiveIds?.includes(203) ||
    ![301, 302, 303].every((id) => hasRevelation(mystery, id)) ||
    !hasExaminedEvidence(mystery, 107);
}

function endingRequirementsMet(ending, mystery) {
  const requirements = ending.requirements;
  if (
    !requirements.mysteryStatuses.includes(mystery.status) ||
    !requirements.evidence.every((id) => hasExaminedEvidence(mystery, id)) ||
    (requirements.anyEvidence.length > 0 &&
      !requirements.anyEvidence.some((id) => hasExaminedEvidence(mystery, id))) ||
    !requirements.revelations.every((id) => hasRevelation(mystery, id)) ||
    requirements.absentEvidence.some((id) =>
      mystery.evidence?.some((entry) => entry.evidenceId === id)) ||
    requirements.absentRevelations.some((id) => hasRevelation(mystery, id)) ||
    (requirements.decisionOutcomes.length > 0 &&
      !mystery.decisions?.some((decision) =>
        requirements.decisionOutcomes.includes(decision.outcome))) ||
    (requirements.consequenceStatus !== null &&
      mystery.delayedConsequences?.[0]?.status !== requirements.consequenceStatus) ||
    (requirements.requiresIncomplete && !isEndingIncomplete(mystery))
  ) return false;
  return true;
}

export function canChooseMysteryEnding(endingId, state) {
  const ending = endingById.get(endingId);
  return Boolean(
    ending &&
    state.mystery?.ending?.status === "AVAILABLE" &&
    endingRequirementsMet(ending, state.mystery)
  );
}

export function getAvailableMysteryEndings(state) {
  if (state.mystery?.ending?.status !== "AVAILABLE") return [];
  return MYSTERY_ENDINGS
    .filter((ending) => endingRequirementsMet(ending, state.mystery))
    .map(({ id, choiceLabel, decisionContext }) => ({
      endingId: id,
      choiceLabel,
      decisionContext,
    }));
}

function createEndingSnapshot(state) {
  const mystery = state.mystery;
  return {
    mysteryStatus: mystery.status,
    outcome: mystery.outcome,
    route: mystery.route,
    completedObjectiveIds: [...mystery.completedObjectiveIds],
    evidence: mystery.evidence.map(({ evidenceId, status }) => ({ evidenceId, status })),
    revelationIds: mystery.revelations.map((entry) => entry.revelationId),
    decisions: mystery.decisions.map((decision) => ({ ...decision })),
    consequenceStatus: mystery.delayedConsequences[0]?.status ?? null,
    discoveredResidentIds: [...state.discoveries.residentIds],
    relationships: state.relationships
      .filter((entry) =>
        STORY_RESIDENT_IDS.has(entry.residentId) &&
        state.discoveries.residentIds.includes(entry.residentId))
      .map(({ residentId, score, trust }) => ({ residentId, score, trust })),
  };
}

export function recordMysteryEnding(state, endingId) {
  if (!canChooseMysteryEnding(endingId, state)) {
    throw new Error("That ending decision is not available from the current investigation.");
  }
  return {
    ...state,
    mystery: {
      ...state.mystery,
      ending: {
        status: "REACHED",
        endingId,
        finalChoiceId: endingId,
        reachedDay: state.day,
        reachedMinutes: state.minutes,
        viewedDay: null,
        viewedMinutes: null,
        epilogueText: null,
        snapshot: createEndingSnapshot(state),
      },
    },
  };
}

function describeRelationship(snapshot, residentId) {
  const relationship = snapshot.relationships.find((entry) => entry.residentId === residentId);
  if (!relationship) return null;
  const resident = residents.find((entry) => entry.id === residentId);
  return `${resident.name}: relationship ${relationship.score}/100, trust ${relationship.trust}/100`;
}

function buildEpilogue(ending, snapshot) {
  const evidenceNames = snapshot.evidence
    .map((record) => getMysteryEvidenceDefinition(record.evidenceId)?.name)
    .filter(Boolean);
  const revelationTitles = snapshot.revelationIds
    .map((id) => getMysteryRevelation(id)?.title)
    .filter(Boolean);
  const route = MYSTERY_CONNECTIONS.find((entry) => entry.route === snapshot.route);
  const decision = snapshot.decisions[0];
  const priorDecision = MYSTERY_DECISION_CHOICES.find((entry) => entry.id === decision?.choiceId);
  const relationshipSummary = [3, 13, 18]
    .filter((id) => snapshot.discoveredResidentIds.includes(id))
    .map((id) => describeRelationship(snapshot, id))
    .filter(Boolean);

  return [
    ending.epilogue,
    `Investigation route: ${route?.description ?? "No connected evidence route was recorded."}`,
    `Evidence recorded at the ending: ${evidenceNames.length ? evidenceNames.join("; ") : "none"}.`,
    `Revelations recorded at the ending: ${revelationTitles.length ? revelationTitles.join("; ") : "none"}.`,
    `Earlier decision: ${priorDecision?.label ?? "no public or private account was chosen."}`,
    relationshipSummary.length
      ? `Relationships at the ending: ${relationshipSummary.join("; ")}.`
      : "No story resident relationship had been established at the ending.",
    "The barangay remains open for work, travel, relationships, and other daily life.",
  ].join("\n\n");
}

export function viewMysteryEpilogue(state, endingId) {
  const record = state.mystery?.ending;
  if (
    !record ||
    record.status !== "REACHED" ||
    record.endingId !== endingId
  ) throw new Error("There is no unread epilogue for that ending.");
  const ending = endingById.get(endingId);
  const epilogueText = buildEpilogue(ending, record.snapshot);
  return {
    ...state,
    mystery: {
      ...state.mystery,
      ending: {
        ...record,
        status: "VIEWED",
        viewedDay: state.day,
        viewedMinutes: state.minutes,
        epilogueText,
      },
    },
  };
}

export function getMysteryEndingProjection(state) {
  const record = state.mystery?.ending;
  if (!record || !["REACHED", "VIEWED"].includes(record.status)) return [];
  const ending = endingById.get(record.endingId);
  return [{
    endingId: ending.id,
    title: ending.title,
    description: ending.description,
    outcome: ending.outcome,
    consequences: ending.consequences,
    finalChoiceId: record.finalChoiceId,
    reachedDay: record.reachedDay,
    reachedMinutes: record.reachedMinutes,
    status: record.status,
    viewedDay: record.viewedDay,
    viewedMinutes: record.viewedMinutes,
  }];
}

export function getMysteryEpilogueProjection(state) {
  const record = state.mystery?.ending;
  return record?.status === "VIEWED"
    ? [{ endingId: record.endingId, epilogue: record.epilogueText }]
    : [];
}

export function getAvailableMysteryEpilogue(state) {
  const record = state.mystery?.ending;
  return record?.status === "REACHED"
    ? [{
      endingId: record.endingId,
      lead: "Read the epilogue for the ending you chose.",
    }]
    : [];
}

export function getMysteryEndingDialogue(state, residentId) {
  const record = state.mystery?.ending;
  if (!record || !["REACHED", "VIEWED"].includes(record.status)) return null;

  if (record.endingId === 401) {
    if (residentId === 3) return 'Ramon says: "The corrected date and household total are on the public register. The names stay private."';
    if (residentId === 13) return 'Selya says: "The count is corrected, and no household on our lane was named in public."';
    if (residentId === 18) return 'Niko says: "The public register now separates the corrected count from the private household list."';
  }
  if (record.endingId === 402) {
    if (residentId === 13) return 'Selya says: "Niko and I settled the correction privately. The public count is useful; the household names are not for the register."';
    if (residentId === 18) return 'Niko says: "The corrected count is filed without the household names. The full account stayed with the people it concerned."';
  }
  if (record.endingId === 403) {
    if (residentId === 13) {
      const laterCarbon = state.mystery.evidence.some((entry) =>
        entry.evidenceId === 107 && ["EXAMINED", "VERIFIED", "CONNECTED"].includes(entry.status));
      return laterCarbon
        ? 'Selya says: "The carbon you examined was not included when the public statement named me alone. The record deserves another look."'
        : 'Selya says: "You named me as the only author, but the ledger mark did not prove who prepared the copy."';
    }
    if (residentId === 3) return 'Ramon says: "The public attribution was made, but the account we had then did not establish who prepared the duplicate."';
    if (residentId === 18) return 'Niko says: "The statement named Selya alone. If you have new evidence, bring it back to the record."';
  }
  if (record.endingId === 404 && residentId === 18) {
    return 'Niko says: "The inquiry was left without a final attribution. The daily notices and other work of the barangay continue."';
  }
  return null;
}

function snapshotMatchesRequirements(ending, snapshot) {
  const mystery = {
    status: snapshot.mysteryStatus,
    outcome: snapshot.outcome,
    route: snapshot.route,
    completedObjectiveIds: snapshot.completedObjectiveIds,
    evidence: snapshot.evidence,
    revelations: snapshot.revelationIds.map((revelationId) => ({ revelationId })),
    decisions: snapshot.decisions,
    delayedConsequences: snapshot.consequenceStatus
      ? [{ status: snapshot.consequenceStatus }]
      : [],
  };
  return endingRequirementsMet(ending, mystery);
}

export function validateMysteryEndingState(mystery, day, minutes) {
  const record = mystery?.ending;
  if (!record || !ENDING_STATUSES.has(record.status)) return false;
  if (record.status === "LOCKED" || record.status === "AVAILABLE") {
    const expectedStatus = mystery.status === "AVAILABLE" ? "LOCKED" : "AVAILABLE";
    return record.status === expectedStatus &&
      record.endingId === null &&
      record.finalChoiceId === null &&
      record.reachedDay === null &&
      record.reachedMinutes === null &&
      record.viewedDay === null &&
      record.viewedMinutes === null &&
      record.epilogueText === null &&
      record.snapshot === null;
  }

  const ending = endingById.get(record.endingId);
  const reachedAt = record.reachedDay * 1440 + record.reachedMinutes;
  const viewedAt = record.viewedDay === null
    ? null
    : record.viewedDay * 1440 + record.viewedMinutes;
  const snapshot = record.snapshot;
  if (
    !ending ||
    record.finalChoiceId !== record.endingId ||
    !Number.isInteger(record.reachedDay) || record.reachedDay < 1 ||
    record.reachedDay > day ||
    !Number.isInteger(record.reachedMinutes) || record.reachedMinutes < 0 ||
    record.reachedMinutes >= 1440 ||
    reachedAt > day * 1440 + minutes ||
    !snapshot ||
    typeof snapshot !== "object" ||
    Array.isArray(snapshot) ||
    !["ACTIVE", "COMPLETED"].includes(snapshot.mysteryStatus) ||
    !(snapshot.outcome === null || MYSTERY_DECISION_CHOICES.some((choice) =>
      choice.outcome === snapshot.outcome)) ||
    !(snapshot.route === null || MYSTERY_CONNECTIONS.some((connection) =>
      connection.route === snapshot.route)) ||
    !Array.isArray(snapshot.completedObjectiveIds) ||
    snapshot.completedObjectiveIds.some((id) => ![201, 202, 203, 204].includes(id)) ||
    new Set(snapshot.completedObjectiveIds).size !== snapshot.completedObjectiveIds.length ||
    !Array.isArray(snapshot.evidence) ||
    snapshot.evidence.some((evidence) =>
      !evidence ||
      !Number.isInteger(evidence.evidenceId) ||
      !getMysteryEvidenceDefinition(evidence.evidenceId) ||
      !VALID_EVIDENCE_STATES.has(evidence.status)) ||
    new Set(snapshot.evidence.map((entry) => entry.evidenceId)).size !== snapshot.evidence.length ||
    !Array.isArray(snapshot.revelationIds) ||
    snapshot.revelationIds.some((id) => !getMysteryRevelation(id)) ||
    new Set(snapshot.revelationIds).size !== snapshot.revelationIds.length ||
    !Array.isArray(snapshot.decisions) ||
    snapshot.decisions.length > 1 ||
    snapshot.decisions.some((decision) => {
      if (!decision || typeof decision !== "object" || Array.isArray(decision)) return true;
      const choice = MYSTERY_DECISION_CHOICES.find((entry) => entry.id === decision.choiceId);
      return !choice ||
        decision.decisionId !== 1 ||
        decision.outcome !== choice.outcome ||
        !Number.isInteger(decision.day) || decision.day < 1 ||
        !Number.isInteger(decision.minutes) || decision.minutes < 0 ||
        decision.minutes >= 1440 ||
        decision.day * 1440 + decision.minutes > reachedAt;
    }) ||
    (snapshot.decisions.length === 0) !== (snapshot.outcome === null) ||
    !(snapshot.consequenceStatus === null ||
      ["PENDING", "ACTIVE", "RESOLVED"].includes(snapshot.consequenceStatus)) ||
    !Array.isArray(snapshot.discoveredResidentIds) ||
    snapshot.discoveredResidentIds.some((id) => !residents.some((resident) => resident.id === id)) ||
    new Set(snapshot.discoveredResidentIds).size !== snapshot.discoveredResidentIds.length ||
    !Array.isArray(snapshot.relationships) ||
    snapshot.relationships.some((relationship) =>
      !relationship ||
      !snapshot.discoveredResidentIds.includes(relationship.residentId) ||
      !STORY_RESIDENT_IDS.has(relationship.residentId) ||
      !Number.isInteger(relationship.score) || relationship.score < 0 || relationship.score > 100 ||
      !Number.isInteger(relationship.trust) || relationship.trust < 0 || relationship.trust > 100) ||
    new Set(snapshot.relationships.map((entry) => entry.residentId)).size !== snapshot.relationships.length ||
    !snapshotMatchesRequirements(ending, snapshot)
  ) return false;

  if (record.status === "REACHED") {
    return record.viewedDay === null &&
      record.viewedMinutes === null &&
      record.epilogueText === null;
  }
  return record.status === "VIEWED" &&
    Number.isInteger(record.viewedDay) && record.viewedDay >= record.reachedDay &&
    record.viewedDay <= day &&
    Number.isInteger(record.viewedMinutes) && record.viewedMinutes >= 0 &&
    record.viewedMinutes < 1440 &&
    viewedAt <= day * 1440 + minutes &&
    viewedAt >= reachedAt &&
    typeof record.epilogueText === "string" &&
    record.epilogueText.length > 0 &&
    record.epilogueText.length <= 5000;
}
