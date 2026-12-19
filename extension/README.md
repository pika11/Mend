# Mend · Tiny Python Repairs

Try eight small edits to a failing script. If the model misses a rule, show it one change. Then turn the model off and try the rule on a different file.

Research preview for desktop VS Code 1.92+ with local Python 3.9+. It runs offline on demand. There is no account, API key, pip install or model download. The 123,027-parameter editor and its 211 learned operations are bundled. This is an experimental ranking tool. **Every suggestion is untested.** It will suggest changes even to a correct program.

## First minute

1. [Download the VSIX from GitHub](https://github.com/pika11/Mend/releases/download/v0.1.0/mend-local-0.1.0.vsix). Use **Extensions → … → Install from VSIX…** to open the local package. Start a fresh window if you prefer isolated scratch tabs.
2. In the Command Palette, choose **Mend: Open the Teaching Example**. It creates an unsaved Python scratch tab. Each take lasts 90 seconds. Inspect the model’s suggestions.
3. Choose **Add `* 3 // 2` and learn** to supply the worked conversion to whole minutes. This edit comes from the example. It is deliberately missing from the model's menu.
4. Choose **Try with the model off**. A second scratch tab uses a different variable. Compare **Lessons only** with **Model only**. With seven clips, the correct whole-minute count is ten.
5. Choose **Apply edit** to see the change in the second tab. Use Undo in that editor to reverse it. Remove the lesson, or close the Mend panel to forget all lessons. You can discard both example tabs.

## Try your own change

Open a small, syntactically valid local Python file or Python scratch tab. Use the tools icon or **Mend: Suggest a Python Repair**. Each panel is tied to the named document. Click a suggestion to preview it, then **Find in script** or **Apply edit**. A change to the file invalidates the previous suggestions. Use **Refresh** to recalculate.

Choose **Start teaching**, make one change by hand and click **Learn my edit**. Alternatively, apply a suggestion and choose **Keep this edit as a lesson**. Run Mend again on another file in the same window and compare the modes.

- **Together** tries matching lessons and fills remaining places with model proposals.
- **Model only** ignores your examples.
- **Lessons only** matches symbol patterns in nearby code. It skips neural inference entirely.

A lesson holds a small before/after pattern and nearby symbols. It does not retrain the weights. Examples can carry the wrong assumption into a new script, even when the syntax fits. Verify the preview and test the result independently.

## Boundaries

- One to 1,024 characters, up to 256 tokens. Use ASCII code. Comments may include other characters. Some Python constructs, changes to comments or formatting, new literal values and new identifiers are unsupported. Only one contiguous change of at most ten symbols on each side can become a lesson.
- Mend proposes local edits and short blocks. It does not read problem statements or run your script. It never requests a save. Normal VS Code features, including Auto Save, undo, backups, sync and other extensions, follow your settings.
- The extension uses no network or telemetry. It passes the selected document to its bundled Python helper on standard input. It keeps the current review, a teaching snapshot if needed and up to 24 lessons in memory. Lessons can affect any script explicitly reviewed in this window. **Mend: Forget This Session** or closing the panel clears that state. Scratch tabs and edits remain in VS Code.
- If Python cannot be found, set **Mend Local › Python Path** in User Settings to an absolute path to a trusted local Python executable. The default is `python3`, or `py -3` then `python` on Windows. VS Code for the web, virtual workspaces and remote files are outside this preview.
