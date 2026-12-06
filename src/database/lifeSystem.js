import { COMMUNITY_EVENT_CATALOG } from "./communityEventSystem.js";
import { locations, residents } from "./worldData.js";
import { BALANCE } from "./balanceConfig.js";

export const LIFE_BACKGROUNDS = Object.freeze([
  {
    id: 1,
    key: "NEW_RESIDENT",
    name: "New Resident",
    description: "You are new to Purok San Isidro. Kapitan Ramon can point you toward local services.",
    contactResidentIds: [3],
  },
  {
    id: 2,
    key: "RETURNING_RESIDENT",
    name: "Returning Resident",
    description: "You have been away for a while. Maria and Rosa remember you, but your life starts fresh.",
    contactResidentIds: [1, 7],
  },
  {
    id: 3,
    key: "JOB_SEEKER",
    name: "Job Seeker",
    description: "You are looking for steady work. Rosa can tell you about the market's existing jobs.",
    contactResidentIds: [7, 9],
  },
  {
    id: 4,
    key: "LOCAL_OUTSIDER",
    name: "Local Outsider",
    description: "You are still learning the neighborhood. Jun can explain the local roads.",
    contactResidentIds: [5, 10],
  },
]);

const backgroundById = new Map(LIFE_BACKGROUNDS.map((background) => [background.id, background]));
const focusEventById = new Map(COMMUNITY_EVENT_CATALOG.map((event) => [event.id, event]));
const residentById = new Map(residents.map((resident) => [resident.id, resident]));
const locationById = new Map(locations.map((location) => [location.id, location]));

export function createLifeSeed() {
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
}

function getOpeningContactId(backgroundId, seed) {
  const background = backgroundById.get(backgroundId);
  if (!background) return null;
  const index = Math.floor(seed / COMMUNITY_EVENT_CATALOG.length) % background.contactResidentIds.length;
  return background.contactResidentIds[index];
}

export function createLifeState({ id = `character-${globalThis.crypto.randomUUID()}`, seed = createLifeSeed() } = {}) {
  return {
    id,
    seed,
    backgroundId: 1,
    backgroundSelectionOpen: true,
    backgroundChosenAt: null,
    startedDay: 1,
    communityFocusEventId: (seed % COMMUNITY_EVENT_CATALOG.length) + 1,
    openingContactId: getOpeningContactId(1, seed),
    openingConversationHeard: false,
  };
}

export function validateLifeState(life, character, day) {
  const background = backgroundById.get(life?.backgroundId);
  const focusEvent = focusEventById.get(life?.communityFocusEventId);
  const chosenAt = life?.backgroundChosenAt;
  return Boolean(
    life &&
    typeof life.id === "string" &&
    /^character-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(life.id) &&
    character?.id === life.id &&
    Number.isSafeInteger(life.seed) && life.seed >= 0 && life.seed <= 0xffffffff &&
    background &&
    typeof life.backgroundSelectionOpen === "boolean" &&
    typeof life.openingConversationHeard === "boolean" &&
    life.startedDay === 1 &&
    focusEvent &&
    life.communityFocusEventId === (life.seed % COMMUNITY_EVENT_CATALOG.length) + 1 &&
    life.openingContactId === getOpeningContactId(life.backgroundId, life.seed) &&
    (life.backgroundSelectionOpen
      ? chosenAt === null
      : chosenAt === null || (
        Number.isInteger(chosenAt?.day) && chosenAt.day >= 1 && chosenAt.day <= day &&
        Number.isInteger(chosenAt?.minutes) && chosenAt.minutes >= 0 && chosenAt.minutes < 1440
      )),
  );
}

export function chooseLifeBackground(state, backgroundId) {
  if (!state.life.backgroundSelectionOpen) {
    throw new Error("Choose a background before your first gameplay action; this life has already begun.");
  }
  const background = backgroundById.get(backgroundId);
  if (!background) throw new Error("That starting background is not available.");

  const relationships = state.relationships.map((relationship) => {
    if (backgroundId !== 2 || ![1, 7].includes(relationship.residentId)) return relationship;
    return {
      ...relationship,
      score: BALANCE.social.returningResidentRelationshipScore,
    };
  });
  const life = {
    ...state.life,
    backgroundId,
    backgroundSelectionOpen: false,
    backgroundChosenAt: { day: state.day, minutes: state.minutes },
    openingContactId: getOpeningContactId(backgroundId, state.life.seed),
  };
  return {
    state: { ...state, life, relationships },
    message: `Starting background set to ${background.name}. This choice is recorded for this life; all starting resources and main-story facts remain unchanged.`,
  };
}

export function getLifeOpportunity(state) {
  const resident = residentById.get(state.life.openingContactId);
  const location = locationById.get(resident?.usual_location_id);
  const event = focusEventById.get(state.life.communityFocusEventId);
  return {
    resident,
    location,
    event,
  };
}

export function getLifeIntroductionDialogue(state, residentId) {
  if (
    state.life.openingConversationHeard ||
    state.life.openingContactId !== residentId
  ) return null;
  const background = backgroundById.get(state.life.backgroundId);
  const resident = residentById.get(residentId);
  const lines = {
    1: "Kapitan Ramon says: \"The hall keeps public notices and service hours. The barangay is yours to explore.\"",
    2: "Aling Maria says: \"It is good to see you again. The neighborhood is still changing, so take your time finding your own routine.\"",
    3: "Rosa says: \"The market is a good place to start. Existing job openings are listed in available_jobs.\"",
    4: "Jun says: \"The roads still connect the usual places. Check location_connections before setting out.\"",
  };
  if (!background || !resident || !lines[background.id]) return null;
  if (background.id === 2 && residentId === 7) {
    return "Rosa says: \"Welcome back. The market is a good place to catch up, and the barangay still has room for a fresh start.\"";
  }
  if (background.id === 3 && residentId === 9) {
    return "Tiya Nena says: \"The farm hires when the fields need help. You can compare current openings in available_jobs.\"";
  }
  if (background.id === 4 && residentId === 10) {
    return "Berto says: \"The terminal is still the best place to learn the routes. Check location_connections before setting out.\"";
  }
  return lines[background.id];
}

export function getLifeBackground(id) {
  return backgroundById.get(id) ?? null;
}
