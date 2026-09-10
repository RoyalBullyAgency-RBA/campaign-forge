# Meta App Dashboard Configuration — Phase 3

This document lists every setting a business owner must enter in the
Meta for Developers dashboard so the Anchor Campaign Generator Meta
integration works. It contains **no secrets**; values with `[BRACKETS]`
must be replaced when the corresponding accounts / domains are known.

## 1. Create a Business App

1. Sign in at https://developers.facebook.com/.
2. **My Apps → Create App**.
3. App type: **Business**.
4. App name: something like `Anchor Campaign Generator`.
5. Contact email: `[Business Support Email]`.
6. Business Account: the Meta Business Manager that owns
   `[Business Legal Name]`. Business Verification will eventually be
   required — start it now.

Record:
- **App ID** → server secret `META_APP_ID`
- **App Secret** (Settings → Basic → App Secret, click Show) →
  server secret `META_APP_SECRET`. Never paste this into source, tickets,
  or client-side code.

## 2. Add the Facebook Login for Business product

1. **Products → Add Product → Facebook Login for Business → Configure**.
2. Create a *Use Case* named `Publish to Facebook Pages and Instagram
   Professional accounts on behalf of the business` (or similar).
3. Under **Settings → Facebook Login for Business → Settings**:
   - **Client OAuth Login**: Yes
   - **Web OAuth Login**: Yes
   - **Enforce HTTPS**: Yes
   - **Use Strict Mode for Redirect URIs**: Yes
   - **Valid OAuth Redirect URIs**: add exactly
     `https://<supabase-project-ref>.supabase.co/functions/v1/meta-oauth-callback`
     — this MUST match `META_OAUTH_REDIRECT_URI` character for character.
4. Save.

## 3. App Domains and URLs

**Settings → Basic**:
- **App Domains**: `[production-domain.com]` (add the custom domain and,
  during development, the Lovable preview host).
- **Privacy Policy URL**: `https://[production-domain.com]/privacy`
- **Terms of Service URL**: `https://[production-domain.com]/terms`
- **Data Deletion Instructions URL**: `https://[production-domain.com]/data-deletion`
- **User Data Deletion → Data Deletion Callback URL**:
  `https://<supabase-project-ref>.supabase.co/functions/v1/meta-data-deletion`
- **Deauthorize Callback URL** (Facebook Login → Settings):
  `https://<supabase-project-ref>.supabase.co/functions/v1/meta-deauthorize`

## 4. Requested Permissions

Only the following permissions are requested. Add each under **App Review
→ Permissions and Features** with a written justification and a screencast
demonstrating exactly this use case.

| Permission                     | Why we ask for it |
|--------------------------------|-------------------|
| `pages_show_list`              | Discover which Pages the connected user manages so they can choose destinations. |
| `pages_read_engagement`        | Confirm the Page still exists and the user still has publish tasks; required for publish-preflight. |
| `pages_manage_posts`           | Publish scheduled posts to selected Pages. |
| `instagram_basic`              | Discover Instagram Professional accounts linked to those Pages. |
| `instagram_content_publish`    | Publish scheduled posts to selected Instagram Professional accounts. |

Do **not** request `business_management`, `pages_manage_ads`,
`pages_messaging`, `read_insights`, or any other permission unless Meta
returns a live error proving it is required for this exact
publishing-only workflow. Any expansion must be documented separately.

## 5. Business Verification and App Review

- Complete **Business Verification** in Business Manager (`business.facebook.com/settings`).
- Complete **Data Handling Questionnaire** and **App Review** for the
  five permissions above.
- Provide a screencast that shows: signing in to the app, connecting Meta,
  selecting a Facebook Page + linked Instagram Professional account, and
  disconnecting. Do not use any personal profile in the demo.
- Provide test credentials to Meta reviewers via App Review → Testing.

## 6. Required Server Secrets

The following must be stored via Lovable / Supabase Secrets. **Never** put
these in source, migrations, `.env` files, or client code:

