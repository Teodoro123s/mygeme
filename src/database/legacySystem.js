import { CHARACTER_STORY_ARCS } from "./characterStorySystem.js";
import { MYSTERY_DECISION_CHOICES } from "./mysterySystem.js";
import { getMysteryEndingDefinition } from "./mysteryEndingSystem.js";
import { LIFE_BACKGROUNDS, getLifeBackground } from "./lifeSystem.js";
import { quest } from "./storyData.js";

function sum(values) {
  return values.reduce((total, value) => total + (Number.isSafeInteger(value) ? value : 0), 0);
}

export function getLifeMetrics(state) {
  const ending = state?.mystery?.ending;
  const endingId = ["REACHED", "VIEWED"].includes(ending?.status) ? ending.endingId : null;
  const endingDefinition = endingId === null ? null : getMysteryEndingDefinition(endingId);
  const completedEvents = (state?.eventHistory ?? []).filter((entry) => entry.status === "COMPLETED");
  const completedArcs = (state?.characterStories?.arcs ?? [])
    .filter((entry) => entry.status === "COMPLETED");
  const workSessions = state?.workSessions ?? [];
  const soldTransactions = (state?.storeTransactions ?? [])
    .filter((entry) => entry.actionType === "SELL_ITEM");
  const evidenceCount = (state?.mystery?.evidence ?? [])
    .filter((entry) => ["DISCOVERED", "EXAMINED", "VERIFIED", "CONNECTED"].includes(entry.status)).length;
  const revelationCount = (state?.mystery?.revelations ?? []).length;
  const questCompletions = Number(state?.quest?.status === "completed") + completedArcs.length;
  const moneyEarned = sum(workSessions.map((entry) => entry.wagePesos)) +
    sum(completedEvents.map((entry) => entry.moneyReward)) +
    sum(soldTransactions.map((entry) => entry.totalPricePesos)) +
    (state?.quest?.status === "completed" ? quest.reward_money : 0);
  return {
    endingId,
    endingTitle: endingDefinition?.title ?? null,
    daysLived: Number.isInteger(state?.day) ? state.day : 0,
    moneyEarned,
    workSessions: workSessions.length,
    questsCompleted: questCompletions,
    eventsAttended: completedEvents.length,
    mysteriesSolved: Number(endingId !== null),
    majorDiscoveries: (state?.discoveries?.clueIds?.length ?? 0) + evidenceCount + revelationCount,
    importantDecisions:
      (state?.mystery?.decisions?.length ?? 0) +
      completedArcs.filter((entry) => entry.decisionId !== null).length +
      Number(endingId !== null),
  };
}

function getArchiveDecisions(record) {
  const state = record.state;
  const lifeId = state.life?.id ?? state.character?.id ?? record.id;
  const decisions = [];
  const background = getLifeBackground(state.life?.backgroundId);
  if (state.life?.backgroundChosenAt) {
    decisions.push([
      lifeId,
      "BACKGROUND",
      state.life.backgroundId,
      background?.name ?? "Starting background",
      "SELECTED",
      state.life.backgroundChosenAt.day,
      state.life.backgroundChosenAt.minutes,
    ]);
  }
  for (const decision of state.mystery?.decisions ?? []) {
    const choice = MYSTERY_DECISION_CHOICES.find((entry) => entry.id === decision.choiceId);
    decisions.push([
      lifeId,
      "MYSTERY",
      decision.choiceId,
      choice?.label ?? "Investigation decision",
      decision.outcome ?? null,
      decision.day ?? null,
      decision.minutes ?? null,
    ]);
  }
  const ending = state.mystery?.ending;
  if (["REACHED", "VIEWED"].includes(ending?.status)) {
    const definition = getMysteryEndingDefinition(ending.endingId);
    decisions.push([
      lifeId,
      "ENDING",
      ending.endingId,
      definition?.choiceLabel ?? definition?.title ?? "Mystery ending",
      definition?.outcome ?? null,
      ending.reachedDay ?? null,
      ending.reachedMinutes ?? null,
    ]);
  }
  for (const arc of state.characterStories?.arcs ?? []) {
    if (arc.decisionId === null) continue;
    const definition = CHARACTER_STORY_ARCS.find((entry) => entry.id === arc.arcId);
    const choice = definition?.decisions.find((entry) => entry.id === arc.decisionId);
    const historyEntry = arc.history?.find((entry) =>
      entry.event === "DECISION_MADE" && entry.targetId === arc.decisionId);
    decisions.push([
      lifeId,
      "CHARACTER_STORY",
      arc.decisionId,
      choice?.label ?? definition?.title ?? "Character story decision",
      arc.outcome ?? null,
      historyEntry?.day ?? null,
      historyEntry?.minutes ?? null,
    ]);
  }
  return decisions;
}

