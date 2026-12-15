---
description: Sign in to Codzee (opens the browser, like the VS Code extension)
---

1. Call the Codzee `sign_in` tool. It opens the Codzee sign-in page in the browser.
2. Tell the user: sign in, choose the workspace, then copy the sign-in code the page shows
   and paste it here. Show the `url` from the tool too, in case the browser didn't open.
   The code works once, for 10 minutes.
3. Wait for the user to paste the code. Then call `finish_sign_in` with it.
4. Confirm the workspace and login, and show `reviews_left`.
   Never show or repeat the sign-in token.
