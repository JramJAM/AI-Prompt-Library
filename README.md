# JAM AI Prompt Library

## Overview

JAM AI Prompt Library stores reusable prompts on your Windows or Linux computer. Fill in details such as a topic or audience, then paste the finished text into your favorite AI chat. You can compare previous versions, restore wording that worked well or arrange prompts into a sequence in **Story Mode**.

The browser and offline desktop app share your saved library on the same computer. On Windows, run both from the same folder. On Linux, use the same user account. You decide where to paste your text. The app does not send it to an AI service.

![Library with the Research brief example selected](docs/screenshots/library.png)

[Install the app](#installation) · [Try a sample prompt](#getting-started) · [Back up your library](#back-up-or-move-your-library) · [Troubleshooting](#troubleshooting)

## System Requirements

**Windows.** Use a Windows x64 PC with .NET Framework 4.x and a folder where you can save files. You need internet access to download the app. The portable desktop app includes its runtime and works offline without installing Node.js or opening a browser.

For optional browser mode, you also need Windows PowerShell 5.1, a current browser such as Microsoft Edge and Node.js 22 or newer. Local browser use works offline after setup.

**Linux.** The desktop app was tested on 64-bit Linux. Both modes need Python 3.9 or newer and Node.js 22 or newer. The desktop window also needs GTK 4.10 or newer, Python GObject bindings and an up-to-date WebKitGTK 6.0 installation. Browser mode uses your default web browser instead. Keep your live library on a local disk. You can work offline after setup.

## Installation

**Already have a library?** Follow [Update without losing your library](#update-without-losing-your-library) before opening a new copy.

### Linux

1. Open the [latest JAM AI Prompt Library release](https://github.com/JramJAM/AI-Prompt-Library/releases/latest). Under **Assets**, download the **JAM AI Prompt Library** file with **Linux** in its name and the `.tar.gz` extension. Skip GitHub’s **Source code** downloads.
2. Extract the entire archive into a folder you plan to keep, such as **Documents**. Open the extracted `JAM AI Prompt Library` folder. It contains the launcher, the `App` folder and this guide in `README.md`.
3. Open a terminal in that folder. In many file managers, you can right-click a blank area and choose **Open in Terminal**. Run one of the following commands.

   | To do this | Run this command |
   | --- | --- |
   | Open the desktop app now | `./jam-ai-prompt-library` |
   | Add a shortcut to your applications menu | `./jam-ai-prompt-library --install` |
   | Open the same library in your default browser | `./jam-ai-prompt-library --browser` |

After adding the shortcut, search your applications menu for **JAM AI Prompt Library**. You can pin it to your favorites if your desktop supports this. Keep the extracted folder in place. In browser mode, select **End** when finished.

If setup reports a missing dependency, see [Troubleshooting](#troubleshooting). For a standalone Node.js installation, use the [official Node.js download](https://nodejs.org/en/download). Choose the Linux **LTS** archive for your processor, extract it to a permanent folder and locate the `node` file inside `bin`. You can run `./jam-ai-prompt-library --install --node "/path/to/bin/node"` with the actual path in quotes. The shortcut remembers that location. Use the same `--node` option with `--browser` if needed.

To remove the menu shortcut, run `./jam-ai-prompt-library --uninstall` in the application folder. Your saved library and preferences stay in your account.

### Portable Windows app

1. Open the [latest JAM AI Prompt Library release](https://github.com/JramJAM/AI-Prompt-Library/releases/latest). Under **Assets**, download the **JAM AI Prompt Library** Windows ZIP. Skip the FFmpeg source ZIP and GitHub’s **Source code** downloads.
2. In File Explorer, right-click the ZIP and choose **Extract All**. Choose a new folder in a location such as **Documents**.
3. Open the extracted `JAM AI Prompt Library` folder. Keep `AI Prompt Library Offline.exe` beside the `App` folder. Double-click the executable to start the library.
4. To read this guide offline, open `App\README.md` in a text editor or Markdown viewer.

The desktop runtime uses [FFmpeg](https://ffmpeg.org/) under the [GNU LGPL 2.1](https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html). For the matching source code, look under **Assets** on the [latest release](https://github.com/JramJAM/AI-Prompt-Library/releases/latest) for the file ending in `-FFmpeg-source.zip`. If you use an older copy, get the source from the release you installed. See `App\ThirdParty.md` for license details.

### Windows browser mode

1. If needed, install the Windows **LTS** version from the [Node.js download page](https://nodejs.org/en/download).
2. In the portable folder, double-click `App\Start AI Prompt Library.cmd`. Your browser opens the [local library](http://127.0.0.1:8765/).

### Windows from source

The **Code** → **Download ZIP** option on the [project page](https://github.com/JramJAM/AI-Prompt-Library) gives you the source files. Extract the entire ZIP. The browser launcher is beside `App` in this copy. To use the desktop app, you can download the [portable Windows app](#portable-windows-app) or follow the source setup below.

#### Desktop setup from source

This option requires Windows PowerShell 5.1 and the 64-bit .NET Framework 4.x C# compiler.

1. Stay online for this one-time setup. Open the folder containing `App` in File Explorer. Setup downloads the Windows desktop runtime and checks it before use.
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

![Fill and Copy with urban gardens entered as the topic](docs/screenshots/fill.png)

Save your work before you exit. Close the desktop window or select **End** to quit the desktop app. On Linux, **Ctrl+Q** also closes the window. The app remembers the size and maximized state. Your Linux desktop decides where to place the window. In the browser, **End** stops the browser library for everyone connected. Closing just the tab leaves it running.

## How to Use

### Adjust the reading view

Select a percentage from **Zoom**, just left of **Prompt Mode**. On a narrow screen, look for the percentage alone. Choose **80%** to fit more text on screen, **125%** to enlarge it or **100%** to return to the default. You can choose from **50%** to **200%**.

Zoom changes the prompt title, prompt or template text and the text of each story step. The list and buttons stay the same size. Your choice follows you between modes and is saved separately in the desktop app and each browser profile.

The prompt list starts on the right. Select **Move sidebars left** below the list to put it on the other side. Select **Move sidebars right** to switch back. On a narrow screen, use **Prompts** to return from the reader to the list.

### Save and reuse a prompt

1. Select **New prompt** and give it a title. **Category** and **Folder** are optional.
2. On the **Prompt** tab, enter the text you want to reuse. Try `Explain {{concept}} to {{audience}} in three sentences.`
3. If you used another instruction to create this prompt, you can keep it on the **Template** tab.
4. Select **Save prompt**, then open the **Prompt** tab. **Copy prompt** copies the text as written. **Fill & Copy** asks for each placeholder once, even if it appears several times.

Use **Edit** to update the original. **Save as a new prompt** gives you a separate copy with its own version history.

### Find and organize prompts

- Press **Ctrl+K** to search titles, categories, folders, prompt text, templates and earlier versions. The copy icon beside a result copies the current prompt.
- Open **Folders** or **Categories** above the list and select **+** beside the heading to create one. Drag prompts into a folder or onto **All prompts** to move them out of folders.
- Open **Folders** and select **Include subfolders** to see prompts from its nested folders. Use the pencil to change a folder’s name or parent. You can also drag a folder to a new location.
- Use **Recent**, **Title** or **Oldest** to sort the list. Open **All prompts** or the menu at the top right to see collections such as **Favorites** and **Trash**.
- Select the star to add a prompt to **Favorites**. Use the pin to keep it at the top of a list.
- Select **…** above the prompt title for more actions, including **Move to Trash**. You can also right-click an item or press **Shift+F10** while it has focus to see more actions. Use the arrow keys, **Enter** and **Esc** to choose or dismiss a command. **Move to folder** also works without dragging.

### Recover a version or a deleted prompt

- To **recover earlier wording**, open **Prompt** or **Template** and select **Version history**. Each tab has its own history. Select an entry to name, compare or copy it. **Restore version** makes that text current and keeps the other versions.
- In **Compare**, choose another version and turn on **Show whitespace** to see spaces, tabs and line endings.
- To **recover a deleted prompt**, open **Trash**, select the prompt and choose **Restore prompt** within **30 days**. After that, the prompt, template and both histories are permanently removed from the live library. Older exports and recovery copies may still contain them.

![Two saved versions compared side by side](docs/screenshots/history.png)

### Build a story

1. Select **Story Mode** → **New story**. Enter a title and select **Create story**.
2. Select **Add prompt**. Give the scene a title if you like, then enter the prompt text. Press **Ctrl+Enter** in the prompt text box to save.
3. Repeat for each scene. Use **Zoom** to change the size of the text in all scenes at once. Drag a handle or use the up and down arrows to change the order.
4. Use **Copy range** to copy several prompts together. Choose the first and last prompt numbers, then select **Copy range** again.
5. Select **Prompt Mode** to return to your regular prompts.

**Trash only holds regular prompts.** If you delete a story or scene by mistake, select **Undo last change** immediately, before making another change, reloading the page or closing the app.

![Story Mode with three scenes and a numbered outline](docs/screenshots/story.png)

### Change the appearance

Select the palette icon to open **Themes**. Choose a preview to apply it immediately or **System Default** to follow your device. The sun or moon switches between fixed light and dark modes. The desktop app and each browser profile remember their choices separately.

You can also use **Shift** while clicking the sun or moon to follow the system again. The desktop app gives priority to Windows contrast themes and supported Linux high contrast settings. On Linux, the app uses your desktop font, display scaling and available accent color. Window borders follow the desktop even when you choose a different theme inside the app. The browser uses the device accent when available and its selection color otherwise. If a saved theme is unavailable, the app uses the system appearance.

![Themes with System Default selected and custom color previews below](docs/screenshots/themes.png)

### Back up or move your library

GitHub does not back up your entries or sync them between computers. Each computer keeps its own settings. Use **Export** and **Import** to move a library.

| Location | Windows | Linux defaults |
| --- | --- | --- |
| Library folder | `App\data` inside the app folder | `~/.local/share/jam-ai-prompt-library` |
| Prompts and stories | `library.json` in the library folder | Same |
| Desktop preferences and drafts | `desktop-profile` in the library folder | Same |
| Window settings and browser server log | Window settings in `desktop-profile`, log in the library folder | `~/.local/state/jam-ai-prompt-library` |

On Linux, enter a folder path in your file manager’s location bar and press **Enter**. In many file managers, **Ctrl+L** opens the location bar. The `~` means your home folder. If you changed the Linux data, state or cache locations, the app follows those locations. Browser preferences and drafts stay in the browser profile.

1. Save any unfinished edits, then select **Export** in the sidebar.
2. In the Linux desktop app, choose a new filename in your home folder. Existing files are protected. Keep the exported `.json` file somewhere private outside the library folder. It includes prompts, templates, histories, folders, categories, stories and items still in Trash. Drafts and appearance settings stay on the device.
3. To restore the backup, open the library where you want the entries. If you're moving to a new PC, transfer the file there first. Select **Import** and choose the file.
4. Choose one of the following options.

   - **Merge with library** keeps your existing entries and adds the imported ones. If the same prompt or story has changed, you may see both copies.
   - **Replace library** overwrites your entire library, including stories and histories. Check the file name and item counts. Make sure you have a backup of the current library before checking the confirmation box.

5. Select **Import JSON**.

Before applying an import, the app saves a private recovery copy in the `backups` folder inside your library folder. These copies stay on this PC. Keep a separate backup somewhere safe in case you lose access to the PC.

### Update without losing your library

**Linux** — Save your edits, export a backup, select **End** in browser mode and close the desktop app. Follow the [Linux download and installation steps](#linux) to extract the new archive into a fresh folder. If you use a menu shortcut, run `./jam-ai-prompt-library --install` from the new folder to update it. Open the app under the same Linux account to reopen your library, even if you previously ran the app from source. Check your prompts, stories and preferences before retiring the old folder.

**Windows**

1. Save open edits, export a backup and check that the downloaded file is present. Select **End** in browser mode and close the desktop app.
2. Keep your old folder intact. Extract the new copy to a different folder and keep the launcher beside `App`. For a source download only, complete [desktop setup](#desktop-setup-from-source) if needed. **Do not start the new copy yet.**
3. On the same PC, copy the entire old `App\data` folder into the new `App` folder. If the destination already has data, stop and use **Export** and **Merge with library** instead of overwriting either folder.
4. Open the new copy. Check your prompts, histories, stories and appearance before retiring the old copy. Desktop preferences and drafts travel with the `desktop-profile` folder inside `data`. Browser settings stay in the same browser profile at the same web address.
5. If anything is missing, close the new copy and reopen the original. When moving to a different PC, transfer a private export and import it there.

### Use the browser library from another device

This optional feature requires Tailscale on both devices. The host PC must be awake with the browser library running. Anyone allowed to reach this address can read, change, export or stop the library. There is no separate library sign-in. Limit access to people you trust.

1. On the host, check your existing [Tailscale Serve settings](https://tailscale.com/docs/reference/tailscale-cli/serve) with `tailscale serve status`. If port 8765 is already assigned, keep your current settings and consult the person who manages your network.
2. To share the local browser library with your private Tailscale network, open PowerShell on Windows or Terminal on Linux and run `tailscale serve --bg --http=8765 http://127.0.0.1:8765`.
3. Open the address printed by Tailscale on your other device. After restarting the host, run the browser launcher again on the host.
4. To remove the forwarding rule you added, run `tailscale serve --http=8765 off` on the host.

## Troubleshooting

| Problem | What to try |
| --- | --- |
| Linux says “Permission denied” when I run the launcher. | In the extracted folder, run `chmod +x jam-ai-prompt-library` to allow the launcher to run. Then try your [launch command](#linux) again. |
| Linux setup reports missing desktop components. | Use your system package manager to install the [required desktop components](#system-requirements). Package names vary by distribution. Common examples include `python3-gi`, `gir1.2-gtk-4.0` and `gir1.2-webkit-6.0`. You can also use `--browser` with Node.js and Python while you resolve this. |
| The Linux shortcut stopped working. | If you moved the app or Node.js, repeat [Linux setup](#linux) in the current folder. Run the launcher in Terminal to see any errors. |
| Linux export fails. | Choose a new name in Documents, then copy the saved file to your backup drive. Some removable or network drives cannot create a protected export directly. |
| The browser page won’t open. | On Windows run `Start AI Prompt Library.cmd` again. On Linux run `./jam-ai-prompt-library --browser`. Open the [local library](http://127.0.0.1:8765/). Check Node.js and look for `server-error.log` in the location listed [above](#back-up-or-move-your-library). |
| The Windows desktop launcher is missing. | For a portable copy, keep the original folder safe and [extract the full ZIP into a new folder](#update-without-losing-your-library). For a source copy, follow [desktop setup](#desktop-setup-from-source). |
| Windows launcher build failed during source setup. | Try a shorter folder name or move the entire folder directly into **Documents**. Run setup again. |
| Source setup reports an incomplete or different Electron runtime. | Close the desktop app. Move only `App\desktop\runtime` out of the library folder and repeat the [desktop setup](#desktop-setup-from-source). |
| My saved prompts are missing. | Clear the search and select **All prompts**. If you see only the six examples, check your Windows application folder or Linux user account. In browser mode, select **End** before switching folders. |
| I closed the app while editing. | Reopen the same desktop app or browser profile and address. If **Recover unfinished edit** appears, select the draft and choose **Resume editing**. |
| The library changed in another window, or a save was not confirmed. | Keep your edit open and copy any unfinished text somewhere private. Check the current version before saving again. If someone changed the original, the app may offer to save your edit as a new prompt. |
| The app cannot read the library file. | Close both modes. Copy the entire [library folder](#back-up-or-move-your-library) somewhere private. Keep the damaged original under a different name. Copy a known good export or a recovery file from `backups` into your library folder and name the copy `library.json`. Reopen and check the contents. Without a known good backup, keep all files, including files starting with `library.json.next`, for recovery. |
| My theme or draft does not stay saved. | Check free disk space and browser storage permissions. Avoid private browsing for drafts. Save important work and export it before closing. |
| Another library is using the port. | Return to the original browser library, save your edits and select **End** before changing folders. Leave unrelated programs running until you know which program is using the port. |
| Import fails. | Choose an unmodified JSON file created by **Export**. Files up to 64 MB can be imported. Check that the data folder has enough space for a recovery copy. |
| I have a large backup over 64 MB. | Close both modes. On Windows, use a fresh app folder and create `App\data`. On Linux, make a private backup and move the existing library folder somewhere safe before creating an empty folder at its original location. Place a copy of your trusted export in the empty library folder named `library.json`. Open it and check your entries. Keep your original library and the export. This restores the whole backup without merging. |

## License

Copyright © 2026 JramJAM. This version of JAM AI Prompt Library is source-available under [MIT + Commons Clause](LICENSE). The MIT License is subject to the Commons Clause License Condition v1.0. The software comes without warranty.

You may use it personally or internally at a business, study and modify the source, and freely share original or modified copies, including forks and derivative works. Keep the copyright, MIT permission notice and Commons Clause together.

You may not “Sell” the software as defined in the Commons Clause. This includes providing a product or service to others for a fee or other consideration when its value comes entirely or substantially from the software’s functionality. This can include paid hosting, consulting or support.

Earlier versions remain available under the terms that accompanied them. This change does not revoke any rights previously granted.

For the matching code and build scripts, open the [release you downloaded](https://github.com/JramJAM/AI-Prompt-Library/releases) and choose **Source code (zip)** under **Assets**. See `docs/Development.md` in the source archive for build instructions.

Third-party components keep their own licenses. Windows packages include `app/ThirdParty.md` and the runtime notices. This license does not apply to your saved prompts or stories.
