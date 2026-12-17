# Contributing to DineOS

Thank you for considering a contribution to DineOS! Contributions of all sizes are welcome, including bug fixes, tests, documentation, accessibility improvements, and carefully scoped features.

## Before you start

1. Read the [README](./README.md) to understand the product and its portals.
2. Search [existing issues](https://github.com/bhav-17/DineOS/issues) and pull requests before opening a new one.
3. For a substantial change, open or comment on an issue first so the approach can be discussed before you spend time implementing it.
4. If you want to work on an issue, leave a comment asking to be assigned. Please wait for confirmation before starting work that may overlap with someone else's contribution.

## Development setup

### Requirements

- Node.js 22 or a version compatible with the repository's CI workflow
- npm
- A Supabase project for database-backed development

### Steps

1. Fork the repository on GitHub and clone your fork:

   ```bash
   git clone https://github.com/<your-username>/DineOS.git
   cd DineOS
   ```

2. Add the upstream repository:

   ```bash
   git remote add upstream https://github.com/bhav-17/DineOS.git
   ```

3. Install dependencies:

   ```bash
   npm ci
   ```

4. Copy the environment template and fill in the values for your own development services:

   ```bash
   cp .env.example .env.local
   ```

   Never use production credentials or commit real secrets. Keep `.env.local` local.

5. Configure a **development-only** Supabase project. Follow the database setup steps in the README and use the SQL migrations in the documented order. Do not run experimental migrations against a production database.

6. Start the application:

   ```bash
   npm run dev
   ```

## Before submitting a pull request

Run the checks relevant to your change:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

All four checks are also run by the GitHub Actions workflow for pull requests targeting `main`.

If a check fails, include the failure and the reason in your pull request description. Do not hide or disable a failing check to get a change merged.

## Branch and commit conventions

Create a focused branch from the latest `main`:

- `feat/short-description` for features
- `fix/short-description` for bug fixes
- `docs/short-description` for documentation
- `test/short-description` for tests
- `refactor/short-description` for refactoring

Use clear commit messages, for example:

- `feat: add menu CSV export`
- `fix: handle expired table sessions`
- `test: cover payment webhook retries`
- `docs: clarify local Supabase setup`

Keep pull requests focused. Avoid unrelated formatting changes, dependency upgrades, or drive-by refactors.

## Code and database guidelines

- Use TypeScript and preserve the project's strict type-safety.
- Follow the existing App Router, service-layer, validation, and error-handling patterns.
- Validate untrusted input at API boundaries; do not trust client-supplied prices, totals, roles, or tenant identifiers.
- Preserve tenant isolation and the existing permission model. Never weaken Row Level Security or authorization checks to make a feature work.
- Keep privileged Supabase credentials server-side. Never expose service-role keys or payment secrets to the browser.
- Treat payment, inventory, order, and table-session mutations as correctness-sensitive. Consider retries, duplicate requests, and concurrent updates.
- For database changes, include a migration where appropriate and explain rollout or data-backfill requirements.
- Add or update tests for changed business logic, authorization, and failure cases.
- Do not add real customer data, credentials, private keys, or production database exports.

## Pull request checklist

- [ ] The change is linked to an issue or its purpose is explained.
- [ ] The pull request is limited to one coherent change.
- [ ] I have tested the change locally.
- [ ] Lint, typecheck, tests, and build pass, or any failure is explained.
- [ ] I have added or updated tests where appropriate.
- [ ] I have updated documentation or environment examples if needed.
- [ ] I have not committed secrets, customer data, or generated build output.
- [ ] Database and tenant-isolation implications have been considered.

## Need help?

If you are unsure where to begin, look for issues labelled `good first issue` or `help wanted`, or ask a question in the relevant issue. Please be respectful and follow the [Code of Conduct](./CODE_OF_CONDUCT.md).
