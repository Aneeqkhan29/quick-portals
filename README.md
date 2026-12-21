# Quick Portals

> Local README draft for human review.

Quick Portals is a Foundry VTT v14 module that lets GMs link two points as one-way or two-way portals, within a Scene or across Scenes.

## Install and use

Once v1.0.1 is hosted, use the [release manifest](https://github.com/Aneeqkhan29/quick-portals/releases/latest/download/module.json) in Foundry's Install Module dialog and enable Quick Portals in your world. As GM, select **Regions**, choose **Create 2-Click Portal**, and place points A and B. Use **Choose another Scene** before placing B for a cross-Scene portal.

## Testing

Earlier candidate2 live checks on Foundry VTT v14.371 with D&D 5e 6.1.2 covered a same-Scene two-way portal, two cross-Scene round trips, and a one-way square portal. The tester reported no red toasts or socket errors in the visible console output.

Candidate3 passed all 16 automated tests, including simulated handoff failures and mixed token updates. In DevTest on Foundry VTT v14.371 with D&D 5e 6.1.2, Player2 completed one cross-Scene round trip. One token was visible on return to TestMap, and the GM saw none at the TestMap2 endpoint. Player2 also completed a same-Scene trip from A to B. The visible console tails showed no red errors, and no error toast appeared.

Live timeout and rejection handling, overlapping drag stress, and other game systems remain untested.
