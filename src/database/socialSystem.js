import { getResidentWorldStatus } from "./npcScheduleData.js";
import { residents } from "./worldData.js";
import { getWorldPeriod } from "./worldTime.js";
import { GOSSIP_CATALOG } from "./socialData.js";
import { getMysteryRevelationRecord } from "./mysterySystem.js";
import { BALANCE } from "./balanceConfig.js";

export const RELATIONSHIP_MAX = BALANCE.social.relationshipMaximum;
export const SOCIAL_HISTORY_LIMIT = BALANCE.social.historyLimit;

export function getFriendshipStatus(score) {
  return BALANCE.social.relationshipLevels.find((level) => score >= level.minimum).label;
}

export function createInitialRelationships() {
  return residents.map((resident) => ({
    residentId: resident.id,
    score: 0,
    trust: 0,
    friendshipStatus: "Stranger",
    lastInteractionDay: null,
    lastRelationshipGainDay: null,
    discoveredInfoIds: [],
  }));
}

export function getRelationship(state, residentId) {
  return state.relationships.find((relationship) => relationship.residentId === residentId) ?? null;
}

export function getAvailableGossip(state) {
  const period = getWorldPeriod(state.minutes);
  return GOSSIP_CATALOG.filter((gossip) => {
    if (!gossip.availablePeriods.includes(period)) return false;
    if (gossip.requiresQuestActive && state.quest.status !== "active") return false;
    if (gossip.requiresMysteryActive && state.mystery?.status !== "ACTIVE") return false;
    if (
      Number.isInteger(gossip.requiresMysteryRevelationId) &&
      !getMysteryRevelationRecord(state.mystery, gossip.requiresMysteryRevelationId)
    ) return false;
    if (
      gossip.requiresMysteryDecision &&
      state.mystery?.outcome !== gossip.requiresMysteryDecision
    ) return false;
    if (state.gossipDiscoveries.some((discovery) => discovery.gossipId === gossip.id)) return false;
    const presence = getResidentWorldStatus(gossip.sourceResidentId, state.minutes, state);
    if (
      !presence ||
      presence.locationId !== state.character.locationId ||
      !presence.isAvailable
    ) return false;
    const relationship = getRelationship(state, gossip.sourceResidentId);
    return relationship &&
      relationship.score >= gossip.minimumRelationship &&
      relationship.trust >= gossip.minimumTrust;
  });
}

export function recordRelationshipInteraction(state, residentId, {
  scoreChange = 0,
  trustChange = 0,
  dailyGainLimit = false,
  discoveredInfoId = null,
  day = state.day,
} = {}) {
  const relationship = getRelationship(state, residentId);
  if (!relationship) throw new Error("The resident relationship record is unavailable.");
  const canGain = !dailyGainLimit || relationship.lastRelationshipGainDay !== day;
  const nextScore = Math.min(
    RELATIONSHIP_MAX,
    Math.max(0, relationship.score + (canGain ? scoreChange : 0)),
  );
  const nextTrust = Math.min(
    RELATIONSHIP_MAX,
    Math.max(0, relationship.trust + (canGain ? trustChange : 0)),
  );
  const scoreDelta = nextScore - relationship.score;
  const trustDelta = nextTrust - relationship.trust;
  const discoveredInfoIds = discoveredInfoId === null ||
    relationship.discoveredInfoIds.includes(discoveredInfoId)
    ? relationship.discoveredInfoIds
    : [...relationship.discoveredInfoIds, discoveredInfoId];
  const updated = {
    ...relationship,
    score: nextScore,
    trust: nextTrust,
    friendshipStatus: getFriendshipStatus(nextScore),
    lastInteractionDay: day,
    lastRelationshipGainDay: scoreDelta > 0 || trustDelta > 0
      ? day
      : relationship.lastRelationshipGainDay,
    discoveredInfoIds,
  };
  return {
    state: {
      ...state,
      relationships: state.relationships.map((entry) =>
        entry.residentId === residentId ? updated : entry),
    },
    scoreDelta,
    trustDelta,
  };
}

export function appendSocialHistory(state, entry) {
  const previousId = state.socialHistory.at(-1)?.id ?? 0;
  return {
    ...state,
    socialHistory: [...state.socialHistory, {
      ...entry,
      id: previousId + 1,
    }].slice(-SOCIAL_HISTORY_LIMIT),
  };
}

export function getGossipStatus(state, gossipId) {
  return state.gossipDiscoveries.find((entry) => entry.gossipId === gossipId) ?? null;
}

export function updateGossipStatus(state, gossipId, status, respondentId = null, {
  day = state.day,
  minutes = state.minutes,
} = {}) {
  const previous = getGossipStatus(state, gossipId);
  if (!previous) throw new Error("You have not heard that rumor yet.");
  const questionedBy = respondentId === null || previous.questionedBy.includes(respondentId)
    ? previous.questionedBy
    : [...previous.questionedBy, respondentId];
  const updated = {
    ...previous,
    status,
    questionedBy,
    lastUpdatedDay: day,
    lastUpdatedMinutes: minutes,
  };
  return {
    ...state,
    gossipDiscoveries: state.gossipDiscoveries.map((entry) =>
      entry.gossipId === gossipId ? updated : entry),
  };
}

export function verifyGossipFromClue(state, clueId) {
  const eligibleGossipIds = new Set(GOSSIP_CATALOG
    .filter((gossip) => gossip.relatedClueId === clueId)
    .map((gossip) => gossip.id));
  if (!eligibleGossipIds.size) return state;
  return {
    ...state,
    gossipDiscoveries: state.gossipDiscoveries.map((discovery) =>
      eligibleGossipIds.has(discovery.gossipId) &&
      ["heard", "questioned"].includes(discovery.status)
        ? {
          ...discovery,
          status: "verified",
          lastUpdatedDay: state.day,
          lastUpdatedMinutes: state.minutes,
        }
        : discovery),
  };
}
