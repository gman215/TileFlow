# 038 — Wall accent band: design

No sources were looked up: the trade choices below are ours, for the owner to check.

## Decisions

1. **The field above starts on a full course.** A setter works up to the band, sets it, and stands the next course on it:
   the band is the ledger. Letting the courses run on behind it would cut a second row, along the band's top edge. The
   side joints stay in line, and the row after the one the band cuts comes next, so a ½ offset or a checkerboard carries
   on. Herringbone, 45°, hexagon, chevron, windmill and Versailles have no course to start: they run on behind the band.
2. **The band does not move the field.** Its position is found as if there were no band. *Why:* if least-waste re-fitted
   the rows round the band, lining the band up with a joint would move the joint.
3. **Lined up** is a course's bottom edge, 014's ledger rule: the course under it is then full, and so is its joint.
   Only heights with a whole course below them are offered (a cut bottom row right under the band is not).
4. **The joint beside the band is the field's**, on both sides, whatever the band's own is. It counts as field area, as 017's does.
5. **Along the wall** the band is set out from the field's own centre line, with a tile or a joint on it, whichever leaves
   the wider cuts, as a niche's own tile is (032). In the field's own way it left ⅛ in slivers in the corners of the
   shower preset. A band tile as long as the field's takes the field's joints; "full tiles from this edge" holds for the
   band too. It restarts where the field restarts.
6. **Never cut along its length.** A wall lower than the band's top has none: a half wall ends below it. Said so.
7. **At a niche the band stops.** The niche is cut and its inside laid as before; in the run's tile its back follows the
   courses above or below the band, whichever its middle is on. In place of a number that could be wrong, a note.
8. **Ledger above the band's bottom:** only the courses under the band follow a ledger, so a note says it.
9. **Patterns:** grid, ½ offset, checkerboard. One row looks the same in all but the last.
10. **Its own order line and overage** (its pattern's default), even in a size the walls or a niche also have: the
    takeoff and supplier order add products up by size already.
11. **The wall check stays the field's**, as with 017's border. The band's own end cuts are in the cut list only.
    "Full row at the top" and "even rows" are not offered with a band: the ledger no longer sets the top row.

Defaults: 3 × 12 in (75 × 300 mm) laid flat, one row, the field's joint, grid, slate grey (`#5B6B73`) when that size has
no colour yet — an off-white band on an off-white wall cannot be seen.

## Data

`WallRun.band?: { on, bottom, rows, tile }`. `RunLayout.band?` is absent without one, and then no other key differs.
`panels[i].result` is the field above and below in one, so 014's readers work; `panels[i].above` is the set-out of the
part above, for whatever asks where its joints are. Band tile ids are unique in the run. `RunHole.band` marks a hole
drilled in a band tile, since the ids of the two overlap.

## Engine — `walls/band.ts`

`planBand` (what fits where) → `fieldParts` (each panel's region less the band, as clip regions: a door can split it) →
the parts laid at fixed offsets → joined by a sum that keeps colours and part counts. The band's region is the panel's ∩
its strip. Valves are tested against the part they are wholly in: a tile's uncut outline runs on behind the band.

## Client

- `runLines`: the band after the wall's line and the niches' (their ids do not change), id `band`. The wall's mm² is
  ⌊wall + band⌉ − ⌊band⌉, so the option's signature is the walls'.
- Captured as a surface `<run>:band`, kind `wall`, `trimMm` and `niches` 0: 032's shape, no new key (AC-3.5).
- Job mode: a `JobRegion`, ticks under `run:<id>:band`. `runJob.rows` is unchanged, so saved ticks stand.
- 3D: an entry in `RunMesh.niches`' shape, so looks, highlights and pictures need no second way. Its strip is left out of
  the wall's backing.
