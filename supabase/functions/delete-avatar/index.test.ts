// Pins what delete-avatar does today: any Authorization header goes to the
// auth server, and only a user it knows gets in; the body must carry a string
// avatar_id; with the service role, the avatar must exist and be the caller's,
// or the caller must be an admin; its files' paths are removed from the
// avatar-files bucket (a "not found" there is fine, any other storage error is
// a 500 and keeps the avatar), then the avatar row is deleted and the answer
// counts the paths sent for removal. A failed files read removes no files. The
// auth server, the database and storage are faked at fetch, behind the real
// Supabase client.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
};
const USER_ID = "3b4c5d6e-7f80-4912-a345-d6e7f8a9b0c1";
const OTHER_USER_ID = "4c5d6e7f-8091-4a23-b456-e7f8a9b0c1d2";
const AVATAR_ID = "5d6e7f80-91a2-4b34-8567-f8a9b0c1d2e3";
const CORS_HEADERS = "authorization, x-client-info, apikey, content-type";
const PATHS = [`${USER_ID}/${AVATAR_ID}/persona-brief.pdf`, `${USER_ID}/${AVATAR_ID}/interview-notes.txt`];

const fn = await loadFunction("delete-avatar", ENV);

type Row = Record<string, unknown>;

function deleteRequest(body: unknown = { avatar_id: AVATAR_ID }, authorization: string | null = "Bearer user-jwt") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/delete-avatar`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** GoTrue's GET /auth/v1/user answer: its missing-Bearer error unless the header is a Bearer token, else the user. */
const signedIn: Route = {
  method: "GET",
  url: `${URL_BASE}/auth/v1/user`,
  respond: (request) =>
    !/^Bearer \S+$/i.test(request.headers.get("Authorization") ?? "")
      ? Response.json(
        { code: 401, error_code: "no_authorization", msg: "This endpoint requires a valid Bearer token" },
        { status: 401 },
      )
      : Response.json({
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "person@example.test",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: {},
      identities: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      is_anonymous: false,
    }),
};

/** PostgREST's error body. */
function postgrestError(message: string, code = "42501", status = 400) {
  return () => Response.json({ code, details: null, hint: null, message }, { status });
}

/** Storage's error body. */
function storageError(message: string, error = "internal", statusCode = "500") {
  return () => Response.json({ statusCode, error, message }, { status: 400 });
}

function rows(list: Row[]) {
  return () => Response.json(list);
}

/** Storage's answer to a remove: the objects it deleted. */
function removed(request: Request): Promise<Response> {
  return request.json().then((body: unknown) => {
    const prefixes: unknown = typeof body === "object" && body !== null && "prefixes" in body ? body.prefixes : [];
    const names = Array.isArray(prefixes) ? prefixes : [];
    return Response.json(names.map((name: unknown) => ({
      name,
      bucket_id: "avatar-files",
      owner: USER_ID,
      id: crypto.randomUUID(),
      updated_at: "2026-01-01T00:00:00Z",
      created_at: "2026-01-01T00:00:00Z",
      last_accessed_at: "2026-01-01T00:00:00Z",
      metadata: {},
    })));
  });
}

interface World {
  avatarRead?: Route["respond"];
  profileRead?: Route["respond"];
  filesRead?: Route["respond"];
  remove?: Route["respond"];
  avatarDelete?: Route["respond"];
}

function routes(world: World = {}): Route[] {
  const rest = (method: string, table: string, respond: Route["respond"]): Route => ({
    method,
    url: `${URL_BASE}/rest/v1/${table}`,
    respond,
  });
  return [
    signedIn,
    rest("GET", "avatars", world.avatarRead ?? rows([{ id: AVATAR_ID, user_id: USER_ID }])),
    rest("GET", "profiles", world.profileRead ?? rows([{ role: "user" }])),
    rest("GET", "avatar_files", world.filesRead ?? rows(PATHS.map((file_path, i) => ({ id: `file-${String(i)}`, file_path })))),
    { method: "DELETE", url: `${URL_BASE}/storage/v1/object/avatar-files`, respond: world.remove ?? removed },
    rest("DELETE", "avatars", world.avatarDelete ?? (() => new Response(null, { status: 204 }))),
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const READ_AVATAR = `GET ${URL_BASE}/rest/v1/avatars?select=id,user_id&id=eq.${AVATAR_ID}`;
const READ_ROLE = `GET ${URL_BASE}/rest/v1/profiles?select=role&id=eq.${USER_ID}`;
const READ_FILES = `GET ${URL_BASE}/rest/v1/avatar_files?select=id,file_path&avatar_id=eq.${AVATAR_ID}`;
const REMOVE_FILES = `DELETE ${URL_BASE}/storage/v1/object/avatar-files`;
const DELETE_AVATAR = `DELETE ${URL_BASE}/rest/v1/avatars?id=eq.${AVATAR_ID}`;

const SOMEONE_ELSES = rows([{ id: AVATAR_ID, user_id: OTHER_USER_ID }]);

Deno.test("delete-avatar: a preflight gets ok with the CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/delete-avatar`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "ok");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(response.headers.get("Access-Control-Allow-Headers"), CORS_HEADERS);
  assertEquals(requests, []);
});

