# Clients (plan #223): every picture from the check on `31c3d23`

47 browser tests, 151 pictures, all passed. Each test walks the app the way a person would and takes a picture at every step someone would look at. The pictures are as GitHub's check took them.

## tests/e2e/account.spec.ts

### A teammate changes their name and their password in Account

**account** (`/settings/account`)

![account](runs/account-A-teammate-changes-ea1ce-d-their-password-in-Account/01-account.png)

**name-typed** (`/settings/account`)

![name-typed](runs/account-A-teammate-changes-ea1ce-d-their-password-in-Account/02-name-typed.png)

**name-saved** (`/settings/account`)

![name-saved](runs/account-A-teammate-changes-ea1ce-d-their-password-in-Account/03-name-saved.png)

**password-typed** (`/settings/account`)

![password-typed](runs/account-A-teammate-changes-ea1ce-d-their-password-in-Account/04-password-typed.png)

**password-changed** (`/settings/account`)

![password-changed](runs/account-A-teammate-changes-ea1ce-d-their-password-in-Account/05-password-changed.png)

**old-password-refused** (`/sign-in`)

![old-password-refused](runs/account-A-teammate-changes-ea1ce-d-their-password-in-Account/06-old-password-refused.png)

**signed-in-with-new-password** (`/dashboard`)

![signed-in-with-new-password](runs/account-A-teammate-changes-ea1ce-d-their-password-in-Account/07-signed-in-with-new-password.png)

### A teammate changes their email in Account and the team list shows the new one

**account** (`/settings/account`)

![account](runs/account-A-teammate-changes-501c7-team-list-shows-the-new-one/01-account.png)

**email-typed** (`/settings/account`)

![email-typed](runs/account-A-teammate-changes-501c7-team-list-shows-the-new-one/02-email-typed.png)

**email-saved** (`/settings/account`)

![email-saved](runs/account-A-teammate-changes-501c7-team-list-shows-the-new-one/03-email-saved.png)

**email-changed** (`/settings/account`)

![email-changed](runs/account-A-teammate-changes-501c7-team-list-shows-the-new-one/04-email-changed.png)

**team-shows-new-email** (`/settings/team`)

![team-shows-new-email](runs/account-A-teammate-changes-501c7-team-list-shows-the-new-one/05-team-shows-new-email.png)

### Saving an email with capital letters leaves no unsaved account changes

**email-typed-in-capitals** (`/settings/account`)

![email-typed-in-capitals](runs/account-Saving-an-email-wi-e3add--no-unsaved-account-changes/01-email-typed-in-capitals.png)

**email-saved-as-kept** (`/settings/account`)

![email-saved-as-kept](runs/account-Saving-an-email-wi-e3add--no-unsaved-account-changes/02-email-saved-as-kept.png)

## tests/e2e/client-settings-draft.review.spec.ts

### An owner can finish a rename after changing the voice model

**both-settings-saved** (`/clients/1b6de5de-75ef-44a5-91c2-a67090ae2b0f/settings`)

![both-settings-saved](runs/client-settings-draft.revi-0a2b8-er-changing-the-voice-model/01-both-settings-saved.png)

## tests/e2e/client-settings-focus.review.spec.ts

### Keeping a client returns focus to the button that opened the confirmation

**confirming-delete** (`/clients/e53eb252-1199-4c1e-9407-73639d24fb34/settings`)

![confirming-delete](runs/client-settings-focus.revi-0b40f-hat-opened-the-confirmation/01-confirming-delete.png)

**back-at-delete-button** (`/clients/e53eb252-1199-4c1e-9407-73639d24fb34/settings`)

![back-at-delete-button](runs/client-settings-focus.revi-0b40f-hat-opened-the-confirmation/02-back-at-delete-button.png)

## tests/e2e/clients.spec.ts

### An owner adds a client and the dashboard says what it still needs to be ready

**clients** (`/clients`)

![clients](runs/clients-An-owner-adds-a-cl-bf5e4--it-still-needs-to-be-ready/01-clients.png)

**new-client-named** (`/clients`)

![new-client-named](runs/clients-An-owner-adds-a-cl-bf5e4--it-still-needs-to-be-ready/02-new-client-named.png)

**new-client-profile** (`/clients/34ab2522-ab31-4985-82e1-c7e864d6fa2a/profile`)

![new-client-profile](runs/clients-An-owner-adds-a-cl-bf5e4--it-still-needs-to-be-ready/03-new-client-profile.png)

**dashboard-not-ready** (`/dashboard`)

![dashboard-not-ready](runs/clients-An-owner-adds-a-cl-bf5e4--it-still-needs-to-be-ready/04-dashboard-not-ready.png)

