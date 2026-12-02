# Storyleaf · 叙笺

[简体中文](README.md) · [Download v1.1.0](https://github.com/wu702/Storyleaf/releases/tag/v1.1.0) · [Installation and first use](INSTALL.en.md)

Storyleaf helps you write your side of a one-to-one SillyTavern or TauriTavern story. When a scene stalls, draft a few possible replies, edit one in the original composer and send it in your own words. When you return to a place later, you can look up who you met, which way you went and the message that established it.

## Character replies remember your own typed turns, too

In a chat managed by Storyleaf, type a message in the original composer and press the host's Send button. Before the host generates the normal character reply, Storyleaf selects relevant earlier passages, verified experiences and recent changes that the replying character could know. The host still supplies the character's identity, preset and formatting. Completed exchanges can become evidence for later turns. Editing or regenerating a message invalidates evidence unique to the replaced text. You can use this throughout a chat without ever opening Draft replies.

In a real-model test using a fictional story, Wren and Nico had walked through the East Gallery from the Clock Room. When Nico later reported that the gate was bolted, the character request carried Wren's earlier journey and Nico's new observation separately. Wren replied, “We came through here from the Clock Room, but I only know it from that side. I don't know another way.” The model can still overlook a detail; Memory links back to the source message so you can check it.

## Write your first reply

1. Open a new solo chat, or one already managed by Storyleaf. Select the book above the composer to draft a reply. You can start from the character's opening message.
2. Add an optional direction such as “Ask for directions and leave the shopkeeper's answer open.” Generate suggestions, then insert a card at the cursor. Edit it and use the host's normal Send button. On a phone the drawer folds away after insertion.
3. Use **Reply cue** to guide a later character reply. Open the drawer for candidate settings and language. The interface can follow the host or use English or Simplified Chinese. Changing the interface language leaves the language of your story in your hands.

Automatic point of view waits for a completed exchange and looks for narration written by the player. You can choose a voice manually or keep drafting dialogue straight away. Reviewed cards become available as they pass. Settings show the last batch's timing, refill count and status.

![English Storyleaf 1.1 interface](docs/images/storyleaf-1.1-en.png)

## What each character knows

| In Memory | What you can look up |
| --- | --- |
| Scene | The immediate situation, people and objects in view, and recent events. |
| People | People this viewpoint encountered or heard about, evidence of a meeting, relationships and the last known sighting. |
| Places & routes | Current location, previous visits, places mentioned in conversation, routes taken and changes to a passage. |
| Plans & dates | Promises, their participants, conditions, timing and later outcomes. |

A shop's back gate may have been open yesterday. If only the shopkeeper sees it bolted today, the player could still walk to it. Once the player sees the boards, the next suggestion can take the closure into account. Open the source message to check a detail. Replacing, editing or deleting the source makes Storyleaf reconsider the memories that depend on it.

## Using Storyleaf with the host

- Connect a supported Chat Completions provider in the host. Character replies use the host's character identity, preset and effective overrides. Player suggestions use applicable writing and formatting instructions. Drafting, reviewing and extracting evidence can use model tokens.
- A one-off exception and an explicitly changed decision have different implications. Witnessed events, reported claims and private thoughts have different audiences. Model judgments can still be wrong; edit a suggestion or inspect the cited passage when continuity matters.
- Several people can appear in a solo story. Native group chats and previously unmanaged conversations stay outside the extension's scope.
- Mark author-only material with `[叙笺作者私密]…[/叙笺作者私密]`. World-info comments can restrict an entry to named readers, for example `[叙笺知情:Wren|Mara]`. Apply restrictions at each source that contains a secret.

[Installation and rollback](INSTALL.en.md) · [Release notes](RELEASES.md) · [Acceptance and reproduction](QA.md) · [Credits and licensing](THIRD_PARTY.md)
