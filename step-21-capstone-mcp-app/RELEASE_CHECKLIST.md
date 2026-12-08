# Step 21 release checklist

- [ ] Review the diff and changelog entry.
- [ ] Run `npm run typecheck`, `npm test` and `npm run check:architecture`.
- [ ] Apply migrations to the staging D1 and Neon branches only.
- [ ] Deploy staging and run the automated evals with the least-privilege CI key.
- [ ] Run the cross-client checklist in Claude and ChatGPT.
- [ ] Confirm tenant-isolation tests and logs show the expected environment.
- [ ] Approve production deployment through the protected GitHub environment.
- [ ] Watch errors, tool-call latency and trace spans after release.
- [ ] If a regression appears, roll back to the previous Cloudflare Worker version, then fix forward through CI.

