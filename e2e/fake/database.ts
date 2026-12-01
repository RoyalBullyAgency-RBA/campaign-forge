import { BackendError, UnknownRequest } from "./errors";
import { allowed, cascades, defaults, restricts, unique } from "./rules";
import { tableNames, tableSchema, type Insert, type Row, type TableName, type Update } from "./schema";

export type Values = Readonly<Record<string, unknown>>;

export interface Change {
  table: TableName;
  type: "INSERT" | "UPDATE" | "DELETE";
  record: Values;
  old: Values;
}

export interface Triggers {
  beforeWrite(db: FakeDatabase, table: TableName, next: Values, old: Values | undefined): Values;
  afterWrite(db: FakeDatabase, table: TableName, next: Values | undefined, old: Values | undefined): void;
}

type Matching<T extends TableName> = Partial<Row<T>> | ((row: Row<T>) => boolean);

const perTable = <V>(rules: Partial<Record<TableName, V>>, table: TableName): V | undefined => rules[table];
const isTimeColumn = (column: string) => /_at$|^run_after$/.test(column);

/** PostgREST writes times as Postgres does, whatever form they came in. */
function stored(column: string, value: unknown): unknown {
  if (!isTimeColumn(column) || typeof value !== "string") return structuredClone(value);
  const time = Date.parse(value);
  if (Number.isNaN(time)) {
    throw new BackendError(400, "22007", `invalid input syntax for type timestamp with time zone: "${value}"`);
  }
  return new Date(time).toISOString().replace("Z", "+00:00");
}

/** The tables of one test. Row-level security is not applied: a test only seeds what its user may read. */
export class FakeDatabase {
  /** Whom the current write is for, as `auth.uid()`. Null for what a test or a service does. */
  actor: string | null = null;
  readonly #tables = new Map<TableName, Values[]>(tableNames().map((name) => [name, []]));
  readonly #listeners: ((changes: Change[]) => void)[] = [];
  readonly #triggers: Triggers;
  #changes: Change[] = [];
  #depth = 0;
  #lastTime = 0;

  constructor(triggers: Triggers) {
    this.#triggers = triggers;
  }

  onChange(listener: (changes: Change[]) => void): void {
    this.#listeners.push(listener);
  }

