# Campaign Forge

The Anchor Campaign Generator's successor: an agency tool that turns customer Avatars and
Products into a library of AI-generated marketing assets. Built first for one agency's own
internal use, with a possible SaaS future.

This is a glossary and nothing else. The model lives in `DOMAIN.md`; decisions live in
`docs/adr/`.

## Language

### The product

**Campaign Forge**:
The product. One name, used in the repo, the UI, and anything a user reads.
_Avoid_: Anchor Campaign Generator, Campaign Ignition, ACG

**Anchor**:
The separate company (`anchor-software.com`) whose Lovable project this one was replicated
from. A provenance fact, never a label for anything in this product.
_Avoid_: using "Anchor" as a prefix, brand, or app name

### Generation

**Avatar**:
An ideal customer profile — who a Campaign is aimed at. The audience half of a generation run.
_Avoid_: Persona, ICP, target, segment, audience

**Product**:
The thing being marketed. The offer half of a generation run.
_Avoid_: Offer, service, SKU, item

**Brand Kit**:
The constraints that make output look like it came from one brand — logo, colours, fonts,
voice and tone, banned words, tagline.
_Avoid_: Style guide, brand guide, theme, branding

**Campaign**:
One generation run, pairing an Avatar with a Product and producing many Campaign Assets.
_Avoid_: Project, batch, run, job

**Automation Job**:
One unit of queued work behind a generation run. Durable: it survives restarts, retries on
failure, and resumes where it stopped.
_Avoid_: Task, queue item, worker, background job

### Assets

Three kinds, distinguished by what made them and what they belong to. "Asset" unqualified is
ambiguous — always say which.

**Campaign Asset**:
A generated artefact belonging to a Campaign — ad copy, an email, a social post, an image.
_Avoid_: Output, artifact, deliverable, creative, content

**Custom Asset**:
An asset made by talking to Campaign Chat inside a Campaign, rather than by that Campaign's
own generation run. Still belongs to the Campaign.
_Avoid_: Manual asset, extra asset, one-off

**Standalone Asset**:
An asset made in AI Chat, belonging to no Campaign. Lives in the maker's own library.
_Avoid_: Orphan asset, loose asset, library asset

### Conversations

Both are conversations with an AI, so "chat" unqualified says nothing. The distinction is
where it happens and what it produces.

**Campaign Chat**:
The conversation held inside a Campaign. Produces Custom Assets.
_Avoid_: Chat, custom chat

**AI Chat**:
The conversation held outside any Campaign. Produces Standalone Assets.
_Avoid_: Chat, standalone chat

### People

**Customer**:
The person an Avatar describes — whoever the marketing is ultimately aimed at. Never a word
for someone who uses Campaign Forge.
_Avoid_: Client, lead, prospect, account, end user

**Team**:
A set of people who collaborate in Campaign Forge and pool their work: every member sees the
union of what the others made. It groups colleagues, not customers, and it is not a boundary
between separate books of business — see Open question 1 in `DOMAIN.md`.
_Avoid_: Organisation, workspace, account, client, company

**People Profile**:
A person record imported from People Cloner, held by a Team rather than an individual.
_Avoid_: Contact, lead, person record

### Publishing

**Social Post**:
A Campaign Asset prepared for publication to a social account, with its own schedule and
publish outcome. The asset is the content; the Social Post is the act of putting it out.
_Avoid_: Post, publication, scheduled asset
