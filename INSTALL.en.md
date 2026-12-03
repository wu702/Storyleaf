# Install Storyleaf v1.2

[简体中文](INSTALL.md) · [Download the release](https://github.com/wu702/Storyleaf/releases/tag/v1.2)

## Choose a package

Use `Storyleaf-1.2-desktop.zip` on a computer or `Storyleaf-1.2-android.zip` on Android. Both contain the same bilingual extension. `Storyleaf-1.2-source.zip` includes the source, documentation and tests. The release also provides `SHA256.txt` for checking a download.

| Host | Where to put `Storyleaf/` |
| --- | --- |
| SillyTavern 1.19.1 | Usually `data/<user>/extensions/`. Keep the original location of an existing install under `public/scripts/extensions/third-party/`. |
| TauriTavern 2.5.1, Windows portable | The portable installation’s `data/default-user/extensions/`. |
| TauriTavern 2.5.1, Android | By default, `Android/data/com.tauritavern.client/data/default-user/extensions/` in shared storage. If you selected a custom data location, use the one shown in the app. |

1. Save any unsent draft and close the host. For an upgrade, back up the entire existing `Storyleaf/` folder outside the extension search paths. Use the host’s data backup as well if you want to preserve the chat state at this point.
2. Place the `Storyleaf/` folder from the ZIP in the appropriate directory. Keep one active copy. You should find `Storyleaf/manifest.json`, `Storyleaf/index.js`, `Storyleaf/style.css` and `Storyleaf/src/` directly inside it.
3. Restart the host and confirm that **叙笺 · Storyleaf v1.2** is enabled in the extension manager. Open a new one-on-one chat or continue one already managed by Storyleaf. Older chats that have never used Storyleaf continue with the ordinary host workflow.

## First use

- **Draft or write.** Configure your usual Chat Completions connection in the host. Open **Draft replies** above the composer and select **Generate drafts**. Choose **Insert**, edit the text, and use the original Send button. You can also type the whole turn yourself.
- **Language.** Open the draft drawer, then **Settings → Interface language**. Choose **Follow the host**, **简体中文** or **English**. The story and your writing instructions guide the language of drafts and character replies.
- **Map.** Open **Map** and check **Viewpoint** and **Story position**. Expand **Explore map** to browse. When an attached book or character card supplies artwork, open **Player reference map → Original maps**. **Manage base map** lets you add your own image in the reference view.
- **Connection.** Character replies use the host connection. For a separate model for drafting, review, scene reading or memory, open **Model connection** in Storyleaf settings and choose **Custom OpenAI-compatible API**. Enter the endpoint, model and its credential. The credential lasts for the current page session. Enter it again after reopening the host, or select **Use the host connection** to restore the default.

If a reply requests a matching stock host, check the host version, the one-on-one chat and the Chat Completions settings. Turn off tool calls for ordinary sends and regeneration in a managed chat. On TauriTavern, also turn off Agent mode.

## For worldbook authors

To attach original artwork, add `images` to the book or entry’s existing `extensions.storyleafAtlas` object. Give each page a `title` and `src`. This example uses a PNG already in the host’s image library. Each page can identify its building and floor.

```json
{
  "images": [
    {
      "title": "Pine House, ground floor",
      "src": "/user/images/example-ground-floor.png",
      "building": "Pine House",
      "floor": "Ground floor"
    }
  ]
}
```

Supported PNG, JPEG and WebP files can also be supplied as base64 data URIs. When distributing a book with `/user/images/` addresses, include the corresponding images and their filenames in the host’s library. To mark who knows a worldbook entry, put a tag such as `[叙笺知情:Mira|Robin]` in its comment using the names shown in the story. Wrap author-only text in `[叙笺作者私密]…[/叙笺作者私密]`. Apply the relevant marker at each source that repeats a secret.

## Upgrade or roll back

To upgrade from v1.1 or 1.0, keep the original extension directory name and continue the same managed chat. Character cards, worldbooks and their bindings belong to the host. After editing or removing a source message, reopen **Map** or **Memory** to inspect the affected records.

To restore the previous extension, save drafts, close the host, move the current extension outside the search paths and put your backed-up `Storyleaf/` folder in its original location. To restore chat content changed since the upgrade, use a host data backup from the desired point in time.

[User guide](README.en.md) · [SillyTavern 1.19.1](https://github.com/SillyTavern/SillyTavern/releases/tag/1.19.1) · [TauriTavern 2.5.1](https://github.com/Darkatse/TauriTavern/releases/tag/v2.5.1)
