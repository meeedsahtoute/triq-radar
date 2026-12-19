<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Antigravity Auto-Sync Mode (Permanent)

For EVERY coding/edit prompt (unless I explicitly write `/plan`, `no push`, `local only`, or ask a read-only question):

1. Inspect the relevant files first and keep edits scoped.
2. Edit files directly in the project folder.
3. Run fast verification without starting dev servers (`npm run typecheck`, `npm test` if present, `npm run build`) — auto-fix any errors caused by your edits until clean.
4. Check `git status` and `git remote -v`. Never stage `.env*`/secrets, never run `git push --force` or `git reset --hard`, and stop before pushing if a check fails or the repo has no remote.
5. Stage only the intended changed/new files (`git add <paths>`), commit with a clean conventional message, and `git push origin HEAD` to trigger Vercel auto-deploy.
6. Always finish with a clean Antigravity-style TASK card showing: steps `[✓]`, changed files, verification status, commit hash, and push result.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
