# How we work

Every change goes through the same steps, whoever makes it.

1. **Issue.** Each piece of work has one, with a list of what "done" means, an area label, a priority and a milestone.
2. **Branch.** Start from `main` and name it after the work: `feat/camera-mode`, `fix/gif-colours`, `docs/…`, `chore/…`. Nobody pushes to `main`.
3. **Pull request.** Open it as a draft, with `Closes #12` in the description. One pull request does one thing. Mark it ready when it is finished and the checks are green.
4. **Review.** Someone who didn't write the change reviews it. See below.
5. **Merge.** Vedat merges. The live page updates by itself.

## Roles

| Role | Does |
| --- | --- |
| Coordinator | Splits the work into issues, sets priorities, and keeps two people from changing the same files. |
| Builder | One per feature. Owns the branch, the tests and the demo. |
| Reviewer | Checks each pull request that is ready, and never reviews their own work. |
| Owner (Vedat) | Decides what gets built, and merges. |

## Review

The reviewer runs the change, not only reads it, and checks that:

- it does what the issue asks, and nothing unrelated
- `npm run check` passes, and new behaviour has a test
- old scenes, links and project files still open
- an export matches the preview
- text from files and links can't end up as code on the page
- it is still fast, and still works on a phone and with a keyboard
- the description says honestly what was not checked

Problems go on the line they are about, marked **must fix** or **suggestion**. Then the reviewer sets one label: `review: passed` or `review: changes needed`. New commits after a review mean another look.

## Labels

- **Kind:** `bug`, `enhancement`, `documentation`, `testing`, `performance`, `idea`
- **Area:** `area: engine`, `area: effects`, `area: studio`, `area: export`, `area: ci`. Pull requests get these automatically.
- **Priority:** `priority: high`, `priority: medium`, `priority: low`

## Run it

```bash
npm install
npm run dev     # http://localhost:5173
npm run check   # types, tests and build, the same as CI
```

To add an effect, see [docs/writing-an-element.md](docs/writing-an-element.md).

## Release

On the **Actions** page, run **Release** on `main` with a version number. It runs the checks, tags the version, and writes the notes from the merged pull requests.
