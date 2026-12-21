# Mobile Series • Mobile Royale

The React/Vite site serves community standings at / and /mobile-royale, the Epic OAuth callback and landing map at /drop-map, and privacy disclosures at /pp. The old earnings aggregate, group seeding, countdown and scheduled redeploy are retired. Old dropSpots data stays in Firestore, inaccessible under these rules. No migration is required.

## Rollout

1. Keep EPIC_CLIENT_ID, EPIC_CLIENT_SECRET and FIREBASE_SERVICE_ACCOUNT on the Vercel server. Set EPIC_REDIRECT_URIS to the exact registered callbacks, comma separated, for example https://mobileseries.xyz/drop-map,https://www.mobileseries.xyz/drop-map plus any individually registered preview /drop-map URL. Wildcards are not accepted. Set EPIC_ADMIN_IDS to the owner's actual 32-character Epic account ID (the existing Epic login's Firebase UID). Separate additional IDs with commas. Never use a display name or email. Set ROYALE_INGEST_TOKEN to an independent high-entropy random secret shared only with the replay submitter. Review /pp, especially public IDs, retention, deletion timing and contact details.
2. Release the epic-auth function with the allowlist first. Sign out and back in via Epic and confirm the owner's Firebase ID token contains royale_admin true before replacing rules. Removing an ID requires revoking existing sessions and allowing existing tokens to expire. Do not deploy the rules with an unverified owner claim.
3. Deploy firestore.rules for the intended project, then release the frontend and ingest function. Confirm admin access. Initialize q1, q2 and final using Save session on each tab. Duos Reload Cash Cup (Build) scoring is preselected. Review the form before saving. Start timestamps with a UTC offset display in each viewer’s timezone. Paste rosters as tab-separated names followed by optional IDs. Use unique stable duo keys. Editing a key's roster reassigns the existing history for that key. Correct affected matches separately. Map accepts a root-relative local webp, jpg or png path. Empty hides the island. Visible false restricts markers to teammates and admins. Do not deploy confidential island assets in public before announcement.
4. Confirm start times, prize division, ties, repeat-win policy, placements and elimination values. A null passDown leaves extra slots pending. True awards repeated-win vacancies on points. Qualification is per session. Resolve cutoff ties and validate cross-session eligibility before importing the final roster.

## Replay submission

POST /api/ingest?session=q1 with application/json, Authorization Bearer followed by the token, and a v1 body up to 256 KiB. Require a match ID or SHA-256. The optional Idempotency-Key header is informational. Session transactions deduplicate by payload IDs and hashes. A successful response includes action and a stable review key. Duplicates return 409. Incomplete, excessive, ambiguous, non-contiguous and unmatched games stay in review. Further recordings with the same match ID merge into an open review without publishing. Missing IDs cannot be correlated across different hashes. Audit documents retain original uploads. An uninitialized session returns HTTP 404. Public session documents expose the roster and published results with their identifiers. Review and void entries are stored under private/index. Existing sessions migrate on the next successful save. Save each session before opening public access if upgrading older data. Raw player stats, warnings and conflicts are admin-only.

Q2 checks for Q1 qualifiers. The final checks for players without a confirmed qualification in either qualifier. Admins must confirm exceptions when saving the roster and publishing. Automated submissions with eligibility warnings go to review. These checks use the standard q1, q2 and final slugs.

Use the review grid in player order. Tab advances between placement and elimination cells. Remove stale rows, assign missing players, confirm completeness, preview, then publish. Void retains history. If a concurrent write invalidates your draft, copy edits before reloading.

## Scoring sources

[Osirion EU tournament feed](https://fnapi.osirion.gg/v1/tournaments?includeHistoricData=true&region=EU), checked 2026-12-20. Read main scoreLocations scoringRules. Sum applicable placement thresholds. Templates copy point values only so event game counts, tiebreaks and advancement remain independently editable.

- S44_ReloadDuosCashCup_Event1Round1_EU gives 2 per elimination through 10. Only R1 was available. The December 15 Event 2 screenshot matches these steps. Wins, average eliminations and average placement break ties. Average time alive is unavailable in v1. [Epic rules](https://www.fortnite.com/competitive/rules-guidelines/rules-library/fortnite-duos-reload-cash-cups-fortnite-infinite-season-1-official-rules?region=NAC) defer points to the game.
- S41_ReloadEliteSeries4Final_EU gives 3 per elimination.
- S44_FNCSReloadQualifier1_Final_EU gives 5 per elimination.
- S44_ReloadZBDuosCashCup_Event1Round2_EU gives 3 per elimination in Zero Build.
- Those four windows give 60, 50, 45, 40, 35, 30, 27, 24, 21, 18, 15, 12, 9, 6 and 3 points for first through fifteenth.
- S39_ReloadCashVictoryCup_Event1Round2_EU gives 100 per win only.

## Isolated development

On Apple Silicon macOS with Node and npm installed, run `npm ci --ignore-scripts && bash scripts/emulator.sh` from the checkout. It downloads Corretto 21 and Firestore emulator 1.22.0 under ignored .royale-runtime, runs all tests and stops the emulator. For browser checks run `bash scripts/emulator.sh serve` with a fresh emulator, then `mkdir -p .royale-runtime/empty && ROY_ENV_DIR="$PWD/.royale-runtime/empty" VITE_ROY_DEMO=1 npm run dev -- --host 127.0.0.1 --port 5191 --strictPort` in another shell. Run `node scripts/browser.cjs` with Chrome installed. Captures default to .royale-runtime or set ROY_SCREENSHOTS to an existing directory. The script seeds q1 on the demo emulator. Test external scorer JSON files by setting ROY_SAMPLES to colon-separated paths. Local admin drafts are retained in browser storage until saved or discarded. Avoid shared devices.

Use npm ci, npm run lint and npm test. Start a local Firestore emulator for demo-royale at 127.0.0.1 port 8187 with firestore.rules. Run ROY_RULES=new npm test to include emulator tests. Use ROY_ENV_DIR pointing at an empty directory and VITE_ROY_DEMO=1 with npm run dev for mock admin access. This dev flag targets only that emulator. Without it the client uses the existing live Firebase configuration. Use ROY_ENV_DIR pointing at an empty directory for npm run build. The demo ships no fabricated standings.

## Competition type

Archivo is bundled under the SIL Open Font License in public/fonts. Digits use renamed subsets of Hubot Sans (1-9, #) and Mona Sans (0), also OFL, see NUMERALS-OFL.txt. The optional Heading Now webfont files are excluded from Git. With suitable web licensing, provision HeadingNowVariable-Regular.woff2 and HeadingNowVariable-Italic.woff2 from a private artifact store into public/fonts before the build. Restart Vite after adding files. Vite emits declarations only for existing files. Check the licensed build against the reference before release, especially width axis mapping. Webfont assets are downloadable by visitors even when their source repository is private. Never include the foundry download credentials in the client.

Set LICENSED_FONT_SHA256 to a comma-separated list of SHA-256 digests for the two approved commercial WOFF2 assets in the deployment environment. The build checks the Git index and output against approved files. Do not whitelist trial files. For a local comparison only, register the five trial faces listed in scripts/local-comparison.ts with the operating system and start the emulator demo with ROY_TRIAL=1. The local comparison uses CSS local() references only. Trial numerals are unavailable, so Archivo supplies them.
