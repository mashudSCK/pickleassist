# Installation and offline use

Open the app over HTTPS. A published static directory is enough. On the development computer, localhost is also a secure context. A phone opening an ordinary HTTP address on your local network may display the app but cannot reliably install or cache it. For phone rehearsal, serve the same build from a trusted HTTPS origin.

- **Android Chrome** — Open the site. In the Chrome menu choose **Add to Home screen**, then **Install** if prompted. PickleAssist also offers the browser install prompt in **Settings** when Chrome exposes it. [Chrome installation guide](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en-001)
- **iPhone Safari** — Open the site. Use **Share**, then **Add to Home Screen**. Enable **Open as Web App** if Safari offers it and tap **Add**. [Apple installation guide](https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26)

Launch from the app icon while online and wait for **Offline ready** under **Settings → App and records**. That status requires an active service worker and successful lookup of every cached app file. Open a practice match, disconnect the device, close and reopen PickleAssist, and verify the score and rulebook are available. Do this in the installed app because storage behavior can differ between the browser and the home screen experience.

Leave a version update waiting until your active matches finish. PickleAssist saves locally before the new version reloads. Make a JSON backup before a change of device, origin, or browser.
