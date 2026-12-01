# JSON Workbench

A browser-based JSON editor and line diff tool for comparing and cleaning up JSON
documents side by side.

## Features

- Edit two JSON documents in separate panes
- Live JSON syntax validation and syntax highlighting
- Format JSON with tabs, 2 spaces, or 4 spaces
- Minify JSON
- Sort object keys ascending or descending
- Compare both panes in a line-by-line diff view
- Copy either pane to the other
- Find and replace text, with optional case sensitivity
- Paste from and download JSON to the local system
- Show line counts and JSON parsing errors

## Running the App

JSON Workbench has no build step or external dependencies.

Open `index.html` directly in a modern browser, or serve the project directory
with a local static server:

```powershell
python -m http.server 8000
```

Then visit [http://localhost:8000](http://localhost:8000).

Serving over `localhost` is recommended when using the clipboard paste action,
because clipboard access may require a secure browser context.

## Online 
[https://json-workbench.himeer.workers.dev](https://json-workbench.himeer.workers.dev)

## Usage

1. Enter or paste JSON in the left and right panes.
2. Use **Format**, **Minify**, **Sort A-Z**, or **Sort Z-A** to transform a pane.
3. Select **DIFF** to compare the documents.
4. Use the arrow buttons between the panes to copy content in either direction.
5. Use **Paste** or **Download** to import or export JSON as `left.json` or
   `right.json`.

## Privacy

JSON entered into this app stays in the browser. It is not uploaded or sent to
an external service.

## License

See [LICENSE](LICENSE).