export function getArchivedLifeSummary(record) {
  const state = record?.state ?? {};
  const metrics = getLifeMetrics(state);
  const background = getLifeBackground(state.life?.backgroundId);
  return {
    archiveId: record.id,
    characterId: state.life?.id ?? state.character?.id ?? record.id,
    characterName: state.character?.name ?? "Unknown life",
    backgroundName: background?.name ?? LIFE_BACKGROUNDS[0].name,
    outcome: record.outcome ?? "unknown",
    daysLived: metrics.daysLived,
    archivedAt: record.archivedAt ?? null,
    moneyEarned: metrics.moneyEarned,
    workSessions: metrics.workSessions,
    questsCompleted: metrics.questsCompleted,
    eventsAttended: metrics.eventsAttended,
    endingId: metrics.endingId,
    endingTitle: metrics.endingTitle,
    mysteriesSolved: metrics.mysteriesSolved,
    majorDiscoveries: metrics.majorDiscoveries,
    importantDecisions: metrics.importantDecisions,
  };
}

function insertRows(db, sql, rows) {
  if (!rows.length) return;
  const statement = db.prepare(sql);
  try {
    rows.forEach((row) => statement.run(row));
  } finally {
    statement.free();
  }
}

export function syncLegacyPublicDatabase(queryDb, archivedLives) {
  queryDb.run("PRAGMA query_only = OFF");
  let transactionOpen = false;
  try {
    queryDb.run("BEGIN IMMEDIATE");
    transactionOpen = true;
    for (const table of ["my_archived_lives", "my_archived_life_decisions", "lifetime_statistics"]) {
      queryDb.run(`DELETE FROM ${table}`);
    }

    const archives = archivedLives.filter((record) =>
      record?.recordType === "archived-life" && record.state && typeof record.state === "object");
    const summaries = archives.map(getArchivedLifeSummary);
    insertRows(queryDb, `INSERT INTO my_archived_lives
      (archive_id, character_id, character_name, background_name, outcome, days_lived,
       archived_at, money_earned_pesos, work_sessions_completed, quests_completed,
       community_events_attended, ending_id, ending_title, mysteries_solved,
       major_discoveries, important_decisions)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, summaries.map((entry) => [
      entry.archiveId,
      entry.characterId,
      entry.characterName,
      entry.backgroundName,
      entry.outcome,
      entry.daysLived,
      entry.archivedAt,
      entry.moneyEarned,
      entry.workSessions,
      entry.questsCompleted,
      entry.eventsAttended,
      entry.endingId,
      entry.endingTitle,
      entry.mysteriesSolved,
      entry.majorDiscoveries,
      entry.importantDecisions,
    ]));
    insertRows(queryDb, `INSERT INTO my_archived_life_decisions
      (character_id, decision_type, decision_id, decision_label, outcome, day, minutes)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, archives.flatMap(getArchiveDecisions));

    const archivedStats = summaries.reduce((total, entry) => ({
      moneyEarned: total.moneyEarned + entry.moneyEarned,
      workSessions: total.workSessions + entry.workSessions,
      questsCompleted: total.questsCompleted + entry.questsCompleted,
      eventsAttended: total.eventsAttended + entry.eventsAttended,
      mysteriesSolved: total.mysteriesSolved + entry.mysteriesSolved,
    }), {
      moneyEarned: 0,
      workSessions: 0,
      questsCompleted: 0,
      eventsAttended: 0,
      mysteriesSolved: 0,
    });
    const distinctEndings = new Set(summaries.map((entry) => entry.endingId).filter(Number.isInteger));
    insertRows(queryDb, `INSERT INTO lifetime_statistics
      (lives_created, archived_lives, money_earned_pesos, work_sessions_completed,
       quests_completed, community_events_attended, mysteries_solved, different_endings_reached)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [[
      summaries.length + 1,
      summaries.length,
      archivedStats.moneyEarned,
      archivedStats.workSessions,
      archivedStats.questsCompleted,
      archivedStats.eventsAttended,
      archivedStats.mysteriesSolved,
      distinctEndings.size,
    ]]);

    queryDb.run("COMMIT");
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) queryDb.run("ROLLBACK");
    throw error;
  } finally {
    queryDb.run("PRAGMA query_only = ON");
  }
}