### A signed-in account outside the team gets the team notice on a Profile link

**not-on-team-from-profile** (`/clients/fe38f279-7125-458a-97e3-afaa403a11fc/profile`)

![not-on-team-from-profile](runs/clients-A-signed-in-accoun-00bfd-am-notice-on-a-Profile-link/01-not-on-team-from-profile.png)

### A teammate can read every missing detail on a phone

**missing-details-on-phone** (`/dashboard`)

![missing-details-on-phone](runs/clients-A-teammate-can-read-every-missing-detail-on-a-phone/01-missing-details-on-phone.png)

### An owner fills in a client's business name and phone and the client becomes ready

**dashboard** (`/dashboard`)

![dashboard](runs/clients-An-owner-fills-in--0fe73-nd-the-client-becomes-ready/01-dashboard.png)

**business-open** (`/clients/ae4ab9b5-0fb9-422b-9193-1d21ed6a4506/profile`)

![business-open](runs/clients-An-owner-fills-in--0fe73-nd-the-client-becomes-ready/02-business-open.png)

**business-filled** (`/clients/ae4ab9b5-0fb9-422b-9193-1d21ed6a4506/profile`)

![business-filled](runs/clients-An-owner-fills-in--0fe73-nd-the-client-becomes-ready/03-business-filled.png)

**client-ready** (`/clients/ae4ab9b5-0fb9-422b-9193-1d21ed6a4506/profile`)

![client-ready](runs/clients-An-owner-fills-in--0fe73-nd-the-client-becomes-ready/04-client-ready.png)

**dashboard-after** (`/dashboard`)

![dashboard-after](runs/clients-An-owner-fills-in--0fe73-nd-the-client-becomes-ready/05-dashboard-after.png)

### A fact marked not sure with a note and a source shows on the dashboard under Facts to check

**dashboard-nothing-to-check** (`/dashboard`)

![dashboard-nothing-to-check](runs/clients-A-fact-marked-not--508c4-hboard-under-Facts-to-check/01-dashboard-nothing-to-check.png)

**phone-marked-not-sure** (`/clients/db747e72-62ed-4b37-b4c8-fb361be1f218/profile`)

![phone-marked-not-sure](runs/clients-A-fact-marked-not--508c4-hboard-under-Facts-to-check/02-phone-marked-not-sure.png)

**note-on-hover** (`/clients/db747e72-62ed-4b37-b4c8-fb361be1f218/profile`)

![note-on-hover](runs/clients-A-fact-marked-not--508c4-hboard-under-Facts-to-check/03-note-on-hover.png)

**dashboard-facts-to-check** (`/dashboard`)

![dashboard-facts-to-check](runs/clients-A-fact-marked-not--508c4-hboard-under-Facts-to-check/04-dashboard-facts-to-check.png)

**clients-to-check** (`/clients`)

![clients-to-check](runs/clients-A-fact-marked-not--508c4-hboard-under-Facts-to-check/05-clients-to-check.png)

### An owner takes the not sure mark off a fact and the dashboard no longer lists it

**dashboard-two-to-check** (`/dashboard`)

![dashboard-two-to-check](runs/clients-An-owner-takes-the-36125-ashboard-no-longer-lists-it/01-dashboard-two-to-check.png)

**phone-mark-taken-off** (`/clients/3c86ac08-cbfc-4147-aae1-eb5a5655296c/profile`)

![phone-mark-taken-off](runs/clients-An-owner-takes-the-36125-ashboard-no-longer-lists-it/02-phone-mark-taken-off.png)

**dashboard-one-to-check** (`/dashboard`)

![dashboard-one-to-check](runs/clients-An-owner-takes-the-36125-ashboard-no-longer-lists-it/03-dashboard-one-to-check.png)

### An owner edits one card at a time and Cancel leaves it as it was

**business-changed** (`/clients/d0c41d3e-4243-41bd-ac1c-7bc38dbdf788/profile`)

![business-changed](runs/clients-An-owner-edits-one-a695d--Cancel-leaves-it-as-it-was/01-business-changed.png)

**business-as-it-was** (`/clients/d0c41d3e-4243-41bd-ac1c-7bc38dbdf788/profile`)

![business-as-it-was](runs/clients-An-owner-edits-one-a695d--Cancel-leaves-it-as-it-was/02-business-as-it-was.png)

**opened-again-unchanged** (`/clients/d0c41d3e-4243-41bd-ac1c-7bc38dbdf788/profile`)

![opened-again-unchanged](runs/clients-An-owner-edits-one-a695d--Cancel-leaves-it-as-it-was/03-opened-again-unchanged.png)

