# Mend

**A tiny Python editor you can teach.** Try the browser demo to test repairs and save a rule, or teach an edit in VS Code. The standalone `mend.py` ranks suggestions for short, failing programs. Its 123,027 parameters fit inside one 206 KB file. No packages, API keys or network calls.

[Download the interactive demo](https://github.com/pika11/Mend/releases/download/v0.1.0/mend.html) · [Get mend.py](https://github.com/pika11/Mend/releases/download/v0.1.0/mend.py) · [Install in VS Code](extension/README.md) · [Read the experiment](research/README.md)

[![Mend asks how many sheets you need for one photo when each sheet has four slots. Three examples leave two plausible formulas.](media/mend.png)](https://github.com/pika11/Mend/releases/download/v0.1.0/mend.html)

## Teach it in a minute

Open `demo/mend/index.html` from this checkout, or download the [release demo](https://github.com/pika11/Mend/releases/download/v0.1.0/mend.html). Everything runs in the tab.

1. Seven photos need two four-slot sheets. The broken code rounds down. None of the neural editor’s eight suggestions fixes it. A small arithmetic search finds two formulas that fit every example.
2. Answer **0 sheets** on purpose. The formula passes all four examples. Now test it on 100,050 inputs. Only 18,991 pass.
3. Choose **Change answer**, then **1 sheet**. All 100,050 pass. Choose **Keep rule** and open **Van hire**. The same 112-byte rule now counts vans, with different variable names and the neural model switched off.
4. Try **Tickets**. Rounding up would break the calculation, so the examples stop the edit.

The model ranks edits. The search asks a question when formulas disagree. Memory saves your choice without updating the weights. These are separate mechanisms. The examples are hand-built, and the input counts measure just those scripts. [Try the second demo with two turntables](demo/README.md#swing).

## Run the model by itself

The CLI and Python API use fixed weights. They do not test the code or remember lessons. Download [mend.py](https://github.com/pika11/Mend/releases/download/v0.1.0/mend.py) or clone this repository. With Python 3.9 or later, try the built-in example.

```sh
python3 -I -S mend.py --demo
```

The first suggestion admits someone exactly as tall as the minimum.

```diff
-if height <= minimum:
+if height < minimum:
```

The CLI shows one suggestion by default. Ask for up to eight, or read from standard input and request JSON.

```sh
python3 -I -S mend.py -n 8 broken.py
python3 -I -S mend.py --json - < broken.py
```

You can also import the file. The scores order candidates. They don't measure the probability of a correct repair.

```python
import mend

result = mend.suggest("n = int(input())\nprint(n / 2)", limit=3)
for edit in result["proposals"]:
    print(edit["code"])
```

**Review and test every suggestion.** The CLI reads the code without running or changing it. It assumes a bug exists and will happily propose changes to correct code. Use syntactically valid Python, 1–1,024 ASCII characters and up to 256 supported tokens. Diffs use normalized Python, so comments and formatting can disappear. The browser demos support a smaller language and add their own interpreter, examples and memory.

## Does a tiny editor help a larger model?

We compared up to eight attempts per program on **1,158 failing Python submissions across 163 exercises** from [RunBugRun v2](https://github.com/giganticode/run_bug_run/releases/tag/v2). A separate checker selected the first candidate passing two examples. We counted a repair only if the original failure repeated and the selected candidate passed every available and reserved test.

| Attempts | Confirmed repairs | Wrong returns | Unresolved | No return |
| --- | ---: | ---: | ---: | ---: |
| 8 Mend edits | 299 | 56 | 0 | 803 |
| 8 Qwen3.5-0.8B Q8 rewrites | 314 | 90 | 2 | 752 |
| 4 lookup edits, then up to 4 Qwen rewrites | 388 | 96 | 2 | 672 |
| **4 Mend edits, then up to 4 Qwen rewrites** | **405** | **79** | **2** | **672** |

Compared with Qwen alone, the combination gained 127 repairs and lost 36, for **91 more confirmed repairs**. A simple lookup table captured much of the gain. Using Mend in its place added 17 confirmations.

The 405 result needs Qwen and a test runner. The standalone editor’s first suggestion passed on 208 programs. This follow-up reused a research test set after removing 97 edits from the original model. These results apply to short competition programs and finite tests. Performance on real repositories remains unknown.

```sh
python3 research/report.py
```

[Study design, uncertainty and replay instructions](research/README.md) · [Build and test locally](DEVELOPMENT.md) · [All release files and checksums](https://github.com/pika11/Mend/releases/tag/v0.1.0)

## License

[Apache License 2.0](LICENSE). The external dataset, third-party models and optional interpreter have their own terms. The release includes no competition submissions or benchmark test content.
