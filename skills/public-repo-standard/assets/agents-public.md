## This repository is public

A push publishes at once, on any branch, and a later commit that removes something leaves it in the history. The
privacy hooks (`scripts/privacy-scan.sh`) refuse known secret formats and the exact strings on the personal
blocklist; they do not see what a person did or how our systems are built. That judgement is yours:

- **Nothing about a person:** names, contacts, what someone bought, searched for, said, earns or suffers from, where
  they live or work, whose session something happened in. A lesson from a session goes in as the rule and a neutral
  example ("a session sat 36 minutes on …"), never as the story (who, what they were doing, the date).
- **Nothing internal:** host names and addresses, where secrets and keys are kept, the names and interfaces of private
  tools and services, how servers and containers are locked down, backup schedules. They belong in the `AGENTS.md` of
  the private repository that owns them.
- Examples use neutral names (`example.com`, `<dev>`, `my-app`).
- Before committing, read the staged diff once against this list, as you would for a secret. Something already
  pushed: remove it in a new commit and tell the developer; rewriting public history is their call.
