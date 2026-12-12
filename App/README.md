# AI Prompt Library

AI Prompt Library runs in your browser and keeps a shared library on the Windows host. The server uses Node.js 22 or later and needs no package installation.

## Open the app

For local use on Windows x64, follow the [one-time desktop setup](../.github/README.md#offline-desktop) after cloning, then double-click **AI Prompt Library Offline.exe** in the project root. It opens a desktop window and reads and writes `App/data/library.json` directly. Close the window or click **End** to exit. The desktop app starts no web server and needs no Tailscale connection, Node.js installation, or separate browser. The desktop runtime lives in `App/desktop/runtime`. Use **Export** and **Import** to transfer personal library content privately between computers.

The browser launcher below starts the separate network-enabled mode. Both modes share saved library content. Desktop preferences and unfinished drafts use the desktop profile in `App/data/desktop-profile`. Closing one mode only ends that mode.

- On the host PC, double-click `Start AI Prompt Library.cmd`, or open [the local app](http://127.0.0.1:8765/) if it is already running.
- On another device connected to your Tailscale network, open the address printed by Tailscale Serve on your host. The host PC must be awake, connected to Tailscale, and running the library. After restarting Windows, run the launcher again.

The server listens on the host's loopback interface. To configure the same tailnet-only access on a different host, start the app there and run the following command. Use the URL printed by Tailscale. [Tailscale Serve CLI reference](https://tailscale.com/docs/reference/tailscale-cli/serve)

```powershell
tailscale serve --bg --http=8765 http://127.0.0.1:8765
```

## Use the library

Right-click a prompt, folder, category, story, or story step to see actions for that item. You can also focus an item and press **Shift+F10**. Use the arrow keys to choose an action, **Enter** to run it, or **Esc** to dismiss the menu. Right-click inside a text field for editing commands such as cut, copy, and paste.

Choose **Story Mode** beside search to open the story list. Create a story with **New story**, then use **Add prompt** to append to its sequence. Press **Ctrl+Enter** in the prompt editor to save. Drag a prompt by its handle and drop above or below another prompt, or use the up and down buttons. Each prompt also has edit, copy, and delete controls. Choose **Prompt Mode** to return to your regular library. JSON backups include both modes.

- **Fill & Copy.** Add placeholders such as `{{topic}}` to a prompt or template. Open its tab and choose **Fill & Copy** to enter values. Repeated placeholders share one field. The filled text goes to your clipboard.
- **Copy a search result.** Use the copy icon beside a result to copy its current main prompt directly.
- **Make a variant.** Choose **Save as a new prompt**, edit the prefilled title or text, and save. The new entry starts its own histories with the current prompt and template and inherits the folder and category.
- **Name a version.** In either tab’s **Version history**, select a revision and choose **Name version**. Use **Rename version** to change the name or clear it. JSON backups include version names.

- **Organize.** Use the plus buttons to create categories and folders. Drag prompts and folders onto another folder to move them, or onto **All prompts** to move them to the library root. You can also choose a destination in the prompt's **Folder** or the folder's **Parent folder** field.
- **Find and reuse.** Search matches words across titles, categories, folder paths, prompt text, templates, and saved versions. **Ctrl+K** focuses search. Use the star to favorite a prompt and the pin to keep it at the top of a collection. Each content tab has its own copy button.
- **Edit and restore.** Use **Prompt** for the main text and **Template** for the initial prompt that generated it. A text change creates a version only in the tab that changed. Each tab's **Version history** can copy, compare, or restore earlier versions. Restoring adds a current version and keeps the existing history. **Show whitespace** in the comparison reveals spaces, tabs, and line endings.
- **Back up.** **Export** downloads the full library as JSON, including both histories. **Import** can merge a backup into your library or replace the whole library. The host stores the live library in `data/library.json`.

The library starts with six editable example prompts.

### Themes and Windows appearance

Open **Themes** using the palette button immediately left of the sun or moon. **System Default** follows the viewing device on a fresh profile. Choose any Modern Color Schemes preview to apply it immediately. Use the arrow keys to move between choices and **Esc** to close. Choose **System Default** to resume automatic updates.

The sun or moon still switches to a fixed light or dark appearance, leaving any custom theme. **Shift**-click it to follow the system again. Existing fixed preferences remain in effect until you change them. Each browser profile remembers its choice for that address. The offline app remembers its own choice. If storage is blocked, changes last for the session. These settings stay out of the library and its exports.

The offline app reads the Windows accent directly. Browsers use the device accent when exposed and otherwise use the browser’s selection color. A custom theme ignores ordinary system mode and accent changes. Windows contrast themes take priority and temporarily suspend the custom colors. Reduced transparency is respected where reported. Native window frames, file pickers, text-editing menus and some control details remain under Windows or browser control. Custom themes display category markers with their own palette while retaining the saved category color names.

Both modes load the same bundled [Modern Color Schemes collection](public/modern-color-schemes.json). To update it, replace that one file with a compatible schema version 2 collection and reload or reopen the library. The picker follows the file’s order and saved IDs. Unusable entries are skipped. An unavailable selection falls back to System Default. The collection works offline without the Modern Color Schemes app.
