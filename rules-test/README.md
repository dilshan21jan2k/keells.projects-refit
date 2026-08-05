# Firestore rules test

Proves `../firestore.rules` actually fixes the three denied paths and closes the
open ones. Runs against the real Firestore emulator — no live project touched.

```bash
cd rules-test
npm install
npm test
```

Requires Java (the Firestore emulator is a JVM process).

It asserts, among others:
* a signed-in user CAN write `settings/milestones`  (the save that was failing)
* a signed-in user CAN run `collectionGroup(fabrications)`
* an admin CAN read `logins` and `users`            (the login history)
* an anonymous visitor CANNOT read/write `users`, `settings/admin`, `logins`
* a signed-in user CANNOT grant themselves admin by writing `/admins/{uid}`
