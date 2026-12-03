# Storyleaf · 叙笺

[简体中文](README.md) · [Download v1.2](https://github.com/wu702/Storyleaf/releases/tag/v1.2) · [Installation and first use](INSTALL.en.md)

Storyleaf helps you write your side of a one-on-one story in SillyTavern or TauriTavern. Type and send a message as usual, and the character's next reply can draw on relevant experiences they know about. When you want a few ways to continue, open **Draft replies**, insert a suggestion into the original composer, edit it and send.

## One door, two viewpoints

Robin is visiting Pine House for the first time. From the foyer, Robin can see a wooden door to the west, a bench and a coat rack. Approaching the door, knocking and trying the handle are all possible. Mira lives here and recognizes her parents’ room. Whether the door opens now is a separate fact for both of them.

Open **Map** above the composer and choose a **Viewpoint**. The first screen shows the story position, compass, nearby objects and exits. Select a door to inspect what that person knows about it. Both player drafts and character replies can use the same scene from their respective viewpoints.

<a href="docs/images/map-guest-mobile-en.png"><img src="docs/images/map-guest-mobile-en.png" width="350" alt="Mobile view of the fictional foyer. Robin sees a west-facing wooden door, a bench and a coat rack. Access is unconfirmed."></a>

<details>
<summary>See how the same foyer looks on Mira’s desktop map</summary>

The west door is in the same position and now carries the name “Parents’ room.” Open **Route source** to trace the record.

[![Desktop view of the fictional foyer. Mira recognizes her parents’ room. Both viewpoints show the same nearby furniture and door access.](docs/images/map-resident-desktop-en.png)](docs/images/map-resident-desktop-en.png)

</details>

## Explore a map and its original artwork

- **Walk or browse.** North stays up and east stays right. A door can have a side, a corridor can have an axis, and an entrance can connect at its middle or end. Stairs connect floors. A passage with an unknown bearing remains in the exit list. Open **Explore map** to select a place, layer, floor or building. **Viewing** shows where you are looking. **Return to story position** brings you back to the character.
- **People and objects.** When characters split up, **Memory → Scene** shows the people the current viewpoint can confirm are together. **Last confirmed** keeps earlier sightings traceable. Expand the objects in a room to see descriptions such as “against the west wall” or “on the lower shelf.” Putting something away updates that object. A box that explicitly blocks a doorway can also change the status of that exit.
- **Player reference map.** Browse geography from the character’s primary and additional worldbooks, selected global books, chat and persona bindings, and a character card’s embedded book. Disabled, alternative and inapplicable layouts appear under **Other map states**. Each character learns through familiarity, first-hand observation, reports and maps read in the story. Opening the player reference changes the view only.
- **Original maps.** When a bound book includes supported map artwork, expand **Original maps** in the player reference. Switch pages, fit to width, zoom, or pan at actual size to read the labels. To use your own image and place pins, open **Manage base map** in the reference view. PNG, JPEG and WebP are supported.

A worldbook can describe the layout in plain prose. “Cedar House / first floor: foyer, lounge and study. The north door of the foyer opens onto an east-west corridor. At the east end of the east-west corridor, the north exit opens into the study.” This gives the map a floor, a door side, a corridor axis and an attachment point. If the story establishes only that someone reached the house, the house is the most precise position shown.

## Write a reply

1. Open a new solo chat or continue one already managed by Storyleaf. Open the book above the composer, choose **Follow the scene**, and generate suggestions. You can give this batch a direction such as “Ask who uses the room beyond the door.”
2. Choose **Insert** to place a draft at the cursor. Edit it and send it with the host’s normal button. A turn you type yourself also uses the relevant evidence for the player and the replying character.
3. Open **Reply cue** to guide a later character reply. In **Memory**, inspect commitments, character developments and their source messages. After editing, deleting or regenerating a message, revisit the positions, routes or memories it supported.

In **Settings**, choose English, Simplified Chinese or the host language. You can also set the number and length of drafts, adjust writing style and inspect timing under **Last run**. Narration and the way the player addresses another character have separate controls in each chat. The interface language and the story language are independent.

## Hosts and models

Storyleaf targets ordinary one-on-one Chat Completions chats in SillyTavern 1.19.1 and TauriTavern 2.5.1. A solo story can include a supporting cast. Character replies use the host's character, preset and connection. Drafts, scene reading and memory tasks default to that connection and can use a separate OpenAI-compatible endpoint in Storyleaf settings. Requests count towards the selected provider’s usage. When a passage is ambiguous or a model gets an action wrong, follow the source message and edit the draft.

[Install, upgrade and roll back](INSTALL.en.md) · [Release notes](RELEASES.md) · [Acceptance and reproduction](QA.md) · [Changelog](CHANGELOG.md) · [Credits and licenses](THIRD_PARTY.md)
