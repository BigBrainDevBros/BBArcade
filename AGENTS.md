# Agent Guidelines For BBArcade

Follow the canonical organization rules in `BigBrainDevBros/.github` (`template.md` and `check.md`).

## Core Invariants

- **Four-Game Ecosystem**: BBArcade integrates **ZhapiVille**, **FaceOff**, **BladeShadow**, and **ChangMing** while keeping standalone game repositories self-contained.
- **Project Separation**: **VANTAGE** is an independent project and must remain excluded from BBArcade integration and branding changes.
- **Developer Key Security**: Never commit raw developer access keys or `site-kit/bb-dev-local.js`. Configure `BB_DEV_KEY` or `BB_DEV_KEY_HASH` via GitHub Actions Secrets or `node tools/set-dev-key.mjs`.
- **Commit And Naming Rules**: Use `type: word1 word2 word3` commits, lowercase paths (`CNAME`, `AGENTS.md`, `.github/CODEOWNERS` exempt), Title Case headings, and zero emojis.

## GitHub Actions Workflows

- `Deploy BBArcade` (`.github/workflows/deploy.yml`): Builds the full site, runs `tests/ci.mjs`, publishes to `gh-pages`, and verifies `bbarcade.fun`.
- `Sync Integrated Games` (`.github/workflows/faceoff.yml`): Checks every 10 minutes for new live releases of FaceOff and BladeShadow and redeploys through `Deploy BBArcade`.

## Local Verification Commands

```bash
node tools/build.mjs --faceoff ../FaceOff --bladeshadow ../BladeShadow --out /tmp/bb-site
node tests/ci.mjs /tmp/bb-site
node tests/dev-portal.mjs
node tests/zhapiville-mobile.mjs
node tests/mobile-compat.mjs
node tests/dev-infra.mjs /tmp/bb-site
```

## Diagnostics, Issue Management, And Changelog

- **Error Diagnostics**: Use `BB.diag.report()` (`site-kit/bb-diag.js`, introduced by `AMFI-Disable`) for unexpected runtime, AUTO Mode, or Developer Mode errors. Always scrub secrets, tokens, emails, and user paths.
- **Automated Issue Triage**: Incoming bug reports and community feedback are structured with `<!-- bb-triage-meta ... -->`, deduplicated by FNV-1a fingerprint, labeled (`game:*`, `type:*`, `severity:*`, `priority:*`), and linked under `[Tracker] <Game> Issues` via `tools/triage-issue.mjs` and `.github/workflows/issue-triage.yml`.
- **Versioning Baseline**: `v1.0.0` is the unified SemVer release baseline across **Platform**, **ZhapiVille**, **FaceOff**, **BladeShadow**, and **ChangMing**.
- **Unified Changelog**: Update `site-kit/changelog/changelog.json` (infrastructure introduced by `AMFI-Disable`) after verified user-facing changes, grouping chronological `blocks[]` under major `releases[]` with consolidated `summary` and `sections` (`features`, `improvements`, `fixes`, `technical`).
- **Daily Release Limit**: Increment version numbers at most once per calendar day (`YYYY-MM-DD`), and only on days with deployed changes. Consolidate all same-day changes into that day's release entry (enforced by `tests/dev-infra.mjs`).
- **Continuous Changelogs & Merged Notifications**: Update `site-kit/changelog/changelog.json` `blocks[]` after every successfully deployed push even when the version stays unchanged; clients detect new deploys via `buildId` and merge all unseen entries without duplicates.
- **Shared Configuration**: Prefer `site-kit/bb-games.json` (game titles, repos, assignees) and `site-kit/bb-config.js` (`BB.config.version`, `BB.config.feedbackApi`) over hardcoded values.
- **Contributor & Agent Attribution**: Always attribute changes to both the GitHub username (e.g., `AMFI-Disable`, `AMFI-Quiet`, `LuffyXing55`, `HilbertQiu`) and the agent/app used (e.g., `Antigravity`, `Codex`, `Claude`, `Copilot`) while preserving individual color coding and existing Git history.

### Local Dialog And Triage Checks

Run `node tests/dialog.mjs` and `node tests/triage-input.mjs` from the repository root. Both run offline. The second test mocks the issue lookup. Manual runs of Automated Issue Triage require a positive issue number and can change labels and comments on GitHub.
