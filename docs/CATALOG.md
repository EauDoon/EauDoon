<!--
  Generated catalog guide. Edits here are overwritten by `node scripts/render.mjs --write`.
  Encoding: UTF-8, LF, no BOM.
  Catalog waves recorded: 1, 2, 3, 5, 6, 7, 9, 10, 12, 13, 14, 15.
-->
# Public project catalog

Assessed 23 Dec 2026. Static public-source assessment. Runtime and privacy labels describe documented workflows, not a security certification or verified deployment. Owned pins identify reviewed merged source; historical forks retain earlier assessments.

Each entry under [Limits and assessed instructions](#limits-and-assessed-instructions) states its own last audit date, which can be earlier than the catalog assessment.

Generated from [catalog.json](../catalog.json). For search, filters, comparison and task coverage, see the [discovery guide](DISCOVERY.md).

Runtime labels list supported workflows or prerequisites, not interchangeable runtimes. Read each assessed README for versions and setup.

## Data boundary labels

- `local-after-setup`: documented core workflow runs locally; obtaining dependencies may need a network. Local files can still be sensitive.
- `provider-dependent`: the selected assistant/model provider and enabled tools determine data handling.
- `configuration-dependent`: different workflows or optional integrations have different boundaries.
- `public-content`: the workflow reads or builds content intended for publication; publishing remains a separate action.

## Browse projects

### Owned projects

| Project | Purpose | In your browser | Runtime | Data boundary | License |
| --- | --- | --- | --- | --- | --- |
| [Agent Action Stack](https://github.com/EauDoon/agent-action-stack) | Checks an agent response against a policy, runs a synthetic action with a remedy reserved in advance, and records the evidence for a review\. Browser workbench and command line\. |  | node, python, browser | local-after-setup | Apache-2\.0 |
| [Agent Team OS](https://github.com/EauDoon/agent-team-os) | LLM skill that splits work across AI agents\. Draw the plan on an offline board, clear the checks, copy one brief for each agent and accept each output before the next agent builds on it\. | [Open the tool](https://eaudoon.github.io/agent-team-os/board.html) | assistant, browser, python | configuration-dependent | MIT |
| [Blitz](https://github.com/EauDoon/blitz) | Minimum viable initiative kit: frame one outcome, try the smallest reversible test, and decide from the evidence\. Editable records, cash forecasts, receivables tools and 25 packaged methods\. |  | python, markdown, assistant | configuration-dependent | Blitz Internal Use License 1\.0 |
| [Cold Read](https://github.com/EauDoon/cold-read) | LLM skill that reads finished work blind before it ships: a rubric set before drafting, one isolated reader for each angle, and a hard stop after two rounds\. A quoted fail or a missing check blocks delivery\. | [See how it works](https://eaudoon.github.io/cold-read/) | assistant, node | provider-dependent | CC-BY-4\.0 |
| [connect\.md](https://github.com/EauDoon/connect.md) | Write a professional profile or resume in the browser and keep it as one Markdown file\. Download the same draft as a web page or JSON Resume, or print it to PDF\. | [Open the tool](https://connect-md.vercel.app) | browser, node | configuration-dependent | MIT |
| [Consequence Rail](https://github.com/EauDoon/consequence-rail) | Checks that a specific remedy is reserved before an agent action runs, verifies the result and signs a receipt: settled, compensated or disputed\. Includes a connector kit and a gate for MCP tools\. | [See a demo](https://eaudoon.github.io/consequence-rail/) | node, browser | local-after-setup | Apache-2\.0 |
| [Constitutional Agent Testbench](https://github.com/EauDoon/constitutional-agent-testbench) | Checks structured AI output against rules you declare and gives the same verdict every time, in a browser playground, on the command line, in Python or as a GitHub Action\. | [Open the tool](https://eaudoon.github.io/constitutional-agent-testbench/playground.html) | python, browser | local-after-setup | Apache-2\.0 |
| [Crypto Research Desk](https://github.com/EauDoon/crypto-research-desk) | Five specialist functions build one crypto forecast packet across four fixed horizons, and an independent risk review challenges it\. Assistant plugin, packet tools and browser workbench\. | [Open the tool](https://crypto-research-desk.vercel.app) | browser, node, assistant | configuration-dependent | MIT |
| [Decision Labs](https://github.com/EauDoon/decision-labs) | Four offline browser tools for a partnership, a pooled purchase, an agreement and a weekend liquidity gap\. Change one assumption, compare the result and export the evidence\. | [Open the tool](https://eaudoon.github.io/decision-labs/) | browser, node | local-after-setup | MIT |
| [DelayedBuy](https://github.com/EauDoon/DelayedBuy) | Rehearse a cooling off period before you build one: reserve stock at a held price, move the clock, reconcile every unit and cent, and size the stock the pause needs\. | [Open the tool](https://eaudoon.github.io/DelayedBuy/) | browser, node | local-after-setup | MIT |
| [Hermes Parallel Follow-ups](https://github.com/EauDoon/hermes-parallel-followups) | Hermes plugin that answers a quick question while a long task is still running\. A question that needs the running task waits its turn\. | [See a demo](https://eaudoon.github.io/hermes-parallel-followups/) | python | configuration-dependent | MIT |
| [llms\.txt personal site](https://github.com/EauDoon/llms-txt-personal-site) | Template for a personal website that people enjoy reading and AI assistants can quote correctly\. Markdown in; static HTML, a Markdown copy of every page, structured data and an llms\.txt index out\. |  | python | public-content | MIT and CC0-1\.0 |
| [MandateBound](https://github.com/EauDoon/mandatebound) | Seals the records of an AI agent purchase, checks them offline against what was sealed, and names what is missing, late or changed when the purchase is disputed\. | [See a demo](https://eaudoon.github.io/mandatebound/) | node, browser | local-after-setup | Apache-2\.0 |
| [Operator Labs](https://github.com/EauDoon/operator-labs) | Two offline Python tools\. Corridor Lab compares synthetic payment routes, and TraceCanary checks whether a telemetry export leaks a value or drops a required field, on your computer or as a GitHub Action\. |  | python | local-after-setup | MIT |
| [Stable Desk](https://github.com/EauDoon/stable-desk) | Stablecoin research desk in the browser: review an issuer in six questions, keep the passage and date behind each answer, and see which answers need another look\. | [Open the tool](https://stable-desk.vercel.app) | browser, node | configuration-dependent | MIT |
| [Unconventional Moves](https://github.com/EauDoon/unconventional-moves) | LLM skill for a stalled goal: five to seven approaches that each work for a different reason, then one small reversible experiment to start within 48 hours\. | [Open the tool](https://eaudoon.github.io/unconventional-moves/) | assistant, browser, python | configuration-dependent | MIT |
| [Vision](https://github.com/EauDoon/Vision) | Local Ethereum evidence workbench: search an address, chart where its money moved, watch for transfers and export the proof behind every number\. | [See a demo](https://eaudoon.github.io/Vision/) | python, browser | configuration-dependent | MIT |

### Forks and upstream contributions

| Project | Purpose | In your browser | Runtime | Data boundary | License |
| --- | --- | --- | --- | --- | --- |
| [Gauntlet Verify](https://github.com/EauDoon/gauntlet-verify) (fork) | LLM skill for work in progress, in two modes: blind judges compare a draft with a published reference, and isolated reviewers label each claim verified, reported or unverified\. | [See how it works](https://eaudoon.github.io/gauntlet-verify/) | assistant, node, python | provider-dependent | CC-BY-4\.0 |
| [Hermes Agent](https://github.com/EauDoon/hermes-agent) (fork) | Fork of Nous Research Hermes Agent with terminal and gateway workflows\. |  | python, node | provider-dependent | MIT |
| [Reflection Engine](https://github.com/EauDoon/reflection-engine) (fork) | Asks an assistant what it sees in episodes of your life that you choose, then checks its quotations against your own words\. Fork of Kevin Rose's 22 question prompt\. | [Open the tool](https://eaudoon.github.io/reflection-engine/) | assistant, browser, node | configuration-dependent | MIT |

## Start with a task

| Task | Projects |
| --- | --- |
| check-trace-privacy | [operator-labs](https://github.com/EauDoon/operator-labs) |
| compare-decisions | [decision-labs](https://github.com/EauDoon/decision-labs) |
| compare-payment-routes | [operator-labs](https://github.com/EauDoon/operator-labs) |
| compose-agent-actions | [agent-action-stack](https://github.com/EauDoon/agent-action-stack) |
| coordinate-agents | [agent-team-os](https://github.com/EauDoon/agent-team-os) |
| export-markdown | [connect\.md](https://github.com/EauDoon/connect.md) |
| forecast-cash | [blitz](https://github.com/EauDoon/blitz) |
| frame-offers | [blitz](https://github.com/EauDoon/blitz) |
| gate-actions | [consequence-rail](https://github.com/EauDoon/consequence-rail) |
| generate-experiments | [unconventional-moves](https://github.com/EauDoon/unconventional-moves) |
| manage-followups | [hermes-parallel-followups](https://github.com/EauDoon/hermes-parallel-followups) |
| match-reference-build | [gauntlet-verify](https://github.com/EauDoon/gauntlet-verify) |
| model-liquidity | [decision-labs](https://github.com/EauDoon/decision-labs) |
| plan-capacity | [DelayedBuy](https://github.com/EauDoon/DelayedBuy) |
| plan-purchases | [decision-labs](https://github.com/EauDoon/decision-labs) |
| publish-profile | [llms-txt-personal-site](https://github.com/EauDoon/llms-txt-personal-site) |
| record-decisions | [blitz](https://github.com/EauDoon/blitz) |
| reflect | [reflection-engine](https://github.com/EauDoon/reflection-engine) |
| replay-evidence | [agent-action-stack](https://github.com/EauDoon/agent-action-stack), [consequence-rail](https://github.com/EauDoon/consequence-rail), [mandatebound](https://github.com/EauDoon/mandatebound), [Vision](https://github.com/EauDoon/Vision) |
| research-crypto | [crypto-research-desk](https://github.com/EauDoon/crypto-research-desk) |
| research-stablecoins | [stable-desk](https://github.com/EauDoon/stable-desk) |
| review-evidence | [agent-team-os](https://github.com/EauDoon/agent-team-os), [blitz](https://github.com/EauDoon/blitz), [cold-read](https://github.com/EauDoon/cold-read), [constitutional-agent-testbench](https://github.com/EauDoon/constitutional-agent-testbench), [crypto-research-desk](https://github.com/EauDoon/crypto-research-desk), [mandatebound](https://github.com/EauDoon/mandatebound), [stable-desk](https://github.com/EauDoon/stable-desk), [Vision](https://github.com/EauDoon/Vision) |
| run-agent | [hermes-agent](https://github.com/EauDoon/hermes-agent) |
| scope-exports | [blitz](https://github.com/EauDoon/blitz) |
| simulate-holds | [DelayedBuy](https://github.com/EauDoon/DelayedBuy) |
| trace-transfers | [Vision](https://github.com/EauDoon/Vision) |
| validate-policy | [agent-action-stack](https://github.com/EauDoon/agent-action-stack), [constitutional-agent-testbench](https://github.com/EauDoon/constitutional-agent-testbench) |
| verify-claims | [cold-read](https://github.com/EauDoon/cold-read), [gauntlet-verify](https://github.com/EauDoon/gauntlet-verify), [reflection-engine](https://github.com/EauDoon/reflection-engine) |
| write-profile | [connect\.md](https://github.com/EauDoon/connect.md) |

## Limits and assessed instructions

### agent-action-stack

Experimental local demo. Your response and policy files gate the run, but the action after them is always synthetic. The policy gate is not signed authorization over the action proposal, and recorded handoffs do not prove source truth or legal effect. Setup needs Node.js, Python and Git, and downloads three pinned tools.

Category: action-systems. [Assessed README](https://github.com/EauDoon/agent-action-stack/blob/9acdf07dfc889d48a8db36ab6fe0f243d96e67b5/README.md) at 9acdf07dfc889d48a8db36ab6fe0f243d96e67b5. [Current README](https://github.com/EauDoon/agent-action-stack#readme). Last audited 23 Dec 2026.

### agent-team-os

An instruction layer with offline tools. It does not start agents or control their access; the host that runs them does. A passing plan is well formed and can still be the wrong plan. A role boundary is not a security boundary, and automatic selection by a host is not verified.

Category: agent-workflows. [Assessed README](https://github.com/EauDoon/agent-team-os/blob/b00ef8d479e1863f61783e08b046a097c3da8da6/README.md) at b00ef8d479e1863f61783e08b046a097c3da8da6. [Current README](https://github.com/EauDoon/agent-team-os#readme). Last audited 23 Dec 2026.

### blitz

Free internal use is limited to individuals acting for themselves and to startups with fewer than 100 employees or a valuation below US$50 million; other organizations need written permission. Python 3.12+ helpers and records run locally, while assistant workflows depend on the host and provider. Calculations and synthetic examples do not establish demand, profitability or authority to spend, sign, contact anyone or deploy.

Category: decision-methods. [Assessed README](https://github.com/EauDoon/blitz/blob/c0d3898f2ab4098a4856fc726279463e7599368f/README.md) at c0d3898f2ab4098a4856fc726279463e7599368f. [Current README](https://github.com/EauDoon/blitz#readme). Last audited 23 Dec 2026.

### cold-read

Needs fresh sessions or people as isolated readers, and the operator hands each one its packet. It does not send, sign or certify anything, and the assistant provider sees the work. One logged full review took 45 minutes for two rounds.

Category: agent-workflows. [Assessed README](https://github.com/EauDoon/cold-read/blob/21ad88c1431491cdd5fc01d61fffb1d43f7bcf7d/README.md) at 21ad88c1431491cdd5fc01d61fffb1d43f7bcf7d. [Current README](https://github.com/EauDoon/cold-read#readme). Last audited 23 Dec 2026.

### connect.md

No account, and drafts are not uploaded. Drafts and checkpoints live only in the open tab, and a downloaded recovery session can be sensitive. The reviews are pattern checks and do not verify facts. The source also holds optional network routes that need a separate database; whether they run in production is unverified.

Category: publishing. [Assessed README](https://github.com/EauDoon/connect.md/blob/7308bac66614a1ecaefc81fc1c859e8a6adc1166/README.md) at 7308bac66614a1ecaefc81fc1c859e8a6adc1166. [Current README](https://github.com/EauDoon/connect.md#readme). Last audited 23 Dec 2026.

### consequence-rail

Experimental reference implementation; the demos use synthetic connectors and move no money. A valid signature does not prove that a source is truthful, that an insurer will pay or that a legal obligation exists. No guaranteed recovery.

Category: action-systems. [Assessed README](https://github.com/EauDoon/consequence-rail/blob/8801c75dd5bb61963a2b6f95813e84c1fdf7553b/README.md) at 8801c75dd5bb61963a2b6f95813e84c1fdf7553b. [Current README](https://github.com/EauDoon/consequence-rail#readme). Last audited 23 Dec 2026.

### constitutional-agent-testbench

Tests the fields you declare. It does not judge whether an answer is true or safe, and it is not a safety certification.

Category: action-systems. [Assessed README](https://github.com/EauDoon/constitutional-agent-testbench/blob/e471b77637f1186c26d366804615378731c14d5d/README.md) at e471b77637f1186c26d366804615378731c14d5d. [Current README](https://github.com/EauDoon/constitutional-agent-testbench#readme). Last audited 23 Dec 2026.

### crypto-research-desk

Research only; no trading authority. A check covers the structure of a packet and says nothing about forecast accuracy, source truth or reviewer independence.

Category: research. [Assessed README](https://github.com/EauDoon/crypto-research-desk/blob/f776a363ab29cc383bcdaa747b2a60da635ed0d9/README.md) at f776a363ab29cc383bcdaa747b2a60da635ed0d9. [Current README](https://github.com/EauDoon/crypto-research-desk#readme). Last audited 23 Dec 2026.

### decision-labs

Results follow from the assumptions you enter. They are not forecasts, live market data or approvals. Drafts stay in browser storage, which is not a backup, and exports can contain private inputs.

Category: decision-methods. [Assessed README](https://github.com/EauDoon/decision-labs/blob/151e3d385ce19ed3cd9ccfd906289ad3f037ff50/README.md) at 151e3d385ce19ed3cd9ccfd906289ad3f037ff50. [Current README](https://github.com/EauDoon/decision-labs#readme). Last audited 23 Dec 2026.

### DelayedBuy

A rehearsal with fictional goods and demo funds. It does not take payments, settle funds or measure customer demand. The shop is stored in the browser, so keep an audit file for a copy.

Category: decision-methods. [Assessed README](https://github.com/EauDoon/DelayedBuy/blob/46f2aa1fc214aed2a399cc1d7ee74ca8ba31e82b/README.md) at 46f2aa1fc214aed2a399cc1d7ee74ca8ba31e82b. [Current README](https://github.com/EauDoon/DelayedBuy#readme). Last audited 23 Dec 2026.

### gauntlet-verify

Needs an agent that can open fresh reviewer sessions and reach sources. The limit in rounds or tokens is recorded before reviewers start, and only the user can raise it. Without isolated reviewers it offers a self check and says so. Fork source is not an endorsed upstream release.

Category: agent-workflows. [Assessed README](https://github.com/EauDoon/gauntlet-verify/blob/3857c36254da2aa101e57706f67b7ee5652bfdc9/README.md) at 3857c36254da2aa101e57706f67b7ee5652bfdc9. [Current README](https://github.com/EauDoon/gauntlet-verify#readme). Last audited 23 Dec 2026.

### hermes-agent

Model providers and enabled integrations define data access and external actions. Fork source is not an endorsed upstream release.

Category: agent-workflows. [Assessed README](https://github.com/EauDoon/hermes-agent/blob/4a7e28483f486c7096e74b06ebc203b643820667/README.md) at 4a7e28483f486c7096e74b06ebc203b643820667. [Current README](https://github.com/EauDoon/hermes-agent#readme). Last audited 29 Sep 2026.

### hermes-parallel-followups

Needs Hermes v1.0.0 or later in queue mode with plugins in the same process. It decides with word rules: in one test of 70 new messages, 8 of 40 that needed the chat ran in parallel. A parallel run is a full run on your main model with the same tools. Not affiliated with Nous Research.

Category: agent-workflows. [Assessed README](https://github.com/EauDoon/hermes-parallel-followups/blob/48e2be41200975bb4810262ba8e9d767bc3a3b6c/README.md) at 48e2be41200975bb4810262ba8e9d767bc3a3b6c. [Current README](https://github.com/EauDoon/hermes-parallel-followups#readme). Last audited 23 Dec 2026.

### llms-txt-personal-site

The built site is public once deployed. A local build does not configure hosting, and nothing here guarantees indexing, citations or accurate AI answers. The quality gate finds missing confirmations and inconsistencies; a pass does not make a claim true.

Category: publishing. [Assessed README](https://github.com/EauDoon/llms-txt-personal-site/blob/f0b8891cfdd9e118c31fb17187211c31be26f1e4/README.md) at f0b8891cfdd9e118c31fb17187211c31be26f1e4. [Current README](https://github.com/EauDoon/llms-txt-personal-site#readme). Last audited 23 Dec 2026.

### mandatebound

Experimental reference software. Every result keeps its legal effect not determined. A signature authenticates bytes under configured trust, not identity, consent or the truth of a claim. Evidence packs can contain sensitive data.

Category: action-systems. [Assessed README](https://github.com/EauDoon/mandatebound/blob/6802e6fb07dbba96a1a46bff1fe7269d0d86494e/README.md) at 6802e6fb07dbba96a1a46bff1fe7269d0d86494e. [Current README](https://github.com/EauDoon/mandatebound#readme). Last audited 23 Dec 2026.

### operator-labs

Synthetic inputs only; no live routing, prices or payment execution. A TraceCanary pass covers the chosen contract, not every possible privacy leak.

Category: decision-methods. [Assessed README](https://github.com/EauDoon/operator-labs/blob/5d7930ff7a97311b8b342bf66ea8f1b0142b2054/README.md) at 5d7930ff7a97311b8b342bf66ea8f1b0142b2054. [Current README](https://github.com/EauDoon/operator-labs#readme). Last audited 23 Dec 2026.

### reflection-engine

A matched quotation shows that the words are yours, not that the interpretation is right. The local tools make no network requests, but a packet you paste is shared with that provider. This is reflection, not therapy or diagnosis.

Category: decision-methods. [Assessed README](https://github.com/EauDoon/reflection-engine/blob/bc78bd58bf382ff7893b848e2db9f817710e6ee8/README.md) at bc78bd58bf382ff7893b848e2db9f817710e6ee8. [Current README](https://github.com/EauDoon/reflection-engine#readme). Last audited 23 Dec 2026.

### stable-desk

The board reports the state of your review and gives no verdict on an issuer. The sample issuers are fictional and reviewer names are self reported. Browser storage is not a backup, and exports can contain research notes. No trading or outreach.

Category: research. [Assessed README](https://github.com/EauDoon/stable-desk/blob/6287fea6e1427652bde04ee9514eaad740f9224b/README.md) at 6287fea6e1427652bde04ee9514eaad740f9224b. [Current README](https://github.com/EauDoon/stable-desk#readme). Last audited 23 Dec 2026.

### unconventional-moves

The skill labels what you told it, what it checked and what is a guess. It does not run the experiment, and a format check does not show that an idea is true, safe or effective. Assistant use follows provider settings.

Category: decision-methods. [Assessed README](https://github.com/EauDoon/unconventional-moves/blob/9e83f5766c999435e0a91c2cefd2ccd5354a0f67/README.md) at 9e83f5766c999435e0a91c2cefd2ccd5354a0f67. [Current README](https://github.com/EauDoon/unconventional-moves#readme). Last audited 23 Dec 2026.

### Vision

Starts offline with fictional transfers. The optional public endpoint sees your IP address and every address you import or watch. It reads top level ETH transfers and ERC-20 logs, and does not see internal calls, prices, other chains or the person behind an address. No login; keep it on your own computer.

Category: research. [Assessed README](https://github.com/EauDoon/Vision/blob/d56dcfbbdc695c873277309bfa5d5cc8a386500d/README.md) at d56dcfbbdc695c873277309bfa5d5cc8a386500d. [Current README](https://github.com/EauDoon/Vision#readme). Last audited 23 Dec 2026.
