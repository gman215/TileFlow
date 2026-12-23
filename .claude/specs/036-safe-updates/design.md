# 036 — Safe updates: design

## Worker — `offline/sw.template.js`

`skipWaiting` and `claim` stay: an offline start then always gets the newest version. What goes is the deleting. `activate`
keeps the current shell and the three newest others (`caches.keys()` is in order of creation; about 2 MB each). `/assets/*` is looked up in the current
shell, then in the others: names are hashed, so a hit is always the right file. Everything else comes from the current shell only.
A failed install deletes the cache it made, or empty ones would push real ones out.

The deleting was done by the *new* worker, so the first release with this also rescues tabs open on the one before it.

`vercel.json` stays: a missing asset is a real 404 (the only rewrite is `/p/:token`), and an `immutable` header by path could be stored with a 404.

## Which version is a tab?

A navigation is network-first, so the first page after a deploy is new while the old worker still controls it: `controllerchange` alone would announce a
version the tab already has. The build plugin stamps the version into `index.html`; the worker answers `version`. Compared when the controller changes
(`offline/updates.ts`). A worker from before 036 does not answer: no notice.

## Start — `index.html`

`#boot`, a sibling of `#root` with inline style and script, before any stylesheet (a pending one blocks inline scripts after it). Vite puts the app's
stylesheet in `<head>`, where it blocks painting: the plugin moves it after `#boot`. Fonts load as `media="print"` and switch on arrival. `main.tsx` hides
`#boot` from an effect *inside* the Suspense boundary, so it also covers the app chunk. The same element is the message when the start fails, and when the outermost boundary catches.

## Boundaries

- `main.tsx`: the outermost; knows nothing of the planner, so `/p/` does not load it.
- `Shell/AppBoundary`: writes the work first (the autosave's unmount drops its timer), then says whether that worked.
- `Shell/PartBoundary`: one part. "Try again" mounts it anew; `lazyPart()` asks for the file again, since `React.lazy` remembers a failure.
  Overlays (proposal, sheet, Job mode) get a covering box with Close.
- Workers are outside React: a script that does not load sets `updates.broken`, shown by the notice.

## Reload — `readyToReload()` in `projects.ts`

Blur (fields commit on blur), `startProjects()`, then 030's `mayLeave()`. In a boundary the leaving question may not be mounted, so the message itself says the work was not kept.

## Unread proposal — `store/proposalStore.ts`

`unread` holds the raw value; `savedProposal()` returns it untouched while it is set, else the draft. `load` and `reset` always set it. It is
sent to the server as it is: a server that cannot read it refuses, and the user is told, which is better than a quiet null.

`draftOf()` puts right what the fields accept and the schema refuses (a cleared extra's name, a quantity over the cap, a price list row out of range).
Any of these made the whole proposal unreadable to the version that wrote it.