Deno.test("delete-avatar: without an Authorization header it is 401 and calls nothing", async () => {
  const { response, requests } = await fn.call(deleteRequest(undefined, null), routes());
  assertEquals(response.status, 401);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(await response.json(), { error: "Missing Authorization" });
  assertEquals(requests, []);
});

Deno.test("delete-avatar: any Authorization header is sent to the auth server as it is, and one that isn't Bearer is 401 after it alone", async () => {
  const bearer = await fn.call(deleteRequest(undefined, "Bearer user-jwt"), routes());
  assertEquals(bearer.response.status, 200);
  assertEquals(summary(bearer.requests)[0], AUTH);
  assertEquals([bearer.requests[0]?.headers["authorization"], bearer.requests[0]?.headers["apikey"]], ["Bearer user-jwt", "anon-key"]);
  for (const authorization of ["Basic abc", "user-jwt"]) {
    const { response, requests } = await fn.call(deleteRequest(undefined, authorization), routes());
    assertEquals(response.status, 401, authorization);
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(summary(requests), [AUTH], authorization);
    assertEquals([requests[0]?.headers["authorization"], requests[0]?.headers["apikey"]], [authorization, "anon-key"]);
  }
});

Deno.test("delete-avatar: a token the auth server rejects, or a failed auth check, is 401 after it alone", async () => {
  const answers: Route["respond"][] = [
    () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
    () => Promise.reject(new TypeError("error sending request")),
  ];
  for (const respond of answers) {
    const { response, requests } = await fn.call(deleteRequest(), [{ method: "GET", url: `${URL_BASE}/auth/v1/user`, respond }]);
    assertEquals(response.status, 401);
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(summary(requests), [AUTH]);
  }
});

Deno.test("delete-avatar: a body without a string avatar_id, or that isn't JSON, is 400 after the auth check", async () => {
  for (const body of [{}, { avatar_id: "" }, { avatar_id: 42 }, { avatar_id: [AVATAR_ID] }, "null", "not json"]) {
    const { response, requests } = await fn.call(deleteRequest(body), routes());
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "avatar_id required" });
    assertEquals(summary(requests), [AUTH]);
  }
});

Deno.test("delete-avatar: a failed avatar read is 500 with its message, and an unknown avatar is 404", async () => {
  const failed = await fn.call(deleteRequest(), routes({ avatarRead: postgrestError("permission denied for table avatars") }));
  assertEquals(failed.response.status, 500);
  assertEquals(await failed.response.json(), { error: "permission denied for table avatars" });
  assertEquals(summary(failed.requests), [AUTH, READ_AVATAR]);

  const missing = await fn.call(deleteRequest(), routes({ avatarRead: rows([]) }));
  assertEquals(missing.response.status, 404);
  assertEquals(await missing.response.json(), { error: "Avatar not found" });
  assertEquals(summary(missing.requests), [AUTH, READ_AVATAR]);
});

