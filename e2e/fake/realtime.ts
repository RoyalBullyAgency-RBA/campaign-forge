// Supabase Realtime's `postgres_changes`, the only part of it the app uses.
import type { Change, FakeDatabase, Values } from "./database";
import { UnknownRequest } from "./errors";
import { published } from "./rules";
import { isTable, tableSchema } from "./schema";

export interface Socket {
  send(message: string): void;
}

interface Binding {
  id: number;
  event: string;
  table: string;
  filter: { column: string; value: string } | undefined;
}

type Message = [joinRef: string | null, ref: string | null, topic: string, event: string, payload: unknown];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

function readBinding(value: unknown, id: number): Binding {
  if (!isRecord(value)) throw new UnknownRequest(`realtime binding ${JSON.stringify(value)}`);
  const { event, schema, table, filter } = value;
  if (
    typeof event !== "string" ||
    !["*", "INSERT", "UPDATE", "DELETE"].includes(event) ||
    schema !== "public" ||
    typeof table !== "string" ||
    !isTable(table)
  ) {
    throw new UnknownRequest(`realtime binding ${JSON.stringify(value)}`);
  }
  if (filter === undefined) return { id, event, table, filter: undefined };
  const [, column, operand] = /^(\w+)=eq\.(.+)$/.exec(typeof filter === "string" ? filter : "") ?? [];
  if (column === undefined || operand === undefined || !tableSchema(table).columns.has(column)) {
    throw new UnknownRequest(`realtime filter ${JSON.stringify(filter)} on ${table}`);
  }
  return { id, event, table, filter: { column, value: operand } };
}

function isWanted({ event, table, filter }: Binding, change: Change): boolean {
  if (table !== change.table || (event !== "*" && event !== change.type)) return false;
  // A delete only has the key, and a filter on another column never matches it.
  const row: Values = change.type === "DELETE" ? change.old : change.record;
  return filter === undefined || row[filter.column] === filter.value;
}

export class FakeRealtime {
  /** The tables a page listens to, without the ones realtime refuses. */
  readonly #channels = new Map<Socket, Map<string, { joinRef: string | null; bindings: Binding[] }>>();
  #nextId = 1;

  constructor(db: FakeDatabase) {
    db.onChange((changes) => {
      for (const change of changes) this.#broadcast(change);
    });
  }

  /** Whether a page now listens to changes of a table. */
  isListening(table: string): boolean {
    return [...this.#channels.values()].some((channels) =>
      [...channels.values()].some(({ bindings }) => bindings.some((binding) => binding.table === table)),
    );
  }

  close(socket: Socket): void {
    this.#channels.delete(socket);
  }

  receive(socket: Socket, text: string): void {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed) || parsed.length !== 5) throw new UnknownRequest(`realtime message ${text}`);
    const [joinRef, ref, topic, event, payload] = parsed as Message;
    const reply = (response: unknown) => {
      send(socket, [joinRef, ref, topic, "phx_reply", { status: "ok", response }]);
    };
    switch (event) {
      case "heartbeat":
        reply({});
        return;
      case "access_token":
        return;
      case "phx_leave":
        this.#channels.get(socket)?.delete(topic);
        reply({});
        return;
      case "phx_join":
        this.#join(socket, joinRef, topic, payload, reply);
        return;
      default:
        throw new UnknownRequest(`realtime ${event} on ${topic}`);
    }
  }

  #join(socket: Socket, joinRef: string | null, topic: string, payload: unknown, reply: (response: unknown) => void) {
    const config = isRecord(payload) && isRecord(payload["config"]) ? payload["config"] : {};
    const wanted = Array.isArray(config["postgres_changes"]) ? (config["postgres_changes"] as unknown[]) : [];
    if (wanted.length === 0) throw new UnknownRequest(`realtime channel ${topic} without postgres_changes`);
    const bindings = wanted.map((binding) => readBinding(binding, this.#nextId++));
    reply({
      postgres_changes: bindings.map(({ id, event, table }, index) => ({
        ...(isRecord(wanted[index]) ? wanted[index] : {}),
        id,
        event,
        schema: "public",
        table,
      })),
    });
    const refused = bindings.find(({ table }) => !published.has(table));
    if (refused !== undefined) {
      // One table that is not published and the whole channel hears nothing.
      send(socket, [
        joinRef,
        null,
        topic,
        "system",
        {
          channel: topic.replace(/^realtime:/, ""),
          extension: "postgres_changes",
          message: `Unable to subscribe to changes with given parameters. Please check Realtime is enabled for the given connect parameters: [event: ${refused.event}, schema: public, table: ${refused.table}]`,
          status: "error",
        },
      ]);
      return;
    }
    const channels = this.#channels.get(socket) ?? new Map<string, { joinRef: string | null; bindings: Binding[] }>();
    this.#channels.set(socket, channels.set(topic, { joinRef, bindings }));
    send(socket, [
      joinRef,
      null,
      topic,
      "system",
      {
        channel: topic.replace(/^realtime:/, ""),
        extension: "postgres_changes",
        message: "Subscribed to PostgreSQL",
        status: "ok",
      },
    ]);
  }

  #broadcast(change: Change): void {
    for (const [socket, channels] of this.#channels) {
      for (const [topic, { joinRef, bindings }] of channels) {
        const ids = bindings.filter((binding) => isWanted(binding, change)).map(({ id }) => id);
        if (ids.length === 0) continue;
        const { table, type, record, old } = change;
        const data = {
          schema: "public",
          table,
          type,
          commit_timestamp: new Date().toISOString(),
          errors: null,
          // The columns only tell the client how to read text, and these values are read already.
          columns: [],
          ...(type === "DELETE" ? {} : { record }),
          ...(type === "INSERT" ? {} : { old_record: old }),
        };
        send(socket, [joinRef, null, topic, "postgres_changes", { ids, data }]);
      }
    }
  }
}

function send(socket: Socket, message: Message): void {
  socket.send(JSON.stringify(message));
}