| Secret                          | Notes |
|---------------------------------|-------|
| `META_APP_ID`                   | From Settings → Basic. |
| `META_APP_SECRET`               | From Settings → Basic. Rotate if ever exposed. |
| `META_GRAPH_API_VERSION`        | e.g. `v21.0`. Change here to move all Graph calls at once. |
| `META_OAUTH_REDIRECT_URI`       | Must EXACTLY equal a Valid OAuth Redirect URI in Meta. |
| `META_TOKEN_ENCRYPTION_KEY`     | Base64 of exactly 32 random bytes (AES-256-GCM key). Generate with `openssl rand -base64 32`. Store versioned copies to rotate. Losing this key destroys existing Meta credentials — users would have to reconnect. |
| `APP_URL`                       | Canonical browser origin, e.g. `https://[production-domain.com]`. Used for CORS and post-OAuth redirects. |
| `INTERNAL_FUNCTION_SECRET`      | Server-to-server calls between edge functions. |

## 7. Test Account Requirements

- One Facebook Business Page you control.
- One Instagram Professional (Business or Creator) account linked to that Page.
- A Meta login that has a Page task equivalent to `CREATE_CONTENT`
  (i.e. can create posts on the Page).
- Add this Meta user as a **Tester** in the App Dashboard so it can log in
  before App Review is complete.

## 8. Rotating `META_TOKEN_ENCRYPTION_KEY`

The `meta_credentials` table stores `encryption_version` (currently `1`).
When rotating, add a new key version in code (`metaCrypto.ts`),
re-encrypt each row on next use, then remove the old key. Never delete a
key that any row still references.

## 9. Deauthorization / Deletion Behaviour

- If a user removes the app from Meta, Meta POSTs to the
  Deauthorization Callback URL. We verify the signed_request, delete
  all `meta_credentials` for that Meta user, mark connections
  `disconnected`, and cancel every unpublished `social_post_targets` row.
- The Data Deletion Callback returns
  `{ url: <status URL>, confirmation_code: <hex> }` per Meta's spec.
  The public status endpoint (`meta-deletion-status`) accepts the
  code and returns only `{ confirmation_code, status, requested_at,
  completed_at }`.

## 10. Optional: Facebook Login for Business Configuration ID

Facebook Login for Business flows created through a **Use Case** in the App
Dashboard are addressed by a **Configuration ID** (the field appears in
Dashboard as *Login Settings → Configurations → ID*). If your app is set up as
a "Business" use case, the `/dialog/oauth` authorize URL must include a
`config_id=<id>` query parameter instead of a raw `scope=` list — Meta returns
the scopes declared in that configuration.

If (and only if) the owner selected the Business Login use case:

1. Copy the configuration ID from the Dashboard.
2. Save it as the server secret **`META_LOGIN_CONFIG_ID`**.
3. The Edge Function `meta-oauth-start` will detect the secret and add
   `config_id=<META_LOGIN_CONFIG_ID>` to the authorize URL. Scopes remain
   declared inside the configuration itself.

If the owner is using the classic OAuth `scope=` list flow, leave the secret
unset and the current authorize URL is used unchanged.

## 11. Never Include in the Meta Dashboard or in Docs

- Real database credentials.
- The `META_APP_SECRET` value.
- The `META_TOKEN_ENCRYPTION_KEY` value.
- The `SUPABASE_SERVICE_ROLE_KEY`.
- Any user access token or Page token.


## 12. AI Disclosure (verified limitation)

The Meta Graph API endpoints we use for publishing —
`POST /{page-id}/photos` (Facebook Page) and
`POST /{ig-user-id}/media` + `POST /{ig-user-id}/media_publish`
(Instagram Content Publishing) — **do not accept an explicit
`is_ai_generated` (or equivalent) parameter** as of Graph API v21.0.

Meta labels AI-generated content on Facebook and Instagram automatically
by inspecting **C2PA** and **IPTC `DigitalSourceType`** metadata embedded
in the media itself, plus signals from partnered generators. Attempting
to send an `is_ai_generated` field either has no effect or is rejected as
an unknown parameter, depending on the endpoint.

This app therefore:

- Records the AI-generated status on the `social_post_prepared_media` row
  (`ai_generated` column) for our own audit log.
- Does **not** send an AI-disclosure flag to Meta's publishing API.
- Displays honest wording in the scheduling UI (see
  `ScheduleSocialDialog.tsx`).

If Meta later ships a first-class disclosure parameter, add it in
`supabase/functions/social-publish-target/index.ts` where the IG container
body and the Facebook photo body are constructed, and update the UI copy
in the same change.
