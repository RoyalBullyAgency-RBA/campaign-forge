// The part of PostgREST's URL grammar the app uses. Anything else is an unknown request.
import type { FakeDatabase, Values } from "./database";
import { BackendError, UnknownRequest } from "./errors";
import { json, readJson, type FakeRequest, type FakeResponse } from "./http";
import { isTable, tableNames, tableSchema, type TableName } from "./schema";

type Filter = (row: Values) => boolean;

interface Embed {
  key: string;
  table: TableName;
  select: Selection;
  related: (row: Values, db: FakeDatabase) => Values | null | readonly Values[];
}

interface Selection {
  columns: string[];
  embeds: Embed[];
}

/** Splits on commas that are not inside parentheses. */
function splitList(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let part = "";
  for (const character of list) {
    if (character === "(") depth += 1;
    if (character === ")") depth -= 1;
    if (character === "," && depth === 0) {
      parts.push(part);
      part = "";
    } else {
      part += character;
    }
  }
  return [...parts, part].filter((one) => one !== "");
}

function embed(table: TableName, key: string, target: string, select: string): Embed {
  const made = (other: TableName, related: Embed["related"]): Embed => ({
    key,
    table: other,
    select: parseSelect(other, select),
    related,
  });
  const found: Embed[] = [];
  for (const { column, references } of tableSchema(table).relationships) {
    if ((target === references || target === column) && isTable(references)) {
      found.push(made(references, (row, db) => db.values(references).find(({ id }) => id === row[column]) ?? null));
    }
  }
  for (const other of tableNames()) {
    if (other !== target) continue;
    for (const { column, references, isOneToOne } of tableSchema(other).relationships) {
      if (references !== table) continue;
      found.push(
        made(other, (row, db) => {
          const rows = db.values(other).filter((candidate) => candidate[column] === row["id"]);
          return isOneToOne ? (rows[0] ?? null) : rows;
        }),
      );
    }
  }
  const [only] = found;
  if (only === undefined) throw new UnknownRequest(`${table} has no relationship to ${target}`);
  if (found.length > 1) throw new UnknownRequest(`${table} has more than one relationship to ${target}`);
  return only;
}

function parseSelect(table: TableName, select: string): Selection {
  const selection: Selection = { columns: [], embeds: [] };
  for (const item of splitList(select.replaceAll(/\s/g, ""))) {
    const [, alias, name, nested] = /^(?:(\w+):)?(\w+|\*)(?:\((.*)\))?$/.exec(item) ?? [];
    if (name === undefined) throw new UnknownRequest(`select ${item} of ${table}`);
    if (nested !== undefined) {
      selection.embeds.push(embed(table, alias ?? name, name, nested));
    } else if (name === "*" && alias === undefined) {
      selection.columns.push(...tableSchema(table).columns.keys());
    } else if (alias === undefined) {
      selection.columns.push(column(table, name));
    } else {
      throw new UnknownRequest(`select ${item} of ${table}`);
    }
  }
  return selection;
}

function column(table: TableName, name: string): string {
  if (!tableSchema(table).columns.has(name)) throw new UnknownRequest(`${table} has no column ${name}`);
  return name;
}

function project(db: FakeDatabase, selection: Selection, row: Values): Values {
  const result = Object.fromEntries(selection.columns.map((name) => [name, row[name]]));
  for (const { key, select, related } of selection.embeds) {
    const rows = related(row, db);
    result[key] = isList(rows)
      ? rows.map((one) => project(db, select, one))
      : rows === null
        ? null
        : project(db, select, rows);
  }
  return result;
}

const isList = (value: unknown): value is readonly Values[] => Array.isArray(value);
const collator = new Intl.Collator("en-US");
const isTime = (value: string) => /^\d{4}-\d{2}-\d{2}T/.test(value);

function compare(left: unknown, right: unknown): number {
  if (typeof left === "string" && typeof right === "string") {
    return isTime(left) && isTime(right) ? Date.parse(left) - Date.parse(right) : collator.compare(left, right);
  }
  return Number(left) - Number(right);
}

function isEqual(value: unknown, operand: string): boolean {
  if (value === null) return false;
  if (typeof value === "string") return isTime(value) ? compare(value, operand) === 0 : value === operand;
  if (typeof value === "number" || typeof value === "boolean") return String(value) === operand;
  throw new UnknownRequest(`a filter compares ${JSON.stringify(value)} with ${operand}`);
}

