# Working style

chohle holds someone's books. A wrong total or a leaked credential costs the
owner real money, so correctness comes before speed and before elegance.

## Change only what the task needs

- Solve the problem that was asked. No extra features, options or abstractions
  "for later".
- Leave neighbouring code alone, even where you would write it differently.
  Mention what you noticed; do not fix it on the side.
- Match the style of the file you are in.
- No new dependency for something a few lines can do.

## Be sure before you write

- Read the code you are about to change, and its callers.
- If a request can be read two ways and the difference matters, ask. Otherwise
  choose the obvious reading and say which one you took.
- When a simpler approach exists than the one asked for, say so first.

## Prove it works

- Logic in `server/utils/` or `shared/` gets a unit test.
- A change a user can see gets tried in the running app (the `live-check`
  skill), not only type-checked.
- Run `yarn format:check`, `yarn locales:check`, `yarn typecheck`, `yarn test`,
  `yarn build`, `yarn smoke` and `yarn browser-check` before calling a change
  done. CI runs the same seven.
- A change to what a role may see or do gets a line in
  `scripts/browser-check.mjs`.

## Report plainly

- Say what changed, what was tested and how, and what was not tested.
- A failing check is reported with its output, never worked around or silenced.
- Comments explain why the code is the way it is. They do not narrate what it
  does or how it got there.
