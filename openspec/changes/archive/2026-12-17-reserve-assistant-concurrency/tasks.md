# Tasks: Reserve concurrency for the assistant

Start only after the owner approves the change. Every task ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing.

## 1. Reserve the assistant's runs

- [x] 1.1 Set `ReservedConcurrentExecutions: 5` on `AssistantFunction` in `infra/template.yaml`, and update `infra/README.md` (infrastructure spec, "Backend deployment"; design D-1 to D-3).
  - In the README: the assistant's limit in its diagram, and, next to the steps before the first deploy with the assistant, that the account's Lambda quota must be 110 or more for both environments, with `aws lambda get-account-settings --region us-east-1` to check it.
  - Tests first: none, since the template has no automated tests. Before the change, `aws lambda get-function-concurrency --region us-east-1 --function-name alameda-dev-assistant` prints no value.
  - Verify: `sam validate --lint` passes in `infra/`, and the only change to the template is in `AssistantFunction`.

- [x] 1.2 After the owner commits 1.1 and agrees to the deploy, run `infra/deploy.sh dev` and check the limit (infrastructure spec, scenarios "The assistant function's limits" and "The assistant is busy"; design D-4).
  - Tests first: none, since this checks the deployed stack.
  - Keep the 5 runs busy with 5 questions sent at once straight to the function with `aws lambda invoke`. While they run, send one question to `POST /assistant` with the frontend's `Origin`, and call `GET /businesses`. This makes up to 6 model runs, about US$0.03.
  - Verify: `get-function-concurrency` prints 5; the change set modifies no other function; the sixth question is refused with the `Access-Control-Allow-Origin` header; `GET /businesses` answers `200` meanwhile; the function's `Throttles` metric counts the refusal; and a question asked afterwards is answered.
  - Write the results, with the status of the refusal, under "Check in `dev`" in `design.md`.

## Workflow follow-up

- When the owner says so, archive with `pnpm exec openspec archive reserve-assistant-concurrency --yes`, run `pnpm spec:validate`, and commit it as `[reserve-assistant-concurrency] Archive change`, the last commit of the pull request.
- Merge before task 1.1 of `finish-mvp-rollout`, so `prod` starts with the limit.