  /** `now()`, but never twice the same, so that rows keep the order they were made in. */
  now(): string {
    this.#lastTime = Math.max(Date.now(), this.#lastTime + 1);
    return new Date(this.#lastTime).toISOString().replace("Z", "+00:00");
  }

  values(table: TableName): readonly Values[] {
    return this.#tables.get(table) ?? [];
  }

  rows<T extends TableName>(table: T, matching: Matching<T> = () => true): Row<T>[] {
    const rows = this.values(table) as Row<T>[];
    return rows.filter(typeof matching === "function" ? matching : (row) => matches(row, matching));
  }

  find<T extends TableName>(table: T, matching: Matching<T>): Row<T> | undefined {
    return this.rows(table, matching)[0];
  }

  one<T extends TableName>(table: T, matching: Matching<T>): Row<T> {
    const rows = this.rows(table, matching);
    const [row] = rows;
    if (row === undefined || rows.length > 1) throw new Error(`${String(rows.length)} rows of ${table} match, not one`);
    return row;
  }

  insert<T extends TableName>(table: T, row: Insert<T>): Row<T> {
    return this.insertValues(table, row) as Row<T>;
  }

  update<T extends TableName>(table: T, matching: Matching<T>, patch: Update<T>): Row<T>[] {
    const ids = new Set(this.rows(table, matching).map((row) => (row as Values)["id"]));
    return this.updateValues(table, ({ id }) => ids.has(id), patch) as Row<T>[];
  }

  delete<T extends TableName>(table: T, matching: Matching<T>): Row<T>[] {
    const ids = new Set(this.rows(table, matching).map((row) => (row as Values)["id"]));
    return this.deleteValues(table, ({ id }) => ids.has(id)) as Row<T>[];
  }

  /** Everything or nothing, and realtime hears of it only once it is done. */
  transaction<R>(work: () => R): R {
    const before = new Map(this.#tables);
    const changesBefore = this.#changes.length;
    this.#depth += 1;
    try {
      const result = work();
      if (this.#depth === 1) {
        const changes = this.#changes;
        this.#changes = [];
        for (const listener of this.#listeners) listener(changes);
      }
      return result;
    } catch (error) {
      for (const [table, rows] of before) this.#tables.set(table, rows);
      this.#changes.length = changesBefore;
      throw error;
    } finally {
      this.#depth -= 1;
    }
  }

  insertValues(table: TableName, values: Values): Values {
    const schema = tableSchema(table);
    this.#checkColumns(table, values);
    const row: Record<string, unknown> = {};
    for (const [column, nullable] of schema.columns) {
      const given = values[column];
      row[column] = given === undefined ? this.#default(table, column, nullable) : stored(column, given);
    }
    return this.transaction(() => {
      const written = { ...row, ...this.#triggers.beforeWrite(this, table, row, undefined) };
      this.#checkRow(table, written);
      this.#tables.set(table, [...this.values(table), written]);
      this.#changes.push({ table, type: "INSERT", record: written, old: {} });
      this.#triggers.afterWrite(this, table, written, undefined);
      return written;
    });
  }

  updateValues(table: TableName, matching: (row: Values) => boolean, patch: Values): Values[] {
    this.#checkColumns(table, patch);
    const touched = tableSchema(table).columns.has("updated_at") ? { updated_at: this.now() } : {};
    return this.transaction(() =>
      this.values(table)
        .filter(matching)
        .map((old) => {
          const changed = Object.fromEntries(Object.entries(patch).map(([key, value]) => [key, stored(key, value)]));
          const next: Values = { ...old, ...changed, ...touched };
          const written = { ...next, ...this.#triggers.beforeWrite(this, table, next, old) };
          this.#checkRow(table, written, old);
          this.#tables.set(
            table,
            this.values(table).map((row) => (row === old ? written : row)),
          );
          this.#changes.push({ table, type: "UPDATE", record: written, old: { id: old["id"] } });
          this.#triggers.afterWrite(this, table, written, old);
          return written;
        }),
    );
  }

  deleteValues(table: TableName, matching: (row: Values) => boolean): Values[] {
    return this.transaction(() => {
      const doomed = this.values(table).filter(matching);
      for (const row of doomed) this.#deleteRow(table, row);
      return doomed;
    });
  }

  #deleteRow(table: TableName, row: Values): void {
    this.#tables.set(
      table,
      this.values(table).filter((other) => other !== row),
    );
    this.#changes.push({ table, type: "DELETE", record: {}, old: { id: row["id"] } });
    for (const other of tableNames()) {
      for (const { column, references } of tableSchema(other).relationships) {
        if (references !== table) continue;
        const refers = (candidate: Values) => candidate[column] === row["id"];
        if (!this.values(other).some(refers)) continue;
        if (perTable(restricts, other)?.includes(column) === true) {
          throw new BackendError(
            409,
            "23503",
            `update or delete on table "${table}" violates foreign key constraint "${other}_${column}_fkey" on table "${other}"`,
            `Key is still referenced from table "${other}".`,
          );
        }
        const cascade =
          tableSchema(other).columns.get(column) === false || perTable(cascades, other)?.includes(column) === true;
        if (cascade) this.deleteValues(other, refers);
        else this.updateValues(other, refers, { [column]: null });
      }
    }
    this.#triggers.afterWrite(this, table, undefined, row);
  }

  #default(table: TableName, column: string, nullable: boolean): unknown {
    if (column === "id") return crypto.randomUUID();
    if (column === "created_at" || column === "updated_at") return this.now();
    const known = perTable<Values>(defaults, table)?.[column];
    if (known !== undefined) return stored(column, isMaker(known) ? known() : known);
    if (tableSchema(table).requiredOnInsert.has(column)) {
      throw notNull(table, column);
    }
    if (nullable) return null;
    throw new UnknownRequest(`the default of ${table}.${column} is not in e2e/fake/rules.ts`);
  }

  #checkColumns(table: TableName, values: Values): void {
    for (const column of Object.keys(values)) {
      if (!tableSchema(table).columns.has(column)) {
        throw new UnknownRequest(`${table} has no column ${column}`);
      }
    }
  }

  #checkRow(table: TableName, row: Values, old?: Values): void {
    const schema = tableSchema(table);
    for (const [column, nullable] of schema.columns) {
      if (row[column] === null && !nullable) throw notNull(table, column);
    }
    for (const [column, values] of Object.entries(perTable<Values>(allowed, table) ?? {})) {
      const value = row[column];
      if (Array.isArray(values) && value !== null && !values.includes(value)) {
        throw new BackendError(
          400,
          "23514",
          `new row for relation "${table}" violates check constraint "${table}_${column}_check"`,
        );
      }
    }
    for (const { column, references } of schema.relationships) {
      const value = row[column];
      const target = tableNames().find((name) => name === references);
      if (value === null || target === undefined) continue;
      if (value === row["id"] && target === table) continue;
      if (!this.values(target).some(({ id }) => id === value)) {
        throw new BackendError(
          409,
          "23503",
          `insert or update on table "${table}" violates foreign key constraint "${table}_${column}_fkey"`,
          `Key (${column})=(${JSON.stringify(value)}) is not present in table "${references}".`,
        );
      }
    }
    for (const columns of [["id"], ...(perTable<string[][]>(unique, table) ?? [])]) {
      if (!schema.columns.has(columns[0] ?? "") || columns.some((column) => row[column] === null)) continue;
      const taken = this.values(table).some(
        (other) => other !== old && columns.every((column) => other[column] === row[column]),
      );
      if (taken) {
        throw new BackendError(
          409,
          "23505",
          `duplicate key value violates unique constraint "${table}_${columns.join("_")}_key"`,
          `Key (${columns.join(", ")}) already exists.`,
        );
      }
    }
  }
}

const isMaker = (value: unknown): value is () => unknown => typeof value === "function";

function matches(row: Values, wanted: object): boolean {
  return Object.entries(wanted).every(([column, value]) => row[column] === value);
}

function notNull(table: TableName, column: string): BackendError {
  return new BackendError(
    400,
    "23502",
    `null value in column "${column}" of relation "${table}" violates not-null constraint`,
  );
}
