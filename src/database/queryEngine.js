import { applyAction } from "./actionProcessor.js";
import { initializeGameDatabase } from "./initialize.js";
import { MAX_EAT_QUANTITY } from "./foodData.js";

export const MAX_SQL_LENGTH = 2048;
export const MAX_RESULT_ROWS = 200;
export const MAX_RESULT_COLUMNS = 20;
export const MAX_RESULT_BYTES = 65536;
const MAX_AST_NODES = 128;
const MAX_AST_DEPTH = 12;
const MAX_TABLE_REFERENCES = 5;
const SAFE_FUNCTIONS = new Set([
  "abs", "avg", "char", "coalesce", "count", "date", "datetime", "group_concat",
  "hex", "ifnull", "iif", "instr", "julianday", "length", "like", "likelihood",
  "likely", "lower", "ltrim", "max", "min", "nullif", "quote", "random", "round",
  "rtrim", "strftime", "substr", "substring", "sum", "time", "total", "trim",
  "typeof", "unicode", "unlikely", "upper",
]);

export async function parseSingleStatement(sql) {
  const parserModule = await import("node-sql-parser/build/sqlite.js");
  const Parser = parserModule.default?.Parser ?? parserModule.Parser;
  const parser = new Parser();
  let ast;
  try {
    ast = parser.astify(sql, { database: "SQLite" });
  } catch {
    throw new Error("SQL syntax error. Check your statement and try again.");
  }
  if (Array.isArray(ast)) {
    if (ast.length !== 1) throw new Error("Only one SQL statement can be run at a time.");
    return ast[0];
  }
  return ast;
}

function validateSelectComplexity(ast) {
  if (ast.with || ast.into || ast.locking_read || ast.for_update) {
    throw new Error("Common table expressions and write-oriented SELECT clauses are not supported.");
  }

  const seen = new WeakSet();
  let nodeCount = 0;
  let tableCount = 0;
  function visit(value, depth) {
    if (depth > MAX_AST_DEPTH) throw new Error("The SQL query is nested too deeply.");
    if (!value || typeof value !== "object") return;
    if (seen.has(value)) return;
    seen.add(value);
    nodeCount += 1;
    if (nodeCount > MAX_AST_NODES) throw new Error("The SQL query is too complex.");
    if (Object.prototype.hasOwnProperty.call(value, "db") && typeof value.table === "string") {
      tableCount += 1;
      if (tableCount > MAX_TABLE_REFERENCES) {
        throw new Error(`SQL queries are limited to ${MAX_TABLE_REFERENCES} table references.`);
      }
    }
    if (value.type === "function") {
      const name = value.name?.name?.map((part) => part.value).join(".").toLowerCase();
      if (!name || !SAFE_FUNCTIONS.has(name)) {
        throw new Error("This SQL function is not supported by the read-only query engine.");
      }
    }
    Object.values(value).forEach((child) => visit(child, depth + 1));
  }
  visit(ast, 0);
}

function resultSize(value) {
  if (typeof value === "string") return new TextEncoder().encode(value).length;
  if (value instanceof Uint8Array) return value.byteLength;
  return value === null ? 4 : String(value).length;
}

function executeBoundedSelect(queryDb, sql) {
  const queryOnly = queryDb.exec("PRAGMA query_only");
  if (queryOnly[0]?.values[0]?.[0] !== 1) {
    throw new Error("Player queries are disabled until the read-only database is ready.");
  }

  let statement;
  try {
    statement = queryDb.prepare(sql);
    const columns = statement.getColumnNames();
    if (columns.length > MAX_RESULT_COLUMNS) {
      throw new Error(`Query results are limited to ${MAX_RESULT_COLUMNS} columns.`);
    }
    const values = [];
    let resultBytes = columns.reduce((total, column) => total + resultSize(column), 0);
    while (statement.step()) {
      if (values.length === MAX_RESULT_ROWS) {
        throw new Error(`Query results are limited to ${MAX_RESULT_ROWS} rows.`);
      }
      const row = statement.get();
      resultBytes += row.reduce((total, value) => total + resultSize(value), 0);
      if (resultBytes > MAX_RESULT_BYTES) {
        throw new Error(`Query results are limited to ${MAX_RESULT_BYTES} bytes.`);
      }
      values.push(row);
    }
    return [{ columns, values }];
  } finally {
    statement?.free();
  }
}

