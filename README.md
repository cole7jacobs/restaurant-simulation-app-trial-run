# SampleSlice

SampleSlice is a restaurant simulation management platform developed for LSU ISDS 4125. It provides a modern web interface around an existing legacy restaurant simulation workflow, allowing students to submit decisions and professors to generate RFI files, import FR.LST results, and publish simulation results.

Team members: Kylie LaCaze, Sarah Reid, Kalynn Loftis, Tahj Foster, and Cole Jacobs.

## Final Project Deliverable

**[View the SampleSlice Final Project Deliverable (PDF)](docs/SampleSlice-Final-Deliverable.pdf)**

The deliverable contains the detailed product vision, requirements, system design, architecture, relational schema, data dictionary, implementation decisions, and other formal project documentation. This README focuses on accessing, using, running, and contributing to the application.

## Live SampleSlice Application

- **Normal application:** [restaurant-simulation-app-staging.sampleslice.workers.dev](https://restaurant-simulation-app-staging.sampleslice.workers.dev/)
- **Audience Demo Mode:** [restaurant-simulation-app-staging.sampleslice.workers.dev/demo](https://restaurant-simulation-app-staging.sampleslice.workers.dev/demo)
- **Classroom presentation:** [sampleslice-presentation.sampleslice.workers.dev](https://sampleslice-presentation.sampleslice.workers.dev/)

The normal application supports real professor and student accounts. Demo Mode is a public, student-focused experience for exploration. The classroom presentation environment is an isolated Q1-to-Q2 demonstration with preconfigured Student and Professor views.

## Professor Setup

To begin using the normal application:

1. Open the [SampleSlice application](https://restaurant-simulation-app-staging.sampleslice.workers.dev/).
2. Select **Create Professor Account**.
3. Enter the required account information.
4. Enter the instructor access code supplied privately by the SampleSlice administrator.
5. Sign in with the new professor account.
6. Create a simulation.
7. Create the required teams and provision student accounts.
8. Provide each student with their assigned credentials through a secure channel.

The instructor access code is reusable by authorized professors but is never stored in this repository or published in documentation. Each professor can access only the simulations they own. The validated legacy simulation workflow currently requires **five firms/teams**.

## Professor Simulation Workflow

1. Students enter, save, review, and submit decisions for the appropriate round.
2. The professor reviews team submission status.
3. The professor generates the five RFI input files.
4. The professor runs the legacy FORTRAN simulation externally.
5. The professor uploads the corresponding FR.LST output, reviews the import preview, and confirms the import.
6. Imported results and leaderboard rankings become available to students.

SampleSlice does **not** execute or replace the FORTRAN simulation. It prepares supported input files and imports supported output from the external program. Detailed file-format documentation is available in the Final Project Deliverable and the repository's RFI and FR.LST specifications.

## Student Workflow

1. Receive credentials from the professor and sign in.
2. Open **Decisions** and select the appropriate round.
3. Enter or update the team's operational, menu, and financial decisions.
4. Save the draft, review it, and submit it when complete. Submitted rounds are locked.
5. Open **Results** after the professor imports that round's FR.LST file.
6. Use **Leaderboard** to compare released team results.

Students are restricted to their assigned team and simulation by server-side authorization.

## Demo Mode

[Demo Mode](https://restaurant-simulation-app-staging.sampleslice.workers.dev/demo) requires no normal student login and provides a guided, student-focused SampleSlice experience.

- Student decisions can be explored using the same validation rules as the application.
- Demo decision changes remain in the visitor's browser and do not write to D1.
- Results and leaderboards use the presentation environment's read-only published-results feed.
- Professor, account-management, simulation-management, RFI, import, and reset tools are unavailable.
- Demo decisions do not run FORTRAN or recalculate published results.

When the professor imports a new presentation round, audience members can refresh Demo Mode or navigate away and return to retrieve the newly published results.

## Presentation Environment

The [dedicated classroom presentation environment](https://sampleslice-presentation.sampleslice.workers.dev/) is separate from the normal application and its database. Presentation Home provides:

- **Student View** for the controlled Q1-to-Q2 student workflow
- **Professor View** for submissions, RFI generation, FR.LST import, results, leaderboard, and presentation reset
- **Switch View** for moving between the two perspectives without manually entering credentials

Reset Presentation restores the prepared starting state: Q1 results, five firms, original Q2 decisions, and no imported Q2 results. This protected reset is available only in the dedicated presentation environment.

## Local Development

### Requirements

- Node.js 20 or later
- npm

### Install and initialize

```bash
git clone https://github.com/cole7jacobs/restaurant-simulation-app-trial-run.git
cd restaurant-simulation-app-trial-run
npm ci
npm run db:init
npm run build
```

`db:init` applies the versioned migrations to a local D1 database and loads fictional development fixtures. Local D1 files are stored under the ignored `.wrangler/` directory.

Start the Worker and frontend in separate terminals:

```bash
npm run dev:api
```

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies `/api` requests to the local Worker at `http://localhost:8787`.

### Local accounts

Create local accounts through hidden password prompts; never place passwords in command arguments or committed files:

```bash
printf 'Student password: '; read -rs account_password; printf '\n'
printf '%s\n' "$account_password" | npm run account:create -- student student@example.invalid 'Local Student' -1
unset account_password

printf 'Professor password: '; read -rs account_password; printf '\n'
printf '%s\n' "$account_password" | npm run account:create -- professor professor@example.invalid 'Local Professor'
unset account_password
```

To test professor registration locally, configure a development-only `INSTRUCTOR_ACCESS_CODE` in the ignored `.dev.vars` file. Do not reuse or commit a hosted instructor code.

## Testing

Run the required checks before opening a pull request:

```bash
npm run type-check
npm run test:run
npm run build
```

The repository uses Vitest, Testing Library, and Miniflare for component, validation, Worker, D1, RFI, FR.LST, authentication, authorization, results, leaderboard, and Demo Mode coverage.

Read-only Playwright smoke tests for the deployed websites are available separately:

```bash
npm run test:live
```

The live smoke suite does not submit decisions, import files, reset the presentation, or intentionally modify hosted D1 data.

## Repository Guide

```text
src/                    React routes, contexts, shared UI, and browser-only demo state
worker/                 Hono API, authentication, authorization, D1 access, and file workflows
shared/                 Shared decision, catalog, validation, and result types
db/migrations/          Version-controlled D1 migrations (schema source of truth)
db/seed.dev.sql         Fictional, repeatable local development data
test/                   Component, Worker, database, format, and live-site tests
scripts/                Local account and authorized presentation/deployment utilities
docs/                   Final deliverable, file specifications, and operator procedures
.github/workflows/      Pull-request checks and live smoke-test workflow
```

Original simulation reference files in `input-output/`, local databases, generated private SQL, credentials, and secrets are intentionally excluded from Git.

## Team Roles & Contributions

- **Kylie LaCaze** — Student Results Dashboard and related results/dashboard work.
- **Sarah Reid** — Visual design, shared UI components, responsive and accessibility improvements, and UI polish.
- **Kalynn Loftis** — Database/schema work, validation, database health/testing, and leaderboard-related contributions.
- **Tahj Foster** — Student decision-entry workflow, accessible decision interfaces, and RFI-related testing and contributions.
- **Cole Jacobs** — Application foundation, D1/authentication integration, RFI generation, FR.LST import, deployment environments, Demo Mode integration, documentation, testing, and release coordination.

## Contributing

Start from the latest `main`, create a focused feature branch, preserve unrelated work, and open a pull request rather than pushing directly to `main`. See [CONTRIBUTING.md](CONTRIBUTING.md) for the repository workflow and deployment guidance.

Never commit passwords, instructor codes, API tokens, local D1 files, generated private SQL, or original simulation files. Do not modify shared Cloudflare environments without explicit authorization.

## Current Limitations

- The legacy FORTRAN simulation runs outside SampleSlice; file transfer remains a manual step.
- The validated legacy workflow currently supports five firms and the documented RFI/FR.LST formats.
- Public Demo Mode decisions are browser-local and do not generate new simulation results.
- Account invitations, email-based password recovery, and public student self-registration are not implemented.
- Physical-device and assistive-technology testing remain useful complements to automated checks.

For detailed project rationale, requirements, architecture, schema, data dictionary, and formal scope, refer to the [Final Project Deliverable](docs/SampleSlice-Final-Deliverable.pdf).
