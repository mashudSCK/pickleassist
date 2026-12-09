# Release checklist

## Before publishing

- [ ] Review the release snapshot and changelog. Confirm exported records, generated files, local browser profiles, and credentials are excluded.
- [ ] Run the unit and browser suites against both the source and a freshly built copy. Follow the [test guide](Testing.md).
- [ ] Obtain the owner’s explicit approval before publishing the first snapshot. Create the replacement public repository only after that approval.
- [ ] After creating `main` with the owner-approved initial snapshot, apply the committed [branch protection settings](../.github/main-protection.json) immediately, before accepting contributions. Require pull requests, a passing **Unit and build** check from GitHub Actions, and resolved review conversations. Set the required human approval count to zero. Apply the rules to administrators and verify that force pushes and direct changes to `main` are blocked.
- [ ] Enable GitHub private vulnerability reporting. Configure Pages to publish using GitHub Actions and verify the deployment environment only accepts `main`.

## Configure branch protection

From the checkout, an administrator can apply the reviewed configuration using GitHub CLI. Substitute the new repository's owner and name. Verify in the repository’s branch settings that **Require a pull request before merging** is enabled, the **Unit and build** check is required, and the branch must be up to date before merging. Keep bypass lists empty and leave approval, code-owner review, and latest-push approval requirements disabled.

~~~sh
gh api --method PUT repos/OWNER/REPO/branches/main/protection --input .github/main-protection.json
gh api repos/OWNER/REPO/branches/main/protection
~~~

The Pages workflow builds and uploads only `dist/` after an update reaches `main`. Enable Pages using GitHub Actions before the first deployment. After deployment, open the HTTPS URL and verify installation, **Offline ready**, an offline reload, and a match score surviving a restart. Deploy subsequent releases by merging pull requests after the required check passes and review conversations are resolved.

## Before scoring a live event

- [ ] Obtain organizer approval for the governing rulebook, scoring formats, court changes, and correction authority.
- [ ] Confirm the teams, seeds, courts, and event formats.
- [ ] Install the app on the actual tournament phone. Score a practice match, turn on airplane mode, force-close and reopen the app, and confirm the score survived.
- [ ] Verify bracket gestures and scoring readability outdoors in both orientations. Export and restore a test backup.

## Operating limits

Use one authoritative browser profile for an event. Moving records between devices requires a JSON backup. Voice, vibration, and keeping the screen awake depend on the browser and device. Refer advanced officiating rulings, including technical point deductions, medical timeouts, and on-court retirement, to the organizer.