export function parseValidatedAction(ast) {
  if (
    ast.type !== "insert" ||
    ast.table?.length !== 1 ||
    ast.table[0].table?.toLowerCase() !== "player_actions" ||
    ast.table[0].db ||
    ast.table[0].as ||
    ast.with
  ) {
    throw new Error("Only SELECT queries and validated player_actions are allowed.");
  }
  const columns = ast.columns?.map((column) => column.toLowerCase());
  if (
    !columns ||
    (columns.length !== 2 && columns.length !== 3) ||
    columns[0] !== "action_type" ||
    columns[1] !== "target_id" ||
    (columns.length === 3 && columns[2] !== "quantity") ||
    ast.prefix ||
    ast.or ||
    ast.on_duplicate_update ||
    ast.returning
  ) {
    throw new Error("Use player_actions (action_type, target_id) with one supported action.");
  }

  const rows = ast.values?.values;
  if (
    !rows ||
    rows.length !== 1 ||
    rows[0].type !== "expr_list" ||
    rows[0].value.length !== columns.length
  ) {
    throw new Error("Player actions require one action type, target ID, and optional quantity.");
  }
  const [typeValue, targetValue, quantityValue] = rows[0].value;
  if (
    typeValue.type !== "single_quote_string" ||
    targetValue.type !== "number" ||
    (columns.length === 3 && quantityValue?.type !== "number")
  ) {
    throw new Error("Player actions accept a quoted action type and numeric target and quantity.");
  }
  const actionType = String(typeValue.value).toUpperCase();
  const targetId = Number(targetValue.value);
  const quantity = columns.length === 3 ? Number(quantityValue.value) : undefined;
  if (!Number.isSafeInteger(targetId) || targetId <= 0) {
    throw new Error("Action target must be a positive whole number.");
  }
  if (
    quantity !== undefined &&
    (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_EAT_QUANTITY)
  ) {
    throw new Error(`Food quantity must be a whole number between 1 and ${MAX_EAT_QUANTITY}.`);
  }
  if (quantity !== undefined && actionType !== "EAT_ITEM") {
    throw new Error("Only EAT_ITEM supports a quantity.");
  }
  return quantity === undefined
    ? { actionType, targetId }
    : { actionType, targetId, quantity };
}

export async function runPlayerSql(sql, state, databases) {
  const statement = sql.trim();
  if (!statement) throw new Error("Enter a SQL statement first.");
  if (statement.length > MAX_SQL_LENGTH) {
    throw new Error(`SQL statements are limited to ${MAX_SQL_LENGTH} characters.`);
  }
  const ast = await parseSingleStatement(statement);
  const { privateDb, queryDb } = databases ?? await initializeGameDatabase();

  if (ast.type === "select") {
    validateSelectComplexity(ast);
    try {
      const result = executeBoundedSelect(queryDb, statement);
      return { kind: "query", result };
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/limited to|too deeply|too complex|not supported by the read-only|disabled until/i.test(message)) throw error;
      if (/no such table|no such column|syntax error/i.test(message)) {
        throw new Error(message.replace("SQLITE_ERROR: ", ""));
      }
      throw new Error("The read-only query could not be completed.");
    }
  }

  const { actionType, targetId, quantity } = parseValidatedAction(ast);
  const { state: nextState, message, dialogue } = applyAction(
    privateDb,
    actionType,
    targetId,
    state,
    queryDb,
    quantity,
  );
  return {
    kind: "action",
    state: nextState,
    message,
    actionType,
    dialogue: Boolean(dialogue),
    affectedRows: 1,
  };
}
