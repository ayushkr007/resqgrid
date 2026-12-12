# ResQGrid UI audit (Phase 6)

Automated audit of every web route, for every role, in English and Odia, at phone width (360×740) and laptop width (1280×860). Script: `tools/qa/ui-audit.mjs`. It uses the Chrome DevTools Protocol and has no npm dependencies.

## What is checked

| Category | Rule |
|---|---|
| overflow | The page scrolls sideways (`scrollWidth > innerWidth`). The 3 widest offending elements are listed. |
| console | Console errors and uncaught exceptions. API 4xx responses that the app handles are logged separately and are not counted. |
| tap | Interactive elements smaller than 44×44 px. For inputs, only height under 44 px counts. Inline links inside running text are excluded (WCAG 2.5.8 inline exception). |
| names | Buttons or links with no accessible name, images with no `alt`, and form fields with no label. |
| contrast | WCAG AA: below 4.5:1, or below 3:1 for large text (≥24 px, or ≥18.66 px bold). The background is resolved by walking up the ancestors and compositing alpha. |
| small | Visible text under 12 px. |
| clipped | Text cut off by `overflow:hidden` or by `truncate`/ellipsis. This mostly catches long Odia strings. |

Coverage is 29 page×role combinations. Each one is checked in 2 languages at 2 widths, for 116 page loads per run.
- **Roles:** no session, guest citizen, volunteer, shelter manager, DEOC, Collector and Block.
- **Live data:** dynamic pages (task, SOS detail, alert detail) are seeded through the API first, so they show real data.

Before each run, a **self-test** plants one known defect for each detector on `/diagnostics.html`. The run aborts (exit 2) if any detector fails to catch its defect. So a zero count is a real result, not a broken check.

Pages with findings are screenshotted into the output folder. Set `SHOTALL=1` to screenshot every page.

### Running it

```
# web dev server on :5194 (or set BASE), API on :4000
node tools/qa/ui-audit.mjs                        # full run, exit 1 if any findings
ONLY=/home,/control/alerts LANGS=or WIDTHS=360 node tools/qa/ui-audit.mjs
OUT=/some/dir SHOTALL=1 node tools/qa/ui-audit.mjs
```

The run writes `report.json` and screenshots to `OUT`.

## Results (116 page loads)

| Category | Before (findings) | Before (unique) | After |
|---|---|---|---|
| overflow / wide elements | 0 | 0 | 0 |
| console errors | 0 | 0 | 0 |
| tap targets < 44 | 10 | 9 | 0 |
| missing names / alt / labels | 8 | 1 | 0 |
| contrast < AA | 0 | 0 | 0 |
| text < 12 px | 352 | 21 | 0 |
| clipped text | 12 | 5 | 0 |

The "before" text-size count is high because the bottom nav, drill banner and connectivity chip appear on almost every page.

## Fixes

None of these change any logic. They are CSS and markup only.

- **Small text (11px → 12px `text-xs`)**
  - `web/src/components/BottomNav.tsx`: nav labels.
  - `web/src/components/DrillBanner.tsx`: second line of the drill banner.
  - `web/src/components/ConnectivityChip.tsx`: the "last synced" and "Ready to work offline" lines.
  - `web/src/components/Sidebar.tsx`: tagline.
  - `web/src/layouts/UserChip.tsx`: "Signed in as".
- **Tap targets**
  - `web/src/components/ui.tsx`: `btn.link` now sets `min-w-touch` as well as `min-h-touch`, so short links such as "Edit" and "View" are 48 px wide.
  - `web/src/surfaces/control/A5Shelters.tsx`: village links in the shelter tracker are now full-height flex targets.
  - `web/src/surfaces/citizen/C2Home.tsx`: the guest "Log in" link is now a 48×48 inline-flex target.
- **Accessible names**
  - `web/src/surfaces/control/A2Dashboard.tsx`: the icon-only chevron link on the active-alert bar now has an `aria-label` with the alert title in the current language.
- **Clipped text (Odia)**
  - `web/src/surfaces/control/A1Login.tsx`: the quick-switch role labels wrap (`break-words`) instead of being cut off with `truncate`.
  - `web/src/surfaces/control/A3AlertComposer.tsx`: alert history titles wrap instead of being cut off with `truncate`.

## Justified exceptions (excluded by design)

- **Inline text links inside paragraphs** are exempt from the 44 px tap rule (WCAG 2.5.8 inline exception).
- **Leaflet map tiles, controls and attribution** are third-party. The zoom +/- buttons are about 30×30 px. They are recorded in `report.json` (`leaflet: true`) but not counted, and pinch-zoom does the same job. The map is not a primary control: every shelter and village on it is also listed as a full-size row.
- **Disabled controls** are not tested for contrast (WCAG 1.4.3 exempts inactive components).
- **Input placeholders** are not tested for contrast. Every field has a visible label, so the placeholder is only a hint.
- **`/setup/village` with a guest session** redirects to `/setup/phone`. This is by design: choosing a village needs a citizen session. So that combination audits the redirect target.

## Verification

- `npm run check -w web`: tsc clean.
- `npm run test -w web`: 11 files and 136 tests passed.
- `npm run build -w web`: built. PWA precache has 13 entries.
