# Install Storyleaf v1.1.0

[简体中文](INSTALL.md) · [Download the GitHub release](https://github.com/wu702/Storyleaf/releases/tag/v1.1.0)

Download `Storyleaf-1.1.0-desktop.zip` for a computer or `Storyleaf-1.1.0-android.zip` for Android. Both contain the same bilingual extension. Unzip it. The resulting `Storyleaf/` folder should directly contain `manifest.json`, `index.js`, `style.css` and `src/`.

| Host | Parent folder for `Storyleaf/` |
| --- | --- |
| SillyTavern 1.19.1 | Usually `data/<user>/extensions/`. If your existing copy lives under `public/scripts/extensions/third-party/`, keep that location. |
| TauriTavern 2.5.1, portable Windows | `data/default-user/extensions/` in the portable data directory. |
| TauriTavern 2.5.1, Android | Normally `/storage/emulated/0/Android/data/com.tauritavern.client/data/default-user/extensions/`. Use your configured data location if you changed it. |

1. Save any unfinished draft, close the host and back up your current `Storyleaf/` folder outside its extension search paths.
2. Put the complete new folder in its place. Keep one active copy, with no nested `Storyleaf/Storyleaf/`. Reopen the host and confirm **叙笺 · Storyleaf v1.1.0** in the extension manager.
3. Configure your usual Chat Completions connection in the host. Open a new solo chat or a chat already managed by Storyleaf. Use the book above the composer to draft a reply. Insert a suggestion, edit it if you like, then use the host's original Send button.
4. Open settings inside the candidate drawer to choose the interface language, batch size or length. Set a voice or give one batch a direction when needed. In Memory, select a viewpoint, open an entry and follow the message number to its source.
5. To roll back, save drafts, close the host, move the new folder aside and restore your backed-up extension. Keep your characters, chats and host settings in their existing data folders.

Compare downloads with the `SHA256.txt` asset if desired. On Windows:

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\Storyleaf-1.1.0-desktop.zip
```

[User guide](README.en.md) · [SillyTavern 1.19.1](https://github.com/SillyTavern/SillyTavern/releases/tag/1.19.1) · [TauriTavern 2.5.1](https://github.com/Darkatse/TauriTavern/releases/tag/v2.5.1)
