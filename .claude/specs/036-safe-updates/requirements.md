# 036 — Safe updates: requirements

*2026-12-22. A new release never blanks the app or loses work; when something cannot load, the app says so.*

**Why.** The site deploys from `main` while people have it open. Reproduced on two production builds, one origin
(2026-12-22): a tab on build A, build B deployed, its worker installed, then **3D** or **Proposal** pressed in the old
tab. The new worker had deleted A's cache, the host answered 404, `lazy()` rejected, and with no error boundary React
removed the whole app: an empty page. A start was just as blank, for as long as it lasted, when any one of these did not answer: the
Google Fonts stylesheet, the app's stylesheet, the main script, the app chunk.

## R1 — An open tab keeps working after a deploy

- **AC-1.1** WHEN a new version is installed while a tab runs an older one THE SYSTEM SHALL still load that tab's 3D, proposal,
  layout workers and pictures, online and offline.
- **AC-1.2** Files of the current version and of the three before it are kept; older ones are deleted. A failed install leaves nothing behind.
- **AC-1.3** WHEN a lazy part cannot be loaded all the same THE SYSTEM SHALL say so in its place, with a way on; never a blank page.
- **AC-1.4** Offline (018) as before: everything precached on the first visit, a start offline shows the newest installed version, `/api/*` is never cached.

## R2 — Starting

- **AC-2.1** WHILE the app starts THE SYSTEM SHALL show a quiet "Loading…", without waiting for any script, stylesheet or font.
- **AC-2.2** IF a script or the stylesheet fails THE SYSTEM SHALL say at once that the app did not start, with a Reload button. IF nothing has
  failed but it has not started after 10 s it says it is still loading; after 25 s it offers Reload. A late start replaces the message.
- **AC-2.3** THE SYSTEM SHALL never reload by itself.
- **AC-2.4** Google Fonts never delay the app.
- **AC-2.5** `/p/<token>` gets the same, without planner wording.

## R3 — One part failing does not take the rest

- **AC-3.1** The canvas, the panels, 3D, the proposal, the sheet, Job mode and each AI panel fail on their own. The message offers Try again,
  Reload, and a way back (flat view, Close) where there is one.
- **AC-3.2** IF the app itself fails THE SYSTEM SHALL offer Reload, a file of the project, and a new project.
- **AC-3.3** "Your work is saved on this device" is said only after a write that succeeded.
- **AC-3.4** IF a layout worker cannot be loaded THE SYSTEM SHALL say so.

## R4 — "New version ready"

- **AC-4.1** WHEN the installed version is newer than the tab's THE SYSTEM SHALL show a small notice with Reload, dismissible until the next version. Not on
  a first visit, and not in a tab that already runs that version.
- **AC-4.2** An open tab looks for a new version when it is shown again, at most every 30 minutes.
- **AC-4.3** WHEN Reload is pressed THE SYSTEM SHALL finish the field being typed in and the write to this device first. IF that write fails it asks, as leaving a project does (030).
- **AC-4.4** Buttons ≥ 48 px on touch, nothing on the page moves, not printed.

## R5 — A proposal this version cannot read

- **AC-5.1** WHEN a saved proposal does not parse THE SYSTEM SHALL keep it as it is, unchanged, through every save: this device, the server, a copy, a file.
- **AC-5.2** The proposal panel says so in place of an empty proposal, with Reload; nothing can be typed or shared there.
- **AC-5.3** The user can start a new proposal in its place, after being asked.
- **AC-5.4** It never follows into another project.
- **AC-5.5** What the fields of the proposal accept, this version can read back.

## Out of scope

Tabs already open on earlier releases still save an empty proposal over one they cannot read: their code cannot be changed. The same care
for looks, border/rug and order settings, which are also dropped when unreadable. Keeping undo history over a reload.