### An owner takes a client's phone number away and the client is not ready again

**phone-taken-away** (`/clients/1f0063b1-2237-4f75-8b7e-ac284e2be24a/profile`)

![phone-taken-away](runs/clients-An-owner-takes-a-c-0812f-e-client-is-not-ready-again/01-phone-taken-away.png)

**client-needs-phone** (`/clients/1f0063b1-2237-4f75-8b7e-ac284e2be24a/profile`)

![client-needs-phone](runs/clients-An-owner-takes-a-c-0812f-e-client-is-not-ready-again/02-client-needs-phone.png)

**dashboard-not-ready-again** (`/dashboard`)

![dashboard-not-ready-again](runs/clients-An-owner-takes-a-c-0812f-e-client-is-not-ready-again/03-dashboard-not-ready-again.png)

### An owner renames a client and picks its voice model in the client's settings

**client-settings** (`/clients/c0c401ea-6caa-430e-8318-5e447815dc39/settings`)

![client-settings](runs/clients-An-owner-renames-a-77cd8-el-in-the-client-s-settings/01-client-settings.png)

**new-name-typed** (`/clients/c0c401ea-6caa-430e-8318-5e447815dc39/settings`)

![new-name-typed](runs/clients-An-owner-renames-a-77cd8-el-in-the-client-s-settings/02-new-name-typed.png)

**voice-models** (`/clients/c0c401ea-6caa-430e-8318-5e447815dc39/settings`)

![voice-models](runs/clients-An-owner-renames-a-77cd8-el-in-the-client-s-settings/03-voice-models.png)

**renamed-and-v3** (`/clients/c0c401ea-6caa-430e-8318-5e447815dc39/settings`)

![renamed-and-v3](runs/clients-An-owner-renames-a-77cd8-el-in-the-client-s-settings/04-renamed-and-v3.png)

**renamed-in-clients** (`/clients`)

![renamed-in-clients](runs/clients-An-owner-renames-a-77cd8-el-in-the-client-s-settings/05-renamed-in-clients.png)

### An owner deletes a client after being asked first

**danger-zone** (`/clients/3d7cc392-0332-4163-9256-f90d54936627/settings`)

![danger-zone](runs/clients-An-owner-deletes-a-client-after-being-asked-first/01-danger-zone.png)

**asked-first** (`/clients/3d7cc392-0332-4163-9256-f90d54936627/settings`)

![asked-first](runs/clients-An-owner-deletes-a-client-after-being-asked-first/02-asked-first.png)

**client-gone** (`/clients`)

![client-gone](runs/clients-An-owner-deletes-a-client-after-being-asked-first/03-client-gone.png)

### An owner can add a phone without changing a valid saved business email

**phone-filled** (`/clients/f43dbf47-202b-4ee4-9d63-88042e0839a2/profile`)

![phone-filled](runs/clients-An-owner-can-add-a-935d0--valid-saved-business-email/01-phone-filled.png)

**business-saved** (`/clients/f43dbf47-202b-4ee4-9d63-88042e0839a2/profile`)

![business-saved](runs/clients-An-owner-can-add-a-935d0--valid-saved-business-email/02-business-saved.png)

### A mark with no note or no source says so, and a blank fact can't be marked not sure

**note-without-source** (`/clients/706383dc-7514-4cbe-85c7-8e46787384a4/profile`)

![note-without-source](runs/clients-A-mark-with-no-not-93a2a-ct-can-t-be-marked-not-sure/01-note-without-source.png)

**source-without-note** (`/clients/706383dc-7514-4cbe-85c7-8e46787384a4/profile`)

![source-without-note](runs/clients-A-mark-with-no-not-93a2a-ct-can-t-be-marked-not-sure/02-source-without-note.png)

**blank-fact-not-markable** (`/clients/706383dc-7514-4cbe-85c7-8e46787384a4/profile`)

![blank-fact-not-markable](runs/clients-A-mark-with-no-not-93a2a-ct-can-t-be-marked-not-sure/03-blank-fact-not-markable.png)

**mark-on-blank-fact** (`/clients/706383dc-7514-4cbe-85c7-8e46787384a4/profile`)

![mark-on-blank-fact](runs/clients-A-mark-with-no-not-93a2a-ct-can-t-be-marked-not-sure/04-mark-on-blank-fact.png)

## tests/e2e/frame.spec.ts

### A teammate hides the sidebar and switches between the agency and a client

**sidebar-shown** (`/dashboard`)

![sidebar-shown](runs/frame-A-teammate-hides-the-702f5-een-the-agency-and-a-client/01-sidebar-shown.png)

