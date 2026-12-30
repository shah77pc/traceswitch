# TraceSwitch: Context-crossing synaptic reward credit

I wanted to examine whether cumulative synaptic eligibility kept by origin context improves learning when feedback arrives after a context switch. This small, original event-level experiment compares seven reward-credit methods on deterministic, paired synthetic schedules. It deliberately reports a **negative primary result** instead of presenting a favorable secondary metric as success.

![Measured post-reversal accuracy for single and tagged traces across two synthetic tasks and four delays; tagged does not consistently improve the primary outcome](result/measured-primary.png)

[Full measured chart](result/measured.svg)

Open [the standalone report](result/report.html) for the full exact summary and accessible table. The measured [results JSON](result/results.json) and [seed metrics](result/seed-metrics.csv) contain the aggregate and run-level evidence. The full compressed 672,000-row trial log is excluded from this release due to its size; running the commands below regenerates it exactly. No externally hosted resources are needed.

## Model and question

This is an illustrative stochastic first-spike competition, not a detailed LIF membrane solver or physiological model. Nine binary input features (bias, observed pattern, context and their conjunctions) each generate a pre-event at time zero when active. Two output cells draw exponential waiting times from rates proportional to the exponential of their weighted input; the first output spike selects action A or B. All methods use the same policy formula, initial weights, features, bounded weight matrix, random streams and signed scalar rewards.

An active input paired with the selected post-event contributes exp(−post latency / 20 ms) to that connection's eligibility. Between trials, each eligibility state decays exponentially. On reward delivery, the selected trace is multiplied by the scalar reward (+1 correct, −1 incorrect) and a fixed learning rate (0.045); each resulting weight is clipped to [−2, 2]. This is a deliberately simplified causal-pair **R-STDP-inspired** rule. It does not implement a full anti-causal depression window, realistic conductance, a critic or backpropagation. Trial-time decay constants are arbitrary simulation units and are not biological measurements.

The experiment asks whether cumulative eligibility indexed by origin context improves post-reversal learning over a single exponentially decaying trace. The reward carries an **external origin-context tag**, not an inferred neural representation or a pointer to the exact originating trial. The tagged method updates from the accumulated trace for that context, which can include earlier trials in the same context. No method is given the correct action or future reward before making the action selection, though the synthetic environment calculates correctness to issue later signed feedback. Context itself is a visible input to every method. Diagnostic-only shadow traces keep track of the origin contribution for reporting; they are not used by the actual weight-update rule.

## Fixed design

The script fixes the configuration before execution: 10 paired seeds (11, 23, 37, 47, 59, 71, 83, 97, 109, 127), 1,200 trials per run, delays 0/1/3/6 trials, seven methods, two artificial tasks, yielding **560 runs and 672,000 trial rows**. No tuning to the measured results was performed. A/B cue contexts alternate in blocks of three to seven trials. Target label is the observed binary pattern XOR cue; at trial 600 only context A reverses. Context B remains unchanged to measure retention. Feedback due on a trial is delivered after that trial's action and pre/post events. Final rewards due after the observation budget remain pending, equally for the corresponding delay.

| Method | Credit mechanism | Algorithmic eligibility scalars |
|---|---|---:|
| Single | One exponential trace, tau 3 trials | 18 |
| Reset | Clear the single trace at a cue switch | 18 |
| Attenuate | Multiply residual trace by 0.25 at a cue switch | 18 |
| Tagged | Two cumulative shared-weight traces indexed by context, pay origin-context bank | 36 |
| Two-timescale | Two untagged traces (tau 1.5 and 6 trials), equal average at payout | 36 |
| Shuffled | Same context-trace state budget, select a seeded random tag for payout | 36 |
| Frozen | Same action policy and initial weights; eligibility tracked but no weight updates | 18 |

This matches the number of eligibility scalars for the tagged, shuffled and two-timescale controls, not the exact compute cost or effective decay kernel. The three 18-scalar controls use less eligibility memory.

### Artificial quote-window example

I include a separate synthetic Forex-like quote-pattern label task to illustrate the same credit mechanism under a changing artificial regime. Each trial generates three **invented normalized quote values** near 100. Regime A has a smaller smooth movement, regime B a larger movement with an initial opposite-direction tick. The model receives only the current observed window direction and visible regime (not the quote level, future data, or correct label). A fixed synthetic rule maps those observations to arbitrary action labels A/B; regime A's rule reverses halfway, while B stays fixed. The only reward is correct/incorrect scripted label feedback after the configured delay.

This is not financial forecasting, a trading strategy, a return calculation, a signal for real currency pairs, or a brokerage integration. No real quotes, orders, market accounts, fees, profits or returns are used. The two tasks intentionally share the same underlying binary rule; the quote task is an example of representation change, not an independent market-learning benchmark.

## Outcome and limitations

Primary endpoint: first 100 **context A** trials following reversal. Context B retention equals its first 100 post-reversal accuracies minus its last 100 pre-reversal accuracies. Final A is its last 100 post-reversal trials. Recovery is the completion of the first two consecutive 20-A-trial bins each at least 75% correct, or missing if no such bins occur. All method/delay results are retained; means below summarize the 10 paired seeds and are not confidence intervals.

