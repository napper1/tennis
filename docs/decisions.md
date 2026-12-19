# Decisions

Choices made where the spec was open, kept to the simplest reasonable reading.

- **Court coordinates.** Metres, x across, y up, z along the court. The human plays the near half (z > 0), the AI the far half (z < 0), net at z = 0.
- **Swing contact.** A swing makes contact the instant it is triggered. Timing is the ball's time to its closest approach to the player (linear estimate in xz): within the perfect window it is Perfect, ball still coming is Early, ball already past is Late. A ball beyond reach (1.75 m) or outside 0.08–2.6 m height is a Miss.
- **Aiming is assisted.** The game solves the launch velocity (with the real integrator) so a shot lands on its chosen target, then adds error. Positional aim uses the ball's x offset from the player at contact plus the horizontal swipe; timing, contact quality and charge add scatter and drift. This gives arcade-style control without making every shot land in.
- **Serve.** Tap to toss, tap again to hit. Timing is measured against the toss apex. If the ball drops below 1.1 m the toss resets with no fault. The receiver must let the serve bounce.
- **Volleys.** Allowed in rallies (not on the serve). The AI always lets the ball bounce.
- **Gestures.** Swipes trigger as soon as the finger moves 30 px, so they are not delayed until release. A tap fires on release. Holding longer than 180 ms starts charging; on release the charged shot uses the swipe direction since touch-down (no swipe = flat).
- **Mouse.** On desktop the whole canvas is the swing zone for the mouse, so movement is on the keyboard. J is an extra flat-shot key for people who prefer keys to clicks.
- **Match.** First to 3 games, no two-game lead needed. Points use normal deuce and advantage.
- **Net.** The net is a flat 0.914 m plane across its full width. Balls clipping the tape are simply in or out by height, which matches "let cords can be ignored".
- **AI "competent player".** The stand-in human used by tests and the simulation is the same AI controller with its own parameter set (`CONFIG.competent`) at full player speed.
- **Extra debug helpers.** Besides the required `__game` functions, there are `setAutoplay`, `getRenderStats`, `getPerf` and `start`, used by the e2e and performance checks. They exist in dev builds only.
- **Playwright browser.** Playwright's cached Chromium crashes on this macOS version, so the e2e config uses the installed Google Chrome (`channel: 'chrome'`). Set `PW_CHANNEL=` (empty) to use Playwright's bundled Chromium instead.
- **Serving position.** Before the toss the server can move only sideways, between just off the centre mark and the singles sideline on the correct half (`serve.zoneInner`/`zoneOuter`). Once the ball is tossed the server is frozen so it comes down where they stand.
- **Ball-reading aids.** Lobs were hard to judge from the fixed camera, so the ball has a solid shadow, and on easier levels the AI's shot shows its predicted landing spot and a hitting spot. Both come from `predictBallPath`, which runs the game's own integrator once per AI shot, so they are always exact. A full trajectory line was left out: it clutters the court and gives away too much of the read.
- **Power trail.** The trail is a row of shrinking spheres (one instanced draw call) laid along the ball's recent path, sized by launch speed. It is long (up to 7 m) because the camera looks along most shots and squashes anything that follows the ball's path; even so, shots coming straight at you show a shorter trail than cross-court ones.