**sidebar-hidden** (`/dashboard`)

![sidebar-hidden](runs/frame-A-teammate-hides-the-702f5-een-the-agency-and-a-client/02-sidebar-hidden.png)

**switcher-search** (`/dashboard`)

![switcher-search](runs/frame-A-teammate-hides-the-702f5-een-the-agency-and-a-client/03-switcher-search.png)

**client-sidebar-still-hidden** (`/clients/a555955f-a1d4-48e3-ab11-e20dde21ebb9/profile`)

![client-sidebar-still-hidden](runs/frame-A-teammate-hides-the-702f5-een-the-agency-and-a-client/04-client-sidebar-still-hidden.png)

**agency-sidebar-still-hidden** (`/dashboard`)

![agency-sidebar-still-hidden](runs/frame-A-teammate-hides-the-702f5-een-the-agency-and-a-client/05-agency-sidebar-still-hidden.png)

**sidebar-back** (`/dashboard`)

![sidebar-back](runs/frame-A-teammate-hides-the-702f5-een-the-agency-and-a-client/06-sidebar-back.png)

### A teammate adds a client from the switcher

**switcher-new-client-named** (`/dashboard`)

![switcher-new-client-named](runs/frame-A-teammate-adds-a-client-from-the-switcher/01-switcher-new-client-named.png)

**switcher-new-client-profile** (`/clients/ba787e98-9544-428d-9e69-a092e7a44b20/profile`)

![switcher-new-client-profile](runs/frame-A-teammate-adds-a-client-from-the-switcher/02-switcher-new-client-profile.png)

## tests/e2e/mobile-sidebar.review.spec.ts

### The mobile sidebar closes when someone picks the page they are already on

**mobile-settings** (`/settings/account`)

![mobile-settings](runs/mobile-sidebar.review-The--8b5ce-he-page-they-are-already-on/01-mobile-settings.png)

**mobile-current-page** (`/settings/account`)

![mobile-current-page](runs/mobile-sidebar.review-The--8b5ce-he-page-they-are-already-on/02-mobile-current-page.png)

## tests/e2e/mobile-touch-target.review.spec.ts

### The open mobile sidebar has accessible touch targets

**mobile-dashboard-menu** (`/dashboard`)

![mobile-dashboard-menu](runs/mobile-touch-target.review-8b51b-as-accessible-touch-targets/01-mobile-dashboard-menu.png)

## tests/e2e/profile.spec.ts

### An owner adds a light and a dark logo and colours with their roles to a client's brand

**brand-empty** (`/clients/f777f25f-e5b1-4d5a-af85-865da50a30dd/profile`)

![brand-empty](runs/profile-An-owner-adds-a-li-fa109-r-roles-to-a-client-s-brand/01-brand-empty.png)

**brand-filled** (`/clients/f777f25f-e5b1-4d5a-af85-865da50a30dd/profile`)

![brand-filled](runs/profile-An-owner-adds-a-li-fa109-r-roles-to-a-client-s-brand/02-brand-filled.png)

**brand-saved** (`/clients/f777f25f-e5b1-4d5a-af85-865da50a30dd/profile`)

![brand-saved](runs/profile-An-owner-adds-a-li-fa109-r-roles-to-a-client-s-brand/03-brand-saved.png)

### An owner who picks a file that isn't an image for a logo is told it isn't one

**not-an-image** (`/clients/70dbc497-94c9-42a4-8cc3-ad8fab3cc859/profile`)

![not-an-image](runs/profile-An-owner-who-picks-57fa8-a-logo-is-told-it-isn-t-one/01-not-an-image.png)

### An owner adds a person with photos and picks their voice from the library after a preview

**no-people-yet** (`/clients/98eea73b-5921-4c53-bb64-9d1567f76c46/profile`)

![no-people-yet](runs/profile-An-owner-adds-a-pe-5443f-the-library-after-a-preview/01-no-people-yet.png)

**person-with-photos** (`/clients/98eea73b-5921-4c53-bb64-9d1567f76c46/profile`)

![person-with-photos](runs/profile-An-owner-adds-a-pe-5443f-the-library-after-a-preview/02-person-with-photos.png)

**library-voice-previewed** (`/clients/98eea73b-5921-4c53-bb64-9d1567f76c46/profile`)

![library-voice-previewed](runs/profile-An-owner-adds-a-pe-5443f-the-library-after-a-preview/03-library-voice-previewed.png)

**voice-chosen** (`/clients/98eea73b-5921-4c53-bb64-9d1567f76c46/profile`)

![voice-chosen](runs/profile-An-owner-adds-a-pe-5443f-the-library-after-a-preview/04-voice-chosen.png)

