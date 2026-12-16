---
title: "Bob Shell as a GitHub Action"
description: "Ask Bob Shell to summarize a pull request, review a changed line, or label an issue from a GitHub comment. Check the results against a reproducible shipping fee example."
layout: poster
tags: [shell, github-actions, automation, github]
difficulty: advanced
audience: [builder]
estimated_time: ""
howto: use-bob-shell
howto_order: 8
release_highlight: "Install IBM Bob Shell 2.1.0 from npm on Node 24 and verify the review against a failing boundary test."
redirect_from:
  - /poster/bobshell-github-action.html
release: "2026-12"
release_date: "2026-12-16"
release_kind: updated
---

**01 Setup**

## Start with a known bug

An order of exactly $50 qualifies for free shipping. Change one comparison from `>=` to `>` and the customer pays $4.99. You can check the same defect three ways. Run a test, ask Bob for a summary, and see where Bob leaves the inline review.

Use a GitHub.com repository with Issues, GitHub Actions, an available x64 Ubuntu runner, and permission to manage Actions secrets. You'll need an IBM Bob subscription with available usage. Each live command can spend Bobcoins.

1. Copy the complete `.github/`, `src/`, and `tests/` directories from the [GitHub.com example](https://github.com/myfear/bobshell-github-action) into a new test repository. The example is private and requires access. If you're working in the example itself, use its existing files.
2. Commit the files to the default branch. The example uses `main`. GitHub reads [issue comment workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#issue_comment) from that branch.
3. On Node.js 24, run `node --test` from the repository root. The shipping test and offline workflow checks should all pass. They use no API key.

**02 Authentication**

## Store the key as an Actions secret

1. Sign in to [IBM Bob](https://bob.ibm.com) and select your subscription instance. Open **API key management** and create an inference key for the team. For shared automation, use a team-managed identity.
2. In your GitHub repository, go to **Settings → Secrets and variables → Actions**. Add the key value as a repository secret named `BOB_API_KEY`. If you downloaded JSON, use only its `apikey` field. Keep the file outside the repository.
3. If you have a general key, add the repository variable `BOB_TEAM_ID`. The action supplies it with `--team-id`. An inference key already identifies the team.

With the [GitHub CLI](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets) and `jq`, you can pass the downloaded value through standard input. Run this from the target checkout and replace the example path with your key file's location.

```bash
set -o pipefail
jq -ej '.apikey | select(type == "string" and length > 0)' "$HOME/Downloads/bob-key.json" |
  gh secret set BOB_API_KEY
```

The workflows also accept the legacy secret `BOBSHELL_API_KEY` when `BOB_API_KEY` is absent.

**03 Versions**

## Pin the release you tested

The composite action follows [IBM's npm installation instructions](https://bob.ibm.com/docs/shell/getting-started/install-and-setup). It runs the equivalent of these commands on a fresh runner.

```bash
npm install --registry=https://registry.npmjs.org/ --allow-scripts=@officecli/officecli -g @ibm/bob@2.1.0
bob --version
```

The first line must match the requested version. On December 16, 2026, the runner printed `2.1.0` and commit `8afc0007b`. The older COS version file still returned `2.0.7`, and the 2.1.0 tarball and checksum returned HTTP 403. Use `npm view @ibm/bob@latest version --registry=https://registry.npmjs.org/` to check the current npm release.

**04 Settings**

## Choose who can run Bob

Under **Settings → Secrets and variables → Actions → Variables**, set the values for your repository. For a personal test repository, start with the first three rows.

| Variable | Example | Effect |
| --- | --- | --- |
| `BOB_OWNERS_ONLY` | `true` | Only a GitHub user with the `OWNER` association can trigger comment commands. If unset, `MEMBER` and `COLLABORATOR` also qualify. |
| `BOBSHELL_VERSION` | `2.1.0` | Defaults to 2.1.0. With `latest`, the action resolves the npm tag and checks that it's a 2.x release. |
| `BOB_TRIAGE_AVAILABLE_LABELS` | `bug,documentation,enhancement,question` | Restricts both triage paths to names that already exist in the repository. |
| `NODE_VERSION` | `24` | Sets the Node.js version for the Bob action. Defaults to 24. |
| `BOB_TEAM_ID` | Your team ID | Required for general keys. |
| `BOB_SCHEDULE_ENABLED` | `true` | Enables hourly batch processing. Leave unset for manual sweeps. |
| `DEBUG` | `true` | Sets Bob's log level to debug. The wrapper still keeps raw model input and output out of the workflow log. |

The reusable workflows pass these settings into the composite action as inputs. Referencing `vars` directly in this action's metadata failed GitHub's template validation.

### Give Bob a GitHub App identity

The example uses a private GitHub App named **IBM Bob App**. GitHub displays the slug `ibm-bob-app` with an App badge and returns `ibm-bob-app[bot]` through the API. Earlier comments keep their original author. If you skip the app setup in your own copy, GitHub posts as `github-actions[bot]`.

1. In your personal **Settings → Developer settings → GitHub Apps**, [register a GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app) with a unique name. Use your repository URL as the homepage, turn off webhooks, and allow installation only on your account.
2. Grant **Read and write** for **Issues** and **Pull requests**. Leave other optional permissions off. Install the app with **Only select repositories** and choose the test repository.
3. Generate a private key in the app settings. Store the complete PEM as the repository Actions secret `BOB_APP_PRIVATE_KEY`. From your checkout, you can run `gh secret set BOB_APP_PRIVATE_KEY < /path/to/your-app.pem`. Keep the file outside the repository.
4. Copy the app's **Client ID** into the repository Actions variable `BOB_APP_CLIENT_ID`. Use the client ID shown in **General**. The numeric installation ID and the IBM Bob API key serve different purposes.
5. Post a fresh command. Verify the app badge on both the acknowledgement and the result.

[GitHub's token action](https://github.com/actions/create-github-app-token) creates short-lived installation tokens for the current repository. Each token requests only the permission needed for that operation. Bob and its MCP server never receive the app's signing key or publishing token. To return to the built-in identity, remove `BOB_APP_CLIENT_ID` and then remove the private key secret.

**05 Pull requests**

## Check the summary and inline review

1. Create a branch from `main`. In `src/shipping.js`, change `subtotalCents >= 5000` to `subtotalCents > 5000`.
2. Run `node --test`. The threshold test should fail because `shippingCents(5000)` returns `499` instead of `0`.
3. Commit the change, push the branch, and open a draft pull request.
4. In the PR's **Conversation** tab, add a new comment containing only `@bobshell /summary`. Check that the summary describes the fee on an order of exactly $50.
5. Add a separate comment containing only `@bobshell /review`. Open **Files changed**. Look for an inline finding on the comparison and a recommendation to restore `>=`. Keep the deliberately broken PR unmerged.

The workflow posts an acknowledgement before Bob runs. Wording can vary. Check the input, fee, and line number.

**06 Issues**

## Classify one issue or a batch

1. Create an issue titled **Shipping fee is charged twice after refreshing checkout**. Include steps to reproduce it. Add a new comment containing only `@bobshell /triage`. Check for a `bug` label and a comment confirming the selection.
2. Create an unlabeled issue requesting express shipping. Create a second issue asking for README examples and give it the label `status/needs-triage`. Create that label first if necessary.
3. Under **Actions → Scheduled issue triage**, choose **Run workflow** on the default branch. Look for `enhancement` on the feature request and `documentation` on the README request. A successful nonempty assignment removes the triage marker.
4. Run the sweep again. If no eligible issues remain, the log reports zero and the workflow skips the Bob step.

A sweep processes up to ten open issues with no labels or the marker. It excludes PRs, validates the entire response, and checks each issue again before applying labels. The hourly trigger runs the job only when you opt in.

**07 Execution**

## Follow a command through the workflow

`.github/workflows/dispatch.yml` handles newly created comments. It trims surrounding whitespace and matches the whole command against the item type. It calls `review.yml`, `summary.yml`, or `triage.yml`. Batch processing has its own `scheduled-triage.yml`.

The jobs check out the default branch with Git credentials disabled after checkout. The composite action in `.github/actions/bob-action/` copies the Markdown commands into a temporary workspace. It removes YAML front matter, substitutes JSON-encoded values once, and pipes the prompt to [`bob run`](https://bob.ibm.com/docs/shell/getting-started/start-bobshell-non-interactive).

| Command file | Input to Bob |
| --- | --- |
| `bob-summary.md` | Repository and PR number |
| `bob-review.md` | Repository, PR number, and an [AI Distiller](https://github.com/janreges/ai-distiller) outline of the trusted base branch's `src/` directory, when present |
| `bob-triage.md` | Issue title, body, and available labels |
| `bob-scheduled-triage.md` | JSON array of eligible issues and available labels |

For PRs, [GitHub MCP](https://github.com/github/github-mcp-server#specifying-individual-tools) exposes `pull_request_read` in read-only mode. Bob reads the patch without checking out or executing the submitted branch. [`alwaysAllow`](https://bob.ibm.com/docs/shell/configuration/mcp/mcp-bobshell) handles approval. The MCP server's own settings limit its tools. Triage uses `ask` mode with MCP disabled.

**08 Verification**

## Inspect the result before publishing

The wrapper uses `--accept-license --trust --format json`, disables subagents and local file, shell, browser, and skill tools, and enables `--command-security`. It sets `--max-turns 8` and `--max-cost 2` for PRs or `--max-cost 1` for triage.

The wrapper checks the process exit code and requires a successful result object. It parses the JSON inside `last_message`. The job summary records `stats.session_costs` and `stats.tool_calls`. The scripts under `.github/scripts/` make the GitHub writes.

- For PRs, the scripts compare the SHA Bob reported with the recorded and current head. Review comments must target added lines.
- For issues, they reject unknown labels and unexpected issue numbers before posting.
- To test the routing without calling Bob, post `@bobshell /summary` on an issue. The dispatcher should finish with all three Bob jobs skipped.

**09 Troubleshooting**

## Find the first failing step

| Symptom | Check |
| --- | --- |
| No workflow run | Confirm Actions is enabled, the workflow is on the default branch, and you created a new conversation comment. Edits and inline review comments use different events. |
| The dispatcher or every Bob job is skipped | Check the comment author's association, the exact command, and whether the target is an issue or a PR. |
| The author is `github-actions[bot]` or token creation fails | Check the client ID variable, full PEM secret, selected repository, and app permissions. Once a client ID is configured, a token error stops the job. |
| An extra skipped run appears after an app comment | GitHub sends another comment event. The dispatcher ignores bot accounts, so the reply cannot start a second Bob session. |
| Bob fails after installation | Verify the key value, its expiration, and the team ID for a general key. Check that the installed version matches the pin. |
| The PR changed while Bob worked | Post a fresh command so the review covers the current head. |
| The sweep finds no issues | Check the open issues and the exact spelling of `status/needs-triage`. |

When you finish a one-off lab, remove the test secret from **Settings → Secrets and variables → Actions**. Leave hourly processing disabled unless you intend to run it regularly.
