# v2 screens

Part 1 of #28: every screen, with nothing saved to a server. Nothing in the old app links here.

## Folders

- `routes.tsx`: the pages and their addresses. `App.tsx` wraps them in `ProtectedRoute`.
- `layout/`: header, switcher, sidebar, `ClientRoute`, not found.
- `data/`: all v2 data. Import only from `@/v2/data`.
- `leave-guard/`: warns before leaving with unsaved changes.
- `components/`: shared pieces.
- `clients/`, `overview/`, `settings/`: the pages.

A client's pages are `/v2/clients/:id`, `…/details?tab=owner` and `…/details/edit?tab=owner`. `ClientRoute` has already loaded the client and handled loading, failure and a deleted client, so a page calls `useRouteClient()` (`layout/useRouteClient`) and always gets one. `SettingsLayout` gives Settings its heading, tabs and View as, and refuses People and API keys to a Member. Settings pages start at `h2`.

## Data

Part 2 replaces what is behind `data/index.ts` and leaves the screens alone. Nothing else under `src/v2` may use Supabase, localStorage or IndexedDB, or keep data of its own.

- Clients: `useClients`, `useClient`, `useCreateClient`, `useUpdateClient`, `useDeleteClient`: `mutateAsync(input)`, `mutateAsync({ id, input })`, `mutateAsync(id)`. It rejects with a `DataError`: `code`, a `message` ready to show, and `issues` by field. Keep what was typed when it does, and disable typing while it runs.
- A draft is a `ClientInput`: `emptyClient()`, or `toInput(client)` copied into state once, so a refetch doesn't overwrite typing.
- After a delete, navigate away at once: the pages show the client until then.
- `TABS`, `tabFrom(key)`, `fieldLabel(key)`, `displayName(client)`, `completeness(client)` and `isFilled` are the only source of tabs, labels, shapes and what's missing. Mark `neverDisplayed` fields with `NeverDisplayedMark`; a field's `help` holds the Facade or Own explanation.
- Checks: `clientIssues(input)` for a whole draft; `emailProblem`, `linkProblem`, `colorProblem` for one value. `prepareImage(file)` gives an image for the draft or rejects with the reason. A reference image's written name goes in its `name`, which starts as the file name: set it to what the person writes. A replaced image is a new image.
- Settings: `useCurrentPerson`, `useChangeAccount`, `usePeople`, `useChangePerson`, `useRemovePerson`, `useInvites`, `useCreateInvite`, `useCancelInvite`, `useApiKeys`, `useConnectKey`, `useDisconnectKey` (both `mutateAsync(provider)`), `useViewAs`. All in memory, gone on reload. Who is signed in comes from the old `AuthContext`.
- Role rules: `canManageSettings`, `rolesToGive`, `whyNotEdit`, `whyNotRole`, `whyNotRemove`. A "why not" is the reason to show, or null.
- A typed API key or password never leaves its input: pass no text to the data module, don't copy it into a URL or a mutation, and clear it when done. `passwordProblem` takes lengths and yes/no only.

## Leave guard

`const release = useLeaveGuard(dirty, { allow })` from `@/v2/leave-guard/useLeaveGuard`. It covers links, `navigate`, the switcher, the sidebar, sign out, back, forward, reload and close. After a save that worked, call `release()` then `navigate(…)`. `allow: (to) => boolean` names addresses that keep the typing, such as the form's other tabs. Leave by links and `navigate`, never `window.location`.

## Shared pieces

- `components/Page`: `PageHeader` (every page, also sets the tab title), `Section`, `Panel`.
- `components/States`: `Loading`, `ErrorMessage`, `FieldError`, `EmptyState`, `NotAdded`, `Status`, `PreviewOnly`, `NeverDisplayedMark`.
- `components/ConfirmDialog`: pass `onConfirm={() => remove.mutateAsync(id)}`; it stays open with the reason if that fails.
- `components/Logo`: `ClientLogo` (small, on mid-gray), `LogoOnBoth` (on white and black).

## Design

- The switcher is the one loud thing: whose work this is. Everything else is quiet.
- Build on `src/components/ui` and the Tailwind tokens. Dark only. Left aligned. Inter.
- Type: page `text-2xl` semibold, section `text-base` semibold, everything else `text-sm`, but typing is `text-base` on a phone so iOS doesn't zoom in. Nothing smaller than `text-xs`, and that only for marks.
- Space: `gap-2` between a label and its input, `gap-5` between fields, `Section` between groups. Boxes only for a thing acted on as one; separate the rest with `Section`'s rule.
- Sentence case. No all-caps labels, arrows, gradients, or hover lifts. Buttons say what they do ("Save client"), one primary button per view.
- Red is for destructive actions and failures, amber for Never displayed and warnings. Never color alone.
- Targets at least 40px high. Keep the focus ring. Anything that moves or zooms gets `motion-reduce:` (a color change or fade doesn't need it), as `motion-reduce:!animate-none` on the shared pop-ups.
- At 390px nothing scrolls sideways: `min-w-0` on flex and grid children, `break-words` on typed text.

## Tests

Browser tests only, against the fake backend. `E2E_PORT=5611 pnpm test:e2e`.

- Import `test` and `expect` from `./fake-backend`, never from Playwright. `test.use({ signedIn: true })` starts signed in as `STAFF`. A request it doesn't expect fails the test; v2 needs none added.
- `e2e/helpers.ts`, the one test file that knows how clients are kept: `seedClients(page, […])` before the first `goto`; `failStorage(page, "save" | "read", "full" | "broken")` on an open page and `allowStorage`; `everythingStored(page)` and `backend.sent` to prove what was never kept or sent; `switcher`, `sidebar`, `leaveDialog`; `expectNoSidewaysScroll`; `screenshots(page, name)` into `test-results/screens/`. Look at them.
- Made-up data only: 555-01xx phones and example.com.
