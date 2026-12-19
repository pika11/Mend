# Build and check Mend

Run from the repository root. The editor uses Python 3.9+. The two demo tests use Node.js, tested with Node 24. The repository includes the generated HTML and the downloadable Python file.

```sh
python3 -IS tests/test_mend.py
python3 -IS tools/build.py --check
python3 -IS research/report.py
node tests/mend.cjs
node tests/swing.cjs
```

Edit the sources in `web/` and run `python3 -IS tools/build.py` to regenerate both pages. The embedded parameters come from `mend.py`. The [research guide](research/README.md) covers the optional dataset replay.

## Package the desktop extension

```sh
python3 -IS tools/prepare_extension.py
(cd extension && npx --yes @vscode/vsce@4.1.1 package --no-dependencies --out ../dist/mend-local-0.1.0.vsix)
python3 -IS tools/check_vsix.py
```

The preparation step copies the editor and license into the extension. The checker compares every packaged source file with the checkout. To install and exercise the VSIX in a temporary profile, run `python3 tools/check_vsix.py --code "$(command -v code)"` with the VS Code desktop CLI on your path.

## Optional browser tests

After the extension preparation step, install Playwright and its browsers for testing. The tests use offline browser contexts and write screenshots under `.work/`.

```sh
npm install --prefix .work/browser playwright
.work/browser/node_modules/.bin/playwright install chromium webkit
export NODE_PATH="$PWD/.work/browser/node_modules"
node tests/mend_ui.cjs
node tests/swing_ui.cjs
node tests/mend_panel.cjs
```

The release checks used Chromium through Playwright 1.59.1 and WebKit through 1.65.2. Set `MEND_WEBKIT_PACKAGE` to an alternate absolute Playwright package path to use two versions.
