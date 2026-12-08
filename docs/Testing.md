# Testing PickleAssist

Use Node.js 22 or later. Install Chrome or Edge for the browser tests. To use another Chromium installation, set `PICKLEASSIST_BROWSER` to the executable path.

## Source checks

~~~sh
npm test
npm run build
npm run test:browser
~~~

The unit suite covers side-out scoring, service rotation, scoring corrections, draw progression for 2–64 teams, backup validation, and CSV exporting. The browser suite uses isolated Chromium profiles and verifies tournament setup, the full draw, scoring and recovery, backup restore, IndexedDB reconciliation, installability, and application updates. At 384 px, it exercises touch swiping and pinching in the bracket tree as well as the zoom buttons and keyboard scrolling.

## Production build checks

Run the same browser suite against the compiled files.

~~~powershell
$env:PICKLEASSIST_TEST_ROOT = 'dist'
npm run test:browser
Remove-Item Env:PICKLEASSIST_TEST_ROOT
~~~

~~~sh
PICKLEASSIST_TEST_ROOT=dist npm run test:browser
~~~

The browser suite writes screenshots to `test-results/screenshots/`. Use [the release checklist](Release-Checklist.md) to validate installation, airplane-mode recovery, and daylight readability on the phone that will score the tournament.
