# FlowLab

FlowLab is a browser-based product-flow simulation lab. It uses seeded
scenarios and cumulative flow diagrams (CFDs) to make queues, bottlenecks,
swarming, WIP limits, and Backlog ranking understandable.

## Shareable web deployment

The repository includes a GitHub Pages workflow. In GitHub, set **Settings →
Pages → Build and deployment → Source** to **GitHub Actions**. Every push to
`main` then publishes FlowLab at
`https://milenkobugueno.github.io/flowlab/`.

## Run the simulator locally

```sh
npm install
npm run dev
```

## Verify simulator behavior

```sh
npm test
```

The executable product behavior is expressed in `features/*.feature`. The
Cucumber steps exercise the simulation core directly; React and D3 render its
explicit daily snapshots and metrics.

## How the simulation works

FlowLab is a discrete, daily flow model. It is deliberately a learning model,
not a calibrated prediction of a specific organization: its decisions make the
trade-offs between queueing, capacity, feedback, and flow policies visible.

### Main model decisions

| Decision | How it is implemented |
| --- | --- |
| Work flows through an explicit workflow | A workflow has an entry state, an exit state, active processing stages, and optional passive handoff buffers. The default is `Backlog → Development → Integration → Test → Done`; Integration is a pull handoff buffer, rather than a source of processing capacity. |
| The simulation advances in daily steps | At the start of each day, previously completed work moves downstream where policy permits. Backlog work is then admitted, available work is activated up to its concurrency limit, and each active stage applies that day's capacity. The engine records item events, daily movements, and a CFD snapshot after every day. |
| Demand is a release limit, not a hidden work generator | The model starts with the configured initial inventory and Feature backlog. Each day a seeded Poisson draw sets how many existing Backlog items may be pushed toward Development; configured batch days add a fixed allowance. This makes demand variability reproducible without silently creating extra work. |
| Features are decomposed into independently traceable PBIs | A Feature produces a seeded number of PBIs within its configured range, or uses an imported Feature/PBI backlog. PBIs retain their Feature ID and ranking throughout the workflow. A Feature completes only when all of its PBIs and their generated feedback Bugs are done. |
| Work requires both capacity and attention | Each active stage has a daily processing rate, per-item effort range, maximum concurrency, and a focus-WIP threshold. Work above the focus threshold remains visible and may wait, but active overload reduces effective capacity through a proportional task-switching loss. |
| Testing feedback is part of the system | Completing Test on a Feature PBI creates one Bug in Backlog. The time between Development completion and Test entry increases both the Test effort and the Bug-fix effort by the configured feedback-delay factor. This makes delayed validation an explicit cost rather than an annotation. |
| Feature batching is a policy choice | In baseline push flow, a Feature's PBIs wait at the Test handoff until every PBI in that Feature has completed Development. The **Stop feature batching** intervention removes that gate, so a ready PBI can move downstream without waiting for the rest of its Feature. WIP-limited flow already pulls ready PBIs individually. |
| Ranking prioritizes admission, not every queue | **Order backlog by ranking** selects the lowest-numbered eligible Feature from Backlog first. Once work is in flight, downstream queues preserve arrival order; turning ranking on mid-project therefore does not starve older work or artificially increase its feedback delay. |
| WIP limits and Swarming address different constraints | WIP limits cap admission to configured stages; they do not increase capacity, so unused capacity stays idle. Swarming can lend a fraction of that unused capacity to the most constrained active stage. When combined with WIP limits and ranking, it first supports the highest-ranked unfinished Feature, while still allowing lower-ranked eligible work to prevent idling. |
| Policies can change over time without resetting work | A project phase supplies settings for a contiguous range of days. At a boundary, the new phase settings apply immediately, but existing items retain their stage, effort, history, and queue position. This supports before/after comparisons without restarting the simulation. |

Each run uses separate seeded pseudo-random streams for backlog release,
effort, Feature size, and queue position. Once those draws are made, movement,
capacity, and policies are deterministic. The same project file and seed
therefore produce the same item histories, metrics, and CFD. A mean CFD runs
several consecutive seeds and averages their daily states and metrics.

The simulator includes Baseline, Swarming, WIP Limits, Backlog Ranking,
WIP Limits + Swarming, and WIP Limits + Swarming + Backlog Ranking presets;
the phase editor also lets these policies, including Stop feature batching, be
combined independently.

Load [`samples/baseline-to-wip.flowlab.json`](samples/baseline-to-wip.flowlab.json)
from the **Project file** panel to try a 10-Feature project that changes from
Baseline to WIP Limits on day 51.

In a project file, `config.featureBacklog` controls the initial Feature count.
Each `phases[].settings` object controls the runtime behavior for its day
range; phase settings take precedence over the same fields in `config`.
