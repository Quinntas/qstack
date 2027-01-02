---
name: run-{{SLUG}}
description: Run {{NAME}} with made-up data, look at a screen on desktop and phone, find layout defects, and make the pictures and clips for a pull request. Use to see a change working, to reproduce a bug people can see, or before opening a pull request that changes what people see.
---

# Run {{NAME}}

All commands start with `node scripts/agent.mjs`. Nothing here touches real data.

1. **Start it:** `up`. It prints the address and where the logs are. `status` looks again, `down` stops it. Each checkout has
   its own ports, so yours does not disturb another agent's.
2. **Get the data you need:** `seed` lists the scenarios. Do not edit the database by hand.
   TODO(agent-boilerplate): the logins and what each may see, or delete this line.
3. **Find the screen:** `pages` lists them by name.
4. **Before you edit:** `shot <page> --before`. To know which layout defects are already there, run `audit`.
5. **Write the flow** when a press or a form is involved. It gets `{page, step, settle, audit, mobile}`, and it throws when
   the behaviour is wrong:

   ```js
   export default async ({ page, step }) => {
     await page.getByRole('button', { name: 'Add' }).click();
     await step('form-open');
     if (!await page.getByRole('dialog').isVisible()) throw new Error('the form did not open');
   };
   ```

   Keep it out of the repository unless others will use it again. Use `click()`, which works on both screen sizes.
6. **After you edit:** `shot <page> --flow flow.mjs`, with `--video` for motion or several steps. For a bug, use
   `prove <page> --flow flow.mjs` instead: it also runs the old code.
7. **Look at every picture.** Check the phone first: text cut off, controls that touch, a button under another. The layout
   lines that `shot` prints are leads, and silence is not proof.
8. **Publish:** `publish` uploads them and prints the Markdown for the pull request.
9. **Stop it:** `down`.

TODO(agent-boilerplate): what does not work in the local app (background jobs, payments, messages), or delete this line.