### Primary outcome: no consistent tagged advantage

| Task | Delay | Single | Tagged | Tagged − single |
|---|---:|---:|---:|---:|
| Binary cue | 0 | 0.467 | 0.461 | −0.006 |
| Binary cue | 1 | 0.461 | 0.441 | −0.020 |
| Binary cue | 3 | 0.470 | 0.470 | approximately 0 |
| Binary cue | 6 | 0.574 | 0.531 | −0.043 |
| Artificial quote labels | 0 | 0.439 | 0.445 | +0.006 |
| Artificial quote labels | 1 | 0.455 | 0.443 | −0.012 |
| Artificial quote labels | 3 | 0.461 | 0.421 | −0.040 |
| Artificial quote labels | 6 | 0.488 | 0.438 | −0.050 |

Correctly selecting a tagged bank did not consistently improve the first-100 reversal metric. In particular, long delayed feedback was not rescued by the tag. A secondary observation is that final-A accuracy was higher for tagged than single in every task/delay group in this fixed run: binary tagged 0.845/0.768/0.662/0.633 versus single 0.646/0.609/0.571/0.555, and quote tagged 0.817/0.726/0.622/0.569 versus single 0.603/0.573/0.539/0.551. This is not confirmation of the primary hypothesis: the tagged model also had different pre-reversal learning and the final metric is a different time window. The full report includes retention, frozen and matched-budget controls.

The wrong-context leakage diagnostic is the L1 mass of eligibility contributions from the context other than the reward's origin, divided by total nonzero eligibility at payout. At cue-crossing rewards, mean single-trace leakage was approximately 0.407/0.559/0.693 for the binary task and 0.410/0.561/0.694 for the quote task at delays 1/3/6. Tagged leakage is exactly zero **by construction**, even when behavior fails. Reset leakage is one at crossings because removing the old bank leaves only current-context contributions; it is not exact delayed-trial credit assignment. A missing leakage fraction (including zero-delay crossings, which do not occur) is not treated as zero.

Important limitations:
- The toy policy and feature map are highly structured. Perfect context tags are externally provided; this is not an unsupervised context-discovery mechanism.
- Eligibility mass attribution does not identify the correct action or exact causal trial. Multiple earlier events from the same context can still interfere.
- There is no explicit critic or task-dependent reward expectation. Such mechanisms are deliberately omitted and would be informative future controls.
- Signed scalar reward and bounded additive weights do not establish physiological fidelity. The simple causal eligibility kernel is not a full biophysical STDP implementation.
- The early outcome can reflect reversal from different pre-switch levels. The two task variants share a binary labeling rule; they do not independently validate a broad mechanism.
- No statistical significance, external validity, financial utility or priority claim is made. Real-world price prediction, directional decisions and trading performance are outside scope.

## Reproduce and audit

Verified on Node.js 24.24.0 in an isolated cloud environment. Uses only Node built-ins; minimum supported version has not been established. No third-party packages, dataset, GPU, account or network access.

```sh
node --test traceswitch.test.mjs
node traceswitch.mjs fresh-result
node report.mjs fresh-result/results.json fresh-result
node verify-results.mjs fresh-result
```

The output directory must be new to prevent overwrites. The fixed run took roughly 10 seconds on the attached cloud computer; runtime is not a benchmark and may vary. The seven tests cover schedule determinism, scripted quote features, local spike pairing, credit routing and boundary controls, frozen/bounded weights, delayed delivery chronology and repeated seed metrics. The independent log verifier checks complete trial counts, reward origin/timing, scripted labels, quote direction and recomputes primary accuracy, unchanged-context retention, final A and crossing leakage from the raw archive. I repeated the complete fixed run: the results JSON, seed-level CSV and compressed trial-event CSV were byte-identical to the first run.

The original source and included outputs are released under the [MIT License](LICENSE).

## Prior work

- Florian, R. V. (2007), *Reinforcement Learning Through Modulation of Spike-Timing-Dependent Synaptic Plasticity*: [PubMed](https://pubmed.ncbi.nlm.nih.gov/17444757/).
- Frémaux, N., Sprekeler, H., & Gerstner, W. (2010), *Functional Requirements for Reward-Modulated Spike-Timing-Dependent Plasticity*: [open paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC6634722/). Particularly relevant for separate stimulus-specific expected reward.
- *Learning From the Past with Cascading Eligibility Traces* (preprint, 2025): [arXiv](https://arxiv.org/abs/2506.14598). Related treatment of temporal mixing in exponential traces.
- Existing public implementation references: [BindsNET model specifications](https://github.com/BindsNET/bindsnet/blob/master/docs/source/models_spec.rst) and [NGC-Learn modulated STDP tutorial](https://github.com/NACLab/ngc-learn/blob/main/docs/tutorials/neurocog/mod_stdp.md). These were consulted for conceptual context; the experiment uses original dependency-free code and does not incorporate those implementations.

