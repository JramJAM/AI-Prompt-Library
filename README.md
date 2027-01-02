# JAM Prompt Library

## Overview

JAM Prompt Library keeps the instructions you reuse in AI chats on your computer. Save a prompt once, leave blanks for the details that change and fill them in each time you copy it. You can also compare earlier drafts or put several prompts in order with **Story Mode**.

Your library starts on this computer and works offline. You decide what to paste into a chat and when to send it. To work on more than one computer, you can [share a single library file](#share-a-library-file) or [move a backup](#back-up-or-move-your-library).

New here? [Check the requirements](#system-requirements) and [install the app](#installation) first. Already have a library? [Follow the upgrade steps](#upgrade-without-losing-your-library) before opening a new copy.

## Getting Started

Open **JAM Prompt Library.exe** on Windows or run `./jam-prompt-library` in the extracted folder on Linux. A new library comes with six examples. Try **Research brief** to see how a blank works.

1. In **Prompt Mode**, open **Library** if it’s hidden, look under **Work** and choose **Research brief**. Click the folder name to expand it if needed. You can also press **Ctrl+K** and search for the title.
2. Open the **Prompt** tab. The highlighted `{{topic}}` marks the part you can change each time.

   ![Research brief with the topic highlighted and Fill & Copy below the prompt](docs/screenshots/library.png)

3. Below the prompt, select **Fill & Copy**. Enter `urban gardens` under **topic**. Check the preview as you type, then choose **Copy filled text**.
4. Paste with **Ctrl+V** in a text editor or chat. The first sentence should read “Build a short research brief on urban gardens.”

![Fill & Copy with urban gardens entered as the topic](docs/screenshots/fill.png)

The saved prompt still says `{{topic}}`. Choose **Clear values** to try a different subject. To copy the original wording, including the braces, choose **Copy prompt**.

Save your edits before you leave. You can close the desktop window at any time. If you've [started browser access](#use-the-same-library-in-a-browser), choose **Stop Server** when you want to end it. Closing a window or browser tab leaves the server running.

## How to Use

### Write a prompt you can reuse

1. Choose **+** beside the open tabs or **New** in the library and give the prompt a title, such as `Garden notes`. You can leave **Category** and **Folder** blank.
2. On **Prompt**, write `List three herbs for a {{location}}. Explain how often to water each one.`
3. If you used another instruction to create this prompt, save that instruction on the **Template** tab. You can leave this tab empty.
4. Select **Save prompt**. Return to **Prompt**, choose **Fill & Copy** and enter `sunny balcony` for **location**.

Put double braces around any words you want to replace. If you use `{{location}}` twice, the app asks once and fills both places. You can use several different names in one prompt.

Choose **Edit** to improve the original. To try a variation, choose **Save as a new prompt**, give the copy a different title and save it. The copy starts its own history.

### Find and organize prompts

Open several prompts and switch between them using the tabs across the top. The **×** closes a tab and leaves the saved prompt in your library. Choose **Library** to hide or show the list.

Press **Ctrl+K** and type a few words. Search includes titles, categories, folder names, prompts, templates and earlier versions. If you find a match but can’t see the words in the current prompt, check **Template** and **Version history**. The copy icon beside a search result copies the current main prompt.

Select **Folders** to return from a list of results to the folder tree. Click a folder to open or close it. The number beside it includes prompts in its subfolders.

- Choose the folder icon with a **+** beside **Folders** to create a folder. For a folder inside another one, open **…** beside the parent and choose **New subfolder**.
- Drag a prompt onto a folder to move it. Drag it onto **All prompts** to take it out of a folder. You can also right-click a prompt and choose **Move to folder**.
- To see one folder as a list, open **…** beside it and choose **View folder prompts**. Tick **Include subfolders** to include the folders inside it.
- Select the **star** above a prompt to add it to **Favorites**. The **pin** keeps it near the top of a list. Use **Filter and sort prompts** beside the search box to see pinned prompts, create categories or change the sort order.
- Open **Library actions** (**…** beside **New**) to expand or collapse all folders. **Show selected prompt** opens the folders leading to the prompt you're reading.

Right-click a prompt or folder for more options. With the keyboard, focus the item and press **Shift+F10**.

### Give the editor more room

On a wide screen, choose **Library** beside the tabs to show or hide the list. It starts closed. When you reopen the same desktop or browser profile, the list returns to the state you left it in. Each profile remembers this separately, even when several computers share a library.

Open **Library actions** and choose **Move sidebars left** to switch sides. Choose **Pop out sidebar** to move the library index into a separate window. You can search, browse folders or follow a story outline there while the main window shows the selected text. If a dialog is open in the main window, finish it before using the index again. Close the separate window or choose **Dock sidebar** from its menu to bring the list back.

If your browser blocks the new window, allow pop-ups for the library address. On a narrow screen, use **Library navigation** to return to the list.

### Compare drafts and recover earlier wording

Open **Prompt** or **Template** and select **Version history**. Each tab keeps its own versions. Select an earlier entry and choose **Compare**. Use **Compare with** to pick the other version.

![Garden notes comparing a first draft about plants with a revision about herbs and watering](docs/screenshots/history.png)

In this example, the first draft asks for three plants. The revision narrows the request to herbs and adds a question about watering. Turn on **Show whitespace** to see changes to spaces, tabs and line endings.

- **Name version** gives a draft a label you’ll recognize later.
- **Copy version** lets you try the old wording without changing the current prompt.
- **Restore version** makes the selected wording current and keeps the intervening versions.

To remove a regular prompt, choose **… → Move to Trash** above the prompt. You have **30 days** to open **Library actions → Trash**, select the entry and choose **Restore prompt**. After that, the app permanently removes the prompt, its template and both histories from the library. Older backups may still contain them.

### Put several prompts in order

Use **Story Mode** when the sequence matters. For example, a rooftop garden story could start with an empty roof, show neighbors planting herbs and finish with a shared supper.

1. Switch to **Story Mode**, choose **+** beside the tabs, enter a title and select **Create story**.
2. Choose **Add prompt**. Enter an optional scene title and the prompt text. Press **Ctrl+Enter** in the text box to save. Repeat for each scene.
3. Select a title in **Outline** to jump to that scene. Drag its dotted handle or use the arrows above a prompt to move it.

   ![The rooftop garden in Story Mode with three prompts and a numbered outline](docs/screenshots/story.png)

4. To copy just the planting and supper scenes, choose **Copy range**. Enter `2` under **From prompt** and `3` under **Through prompt**. Choose whether to include numbers and titles, then select **Copy range** again.
5. Select **Prompt Mode** to return to the regular library.

Choose **Outline** to show or hide the scene list. Use **Stories** in that panel to open another story in a tab. To find a story by its title, a scene title or words in a scene, press **Ctrl+K**, type your search and press **Enter** to open the first match. Closing a tab keeps the saved story.

**Stories and scenes skip Trash.** If you delete one by accident, select **Undo last change** immediately. Another change, a reload or closing the app can make that option unavailable.

### Adjust the text and colors

Use **Zoom** in the top toolbar to resize the title, prompt, template and story text together. Choose **125%** for larger text, **80%** to fit more or **100%** to reset. The range is **50% to 200%**. Buttons and list entries stay the same size.

A new profile starts with **System Default**, which follows your device as it switches between light and dark. The toolbar shows a **sun** for light and a **moon** for dark.

- Click the toolbar sun or moon to switch between light and dark. If your theme has a linked partner, you’ll switch to the other version of that theme. Otherwise, you’ll get the opposite standard mode.
- Right-click or **Shift+click** the toolbar sun or moon to follow your device again. You can also choose **System Default** in **Color themes**.
- High contrast takes priority. Your theme choice takes effect when high contrast ends.

### Preview and choose a theme

Open **Color themes** with the palette button. A fresh installation offers **System Default**. To see cards like the ones below, [add your own themes](#add-export-or-remove-themes). The examples in these pictures are imported samples.

1. Click the sun or moon on a card to preview its other version. The small **Travel journal** example shows how the search box, selected prompt and **Copy** button will look. Your library stays the same.
2. Click the card itself to apply the version on display. A theme with only one version shows its mode without a preview switch.
3. Choose **Done** to close the picker. Your choice is already saved.

![Color themes with System Default selected and Travel journal previews in different palettes](docs/screenshots/themes.png)

With the keyboard, use **Tab** to reach a preview button and **Space** to switch its sample. When a card has focus, the arrow keys select and apply another card. **Home** selects System Default and **End** selects the last card. Press **Esc** to close the picker.

### Add, export or remove themes

Choose **Color themes → Add/remove themes**. Light and dark versions appear on separate rows in one alphabetical list. Each row shows the file it belongs to. Checking a row selects it for export or removal without changing your colors.

Choose **Add themes…** and select one or more Theme Builder JSON files. You can add individual themes or collections. Select **Close** to return to the cards and apply a theme.

Theme files stay on the computer even when you share a library.

- **Installed themes** can come from an optional `app/assets/JAM Themes.json` inside the extracted application folder. This download leaves it out. If you supply one, reopen **Color themes** to see the change.
- **Personal themes** go into `User Themes.json` in the [library folder](#i-see-the-six-examples-instead-of-my-prompts). The app creates it on the first import that adds a theme. Personal themes still work if the installed file changes or disappears.

Themes can share a name. If a personal theme has the same ID as an installed theme, even with different capitalization, the personal one appears. Importing an unchanged default or an ID already in your personal file skips that entry.

![Strawberry checked in Your themes, with options to export light and dark together or separately](docs/screenshots/theme-manager.png)

| What you want to save | What to choose |
| --- | --- |
| One unpaired theme | Check its row and choose **Export theme…**. |
| A linked pair in one JSON file | Check just one version and choose **Export light and dark together…**. |
| A linked pair in two JSON files | Check just one version and choose **Export light and dark separately…**. This starts both saves in one step. |
| All installed themes in one JSON file | Choose **Export whole collection…**. No selection is needed. |

For several themes, check their rows and choose **Export selected…**. Each linked pair stays together in one file, even if you checked both rows. When saving several files on the desktop, choose one folder. Use an empty folder to avoid filename conflicts. If your browser asks, allow multiple downloads for the library and check that you received every file.

To remove one version, choose **Remove…** beside it. For several, check their rows and choose **Remove selected**. Review the confirmation and choose **Remove**. **Removal edits the file shown on each row.** Removing a personal override reveals the matching installed theme. Removing the active version restores **System Default**.

The desktop and browser use the same files for the same installation and library. Each profile remembers its own choice and zoom. Use **Export whole collection…** to save a separate backup of the visible themes before removing any.

### Share a library file

Use this option to work on the same prompts and stories from two computers. Each computer runs the app and saves directly to one JSON file. You can also use a file on a local drive. For a one-time transfer, [export a backup](#back-up-or-move-your-library).

**Choose a trusted folder.** Anyone with read access can see your prompts, earlier versions, stories and Trash. Give each computer permission to read, create, replace and remove files in that folder. Use a drive that supports exclusive file creation and atomic renames so only one app can save at a time and readers see complete files. Avoid cloud sync folders that keep separate copies on each computer.

1. On the computer with the library you want to share, finish editing and [export a backup](#back-up-or-move-your-library).
2. Open **Prompt Mode → Library → Library actions** (**…** beside **New**) and choose **Shared library**.
3. Select **Create from this library**. Choose **Browse…** and give the file a new name outside the app’s data folder. Select **Create and connect**. If you already have a shared file, skip creation and connect to it instead.
4. On the second computer, open **Shared library**, select **Connect to an existing file**, choose the same file and select **Connect**. The folder may have a different drive letter or mount point here. Connecting keeps this computer’s local entries separate.

![Creating a shared library in a fictional Garden Club folder](docs/screenshots/sharing.png)

On Linux, mount the network folder first. In a browser on the computer running the server, enter the full path instead of browsing. Manage the connection on that computer, even if you also use the app through a remote browser.

**Shared** beside the tabs means changes go to the shared file. The app checks it when you reopen or return to the app, browse the library or start an edit. It leaves the file alone while idle and keeps your draft in place while you type. Each save checks the latest file again. Imports, deletions and moves affect everyone using that file. Themes, drafts and display preferences stay local.

To return to your previous library, finish any edit and choose **Shared → Disconnect**. Both files stay in place. To bring shared changes back to your local library, export the shared library before disconnecting, then import that backup with **Merge with library**.

#### If two people edit at once

The app combines independent changes when it can. For example, you can change a prompt’s title while someone else edits its text. If you both change the same text, or one person deletes an item the other is editing, compare **Your edit** with **Shared version**.

![Two edits to Garden notes, one about herbs and the other about flowers](docs/screenshots/conflict.png)

- **Keep editing** returns to your draft.
- **Save as a copy** keeps the shared version and saves your edit separately. For a story, the copy includes the scene sequence you started with.
- **Discard my edit** drops your draft and shows the shared version. For actions such as deleting an item, you can cancel or use the shared version and review it before trying again.

If you lose the connection, [restore access before saving](#the-shared-library-is-offline-or-busy). The app does not queue offline changes.

### Back up or move your library

1. Save open edits. In **Prompt Mode**, open **Library actions → Export**. On the Linux desktop, choose a new filename in a writable local folder.
2. Check that the `.json` file was saved. Keep a private copy outside the app folder. It includes prompts, templates, histories, folders, categories, stories and entries still in Trash. Drafts, themes and appearance settings stay on the device.
3. To move to another computer, transfer the file privately. Open the destination library, export its contents for safekeeping, then choose **Library actions → Import** and select the file you transferred.
4. Review the filename and counts. Choose a mode below and select **Import JSON**.

| Choice | What happens |
| --- | --- |
| **Merge with library** | Keeps existing entries and adds imported ones. If a prompt or story changed in both copies, you may see two versions as separate entries. |
| **Replace library** | Overwrites the whole library, including stories and histories. Check your backup before ticking the confirmation box. |

The app saves a recovery copy in the library’s `backups` folder before an import. Keep a separate backup in case you lose access to the computer. For exports over **64 MB**, use the [large backup instructions](#my-backup-is-over-64-mb).

### Use the same library in a browser

1. In the desktop app, choose **Start Server**. Open the address shown in your browser on the same computer. The usual address is `http://127.0.0.1:8765/`.
2. The desktop and browser share saved entries. Finish and save an edit in one window before changing the same entry in another.
3. Choose **Stop Server** in either window to end browser access for everyone connected. You can keep using the desktop app offline.
4. To use a stopped browser tab again, start the server in the desktop app and choose **Reconnect** in the tab.

You can also start the server without opening the desktop app. See the [Windows](#windows) and [Linux](#linux) launch instructions below.

### Use the browser library from another device

If you already use Tailscale, you can use [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) to reach the browser library from a second device on your private network. The host computer must stay awake with the browser library running.

**Anyone who can reach the shared address can read, change, export or stop the library.** There’s no separate library sign-in. Check who has access before sharing. If you only need a copy on another computer, use **Export** and **Import** instead.

## System Requirements

You need an internet connection to download the app and any missing software. Keep the app and its private data folder on a writable local drive. A shared JSON file can live on a [compatible network drive](#share-a-library-file).

| System | Desktop app | Browser mode |
| --- | --- | --- |
| Windows x64 | .NET Framework 4.x. The portable ZIP includes the desktop runtime. | A current browser such as Edge. The included server launcher uses the bundled runtime. |
| Linux | Python 3.9 or newer, Node.js 22 or newer, GTK 4.10 or newer, PyGObject, WebKitGTK 6.0 and Soup 3. | Python 3.9 or newer, Node.js 22 or newer and a default browser. |

Linux testing used 64-bit Linux. If you need Node.js, choose a supported **LTS** version from the [Node.js download page](https://nodejs.org/en/download).

## Installation

Open the [latest JAM Prompt Library release](https://github.com/JramJAM/Prompt-Library/releases/latest). Under **Assets**, choose the application download for your system. Skip the **Source code** archives and the separate **FFmpeg source** ZIP when installing.

The downloads have the date in their names. The separate **SHA256SUMS** file lists the checksums for verifying them.

### Windows

1. Download the **JAM Prompt Library-Windows** file ending in `.zip` without **FFmpeg-source**.
2. Right-click the ZIP, choose **Extract All** and select a new folder under **Documents**.
3. Open **JAM Prompt Library** and double-click **JAM Prompt Library.exe**. Keep both launchers beside the lowercase `app` folder. The offline guide is in `app\README.md`.

For browser mode, double-click **JAM Prompt Library Server.bat** and open the address printed in the console. Leave the console open while you use the server. You can press **Ctrl+C** there to stop it. Both launchers use the library in that copy of the app.

### Linux

1. Download the **JAM Prompt Library-Linux** file ending in `.tar.gz` and extract the entire archive into your home folder.
2. Open the extracted **JAM Prompt Library** folder. Keep the launcher beside the lowercase `app` folder. The offline guide is in `app/README.md`.
3. Right-click an empty part of the folder and choose **Open in Terminal** if available. Run the command for the option you want.

| To do this | Run this command |
| --- | --- |
| Open the desktop app | `./jam-prompt-library` |
| Open the same library in your browser | `./jam-prompt-library --browser` |
| Add or update the applications menu shortcut | `./jam-prompt-library --install` |
| Remove just the shortcut | `./jam-prompt-library --uninstall` |

After installing the shortcut, look for **JAM Prompt Library** in the applications menu. Keep the extracted folder in place. On either system, try the [first sample prompt](#getting-started) once the app opens.

### Upgrade without losing your library

**Save your edits, export a backup and check the file first.** Stop the server and close the desktop app. In older versions, use **End** in the browser. Keep the old folder intact and extract the new download into a separate folder.

- **Windows on the same PC** — Before opening the new copy, copy the entire old `app\data` folder (called `App\data` in some versions) into the new `app` folder. You should now have `app\data\library.json`. This brings over the library and desktop profile. If the destination already has data, leave both folders intact and use **Import → Merge with library**.
- **Linux under the same account** — Open the new copy to use your existing library. If you use a shortcut, run `./jam-prompt-library --install` from the new folder.
- **Another computer** — [Transfer and import your export](#back-up-or-move-your-library). To keep working on the same entries, [connect both computers to one shared file](#share-a-library-file).

Check your prompts, versions, stories and settings before retiring the old copy. If you used a shared file, look for **Shared** beside the tabs. A new Windows installation folder has its own connection setting. Choose **Connect to an existing file** to reopen the same JSON file.

Personal themes in `User Themes.json` stay with your local library folder. This version ships without the previous theme collection. If you want to keep colors from the old installation, use **Color themes → Add/remove themes → Export whole collection…** in the old app before upgrading. [Import the exported file](#add-export-or-remove-themes) in the new app. If a selected theme is unavailable, the app follows **System Default**.

## Troubleshooting

### The shared library is offline or busy

Keep any unfinished text somewhere private. Check the network connection, the folder permissions and the filename. Restore the drive or mount, then choose **Retry** if shown or return to the app. Check the saved entry before repeating a save that could not be confirmed. The app will not replace a missing or unreadable shared file with sample entries.

If the file is damaged, close all copies of the app and stop all library servers before restoring a known good backup. Keep the damaged file for recovery. If you need your separate local library while the share is offline, choose **Shared · offline → Disconnect** after protecting your draft.

If the file stays busy, another computer may be saving. Wait and try again. A crash can leave a small lock file such as `Prompts.json.lock` next to `Prompts.json`. **Only remove the lock after confirming that every app and server using that library has stopped on every computer.** Leave the JSON file in place.

### I see the six examples instead of my prompts

On Windows, check that you opened the right extracted folder. Each copy has its own library. On Linux, check the user account. In either case, clear the search and select **All prompts** before importing anything.

| Default location | Windows | Linux |
| --- | --- | --- |
| Library folder | `app\data` inside your extracted copy | `~/.local/share/jam-ai-prompt-library` |
| Browser server log | `server-error.log` in the library folder | `~/.local/state/jam-ai-prompt-library/server-error.log` |

Look for `library.json` in the library folder. On Linux, press **Ctrl+L** in your file manager and paste the folder path. The `~` stands for your home folder. Browser drafts and preferences belong to the browser profile you used.

### The launcher or browser won’t open

- **Windows** — If the executable or `app` folder is missing, extract the full ZIP again into a new folder. Keep the old copy safe.
- **Linux** — If you see “Permission denied,” run `chmod +x jam-prompt-library` in the extracted folder. For missing desktop components, check your package manager for `python3-gi`, `gir1.2-gtk-4.0` and `gir1.2-webkit-6.0`. You can use `--browser` while you set up the desktop.
- **Linux can’t find Node.js** — Run `node --version` to check the version. If you installed Node.js separately, run `./jam-prompt-library --install --node "/path/to/bin/node"` with the actual full path. Use the same `--node` option with `--browser` if needed.
- **Browser** — If the desktop shows **Stop Server**, the server is already running. Hover over the button to see its address. If another library is using the port, save your work there and choose **Stop Server** in that library. Select **Retry Server** in the new desktop window to check again.

### I closed the app while editing

Reopen the same desktop copy or use the same browser profile and address. If **Recover unfinished edit** appears, select your draft and choose **Resume editing**. If a save was interrupted, copy your unfinished text somewhere private and check the latest saved version before trying again.

### Export or import fails

Finish any open edit and check free space. Export to a new filename in **Documents** before copying it to another drive. For import, choose an unmodified JSON file created by **Export**. Leave room for the recovery copy as well.

### A theme is missing or won’t save

If you just upgraded, [check which theme files are in use](#upgrade-without-losing-your-library). Reopen **Color themes** to reload both files after a change in another window. If the selected theme is missing, the app follows **System Default**. In a browser, use the same address and profile to recover your selection.

Each theme file must fit within **16 MiB**. Check that you can write to the file shown on the row and its folder. If the installed file is missing or damaged, you can still import and use personal themes. If both files are missing, the palette offers **System Default** and the toolbar still switches light and dark modes.

To recover a damaged file, close the desktop and stop the server. Keep a private copy of the damaged file. Restore the affected file from your own backup or import the themes again from a saved export.

### My backup is over 64 MB

**Import** accepts files up to 64 MB. A larger export can restore a whole library without merging. Close both modes first and keep the original export safe.

1. On Windows, extract a fresh copy and create an empty `app\data` folder before opening the app. On Linux, make a private backup of your library folder, rename the original folder to an unused name and create an empty folder at its former path.
2. Put a **copy** of your trusted export in the empty library folder and name the copy `library.json`.
3. Open the app and check your entries. Keep the original library and export until you’ve verified the restored copy.

### The app can’t read library.json

Close both modes and copy the entire library folder somewhere private. Keep the damaged file under a different name. Copy a known good export or a file from `backups` into the library folder as `library.json`, then reopen the app. If you have no known good copy, keep all the files, including any starting with `library.json.next`, for recovery.

---

The Windows desktop app uses [FFmpeg](https://ffmpeg.org/) under the GNU LGPL 2.1. See `app\ThirdParty.md` for notices. The matching Windows FFmpeg source ZIP is under **Assets** on the [latest release](https://github.com/JramJAM/Prompt-Library/releases/latest). For an older copy, use the source from the release you installed.

Third-party components keep their own licenses. The software license does not apply to your saved prompts or stories.

This software is source-available under the [MIT License with Commons Clause v1.0](LICENSE).
