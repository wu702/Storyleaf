# Install Storyleaf and write your first draft

[简体中文](INSTALL.md)

This guide is for Storyleaf **1.0** (extension version `1.0.0`). You need SillyTavern 1.18.0 or TauriTavern 2.5.0 and a working **Chat Completions** model connection in the host. For your first run, turn off streaming and start an ordinary one-on-one character chat. The quoted Chinese labels below match the extension UI.

## 1. Download and extract

| Device and host | Package |
| --- | --- |
| SillyTavern on a computer or TauriTavern Portable on Windows | [Storyleaf-1.0.0-desktop.zip](https://github.com/wu702/Storyleaf/releases/download/1.0/Storyleaf-1.0.0-desktop.zip) |
| TauriTavern on Android | [Storyleaf-1.0.0-android.zip](https://github.com/wu702/Storyleaf/releases/download/1.0/Storyleaf-1.0.0-android.zip) |

Extract the ZIP. The `Storyleaf/` folder should directly contain `manifest.json`, `index.js`, `style.css`, and `src/`. If you already use Storyleaf, export or back up the chats and metadata you plan to use. Close the host and move the old `Storyleaf/` folder outside its extension folders.

## 2. Install the extension

Copy the whole `Storyleaf/` folder into the extension directory for your host. Keep one installed copy per host.

| Host | Where to put `Storyleaf/` |
| --- | --- |
| SillyTavern 1.18.0 | `data/<user>/extensions/` under the host directory. The default user is `default-user`. Administrators can also use the global directory `public/scripts/extensions/third-party/`. [SillyTavern extension docs](https://docs.sillytavern.app/for-contributors/writing-extensions/) |
| TauriTavern 2.5.0 Portable on Windows | `data/default-user/extensions/` under the active portable data directory. |
| TauriTavern 2.5.0 on Android | `default-user/extensions/` under the app's data folder. If you have changed that folder, use the location configured in the app. [TauriTavern 2.5.0 release](https://github.com/Darkatse/TauriTavern/releases/tag/v2.5.0) |

In the official Android build, the manifest ends up at the path below. Copy the folder with a file manager that can write to the app's data directory. If you already use ADB, check the device and destination with `adb devices` and `adb shell ls` before copying the extracted folder.

```text
/sdcard/Android/data/com.tauritavern.client/data/default-user/extensions/Storyleaf/manifest.json
```

Open the host again and confirm **叙笺 · Storyleaf 1.0** is enabled in the extensions manager. Its extension version is `1.0.0`.

## 3. Insert your first suggestion

1. Select a character and **start a new one-on-one chat**. Send a message and wait for a normal reply. For example, try “Where should I meet you after the tide goes out tomorrow?”
2. Find the Storyleaf bar directly above the chat box. **Click the arrow on the far right** to expand it. Under 「候选方向」 (Suggestion direction), choose 「顺势」 (Follow the scene) and click 「生成候选」 (Generate suggestions).
3. On a card you like, click **「插入」 (Insert)**. The status reads 「已插入草稿」, and the card text appears in the chat box. Edit the draft and send it using the host's Send button when you are ready.

![The Insert button on the first suggestion has placed its text in the chat box.](docs/images/01-candidates.png)

You can continue an existing chat already managed by Storyleaf. Older chats outside Storyleaf keep their existing behavior. If the bar is missing in a new chat, check that Storyleaf is enabled and that the folder and manifest are in the correct location. If no suggestions appear, check that a normal character reply works with your current Chat Completions connection, then read the message in the Storyleaf panel.

## 4. Find settings, Director, and Memory

- **Settings.** Click the text **「叙笺」** at the far left of the bar above the chat box. It opens Settings even when suggestions are collapsed. Set the suggestion count, length, and amount of character evidence here. For output limits or ongoing writing style, expand 「输出上限与长期文风」.
- **Director.** Expand the panel, set 「候选方向」 to 「导演」, describe where the scene should go, and generate suggestions.
- **Memory.** Click 「记忆」 on the right of the bar. Choose a section and a view from the 「栏目」 menu. For example, choose 「人物 → 心境与打算」 (Characters → Feelings and plans), select a perspective under 「谁的视角」, then expand a record to see the original quote and message number.

![Storyleaf Settings with dropdowns for character evidence, suggestion count, and length.](docs/images/04-settings.png)

On a phone with larger text, 「返回」 takes you back to where you were in the chat before opening Memory. On very narrow screens the draft box and host controls can take up separate rows.

See the [Director and Memory screenshots](README.en.md#direct-the-next-turn) for more examples.

## Restore an earlier version

Close the host, move the current `Storyleaf/` out of the extension directory, and put your backup there. Restart the host and check the version. To restore the previous memory state, also restore the chat and its metadata from the same backup. Save any newer messages you want to keep before restoring the old chat.

## Optional download verification

Download [SHA256.txt](https://github.com/wu702/Storyleaf/releases/download/1.0/SHA256.txt) from the [1.0 release](https://github.com/wu702/Storyleaf/releases/tag/1.0). In the folder that contains the ZIP, run one of the commands below and compare the hash with the line for **that exact filename**. For the Android package, substitute `Storyleaf-1.0.0-android.zip`.

**Windows PowerShell**

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\Storyleaf-1.0.0-desktop.zip
```

**macOS or Linux**

```sh
shasum -a 256 Storyleaf-1.0.0-desktop.zip
# On Linux, sha256sum also works.
```
