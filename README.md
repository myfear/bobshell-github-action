# Bob Shell on GitHub Actions

Ask IBM Bob Shell to summarize a pull request, leave an inline review or label an issue. The [hands-on guide](bobshell-github-action.md) walks through the setup, commands, and expected results.

## Try it here

This private example uses Node 24, `@ibm/bob@2.1.0`, and **IBM Bob App**. Only the repository owner can start Bob from a comment in this configuration. Live commands use your Bob subscription.

* In [draft PR #3](https://github.com/myfear/bobshell-github-action/pull/3), add a new conversation comment with `@bobshell /summary` or `@bobshell /review`. The branch intentionally changes `>=` to `>` on line 3 of [the calculator](src/shipping.js). Leave the draft unmerged.
* On an issue, add a new comment with `@bobshell /triage`. The configured label list is `bug,documentation,enhancement,question`.
* To run one batch, open [Scheduled issue triage](https://github.com/myfear/bobshell-github-action/actions/workflows/scheduled-triage.yml) and select **Run workflow** on `main`. Hourly processing is opt-in. The same workflow skips Bob when all issues are already classified.

For an offline check, run `node --test` on `main` with Node.js 24 on Linux or macOS. Tests use local stand-ins for Bob and the GitHub CLI. A fresh copy needs its own Actions secret and variables before it can run live commands.

## IBM Bob App

The private app belongs to `myfear` and is installed only on this repository. GitHub Actions runs the workflows. The app publishes acknowledgements and validated results under `ibm-bob-app[bot]`. GitHub automatically supplies read access to metadata. The only other app permissions are read and write for issues and pull requests.

On December 16, 2026, we verified the app as the author of the [PR summary](https://github.com/myfear/bobshell-github-action/pull/3#issuecomment-7763692949), [review](https://github.com/myfear/bobshell-github-action/pull/3#pullrequestreview-6367077912), [inline finding](https://github.com/myfear/bobshell-github-action/pull/3#discussion_r4942613891), and [triage reply](https://github.com/myfear/bobshell-github-action/issues/4#issuecomment-7763691730). The [manual batch](https://github.com/myfear/bobshell-github-action/actions/runs/49750586374) also applied `documentation` to [issue #5](https://github.com/myfear/bobshell-github-action/issues/5) under the app identity. The dispatcher skipped the app's own [comment events](https://github.com/myfear/bobshell-github-action/actions/runs/49750547396).

For your own copy, follow the [private app setup](bobshell-github-action.md#give-bob-a-github-app-identity). Set the Actions secret `BOB_APP_PRIVATE_KEY` and variable `BOB_APP_CLIENT_ID`. If you omit the client ID, the workflows use the built-in GitHub Actions bot.

## Initial validation with the built-in bot on December 16, 2026

The [tested workflows](https://github.com/myfear/bobshell-github-action/tree/d8cc2b33e48b9417252ff0c9a1a5730b336959f7/.github) ran on GitHub-hosted Ubuntu with Node.js 24.22.3 and Bob Shell 2.1.0 (`8afc0007b`). The [demo commit](https://github.com/myfear/bobshell-github-action/commit/2b837a29c6236edcb602dbf807a150ecb6a50606) failed the boundary test locally. A $50 order incurred a $4.99 fee.

| Check | Verified outcome | Reported session cost |
| --- | --- | ---: |
| [PR summary](https://github.com/myfear/bobshell-github-action/actions/runs/49748335741) | [Explained the change at exactly $50](https://github.com/myfear/bobshell-github-action/pull/3#issuecomment-7763386660) | 0.030556 |
| [PR review](https://github.com/myfear/bobshell-github-action/actions/runs/49748433802) | [Flagged line 3 and suggested restoring the inclusive comparison](https://github.com/myfear/bobshell-github-action/pull/3#discussion_r4942477871) | 0.031230 |
| [Issue triage](https://github.com/myfear/bobshell-github-action/actions/runs/49748334531) | [Applied `bug` to #1](https://github.com/myfear/bobshell-github-action/issues/1#issuecomment-7763383763) | 0.005954 |
| [Manual batch](https://github.com/myfear/bobshell-github-action/actions/runs/49748429584) | Replaced the marker on [#2](https://github.com/myfear/bobshell-github-action/issues/2) with `documentation` and applied `enhancement` to [#4](https://github.com/myfear/bobshell-github-action/issues/4) | 0.006156 |
| [Empty batch](https://github.com/myfear/bobshell-github-action/actions/runs/49748533537) | Found zero eligible issues and skipped the Bob step | No call |
| [Wrong target](https://github.com/myfear/bobshell-github-action/actions/runs/49748439896) | Skipped all three Bob jobs for a summary request on an issue | No call |
| [Offline checks](https://github.com/myfear/bobshell-github-action/actions/runs/49748761690) | Six Node.js tests passed | No call |

The four successful Bob calls reported a combined `stats.session_costs` of **0.073896**. Each PR run reported two tool calls. The two triage runs reported zero. The manual batch exercised the scheduled workflow without waiting for its hourly trigger.

## What changed from the original guide

* **Installation.** The [COS version file](https://s3.us-south.cloud-object-storage.appdomain.cloud/bob-shell/bobshell2-version.txt) returned 2.0.7. Both 2.1.0 COS URLs returned HTTP 403. The action follows [IBM's npm instructions](https://bob.ibm.com/docs/shell/getting-started/install-and-setup) and checks the installed version.
* **Action inputs.** [The first run](https://github.com/myfear/bobshell-github-action/actions/runs/49748197618) stopped before Bob started. GitHub rejected `vars` in composite metadata. The calling workflows now resolve variables and [pass explicit inputs](https://github.com/myfear/bobshell-github-action/commit/d8cc2b33e48b9417252ff0c9a1a5730b336959f7).
* **Trust and publishing.** The [dispatcher](.github/workflows/dispatch.yml) uses the default branch. The [action](.github/actions/bob-action/) renders named commands in a temporary directory. For PRs, GitHub MCP reads the patch. AI Distiller runs separately on trusted base code for review. The [publishing scripts](.github/scripts/) validate structured results before writing to GitHub.
* **Scope.** This is an independent GitHub.com implementation with four named commands and manual or opt-in hourly batch triage. The internal IBM workflows and general-key authentication were outside the live test.
