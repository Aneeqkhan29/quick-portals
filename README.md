# Quick Portals

![Quick Portals demo: two clicks create a portal, then a token teleports through it](assets/quick-portals-demo.gif)

Quick Portals lets a GM link two points on the canvas so tokens teleport between them. Each portal takes two clicks to set up: one for the entrance, one for the exit. The two ends can be on the same Scene or on different Scenes, and you can make the link one-way or two-way.

It builds on Foundry's native Regions. There are no other modules to install.

## Install

In Foundry, open Add-on Modules and click Install Module.

Paste this manifest URL: https://github.com/Aneeqkhan29/quick-portals/releases/latest/download/module.json

Click Install, then enable Quick Portals in your world.

## How to use

As GM, select Regions and choose Create 2-Click Portal. Click point A, then point B. A token that enters one end comes out at the other.

For a portal that crosses Scenes, use Choose another Scene before you click point B.

## Compatibility

Quick Portals 1.0.1 is built for Foundry VTT v14 (minimum and verified: 14). It has been tested with the D&D 5e system. Other systems have not been tested yet.

## Testing

I tested version 1.0.1 on Foundry VTT v14.371 with D&D 5e 6.1.2. Live checks covered a same-Scene two-way portal, cross-Scene round trips, and a one-way portal. Tokens arrived where they should, with no duplicates left behind, and the console stayed clean: no red errors, socket errors, or error toasts.

All 16 automated tests pass, including simulated handoff failures and mixed token updates.

Not tested yet: live timeout and rejection handling, overlapping drag stress, and game systems other than D&D 5e. If something breaks on your setup, please open an issue and include your Foundry and system versions.

## Community and support

[Join the Discord](https://discord.gg/RD55Rwga9)

[Support me on Patreon](https://www.patreon.com/cw/novascripts)