**person-added** (`/clients/98eea73b-5921-4c53-bb64-9d1567f76c46/profile`)

![person-added](runs/profile-An-owner-adds-a-pe-5443f-the-library-after-a-preview/05-person-added.png)

### An owner changes a person's voice from their card without opening the editor

**rivet-card** (`/clients/ed9ea01d-e345-4732-914a-b6724cf91cca/profile`)

![rivet-card](runs/profile-An-owner-changes-a-10ad8--without-opening-the-editor/01-rivet-card.png)

**designed-voices** (`/clients/ed9ea01d-e345-4732-914a-b6724cf91cca/profile`)

![designed-voices](runs/profile-An-owner-changes-a-10ad8--without-opening-the-editor/02-designed-voices.png)

**voice-changed** (`/clients/ed9ea01d-e345-4732-914a-b6724cf91cca/profile`)

![voice-changed](runs/profile-An-owner-changes-a-10ad8--without-opening-the-editor/03-voice-changed.png)

### An owner clones a person's voice from a recording once their consent is on file

**clone-form** (`/clients/10703243-b03a-4b0d-997c-1e20cb328431/profile`)

![clone-form](runs/profile-An-owner-clones-a--3ad6a-ce-their-consent-is-on-file/01-clone-form.png)

**recording-no-consent** (`/clients/10703243-b03a-4b0d-997c-1e20cb328431/profile`)

![recording-no-consent](runs/profile-An-owner-clones-a--3ad6a-ce-their-consent-is-on-file/02-recording-no-consent.png)

**consent-on-file** (`/clients/10703243-b03a-4b0d-997c-1e20cb328431/profile`)

![consent-on-file](runs/profile-An-owner-clones-a--3ad6a-ce-their-consent-is-on-file/03-consent-on-file.png)

**clone-chosen** (`/clients/10703243-b03a-4b0d-997c-1e20cb328431/profile`)

![clone-chosen](runs/profile-An-owner-clones-a--3ad6a-ce-their-consent-is-on-file/04-clone-chosen.png)

**cloned-voice-saved** (`/clients/10703243-b03a-4b0d-997c-1e20cb328431/profile`)

![cloned-voice-saved](runs/profile-An-owner-clones-a--3ad6a-ce-their-consent-is-on-file/05-cloned-voice-saved.png)

### An owner whose recording ElevenLabs refuses is told why and keeps the voice they had

**recording-refused** (`/clients/77d6306e-20cd-41ca-a41d-c734ca6ab769/profile`)

![recording-refused](runs/profile-An-owner-whose-rec-eefae-nd-keeps-the-voice-they-had/01-recording-refused.png)

**voice-kept** (`/clients/77d6306e-20cd-41ca-a41d-c734ca6ab769/profile`)

![voice-kept](runs/profile-An-owner-whose-rec-eefae-nd-keeps-the-voice-they-had/02-voice-kept.png)

### An owner whose clone ElevenLabs wants to verify is told it isn't usable yet and keeps the voice they had

**clone-form-kept** (`/clients/2197b32c-2208-4e5b-aa2a-25b45ff5dc53/profile`)

![clone-form-kept](runs/profile-An-owner-whose-clo-69714-nd-keeps-the-voice-they-had/01-clone-form-kept.png)

**clone-needs-verification** (`/clients/2197b32c-2208-4e5b-aa2a-25b45ff5dc53/profile`)

![clone-needs-verification](runs/profile-An-owner-whose-clo-69714-nd-keeps-the-voice-they-had/02-clone-needs-verification.png)

**clone-awaiting-verification** (`/clients/2197b32c-2208-4e5b-aa2a-25b45ff5dc53/profile`)

![clone-awaiting-verification](runs/profile-An-owner-whose-clo-69714-nd-keeps-the-voice-they-had/03-clone-awaiting-verification.png)

**voice-kept-while-verifying** (`/clients/2197b32c-2208-4e5b-aa2a-25b45ff5dc53/profile`)

![voice-kept-while-verifying](runs/profile-An-owner-whose-clo-69714-nd-keeps-the-voice-they-had/04-voice-kept-while-verifying.png)

### An owner whose person's voice is gone from ElevenLabs is told so when they preview it

**voice-gone-from-elevenlabs** (`/clients/4ca65fae-f1e3-4bd4-84c5-29f8b98a9da9/profile`)

![voice-gone-from-elevenlabs](runs/profile-An-owner-whose-per-016ab-old-so-when-they-preview-it/01-voice-gone-from-elevenlabs.png)

### An owner removes a person from a client after being asked first