function unquote(operand: string): string {
  return /^".*"$/.test(operand) ? operand.slice(1, -1).replaceAll(/\\(.)/g, "$1") : operand;
}

/** The operands of `in.(a,b)`. Values with a comma are quoted. */
function listOf(operand: string): string[] {
  if (!/^\(.*\)$/.test(operand)) throw new UnknownRequest(`in.${operand}`);
  return (operand.slice(1, -1).match(/"(?:[^"\\]|\\.)*"|[^,]+/g) ?? []).map(unquote);
}

function like(pattern: string): RegExp {
  const escaped = pattern.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
  return new RegExp(`^${escaped.replaceAll("%", ".*").replaceAll("_", ".")}$`, "is");
}

function parseFilter(table: TableName, name: string, expression: string): Filter {
  column(table, name);
  const [, not, operator, operand] = /^(not\.)?(\w+)\.(.*)$/s.exec(expression) ?? [];
  if (operator === undefined || operand === undefined)
    throw new UnknownRequest(`filter ${name}=${expression} on ${table}`);
  const filter = parseOperator(name, operator, operand);
  if (filter === undefined) throw new UnknownRequest(`filter ${name}=${expression} on ${table}`);
  return not === undefined ? filter : (row) => !filter(row);
}

function parseOperator(name: string, operator: string, operand: string): Filter | undefined {
  switch (operator) {
    case "eq":
      return (row) => isEqual(row[name], operand);
    case "neq":
      return (row) => row[name] !== null && !isEqual(row[name], operand);
    case "gte":
      return (row) => row[name] !== null && compare(row[name], operand) >= 0;
    case "in": {
      const operands = listOf(operand);
      return (row) => operands.some((one) => isEqual(row[name], one));
    }
    case "is":
      return operand === "null" ? (row) => row[name] === null : undefined;
    case "ilike": {
      const pattern = like(operand);
      return (row) => typeof row[name] === "string" && pattern.test(row[name]);
    }
    default:
      return undefined;
  }
}

function parseOr(table: TableName, list: string): Filter {
  if (!/^\(.*\)$/s.test(list)) throw new UnknownRequest(`or=${list} on ${table}`);
  const filters = splitList(list.slice(1, -1)).map((part) => {
    const [, name, expression] = /^(\w+)\.(.*)$/s.exec(part) ?? [];
    if (name === undefined || expression === undefined) throw new UnknownRequest(`or=${list} on ${table}`);
    return parseFilter(table, name, expression);
  });
  return (row) => filters.some((filter) => filter(row));
}

function parseOrder(table: TableName, order: string): (left: Values, right: Values) => number {
  const keys = order.split(",").map((key) => {
    const [, name, direction] = /^(\w+)(?:\.(asc|desc))?$/.exec(key) ?? [];
    if (name === undefined) throw new UnknownRequest(`order=${order} on ${table}`);
    return { name: column(table, name), descending: direction === "desc" };
  });
  return (left, right) => {
    for (const { name, descending } of keys) {
      const [a, b] = [left[name], right[name]];
      // Postgres sorts nulls as larger than everything else.
      const result = a === b ? 0 : a === null ? 1 : b === null ? -1 : compare(a, b);
      if (result !== 0) return descending ? -result : result;
    }
    return 0;
  };
}

interface Query {
  filters: Filter[];
  select: Selection | undefined;
  order: ((left: Values, right: Values) => number) | undefined;
  limit: number | undefined;
  offset: number;
  /** The `columns` of an insert of a list. */
  columns: string[] | undefined;
}

function count(table: TableName, name: string, value: string): number {
  if (!/^\d+$/.test(value)) throw new UnknownRequest(`${name}=${value} on ${table}`);
  return Number(value);
}

function parseQuery(table: TableName, params: URLSearchParams): Query {
  const query: Query = {
    filters: [],
    select: undefined,
    order: undefined,
    limit: undefined,
    offset: 0,
    columns: undefined,
  };
  for (const [name, value] of params) {
    if (name === "select") query.select = parseSelect(table, value);
    else if (name === "order") query.order = parseOrder(table, value);
    else if (name === "limit") query.limit = count(table, name, value);
    else if (name === "offset") query.offset = count(table, name, value);
    else if (name === "or") query.filters.push(parseOr(table, value));
    else if (name === "columns") query.columns = value.split(",").map((one) => column(table, unquote(one)));
    else query.filters.push(parseFilter(table, name, value));
  }
  return query;
}

