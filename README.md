# Quick Portals

![The GM creates a portal in two clicks and a player walks through it](assets/page/two-clicks.webp)

Quick Portals lets a GM link two points on the canvas so tokens teleport between them. Each portal takes two clicks to set up: one for the entrance, one for the exit. The two ends can be on the same Scene or on different Scenes, and you can make the link one-way or two-way.

It builds on Foundry's native Regions. There are no other modules to install.

## Install

In Foundry, open Add-on Modules and click Install Module.

Paste this manifest URL: https://github.com/Aneeqkhan29/quick-portals/releases/latest/download/module.json

Click Install, then enable Quick Portals in your world.

## How to use

As GM, select Regions and choose Create 2-Click Portal. Click point A, then point B. A token that enters one end comes out at the other.

For a portal that crosses Scenes, use Choose another Scene before you click point B.

## Change a portal

Click the A or B mark above a portal. A small bar opens. Press Escape or the cross to close it.

![The bar of a portal](assets/page/bar.webp)

| Button | What it does |
| --- | --- |
| Arrows | Two-way, or one-way from A to B |
| Eye | Players see the portal, or only the GM does |
| Question mark | The player is asked before the token teleports |
| Power | Turns the portal on or off |
| Bin | Deletes both ends |

The arrows, the eye and the question mark are also there while you place a new portal. Your choices are kept for the next one.

A hidden portal still works, so you can use it as a trap. Portals made before version 1.1.0 stay hidden from players until you press the eye.

The radius and the shape (circle or square) of new portals are in the module settings. If you turn off the GM labels there, the A and B marks and the bar are not available.

## Compatibility

Quick Portals is built for Foundry VTT v14 (minimum and verified: 14). It has been tested with the D&D 5e system. Other systems have not been tested yet.

## Testing

I tested version 1.1.0 on Foundry VTT v14.371 with D&D 5e 6.1.2, with a GM and a player connected at the same time. The checks covered same-Scene and cross-Scene portals, circle and square, two-way and one-way, on and off, hidden and visible, ask before teleporting (yes and no), deleting, and portals without the new settings. Tokens arrived where they should and the console showed no module errors.

Not tested yet: game systems other than D&D 5e, touch screens and Scenes with several levels. If something breaks on your setup, please open an issue and include your Foundry and system versions.

## Credits

The tokens in the pictures are by Forgotten Adventures and come with the D&D 5e system. They are not part of this module.

## Community and support

[Join the Discord](https://discord.gg/hVHTsyXhCC)

[Support me on Patreon](https://www.patreon.com/cw/novascripts)
