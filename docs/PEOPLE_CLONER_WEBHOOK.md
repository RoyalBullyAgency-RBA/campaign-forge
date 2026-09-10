# People Cloner webhook contract (v1) — NOT OPERATIONAL

The receiver exists and is fully authenticated, but it is **disabled** until:

1. People Cloner implements the matching sender, and
2. the same shared secret is configured in both systems.

Scheduled reconciliation (hourly) and just-in-time validation before every
generation remain required recovery paths even after webhooks are live. The
webhook only shortens the detection window; it is never the sole detector.

## Endpoint

```
POST https://<project>.functions.supabase.co/people-cloner-webhook
Content-Type: application/json
```

The function is deployed with public JWT verification disabled because it uses
its own HMAC authentication. With no secret configured every request is refused
with `503 {"error":"webhook_not_enabled"}`.

## Headers

| Header | Value |
|---|---|
| `X-PeopleCloner-Signature` | `v1=<hex HMAC-SHA256>` |
| `X-PeopleCloner-Timestamp` | Unix seconds at send time |
| `X-PeopleCloner-Event-Id` | Opaque, stable per event, max 200 chars |

Signed string: `v1:<timestamp>:<raw request body>`
Key: the shared secret (`PEOPLE_CLONER_WEBHOOK_SECRET` on this side).

Rejections: `503 webhook_not_enabled`, `401 bad_signature_format`,
`401 signature_mismatch`, `401 timestamp_out_of_tolerance` (skew > 300 s),
`400 missing_event_id`, `400 bad_timestamp`, `400 invalid_json`.

## Body

```json
{
  "type": "person.access_revoked",
  "external_person_id": "0f1b...uuid",
  "occurred_at": "2026-09-07T12:00:00Z"
}
```

```json
{
  "type": "connection.revoked",
  "token_prefix": "pc_live_ab12",
  "occurred_at": "2026-09-07T12:00:00Z"
}
```

Unknown `type` values are acknowledged with `200 {"ok":true,"ignored":true}` so
the sender does not retry forever.

## Idempotency and replay

* The event id is stored as the revocation event key (`webhook:<event-id>`), so
  a redelivered event creates no second revocation.
* Only one open revocation event can exist per person, so overlapping detectors
  (webhook, reconciliation, manual sync) converge on a single cleanup.
* Timestamps older or newer than 300 seconds are refused.

## Retries

Return codes the sender should retry: `5xx`. Codes it must not retry: `4xx`.
A successful response means the revocation was recorded durably; storage
cleanup may still be finishing in the background and resumes automatically.