**editing-rivet** (`/clients/3ac3260a-c537-4f72-8a87-56c0b75a3a5c/profile`)

![editing-rivet](runs/profile-An-owner-removes-a-bfe37-ent-after-being-asked-first/01-editing-rivet.png)

**asked-first** (`/clients/3ac3260a-c537-4f72-8a87-56c0b75a3a5c/profile`)

![asked-first](runs/profile-An-owner-removes-a-bfe37-ent-after-being-asked-first/02-asked-first.png)

**rivet-removed** (`/clients/3ac3260a-c537-4f72-8a87-56c0b75a3a5c/profile`)

![rivet-removed](runs/profile-An-owner-removes-a-bfe37-ent-after-being-asked-first/03-rivet-removed.png)

### An owner hears how a name is said and types how it sounds when it is said wrong

**before-hearing** (`/clients/6617e286-a348-4ea6-8afb-e3cecf97b4f3/profile`)

![before-hearing](runs/profile-An-owner-hears-how-4936e-ounds-when-it-is-said-wrong/01-before-hearing.png)

**heard-said-wrong** (`/clients/6617e286-a348-4ea6-8afb-e3cecf97b4f3/profile`)

![heard-said-wrong](runs/profile-An-owner-hears-how-4936e-ounds-when-it-is-said-wrong/02-heard-said-wrong.png)

**take-played-again** (`/clients/6617e286-a348-4ea6-8afb-e3cecf97b4f3/profile`)

![take-played-again](runs/profile-An-owner-hears-how-4936e-ounds-when-it-is-said-wrong/03-take-played-again.png)

**typed-how-it-sounds** (`/clients/6617e286-a348-4ea6-8afb-e3cecf97b4f3/profile`)

![typed-how-it-sounds](runs/profile-An-owner-hears-how-4936e-ounds-when-it-is-said-wrong/04-typed-how-it-sounds.png)

**said-as-saved** (`/clients/6617e286-a348-4ea6-8afb-e3cecf97b4f3/profile`)

![said-as-saved](runs/profile-An-owner-hears-how-4936e-ounds-when-it-is-said-wrong/05-said-as-saved.png)

### An owner sets a name back to being read as written

**said-as-respelling** (`/clients/2d1b9227-024f-4457-aa77-4848ba40bad5/profile`)

![said-as-respelling](runs/profile-An-owner-sets-a-name-back-to-being-read-as-written/01-said-as-respelling.png)

**read-as-written-chosen** (`/clients/2d1b9227-024f-4457-aa77-4848ba40bad5/profile`)

![read-as-written-chosen](runs/profile-An-owner-sets-a-name-back-to-being-read-as-written/02-read-as-written-chosen.png)

**read-as-written-saved** (`/clients/2d1b9227-024f-4457-aa77-4848ba40bad5/profile`)

![read-as-written-saved](runs/profile-An-owner-sets-a-name-back-to-being-read-as-written/03-read-as-written-saved.png)

### An owner adds a reference object with photos and no voice

**reference-objects** (`/clients/5441c1a7-bb96-47b9-87b6-2dcb9fb18198/profile`)

![reference-objects](runs/profile-An-owner-adds-a-re-36820-ct-with-photos-and-no-voice/01-reference-objects.png)

**object-filled** (`/clients/5441c1a7-bb96-47b9-87b6-2dcb9fb18198/profile`)

![object-filled](runs/profile-An-owner-adds-a-re-36820-ct-with-photos-and-no-voice/02-object-filled.png)

**object-added** (`/clients/5441c1a7-bb96-47b9-87b6-2dcb9fb18198/profile`)

![object-added](runs/profile-An-owner-adds-a-re-36820-ct-with-photos-and-no-voice/03-object-added.png)

### A reference object with no photos says 0 photos, and No photos yet where its photos go

**object-without-photos** (`/clients/bc13ab6b-4228-4f7d-a808-8a0ddb0b6799/profile`)

![object-without-photos](runs/profile-A-reference-object-5e55c-tos-yet-where-its-photos-go/01-object-without-photos.png)

### An owner renames a reference object and removes one of its photos

**objects** (`/clients/4128fc61-0d08-4694-b21b-dda7bc9ba3cb/profile`)

![objects](runs/profile-An-owner-renames-a-c922b-d-removes-one-of-its-photos/01-objects.png)

**renamed-photo-removed** (`/clients/4128fc61-0d08-4694-b21b-dda7bc9ba3cb/profile`)

![renamed-photo-removed](runs/profile-An-owner-renames-a-c922b-d-removes-one-of-its-photos/02-renamed-photo-removed.png)

**object-saved** (`/clients/4128fc61-0d08-4694-b21b-dda7bc9ba3cb/profile`)