Deno.test("delete-avatar: someone else's avatar is 403 unless the caller is an admin", async () => {
  for (const profileRead of [rows([{ role: "user" }]), rows([{ role: null }]), rows([]), postgrestError("permission denied")]) {
    const { response, requests } = await fn.call(deleteRequest(), routes({ avatarRead: SOMEONE_ELSES, profileRead }));
    assertEquals(response.status, 403);
    assertEquals(await response.json(), { error: "Forbidden" });
    assertEquals(summary(requests), [AUTH, READ_AVATAR, READ_ROLE]);
  }
});

Deno.test("delete-avatar: an admin may delete someone else's avatar", async () => {
  const { response, requests } = await fn.call(deleteRequest(), routes({ avatarRead: SOMEONE_ELSES, profileRead: rows([{ role: "admin" }]) }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { success: true, deleted_file_count: 2 });
  assertEquals(summary(requests), [AUTH, READ_AVATAR, READ_ROLE, READ_FILES, REMOVE_FILES, DELETE_AVATAR]);
});

Deno.test("delete-avatar: the owner's avatar files are removed from storage, then the avatar row is deleted, with the service role", async () => {
  const { response, requests } = await fn.call(deleteRequest(), routes());
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(await response.json(), { success: true, deleted_file_count: 2 });
  assertEquals(summary(requests), [AUTH, READ_AVATAR, READ_FILES, REMOVE_FILES, DELETE_AVATAR]);
  assertEquals(requests[3]?.body, JSON.stringify({ prefixes: PATHS }));
  for (const request of requests.slice(1)) {
    assertEquals([request.headers["authorization"], request.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  }
});

Deno.test("delete-avatar: files without a path are left out, and an avatar with no paths removes nothing from storage", async () => {
  const someEmpty = rows([{ id: "file-0", file_path: PATHS[0] }, { id: "file-1", file_path: null }, { id: "file-2", file_path: "" }]);
  const partly = await fn.call(deleteRequest(), routes({ filesRead: someEmpty }));
  assertEquals(await partly.response.json(), { success: true, deleted_file_count: 1 });
  assertEquals(partly.requests[3]?.body, JSON.stringify({ prefixes: [PATHS[0]] }));

  for (const filesRead of [rows([]), rows([{ id: "file-1", file_path: null }]), postgrestError("permission denied for table avatar_files")]) {
    const { response, requests } = await fn.call(deleteRequest(), routes({ filesRead }));
    assertEquals(await response.json(), { success: true, deleted_file_count: 0 });
    assertEquals(summary(requests), [AUTH, READ_AVATAR, READ_FILES, DELETE_AVATAR]);
  }
});

Deno.test("delete-avatar: a storage 'not found' is fine and still counts the paths", async () => {
  for (const message of ["Object not found", "not_found", "The resource does not exist", "NOT FOUND"]) {
    const { response, requests } = await fn.call(deleteRequest(), routes({ remove: storageError(message, "not_found", "404") }));
    assertEquals(response.status, 200, message);
    assertEquals(await response.json(), { success: true, deleted_file_count: 2 });
    assertEquals(summary(requests).at(-1), DELETE_AVATAR);
  }
});

Deno.test("delete-avatar: any other storage error is 500 and keeps the avatar", async () => {
  const { response, requests } = await fn.call(deleteRequest(), routes({ remove: storageError("Internal Server Error") }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "Storage cleanup failed: Internal Server Error" });
  assertEquals(summary(requests).at(-1), REMOVE_FILES);
});

Deno.test("delete-avatar: a failed avatar delete is 500 with its message", async () => {
  const avatarDelete = postgrestError('update or delete on table "avatars" violates foreign key constraint', "23503", 409);
  const { response } = await fn.call(deleteRequest(), routes({ avatarDelete }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: 'update or delete on table "avatars" violates foreign key constraint' });
});
