# 030 — Projects on this device: requirements

*2026-12-22. Several jobs, kept in the browser, with or without a server.*

**Why.** The live site has no Express backend: `/api/projects` answers 404, so Save and Load fail for a
visitor. 018 keeps one copy on the device; a second job replaces it. And an example opened over a saved
project kept that project's id, so the next Save wrote the example over it.

## R1 — A list of projects on this device

- **AC-1.1** WHEN a project is changed or saved THE SYSTEM SHALL keep it in a list on this device
  (IndexedDB), with its name and the date it last changed. An example only looked at is not listed.
- **AC-1.2** The list opens, renames, copies ("Save a copy") and deletes projects. Delete asks first.
- **AC-1.3** All of it works offline and with no server.
- **AC-1.4** Two projects never mix: name, id, layout, order settings, proposal and job ticks are each project's own.

## R2 — The server, when there is one

- **AC-2.1** Save creates or updates the project on the server as before. The list shows server projects,
  and the user picks one. Each row says in plain words where the project is kept.
- **AC-2.2** WHEN there is no backend (404 or 405 not from our API, or a page instead of data) THE SYSTEM
  SHALL keep the project on the device and say so, not as an error.
- **AC-2.3** WHEN the server refuses or fails (400, 500, …) THE SYSTEM SHALL show it as an error that
  stays until dismissed, wherever Save was pressed. The project stays kept on the device.
- **AC-2.4** A failing or slow server never holds up the device's list.
- **AC-2.5** WHEN the device copy has changes the server lacks THE SYSTEM SHALL open the device copy; opening
  the server's version instead keeps the device's as its own project.

## R3 — Nothing is lost

- **AC-3.1** Opening, importing or starting something new first keeps the open project. IF it cannot be kept
  THE SYSTEM SHALL ask before going on.
- **AC-3.2** An example or a new floor plan is a new project: it never overwrites the one that was open.
- **AC-3.3** 018 still holds: the open project comes back on the next visit; a Save made offline is sent when
  the network is back, for every waiting project, not only the open one.
- **AC-3.4** The one copy an 018 user has is opened and listed after the upgrade.
- **AC-3.5** WHEN storage is full or blocked THE SYSTEM SHALL say the work is not being kept, and offer a file.
- **AC-3.6** WHEN another tab changed the same project THE SYSTEM SHALL keep both versions.

## R4 — A project as a file

- **AC-4.1** Any project on the device can be exported to a file and imported on another device.
- **AC-4.2** An imported file is untrusted: over 10 MB, not JSON, not ours, from a newer version, or failing
  validation is refused in plain words, and the open project is unchanged.
- **AC-4.3** An import is always a new project on this device.

## R5 — In the app

- **AC-5.1** Usable at 360, 820 and 1280 px; touch targets ≥ 48 px; no sideways scroll; keyboard and
  screen-reader usable. No AI key needed.

## Out of scope

Accounts; syncing between devices; merging two versions; deleting or renaming on the server from the list.
