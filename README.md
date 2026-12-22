# JAM AI Prompt Library

## Overview

JAM AI Prompt Library keeps the instructions you reuse in AI chats on your computer. Save a prompt once, leave blanks for the details that change and fill them in each time you copy it. You can also compare earlier drafts or put several prompts in order with **Story Mode**.

The library works offline. You decide what to paste into a chat and when to send it. Your entries stay on this computer unless you share them or [move a backup](#back-up-or-move-your-library).

New here? [Check the requirements](#system-requirements) and [install the app](#installation) first. Already have a library? [Follow the upgrade steps](#upgrade-without-losing-your-library) before opening a new copy.

## Getting Started

Open **AI Prompt Library Offline.exe** on Windows or run `./jam-ai-prompt-library` in the extracted folder on Linux. A new library comes with six examples. Try **Research brief** to see how a blank works.

1. In **Prompt Mode**, select **Research brief** in the list on the right. You can also press **Ctrl+K** and search for its title.
2. Open the **Prompt** tab. The highlighted `{{topic}}` marks the part you can change each time.

   ![Research brief with the topic highlighted and Fill & Copy below the prompt](docs/screenshots/library.png)

3. Below the prompt, select **Fill & Copy**. Enter `urban gardens` under **topic** and choose **Copy filled text**.
4. Paste with **Ctrl+V** in a text editor or chat. The first sentence should read “Build a short research brief on urban gardens.”

![Fill & Copy with urban gardens entered as the topic](docs/screenshots/fill.png)

The saved prompt still says `{{topic}}`. Try it again with a different subject. To copy the original wording, including the braces, choose **Copy prompt**.

Save your edits before you leave. Close the desktop window or select **End**. In browser mode, **End** stops the library for everyone connected. Closing the tab leaves it running.

## How to Use

### Write a prompt you can reuse

1. Select **New prompt** and give it a title, such as `Garden notes`. You can leave **Category** and **Folder** blank.
2. On **Prompt**, write `List three herbs for a {{location}}. Explain how often to water each one.`
3. If you used another instruction to create this prompt, save that instruction on the **Template** tab. You can leave this tab empty.
4. Select **Save prompt**. Return to **Prompt**, choose **Fill & Copy** and enter `sunny balcony` for **location**.

Put double braces around any words you want to replace. If you use `{{location}}` twice, the app asks once and fills both places. You can use several different names in one prompt.

Choose **Edit** to improve the original. To try a variation, choose **Save as a new prompt**, give the copy a different title and save it. The copy starts its own history.

### Find and organize prompts

Press **Ctrl+K** and type a few words. Search includes titles, categories, folder names, prompts, templates and earlier versions. If you find a match but can’t see the words in the current prompt, check **Template** and **Version history**. The copy icon beside a search result copies the current main prompt.

- Select the **star** to add a prompt to **Favorites**. Use the **pin** to keep it at the top. Open **All prompts** to see **Favorites**, **Pinned** or **Trash**.
- Open **Folders** or **Categories** and choose **+** to create one. For example, keep one folder per project and use a category such as **Research** across projects.
- Drag a prompt into a folder or right-click it and choose **Move to folder**. Drag it onto **All prompts** to take it out of its folder. Select **Include subfolders** to see everything inside a folder and its nested folders.
- Clear the search before browsing a folder. Choose **Recent**, **Title** or **Oldest** to sort the list. For more actions, select **…** above a prompt or focus a list item and press **Shift+F10**.

### Compare drafts and recover earlier wording

Open **Prompt** or **Template** and select **Version history**. Each tab keeps its own versions. Select an earlier entry and choose **Compare**. Use **Compare with** to pick the other version.

![Garden notes comparing a first draft about plants with a revision about herbs and watering](docs/screenshots/history.png)

In this example, the first draft asks for three plants. The revision narrows the request to herbs and adds a question about watering. Turn on **Show whitespace** to see changes to spaces, tabs and line endings.

- **Name version** gives a draft a label you’ll recognize later.
- **Copy version** lets you try the old wording without changing the current prompt.
- **Restore version** makes the selected wording current and keeps the intervening versions.

To remove a regular prompt, choose **… → Move to Trash**. You have **30 days** to open **All prompts → Trash**, select the entry and choose **Restore prompt**. After that, the app permanently removes the prompt, its template and both histories from the library. Older backups may still contain them.

### Put several prompts in order

Use **Story Mode** when the sequence matters. For example, a rooftop garden story could start with an empty roof, show neighbors planting herbs and finish with a shared supper.

1. Choose **Story Mode → New story**, enter a title and select **Create story**.
2. Choose **Add prompt**. Enter an optional scene title and the prompt text. Press **Ctrl+Enter** in the text box to save. Repeat for each scene.
3. Select a title in **Outline** to jump to that scene. Drag its dotted handle or use the arrows above a prompt to move it.

   ![The rooftop garden in Story Mode with three prompts and a numbered outline](docs/screenshots/story.png)

4. To copy just the planting and supper scenes, choose **Copy range**. Enter `2` under **From prompt** and `3` under **Through prompt**. Choose whether to include numbers and titles, then select **Copy range** again.
5. Select **Prompt Mode** to return to the regular library.

**Stories and scenes skip Trash.** If you delete one by accident, select **Undo last change** immediately. Another change, a reload or closing the app can make that option unavailable.

### Adjust the text and colors

Use **Zoom** beside **Prompt Mode** to resize the title, prompt, template and story text together. Choose **125%** for larger text, **80%** to fit more or **100%** to reset. The range is **50% to 200%**. Buttons and list entries stay the same size.

Choose **Move sidebars left** below the list to swap sides. On a narrow screen, select **Prompts** to return to the list.

Use the **sun or moon** to switch between light and dark. Open the **palette** to choose one of 22 color schemes. Select a preview to apply it immediately.

![Themes with System Default selected above the built-in color schemes](docs/screenshots/themes.png)

Choose **System Default** or hold **Shift** while clicking the sun or moon to follow your device again. High contrast takes priority. The desktop app and each browser profile remember their own appearance and zoom.

### Back up or move your library

1. Save open edits. In **Prompt Mode**, choose **Export** below the list. On the Linux desktop, choose a new filename in a writable local folder.
2. Check that the `.json` file was saved. Keep a private copy outside the app folder. It includes prompts, templates, histories, folders, categories, stories and entries still in Trash. Drafts and appearance settings stay on the device.
3. To move to another computer, transfer the file privately. Open the destination library, export its contents for safekeeping, then choose **Import** and select the file you transferred.
4. Review the filename and counts. Choose a mode below and select **Import JSON**.

| Choice | What happens |
| --- | --- |
| **Merge with library** | Keeps existing entries and adds imported ones. If a prompt or story changed in both copies, you may see two versions as separate entries. |
| **Replace library** | Overwrites the whole library, including stories and histories. Check your backup before ticking the confirmation box. |

The app saves a recovery copy in the library’s `backups` folder before an import. Keep a separate backup in case you lose access to the computer. For exports over **64 MB**, use the [large backup instructions](#my-backup-is-over-64-mb).

### Use the browser library from another device

If you already use Tailscale, you can use [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) to reach the browser library from a second device on your private network. The host computer must stay awake with the browser library running.

**Anyone who can reach the shared address can read, change, export or stop the library.** There’s no separate library sign-in. Check who has access before sharing. If you only need a copy on another computer, use **Export** and **Import** instead.

## System Requirements

You need an internet connection to download the app and any missing software. Keep the library on a local drive where you can save files.

| System | Desktop app | Browser mode |
| --- | --- | --- |
| Windows x64 | .NET Framework 4.x. The portable ZIP includes the desktop runtime. | Windows PowerShell 5.1, Node.js 22 or newer and a current browser such as Edge. |
| Linux | Python 3.9 or newer, Node.js 22 or newer, GTK 4.10 or newer, PyGObject, WebKitGTK 6.0 and Soup 3. | Python 3.9 or newer, Node.js 22 or newer and a default browser. |

Linux testing used 64-bit Linux. If you need Node.js, choose a supported **LTS** version from the [Node.js download page](https://nodejs.org/en/download).

## Installation

Open the [latest JAM AI Prompt Library release](https://github.com/JramJAM/AI-Prompt-Library/releases/latest). Under **Assets**, choose the application download for your system. Skip the **Source code** archives and the separate **FFmpeg source** ZIP when installing.

### Windows

1. Download the **JAM AI Prompt Library Windows ZIP**.
2. Right-click the ZIP, choose **Extract All** and select a new folder under **Documents**.
3. Open **JAM AI Prompt Library** and double-click **AI Prompt Library Offline.exe**. Keep it beside the **App** folder. The offline guide is in `App\README.md`.

For browser mode, double-click `App\Start AI Prompt Library.cmd`. Both launchers share the library in that copy of the app.

### Linux

1. Download the **JAM AI Prompt Library Linux TAR.GZ** and extract the entire archive into your home folder.
2. Open the extracted **JAM AI Prompt Library** folder. It contains the launcher, the `App` folder and this guide in `README.md`.
3. Right-click an empty part of the folder and choose **Open in Terminal** if available. Run the command for the option you want.

| To do this | Run this command |
| --- | --- |
| Open the desktop app | `./jam-ai-prompt-library` |
| Open the same library in your browser | `./jam-ai-prompt-library --browser` |
| Add or update the applications menu shortcut | `./jam-ai-prompt-library --install` |
| Remove just the shortcut | `./jam-ai-prompt-library --uninstall` |

After installing the shortcut, look for **JAM AI Prompt Library** in the applications menu. Keep the extracted folder in place. On either system, try the [first sample prompt](#getting-started) once the app opens.

### Upgrade without losing your library

**Save your edits, export a backup and check the file first.** Select **End** in browser mode and close the desktop app. Keep the old folder intact and extract the new download into a separate folder.

- **Windows on the same PC** — Before opening the new copy, copy the entire old `App\data` folder into the new `App` folder. This brings over your library and desktop profile. If the destination already has data, leave both folders intact and use **Import → Merge with library**.
- **Linux under the same account** — Open the new copy to use your existing library. If you use a shortcut, run `./jam-ai-prompt-library --install` from the new folder.
- **Another computer** — [Transfer and import your export](#back-up-or-move-your-library). Keep each computer’s live library on its own drive.

Check your prompts, versions, stories and settings before retiring the old copy. If anything is missing, close the new copy and keep your original folder and backup.

## Troubleshooting

### I see the six examples instead of my prompts

On Windows, check that you opened the right extracted folder. Each copy has its own library. On Linux, check the user account. In either case, clear the search and select **All prompts** before importing anything.

| Default location | Windows | Linux |
| --- | --- | --- |
| Library folder | `App\data` inside your extracted copy | `~/.local/share/jam-ai-prompt-library` |
| Browser server log | `server-error.log` in the library folder | `~/.local/state/jam-ai-prompt-library/server-error.log` |

Look for `library.json` in the library folder. On Linux, press **Ctrl+L** in your file manager and paste the folder path. The `~` stands for your home folder. Browser drafts and preferences belong to the browser profile you used.

### The launcher or browser won’t open

- **Windows** — If the executable or **App** folder is missing, extract the full ZIP again into a new folder. Keep the old copy safe.
- **Linux** — If you see “Permission denied,” run `chmod +x jam-ai-prompt-library` in the extracted folder. For missing desktop components, check your package manager for `python3-gi`, `gir1.2-gtk-4.0` and `gir1.2-webkit-6.0`. You can use `--browser` while you set up the desktop.
- **Linux can’t find Node.js** — Run `node --version` to check the version. If you installed Node.js separately, run `./jam-ai-prompt-library --install --node "/path/to/bin/node"` with the actual full path. Use the same `--node` option with `--browser` if needed.
- **Browser** — Run the browser launcher again and open `http://127.0.0.1:8765/` on that computer. If another library is using the port, save your work there and select **End**. If the problem persists, check the server log above.

### I closed the app while editing

Reopen the same desktop copy or use the same browser profile and address. If **Recover unfinished edit** appears, select your draft and choose **Resume editing**. If a save was interrupted, copy your unfinished text somewhere private and check the latest saved version before trying again.

### Export or import fails

Finish any open edit and check free space. Export to a new filename in **Documents** before copying it to another drive. For import, choose an unmodified JSON file created by **Export**. Leave room for the recovery copy as well.

### My backup is over 64 MB

**Import** accepts files up to 64 MB. A larger export can restore a whole library without merging. Close both modes first and keep the original export safe.

1. On Windows, extract a fresh copy and create an empty `App\data` folder before opening the app. On Linux, make a private backup of your library folder, rename the original folder to an unused name and create an empty folder at its former path.
2. Put a **copy** of your trusted export in the empty library folder and name the copy `library.json`.
3. Open the app and check your entries. Keep the original library and export until you’ve verified the restored copy.

### The app can’t read library.json

Close both modes and copy the entire library folder somewhere private. Keep the damaged file under a different name. Copy a known good export or a file from `backups` into the library folder as `library.json`, then reopen the app. If you have no known good copy, keep all the files, including any starting with `library.json.next`, for recovery.

---

The Windows desktop app uses [FFmpeg](https://ffmpeg.org/) under the GNU LGPL 2.1. See `App\ThirdParty.md` for notices. The matching Windows FFmpeg source ZIP is under **Assets** on the [latest release](https://github.com/JramJAM/AI-Prompt-Library/releases/latest). For an older copy, use the source from the release you installed.

Third-party components keep their own licenses. The software license does not apply to your saved prompts or stories.

This software is source-available under the [MIT License with Commons Clause v1.0](LICENSE).
