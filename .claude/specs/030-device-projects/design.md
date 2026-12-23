# 030 — Projects on this device: design

## Autosave into the list, not "unsaved changes"

018 already saves every change on the device. 030 makes that save go to the project's own entry too, so
leaving a project only has to finish the write. A separate "unsaved" state would contradict the badge
("Saved on this device") and need a question at every switch. The cost: no "close without saving"; Save a
copy before an experiment does that. The only question left is asked when the write fails (AC-3.1).

## Storage

Database `tileflow`, **version 1**, the same object store, new keys. A version bump would make a cached 018
bundle (an installed PWA, another tab) fail with `VersionError`, and a rollback would lose access.

| Key | Value |
|---|---|
| `current` | 018's record, plus `localId`, `rev`, `untouched`: what to open next time |
| `project:<localId>` | the same record, one per project |
| `meta:<localId>` | name, date, server id, status, `rev`: the list reads these, not the photos |

- The three are written in one transaction.
- The identity (`localId`, sync fields) comes from this tab's memory, never from the stored `current`, which
  another tab may have written. `localId` lives in `useLocalStore`; `tileFlowStore` is untouched.
- `rev` changes with every payload write. A write whose stored `rev` is not the one this tab last saw is
  refused and kept as a new project "… 2" (AC-3.6).
- `untouched`: an example or the starting room, unchanged apart from its name, units and "count the floor".
  Kept in `current` as in 018, not listed. One that was given a name (`given` is the one it came with) is listed
  when it is left; a name typed over the starting room goes along to whatever is started next.
- An 018 record has neither mark: it is adopted as the entry `first`. The fixed id means two tabs starting
  together adopt it once. A record this version cannot open is listed or set aside, never written over.
- `idbKV` retries a failed open. With no IndexedDB in a browser every write fails visibly; 018's in-memory
  fallback said "Saved on this device" of something that was not.

## Server answers — `api/client.ts`

| Answer | Meaning |
|---|---|
| 404/405 without our `{ error: "text" }`, or 2xx that is not JSON | `NoBackendError`: keep on the device |
| JSON 404 `{ error: "text" }` | deleted on the server: an error; the project loses its server id, so Save puts it back |
| any other 4xx/5xx, or JSON of the wrong shape | `ApiError`: shown |
| fetch failed or timed out | 018's network failure: keep, and wait to send |

A 5xx is an error whatever its body is (in dev, Vite's proxy answers 500 when Express is not running).
"No backend" is not remembered between visits.

## Sync

A request carries the `localId` it was made for. The answer patches only that entry's sync fields, so a
switch or an edit made meanwhile is safe. Waiting entries are all sent from their stored payloads,
also at the start of a visit. Last
write wins on the server, as 018 D13.

A server project opened here gets an entry too, so it opens offline. The list joins the two by server id.

## Starting something new

`StartChoices` calls `startNew(name, action)`: keep the open project, run the store action, then a new
identity with the example's name. Undo after an example brings the old drawing back under the *new*
project: `loadTemplate` clears the proposal and overages, which undo does not restore, so giving the old id
back would let Save wipe them from the saved project.

## Import

- Envelope `{ app: 'tileflow', format: 1, exportedAt, project }`; no ids. 10 MB is the server's body limit.
- Validated by the **server's own** `CreateProjectSchema`, imported lazily from `server/src/validation.ts`.
  A copy would silently strip the next field added to a project. It only depends on zod.
- Then what the schema cannot say: indexes that point at a wall or cut-out that exists, unique ids, and at most
  100 000 tiles in all. Measured at 360 px in headless Chromium: 20 000 freeze the page for 2 s, 60 000 for 15 s,
  100 000 for 40 s; 200 000 crashed it. At 100 000 the project can still be deleted after a reload.
- An export is put through the same check, and says so if it would be refused.
- `applyProject` sets a single room step by step, so every open is wrapped: the three stores are put back if it
  refuses or throws.

## Interface

- One `<dialog>` (`Projects/ProjectsHost`) beside `ProposalHost`, so it survives a shell swap. Native: focus
  trap, Esc and top layer. Keys pressed in it do not reach the canvas shortcuts.
- Everything outside a modal dialog is inert, the app's live region (028 R5) included, so the message inside the
  dialog is its own `role="status"`; outside it, `announce()` is used.
- Messages have one store and one place, mounted in each shell so they are under the settings menu. The header's Save used to drop its message, so an error there
  was invisible.
- "Create" becomes "Save": the difference meant nothing to someone with no server.
- Server projects can be opened, not deleted: deleting one also deletes proposals clients have been sent.
- Job ticks are keyed by server id, then `localId`, then the name, and move when a project gains an id.
