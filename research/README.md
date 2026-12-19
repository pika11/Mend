# When does a small edit beat a rewrite?

[Recalculate the results](report.py) · [Paired outcomes](paired.csv) · [Replay the editor](replay.py) · [Back to Mend](../README.md)

On this set the tiny editor often fixed different programs from Qwen. Replacing the first four of eight rewrite attempts with four Mend edits gained 127 confirmed repairs and lost 36. Using a lookup table for those four edits also helped considerably.

| Method | First alone | Confirmed | Wrong | Unresolved | No return |
| --- | ---: | ---: | ---: | ---: | ---: |
| Local lookup | 153 | 265 | 73 | 0 | 820 |
| Mend | 208 | 299 | 56 | 0 | 803 |
| Qwen3.5-0.8B Q8 | 195 | 314 | 90 | 2 | 752 |
| Lookup + Qwen | 153 | 388 | 96 | 2 | 672 |
| Mend + Qwen | 208 | 405 | 79 | 2 | 672 |

**First alone** counts successes from a single attempt without filtering. The remaining columns partition 1,158 programs. We required the first candidate passing the two shown examples to pass every check in a separate replay. At least one shown failure of the original also had to repeat exactly. A patch that failed a check counts as wrong. A passing patch without that repeated failure is unresolved. No return means no candidate passed both shown examples within budget.

## How we ran it

- We used [RunBugRun v2](https://github.com/giganticode/run_bug_run/releases/tag/v2), which pairs unsuccessful and successful submissions from [Project CodeNet](https://github.com/IBM/Project_CodeNet). See the [dataset documentation](https://github.com/giganticode/run_bug_run) and [paper](https://arxiv.org/abs/2304.01102) for provenance. We skipped the official validation split because 226 test exercises also appear there. Of 1,640 Python training exercises we set aside 128 for development.
- We mined contiguous changes of up to ten tokens per side, abstracting names and some values. We required each operation to appear on at least twelve training exercises. The original network learned from 36,237 deduplicated pairs across 846 exercises. It scores positions and edits jointly using ten token features, three width-five convolutions with 64 channels and a frequency prior. We used cross entropy, AdamW and the lowest development loss across eleven epochs. The editor uses eight-bit weights with floating-point scales.
- For this release we removed 97 operations containing fixed literal values along with their output rows, biases and priors. The network went from 129,332 parameters and 308 operations to 123,027 and 211 without retraining. **This is a follow-up on a previously evaluated set.** The original model confirmed 335 repairs alone and 427 with Qwen. The figures above use the released model. No browser memory or arithmetic search was involved.
- From 7,836 test submissions we selected short, supported programs with enough distinct tests, excluding known normalized training and development duplicates. We capped each exercise at ten distinct originals and required a failure among six to ten diagnostic cases. We used a pass and a concrete failure where possible, allowing a missing response or a second failure otherwise. Resource limits and unsupported code can produce missing responses. There were 163 exercises and 27,184 reserved case uses, including reuse within exercises. The frozen [selection](selection.txt) records exclusions and the two displayed indices in the [reader’s](dataset.py) sorted order.
- Mend sees only normalized code. Lookup combines edit frequencies with one-, three-, five- and nine-token neighborhood counts. Qwen receives the code, the two examples and observed responses. We used the eight-bit text model, one greedy attempt, three at temperature 0.5 and four with a second prompt at 0.65, up to 512 new tokens each, top-p 0.95 and top-k 20. Invalid or repeated drafts consume a slot. Equal attempt counts do not imply equal compute.
- A combined method tries the first four edits. Only if none passes both shown examples does it try the first four rewrites. A wrong return ends selection. Reserved results never choose the candidate.

## Check the numbers

```sh
python3 research/report.py
python3 research/report.py --bootstrap  # optional, requires NumPy
```

Each row in `paired.csv` gives an exercise group and, per method, the first passing visible rank (1–8, zero for none), the final outcome and a first-attempt success flag. Both combinations are reconstructed from these records. Averaging paired differences equally over exercises, then resampling exercises 20,000 times with seed 450826, gives the following descriptive 95% percentile intervals in percentage points.

| Comparison | Difference | 95% interval |
| --- | ---: | ---: |
| Mend + Qwen vs Qwen | +8.19 | +5.47 to +11.16 |
| Mend + Qwen vs lookup + Qwen | +3.09 | +0.46 to +5.99 |
| Mend vs Qwen | −0.01 | −4.35 to +4.39 |

The per-exercise averages differ from raw program totals. The intervals do not account for multiple comparisons or reuse of the evaluation set. Passing finite tests cannot establish correctness on unseen inputs. There is no repository-scale evaluation.

## Replay the released editor

Use CPython 3.12.13 to match normalization and ranking. Obtain [the original v2 SQL archive](https://github.com/giganticode/run_bug_run/releases/download/v2/runbugrun.sql.lrz) separately under the source terms and decompress with `lrzip -d runbugrun.sql.lrz`. The reader checks the uncompressed SHA-256 and parses the text without executing SQL. The ranking check compares all 9,264 suggestions by digest without executing any submission.

```sh
python3 -IS research/replay.py /path/to/runbugrun.sql
```

Optional execution uses a pinned CPython 3.12.0 WebAssembly guest, a 96 MiB memory limit, fuel and a 1.8-second deadline per batch. The guest receives inputs without the answer key, host directories or network access. Only use the pinned dataset in a disposable environment. Timings may vary by machine.

```sh
python3 -m pip install --target .work/codecell/vendor --no-deps --only-binary :all: wasmtime==51.0.0
python3 -m research.guest.prepare
python3 -IS research/replay.py /path/to/runbugrun.sql --verify --workers 6
```

Add `--limit 10` for a short execution check after ranking. The release replay matched all 1,158 ranks, outcomes and first-attempt flags for Mend. The other arms use recorded outcomes. The training pipeline, Qwen generations, lookup tables, dataset and individual test inputs are excluded.
