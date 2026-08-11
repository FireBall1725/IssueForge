# IssueForge

A GitHub Action that files GitHub Issues from App Store Connect. TestFlight crash reports, tester screenshot feedback, App Store reviews, App Review decisions, and diagnostic signatures all land in your issue tracker instead of a web console you forget to open.

Forked from [hakaru/IssueForge](https://github.com/hakaru/IssueForge). See [Differences from upstream](#differences-from-upstream) for what changed and why.

## Quick start

```yaml
name: IssueForge
on:
  schedule:
    - cron: '0 */6 * * *'
  workflow_dispatch:

jobs:
  issue-forge:
    runs-on: ubuntu-latest
    permissions:
      issues: write
    steps:
      - uses: FireBall1725/IssueForge@v3
        with:
          bundle-id: com.example.yourapp
          asc-issuer-id: ${{ secrets.ASC_ISSUER_ID }}
          asc-key-id: ${{ secrets.ASC_KEY_ID }}
          asc-private-key: ${{ secrets.ASC_PRIVATE_KEY }}
```

`permissions: issues: write` is not optional. Without it the default `GITHUB_TOKEN` is read-only and every issue creation returns 403.

## Sources

| Source key | Endpoint | What you get |
|------------|----------|--------------|
| `testflight-crashes` | `/v1/apps/{id}/betaFeedbackCrashSubmissions` | A crash a tester submitted from the TestFlight app, with the device envelope, their comment, and a link to the crash log |
| `testflight-feedback` | `/v1/apps/{id}/betaFeedbackScreenshotSubmissions` | A tester's screenshot plus comment |
| `reviews` | `/v1/apps/{id}/customerReviews` | New App Store reviews. Empty until the app ships publicly |
| `submission` | `/v1/apps/{id}/appStoreVersions` | Filed when a version reaches REJECTED, DEVELOPER_REJECTED, METADATA_REJECTED, READY_FOR_DISTRIBUTION, or REMOVED_FROM_SALE |
| `diagnostics` | `/v1/builds/{id}/diagnosticSignatures` | Aggregate hang, disk-write, or launch-time signatures for the most recently uploaded build |

The default is `testflight-crashes,testflight-feedback,submission`. Enable the rest explicitly:

```yaml
sources: 'testflight-crashes,testflight-feedback,reviews,submission,diagnostics'
```

There is no source for App Store crash reports, because there is no App Store Connect endpoint that serves them. Apple exposes crashes two ways: TestFlight submissions through `betaFeedbackCrashSubmissions`, and aggregate signatures through `diagnosticSignatures`. The latter accepts exactly three values in `filter[diagnosticType]`: `HANGS`, `DISK_WRITES`, `LAUNCHES`. `CRASH` is not one of them.

## Inputs

| Name | Required | Default | Description |
|------|----------|---------|-------------|
| `bundle-id` | One of the two | none | Bundle identifier, resolved to the numeric app ID via `filter[bundleId]` |
| `app-store-app-id` | One of the two | none | The numeric Apple ID, if you already know it |
| `asc-issuer-id` | Yes | none | App Store Connect API Issuer ID (UUID) |
| `asc-key-id` | Yes | none | App Store Connect API Key ID |
| `asc-private-key` | Yes | none | Contents of the `.p8` file, header line included |
| `sources` | No | `testflight-crashes,testflight-feedback,submission` | Comma-separated source keys |
| `github-token` | No | `${{ github.token }}` | Token used to file issues |
| `interval-hours` | No | `24` | Ignore feedback older than this. Does not apply to `submission` or `diagnostics` |
| `labels-prefix` | No | `issue-forge` | Prefix for auto-created labels |
| `diagnostic-types` | No | `HANGS` | Any of `HANGS`, `DISK_WRITES`, `LAUNCHES` |
| `dry-run` | No | `false` | Log what would be filed and write nothing |

Set `interval-hours` comfortably longer than your cron period. Scheduled workflows on GitHub can fire late, sometimes by more than an hour, and anything that falls outside the window is never picked up. Overlap is free: deduplication catches the repeats.

Run it once with `dry-run: true` before letting it loose on a repo. It reads App Store Connect, resolves deduplication against your existing issues, and prints every issue it would file to the job log without creating labels, issues, or comments.

## Outputs

| Name | Description |
|------|-------------|
| `issues-created` | New issues filed |
| `issues-updated` | Existing issues that got a new comment |
| `issues-skipped` | Candidates already on file |

## API key setup

1. In App Store Connect, go to **Users and Access** → **Integrations** → **App Store Connect API**.
2. Generate a key. **App Manager** is the role to pick. Developer-role keys return `403 FORBIDDEN_ERROR` on `customerReviews`, and a key that can't read reviews will fail that source while the others keep working.
3. Download the `.p8`. Apple lets you download it once.
4. Add three repository secrets: `ASC_ISSUER_ID`, `ASC_KEY_ID`, and `ASC_PRIVATE_KEY` (the whole file, `-----BEGIN PRIVATE KEY-----` line included).

If your repo already uploads to TestFlight from CI, those three secrets exist and this action reuses them as-is.

## Deduplication

Every issue carries a hidden marker in its body:

```
<!-- issue-forge:<source-type>:<unique-key> -->
```

On each run the action pages through issues carrying the label prefix, in every state, and builds a map of markers to issue numbers. Three strategies then decide what happens to a candidate:

- **create-once** (TestFlight crashes, TestFlight feedback, reviews, submissions): a matching marker means skip. Closed issues count as matches, so triaging something closed doesn't invite the next run to file it again.
- **merge** (diagnostics): a matching marker means comment on the existing issue. A hang signature that persists across builds accumulates sightings in one thread.
- **always-new**: file unconditionally. Nothing uses this today.

Listing is deliberate. GitHub's search index trails issue creation by minutes, so a search-based check reports no match for an issue that was filed twenty minutes ago and duplicates it. The scan stops at 500 issues.

## Labels

Created on first run, using the configured prefix:

| Label | Colour |
|-------|--------|
| `issue-forge` | Blue |
| `issue-forge:testflight-crash` | Red |
| `issue-forge:testflight-feedback` | Green |
| `issue-forge:review` | Yellow |
| `issue-forge:submission` | Purple |
| `issue-forge:diagnostic` | Orange |

Individual issues also pick up `bug`, `needs-triage`, `priority:critical`, `priority:normal`, `star:<n>`, `status:<state>`, and `diagnostic:<type>` where they apply.

## Differences from upstream

- **The crash source is gone.** Upstream called `/v1/apps/{id}/diagnosticSignatures` with `filter[diagnosticType]=CRASH`. The path is wrong (signatures hang off builds) and the filter value doesn't exist. The request 404s, the 404 handler logs a warning and returns an empty array, so the source silently produced nothing. It's replaced by `diagnostics`, which resolves the newest build first and filters on values Apple accepts.
- **Two TestFlight sources added.** `betaFeedbackCrashSubmissions` and `betaFeedbackScreenshotSubmissions` are where tester feedback actually lives for an app in beta. Upstream covered neither.
- **Issue bodies are in English.** Upstream hardcodes Japanese headings and table columns.
- **Deduplication no longer uses code search.** The old query hardcoded `label:"issue-forge:<type>"` and ignored `labels-prefix` entirely, so any custom prefix broke dedup and produced a duplicate on every run. It also filtered on `is:open`, which recreated closed issues.
- **`bundle-id` resolves the app ID.** Upstream required the numeric Apple ID.
- **One JWT per run.** Upstream re-signed a token for every source.

## Licence

MIT. Copyright FireBall1725 and the original IssueForge authors.
