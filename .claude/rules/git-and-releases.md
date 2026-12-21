# Git and releases

## Commits and pull requests

- [Conventional Commits](https://www.conventionalcommits.org/) for commit
  messages and pull request titles: `feat:`, `fix:`, `chore:`, `docs:`,
  `refactor:`, `test:`, `ci:`. Details in `docs/COMMIT_CONVENTION.md`.
- The title says what changes for the person running chohle, not which files
  moved. It becomes a line in the changelog.
- Work on a branch. `main` only changes through squash-merged pull requests.
- A pull request needs a green "Lint, test & build" check and every review
  thread resolved.
- Commit only the files your change touched. Never `git add -A` over someone
  else's work in progress.

## Releases

- release-please keeps one open release pull request. Merging it tags the
  version, publishes the GitHub release and pushes the Docker image.
- Never merge the release pull request, tag, or publish an image unless the
  maintainer asks for it.

## Dependencies and workflows

- Renovate opens pull requests for security fixes only. Do not bump a
  dependency without a reason.
- GitHub Actions are referenced by version tag (`@v5`), not by commit SHA.

## Documentation

- Documentation lives in `docs/`. Do not add markdown files elsewhere.
- Links inside `docs/SECURITY.md`, `docs/CONTRIBUTING.md` and
  `docs/CODE_OF_CONDUCT.md` are absolute URLs. GitHub also shows these files in
  repository tabs, where relative links point at the wrong place.
