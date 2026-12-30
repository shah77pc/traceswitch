# Methods and measured interpretation

The original TraceSwitch experiment found no consistent early-reversal benefit from perfect context-indexed eligibility, but better late-A accuracy in its fixed conditions. This follow-up asks whether that secondary observation persists when delayed-reward origin tags are unreliable.

![Measured follow-up results](result/measured.svg)

[Standalone report and all summary rows](result/report.html) · [Fixed protocol](PROTOCOL.md) · [Measured results](result/results.json) · [Seed metrics](result/seed-metrics.csv) · Complete synthetic trial archive: regenerate with the README commands

## Method

The initial release is untouched. The exact copied `frozen-core.mjs` (SHA-256 `45efe4ac601eba1f488ff0297e64ba73efa2297607283c0e8ad973cc0e909465`) supplies the same two-cell stochastic first-spike policy, nine input features, causal-pair reward-modulated eligibility, weight initialization and bounds. This is a small R-STDP-inspired event model, not a biological membrane simulation.

The pre-execution protocol fixes eight fresh seeds, 800 trials, A-only reversal at 400, delays 0/1/3/6 trials, two task forms and six variants: single untagged reference, equal-state two-timescale untagged control, nominal 50%, 75% and 100% correct origin tags, and independently shuffled tags. The four routed variants have 36 eligibility scalars, as does the two-timescale control; the single reference has 18. Every method has the same weight architecture, starts with the same weights and sees the same current features and exogenous randomness for a given seed.

Noisy tags are given only when reward is delivered. They choose one of two context-indexed eligibility banks; the true origin is retained separately for diagnostics and never used for routed bank choice except as the basis of the imperfect external cue. A 50% correct tag and an independently shuffled binary tag have the same expected accuracy but different fixed random streams. The model is not inferring context itself.

The second task uses three synthetic normalized quote observations per trial, smooth or choppy regime, a currently observed direction and scripted binary label rule. Actions A/B are arbitrary labels, not buy/sell recommendations. There are no real prices, market accounts, financial returns or profit measures. Both task forms intentionally share the same binary rule.

## Fixed endpoints and results

Primary: first 80 context-A trials after reversal; secondary: last 80 A trials and B retention (first post 80 B minus last pre 80 B). Every condition is retained. The run covered **384 seed-level runs and 307,200 trials**; it was repeated without tuning. The two runs produced byte-identical results JSON, seed CSV and compressed trial log.

### Early reversal remains mixed

Perfect tags beat the single-trace reference in 5/8 task-delay strata and the equal-state two-timescale control in 4/8 strata. Across delays 0/1/3/6, perfect-tag primary accuracy was 0.408/0.386/0.481/0.484 versus single 0.394/0.400/0.455/0.450 in the binary task; in the synthetic quote task it was 0.422/0.433/0.494/0.520 versus single 0.423/0.414/0.436/0.541. These mixed differences do not establish a consistent early-learning advantage.

### Late secondary improvement weakens with noisy tags

All values are seed-mean late-A accuracy differences relative to the single-trace reference. Positive means higher scripted-label accuracy, not financial benefit.

| Task | Delay | 50% tags | 75% tags | Perfect tags |
|---|---:|---:|---:|---:|
| Binary cue | 0 | −0.064 | +0.036 | +0.131 |
| Binary cue | 1 | +0.013 | +0.031 | +0.063 |
| Binary cue | 3 | +0.056 | +0.013 | +0.088 |
| Binary cue | 6 | −0.014 | −0.002 | +0.050 |
| Synthetic quote labels | 0 | −0.036 | +0.056 | +0.156 |
| Synthetic quote labels | 1 | −0.045 | +0.023 | +0.055 |
| Synthetic quote labels | 3 | −0.017 | +0.039 | +0.048 |
| Synthetic quote labels | 6 | −0.028 | −0.034 | +0.011 |

Perfect tags had a higher late mean against both controls in all eight strata. The 75% condition was higher in six strata versus single and eight versus two-timescale; 50% was higher in two versus single and five versus two-timescale. Thus the earlier late observation occurs again with fresh seeds, but it weakens with noise and depends on comparator and delay. This is a secondary descriptive result, not a significance claim. Different pre-switch learning levels also affect reversal outcomes.

The realized tag accuracies were approximately 0.502 (50%), 0.749 (75%), 1 (perfect), and 0.498–0.503 (shuffled). At crossing rewards with nonzero trace mass, 75% tags averaged roughly 0.25–0.26 wrong-context mass and 50% about 0.49–0.51. Perfect-tag leakage is zero by construction, not proof of correct trial-level credit. Delay zero has no crossing rewards, so that leakage is undefined.

## Reproduce

Verified with Node 24.24.0; built-in modules only, no external data.

```sh
node --test noisy-origin.test.mjs
node noisy-origin.mjs fresh-result
node report.mjs fresh-result/results.json fresh-result
node verify.mjs fresh-result
```

The output directory must be new. Five tests verify exact perfect-tag equivalence with the frozen implementation, tag routing boundaries, matched state budget and stimuli, reward chronology, seed determinism and paired summary calculations. The independent raw-log audit recomputes the primary and late metrics, unchanged-context retention, realized tag accuracy and crossing leakage.

This follow-up inherits the original model's limitations: explicit cue features, simplified local causal timing, scalar signed feedback without an expected-reward critic, limited synthetic tasks and no biological or external validation. It was scoped, implemented and run with AI assistance. Related work includes [Florian (2007)](https://pubmed.ncbi.nlm.nih.gov/17444757/), [Frémaux et al. (2010)](https://pmc.ncbi.nlm.nih.gov/articles/PMC6634722/) and [cascading eligibility traces (2025 preprint)](https://arxiv.org/abs/2506.14598). The experiment makes no research-priority claim. The included code and documentation are released under the MIT license.
