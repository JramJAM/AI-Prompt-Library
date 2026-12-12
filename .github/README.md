# JAM AI Prompt Library

## Overview

JAM AI Prompt Library stores reusable prompts on your Windows PC. Fill in details such as a topic or audience, then paste the finished text into your favorite AI chat. You can compare previous versions, restore wording that worked well or arrange prompts into a sequence in **Story Mode**.

The browser and offline desktop app share your saved library when you run them from the same folder.

[Install the app](#installation) · [Try a sample prompt](#getting-started) · [Back up your library](#back-up-or-move-your-library) · [Troubleshooting](#troubleshooting)

## System Requirements

You need internet access for the initial download. Choose one way to run the library.

| Option | What you need |
| --- | --- |
| Browser | Windows, a current web browser and Node.js 22 or newer |
| Offline desktop | Windows (x64), Windows PowerShell 5.1 and the 64-bit .NET Framework 4.x C# compiler for setup |

After setup, the desktop app works without internet access, Node.js or a browser.

## Installation

1. Open [JAM AI Prompt Library on GitHub](https://github.com/JramJAM/JAM-AI-Prompt-Library). You can download the app without signing in.
2. Select **Code** → **Download ZIP**.
3. In File Explorer, right-click the downloaded ZIP and select **Extract All**. Choose a permanent location such as **Documents**.
4. Find the folder containing both `App` and `Start AI Prompt Library.cmd`. Keep them together. From this folder, follow either the [browser](#browser) or [offline desktop](#offline-desktop) steps.

### Browser

1. If you need Node.js, visit the [Node.js download page](https://nodejs.org/en/download). Choose the version marked **LTS** and run the Windows installer (`.msi`).
2. Double-click `Start AI Prompt Library.cmd`. Your browser opens the [local library](http://127.0.0.1:8765/).

### Offline desktop

1. Stay online for this one-time setup. Open the folder containing `App` in File Explorer.
2. Click the address bar, type `powershell` and press **Enter**.
3. Paste this command into PowerShell and press **Enter**.

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\App\tools\Restore-Desktop.ps1
   ```

4. Wait for **Windows desktop ready**. Setup creates `AI Prompt Library Offline.exe` beside `App`.
5. Double-click `AI Prompt Library Offline.exe` to open the app.

## Getting Started

A new library contains six editable examples. Try one before writing your own.

1. Type `Research brief` in the search box and select the matching prompt.
2. On the **Prompt** tab, select **Fill & Copy**.
3. Enter `urban gardens` in the **topic** field and select **Copy filled text**.
4. Paste into your AI chat with **Ctrl+V**. The pasted text uses “urban gardens” in place of `{{topic}}`. Your saved prompt stays unchanged.

Save your work before you exit. Close the desktop window to quit. In the browser, **End** stops the library for everyone connected. Closing just the tab leaves the library running.

## How to Use

### Save and reuse a prompt

1. Select **New prompt** and give it a title. **Category** and **Folder** are optional.
2. On the **Prompt** tab, enter the text you want to reuse. Try `Explain {{concept}} to {{audience}} in three sentences.`
3. If you used another instruction to create this prompt, you can keep it on the **Template** tab.
4. Select **Save prompt**, then open the **Prompt** tab. **Copy prompt** copies the text as written. **Fill & Copy** asks for each placeholder once, even if it appears several times.

Use **Edit** to update the original. **Save as a new prompt** gives you a separate copy with its own version history.

### Find and organize prompts

- Press **Ctrl+K** to search titles, categories, folders, prompt text, templates and earlier versions. The copy icon beside a result copies the current prompt.
- Select **+** beside **Folders** or **Categories** to create one. Drag prompts into a folder or onto **All prompts** to move them out of folders.
- Select the star to add a prompt to **Favorites**. Use the pin to keep it at the top of a list.
- Right-click an item or press **Shift+F10** while it has focus to see more actions.

### Recover a version or a deleted prompt

- To **recover earlier wording**, open **Prompt** or **Template** and select **Version history**. Each tab has its own history. Select an entry to name, compare or copy it. **Restore version** makes that text current and keeps the other versions.
- To **recover a deleted prompt**, open **Trash**, select the prompt and choose **Restore prompt** within **30 days**. After that, the prompt, template and both histories are permanently deleted.

### Build a story

1. Select **Story Mode** → **New story**. Enter a title and select **Create story**.
2. Select **Add prompt**. Give the scene a title if you like, then enter the prompt text. Press **Ctrl+Enter** in the prompt text box to save.
3. Repeat for each scene. Drag a handle or use the up and down arrows to change the order.
4. Use **Copy range** to copy several prompts together. Choose the first and last prompt numbers, then select **Copy range** again.
5. Select **Prompt Mode** to return to your regular prompts.

**Trash only holds regular prompts.** If you delete a story or scene by mistake, select **Undo last change** before making another change.

### Change the appearance

Select the palette icon to open **Themes**. Choose a preview to apply it immediately or **System Default** to follow your device. The sun or moon switches between fixed light and dark modes. The desktop app and each browser profile remember their choices separately.

### Back up or move your library

By default, the app saves your library in `App\data\library.json` on your PC. GitHub does not back up your entries or sync them between computers.

1. Save any unfinished edits, then select **Export** in the sidebar.
2. Keep the downloaded `.json` file somewhere private outside the library folder. It includes prompts, templates, histories, folders, categories, stories and items still in Trash. Drafts and appearance settings stay on the device.
3. To restore the backup, open the library where you want the entries. If you're moving to a new PC, transfer the file there first. Select **Import** and choose the file.
4. Choose one of the following options.

   - **Merge with library** keeps your existing entries and adds the imported ones. If the same prompt or story has changed, you may see both copies.
   - **Replace library** overwrites your entire library, including stories and histories. Make sure you have a backup of the current library before checking the confirmation box.

5. Select **Import JSON**.

To use the same live library on another device, follow the [optional Tailscale instructions](../App/README.md#open-the-app). Keep the host PC awake and the browser library running.

## Troubleshooting

| Problem | What to try |
| --- | --- |
| The browser page won’t open. | Run `Start AI Prompt Library.cmd` again, then open the [local library](http://127.0.0.1:8765/). If startup fails, check that Node.js 22 or newer is installed and look in `App\data\server-error.log` for the error. |
| The desktop launcher is missing. | Follow [Offline desktop](#offline-desktop) to create the launcher. Run the command from the folder containing `App`. |
| Windows launcher build failed. | Try a shorter folder name or move the entire folder directly into **Documents**. Run setup again. |
| Setup reports an incomplete or different Electron runtime. | Close the desktop app. Move only `App\desktop\runtime` out of the library folder and repeat the [desktop setup](#offline-desktop). |
| My saved prompts are missing. | Clear the search and select **All prompts**. If you see only the six examples, check that you opened your original library folder. In browser mode, select **End** before switching folders. |
| I closed the app while editing. | Reopen the same desktop app or browser profile and address. If **Recover unfinished edit** appears, select the draft and choose **Resume editing**. |
| Import fails. | Choose an unmodified `.json` file created by **Export**. The import limit is 64 MB. |