![object-saved](runs/profile-An-owner-renames-a-c922b-d-removes-one-of-its-photos/03-object-saved.png)

### An owner deletes a reference object after being asked first

**editing-truck** (`/clients/03afc007-300e-4f2b-b720-49af987b0aa4/profile`)

![editing-truck](runs/profile-An-owner-deletes-a-c2be2-ect-after-being-asked-first/01-editing-truck.png)

**asked-first** (`/clients/03afc007-300e-4f2b-b720-49af987b0aa4/profile`)

![asked-first](runs/profile-An-owner-deletes-a-c2be2-ect-after-being-asked-first/02-asked-first.png)

**truck-deleted** (`/clients/03afc007-300e-4f2b-b720-49af987b0aa4/profile`)

![truck-deleted](runs/profile-An-owner-deletes-a-c2be2-ect-after-being-asked-first/03-truck-deleted.png)

## tests/e2e/review-removed-person-editor.spec.ts

### An owner whose person was removed by a teammate while editing them can still change the Profile after reloading

**saved-after-removal** (`/clients/c9a13693-201e-45b6-8da4-7df8a346026c/profile`)

![saved-after-removal](runs/review-removed-person-edit-e0548-the-Profile-after-reloading/01-saved-after-removal.png)

**after-reload** (`/clients/c9a13693-201e-45b6-8da4-7df8a346026c/profile`)

![after-reload](runs/review-removed-person-edit-e0548-the-Profile-after-reloading/02-after-reload.png)

## tests/e2e/sign-in.spec.ts

### A teammate signs in with their email and password, and a wrong one signs nobody in

**sign-in** (`/sign-in`)

![sign-in](runs/sign-in-A-teammate-signs-i-77c4f-a-wrong-one-signs-nobody-in/01-sign-in.png)

**wrong-password** (`/sign-in`)

![wrong-password](runs/sign-in-A-teammate-signs-i-77c4f-a-wrong-one-signs-nobody-in/02-wrong-password.png)

**signed-in** (`/settings/account`)

![signed-in](runs/sign-in-A-teammate-signs-i-77c4f-a-wrong-one-signs-nobody-in/03-signed-in.png)

## tests/e2e/team-role-review.spec.ts

### An admin sees the saved role when a role change is refused

**admin-reads-member-role** (`/settings/team`)

![admin-reads-member-role](runs/team-role-review-An-admin--2fb2d-en-a-role-change-is-refused/01-admin-reads-member-role.png)

**owner-saves-owner-role** (`/settings/team`)

![owner-saves-owner-role](runs/team-role-review-An-admin--2fb2d-en-a-role-change-is-refused/02-owner-saves-owner-role.png)

**admin-sees-saved-role** (`/settings/team`)

![admin-sees-saved-role](runs/team-role-review-An-admin--2fb2d-en-a-role-change-is-refused/03-admin-sees-saved-role.png)

### An owner whose role change comes after someone else's is told the role as saved is shown

**teammate-changed-first** (`/settings/team`)

![teammate-changed-first](runs/team-role-review-An-owner--5f3f8--the-role-as-saved-is-shown/01-teammate-changed-first.png)

## tests/e2e/team.spec.ts

### An account that is not on the team sees only that it is not on the team and Sign out

**dashboard-as-owner** (`/dashboard`)

![dashboard-as-owner](runs/team-An-account-that-is-no-d858a-ot-on-the-team-and-Sign-out/01-dashboard-as-owner.png)

**not-on-the-team** (`/dashboard`)

![not-on-the-team](runs/team-An-account-that-is-no-d858a-ot-on-the-team-and-Sign-out/02-not-on-the-team.png)

**not-on-the-team-from-settings** (`/settings/account`)

![not-on-the-team-from-settings](runs/team-An-account-that-is-no-d858a-ot-on-the-team-and-Sign-out/03-not-on-the-team-from-settings.png)

**signed-out** (`/sign-in`)

![signed-out](runs/team-An-account-that-is-no-d858a-ot-on-the-team-and-Sign-out/04-signed-out.png)

### An owner makes an invite link for a new member and then revokes it

**team** (`/settings/team`)

![team](runs/team-An-owner-makes-an-inv-9e343--member-and-then-revokes-it/01-team.png)

**invite-roles** (`/settings/team`)

![invite-roles](runs/team-An-owner-makes-an-inv-9e343--member-and-then-revokes-it/02-invite-roles.png)

**invite-made** (`/settings/team`)

![invite-made](runs/team-An-owner-makes-an-inv-9e343--member-and-then-revokes-it/03-invite-made.png)