function parsePrefer(request: FakeRequest): { returning: boolean; counting: boolean } {
  const preferences = (request.headers["prefer"] ?? "").split(",").filter((one) => one !== "");
  const known = ["return=representation", "return=minimal", "count=exact"];
  const unknown = preferences.find((one) => !known.includes(one.trim()));
  if (unknown !== undefined) throw new UnknownRequest(`Prefer: ${unknown} on ${request.url.pathname}`);
  const has = (one: string) => preferences.some((preference) => preference.trim() === one);
  return { returning: has("return=representation"), counting: has("count=exact") };
}

const OBJECT = "application/vnd.pgrst.object+json";

/** `.single()`: exactly one row, or an error. */
function bodyFor(request: FakeRequest, rows: readonly Values[]): unknown {
  const accept = request.headers["accept"] ?? "*/*";
  if (accept === OBJECT) {
    if (rows.length === 1) return rows[0];
    throw new BackendError(
      406,
      "PGRST116",
      "Cannot coerce the result to a single JSON object",
      `The result contains ${String(rows.length)} rows`,
    );
  }
  if (accept !== "*/*" && accept !== "application/json") {
    throw new UnknownRequest(`Accept: ${accept} on ${request.url.pathname}`);
  }
  return rows;
}

function read(db: FakeDatabase, table: TableName, query: Query, request: FakeRequest): FakeResponse {
  const { counting } = parsePrefer(request);
  const found = db.values(table).filter((row) => query.filters.every((filter) => filter(row)));
  if (query.order !== undefined) found.sort(query.order);
  const end = query.limit === undefined ? undefined : query.offset + query.limit;
  const page = found.slice(query.offset, end);
  const select = query.select ?? parseSelect(table, "*");
  const range = page.length === 0 ? "*" : `${String(query.offset)}-${String(query.offset + page.length - 1)}`;
  const isPart = counting && page.length < found.length;
  return {
    ...json(
      bodyFor(
        request,
        page.map((row) => project(db, select, row)),
      ),
      isPart ? 206 : 200,
    ),
    headers: {
      "content-type": "application/json",
      "content-range": `${range}/${counting ? String(found.length) : "*"}`,
    },
  };
}

function readRows(request: FakeRequest, table: TableName, columns: string[] | undefined): Values[] {
  const body = readJson(request);
  const rows: unknown[] = Array.isArray(body) ? body : [body];
  return rows.map((row) => {
    if (typeof row !== "object" || row === null)
      throw new UnknownRequest(`insert of ${JSON.stringify(row)} in ${table}`);
    const values: Record<string, unknown> = { ...row };
    // A column that is only in another row of the list is null here, not its default.
    for (const name of columns ?? []) values[name] ??= null;
    return values;
  });
}

function written(
  db: FakeDatabase,
  table: TableName,
  query: Query,
  request: FakeRequest,
  rows: readonly Values[],
  status: number,
) {
  if (!parsePrefer(request).returning) return { status };
  const select = query.select ?? parseSelect(table, "*");
  return json(
    bodyFor(
      request,
      rows.map((row) => project(db, select, row)),
    ),
    status,
  );
}

export function tableRequest(db: FakeDatabase, name: string, request: FakeRequest): FakeResponse {
  if (!isTable(name)) throw new UnknownRequest(`table ${name}`);
  const query = parseQuery(name, request.url.searchParams);
  const matching = (row: Values) => query.filters.every((filter) => filter(row));
  return db.transaction(() => {
    switch (request.method) {
      case "GET":
      case "HEAD":
        return read(db, name, query, request);
      case "POST": {
        if (query.filters.length > 0) throw new UnknownRequest(`insert with a filter in ${name}`);
        const rows = readRows(request, name, query.columns).map((row) => db.insertValues(name, row));
        return written(db, name, query, request, rows, 201);
      }
      case "PATCH": {
        const [patch = {}] = readRows(request, name, undefined);
        const rows = db.updateValues(name, matching, patch);
        return written(db, name, query, request, rows, parsePrefer(request).returning ? 200 : 204);
      }
      case "DELETE": {
        // Postgres refuses this too: the API only deletes with a WHERE.
        if (query.filters.length === 0) throw new BackendError(400, "21000", "DELETE requires a WHERE clause");
        const rows = db.deleteValues(name, matching);
        return written(db, name, query, request, rows, parsePrefer(request).returning ? 200 : 204);
      }
      default:
        throw new UnknownRequest(`${request.method} on table ${name}`);
    }
  });
}