**join** (`/join/GOEKrzimfV0DcdQbS3ETmWWx`)

![join](runs/team-An-owner-makes-an-inv-9e343--member-and-then-revokes-it/04-join.png)

**joined** (`/dashboard`)

![joined](runs/team-An-owner-makes-an-inv-9e343--member-and-then-revokes-it/05-joined.png)

**new-member-on-team** (`/settings/team`)

![new-member-on-team](runs/team-An-owner-makes-an-inv-9e343--member-and-then-revokes-it/06-new-member-on-team.png)

**invite-revoked** (`/settings/team`)

![invite-revoked](runs/team-An-owner-makes-an-inv-9e343--member-and-then-revokes-it/07-invite-revoked.png)

**link-revoked** (`/join/GOEKrzimfV0DcdQbS3ETmWWx`)

![link-revoked](runs/team-An-owner-makes-an-inv-9e343--member-and-then-revokes-it/08-link-revoked.png)

### An owner changes a teammate's role and removes a teammate

**teammates** (`/settings/team`)

![teammates](runs/team-An-owner-changes-a-te-6dcc6-role-and-removes-a-teammate/01-teammates.png)

**role-choices** (`/settings/team`)

![role-choices](runs/team-An-owner-changes-a-te-6dcc6-role-and-removes-a-teammate/02-role-choices.png)

**priya-member** (`/settings/team`)

![priya-member](runs/team-An-owner-changes-a-te-6dcc6-role-and-removes-a-teammate/03-priya-member.png)

**jordan-removed** (`/settings/team`)

![jordan-removed](runs/team-An-owner-changes-a-te-6dcc6-role-and-removes-a-teammate/04-jordan-removed.png)

**removed-not-on-the-team** (`/dashboard`)

![removed-not-on-the-team](runs/team-An-owner-changes-a-te-6dcc6-role-and-removes-a-teammate/05-removed-not-on-the-team.png)

### An admin invites and manages teammates but cannot make or change an owner

**owners-locked** (`/settings/team`)

![owners-locked](runs/team-An-admin-invites-and--2f6ba-not-make-or-change-an-owner/01-owners-locked.png)

**invite-roles-without-owner** (`/settings/team`)

![invite-roles-without-owner](runs/team-An-admin-invites-and--2f6ba-not-make-or-change-an-owner/02-invite-roles-without-owner.png)

**admin-invite-made** (`/settings/team`)

![admin-invite-made](runs/team-An-admin-invites-and--2f6ba-not-make-or-change-an-owner/03-admin-invite-made.png)

**teammate-roles-without-owner** (`/settings/team`)

![teammate-roles-without-owner](runs/team-An-admin-invites-and--2f6ba-not-make-or-change-an-owner/04-teammate-roles-without-owner.png)

**jordan-admin** (`/settings/team`)

![jordan-admin](runs/team-An-admin-invites-and--2f6ba-not-make-or-change-an-owner/05-jordan-admin.png)

**sam-removed** (`/settings/team`)

![sam-removed](runs/team-An-admin-invites-and--2f6ba-not-make-or-change-an-owner/06-sam-removed.png)

### A member can't open Team, from Settings or by its address

**settings-without-team** (`/settings/account`)

![settings-without-team](runs/team-A-member-can-t-open-T-68314--Settings-or-by-its-address/01-settings-without-team.png)

**team-by-address** (`/settings/account`)

![team-by-address](runs/team-A-member-can-t-open-T-68314--Settings-or-by-its-address/02-team-by-address.png)

### An account that isn't on the team joins by opening an invite link while signed in

**join-signed-in** (`/join/73-r07bbJWcIdO2kRv1YtZm4`)

![join-signed-in](runs/team-An-account-that-isn-t-cb460-invite-link-while-signed-in/01-join-signed-in.png)

**joined-as-admin** (`/dashboard`)

![joined-as-admin](runs/team-An-account-that-isn-t-cb460-invite-link-while-signed-in/02-joined-as-admin.png)

### A member sees the clients but cannot manage the team or delete a client

**clients** (`/clients`)

![clients](runs/team-A-member-sees-the-cli-aef68-the-team-or-delete-a-client/01-clients.png)

**settings-without-team** (`/settings/account`)

![settings-without-team](runs/team-A-member-sees-the-cli-aef68-the-team-or-delete-a-client/02-settings-without-team.png)

**cannot-delete-client** (`/clients/2200d897-4f5a-45f1-bdcf-7d291e8d23ef/settings`)

![cannot-delete-client](runs/team-A-member-sees-the-cli-aef68-the-team-or-delete-a-client/03-cannot-delete-client.png)

