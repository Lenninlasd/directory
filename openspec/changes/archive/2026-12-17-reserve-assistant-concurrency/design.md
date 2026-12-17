# Design: Reserve concurrency for the assistant

## Context

See `proposal.md` for the reason. `AssistantFunction` runs behind a REST API that accepts 1 request per second with bursts of 5, for all visitors together. Its `Timeout` is 40 seconds, and a run has a time budget of 25.

Measured in `dev` on 2026-12-17, from CloudWatch, for the 83 runs since the first deploy:

| Measure | Value |
|---|---|
| Average duration | 2.4 s |
| Longest run | 7.3 s |
| Most runs at once | 7, on the day of the throttling check, which sent 20 requests at once |
| Most runs at once on any other day | 2 |

## Goals / Non-Goals

**Goals:** the assistant cannot take the simultaneous runs that the directory needs, in either environment.

**Non-Goals:** answering every question of a burst. When the assistant is full, refusing is the intended result.

## Decisions

| Id | Decision | Alternatives discarded |
|---|---|---|
| D-1 | **`ReservedConcurrentExecutions: 5` on `AssistantFunction`**, the value planned in `add-directory-assistant`. At the route's limit of 1 request per second, 5 simultaneous runs are enough while runs average up to 5 seconds, twice the measured average. | 10: room for a burst of long runs, which has only happened in a test, and twice the spending at once under abuse. Raising 5 later is a one-line change. No cap, only the route's throttling: 1 request per second of 25-second runs is 25 runs at once, and a later change of the throttling would raise it without notice. |
| D-2 | **The same value in `dev` and `prod`**, written in the template. Both share the account's quota: together they reserve 10 of 1,000 and leave 990. | A parameter or a mapping per environment: nothing needs a different value. |
| D-3 | **No reserved concurrency on `ApiFunction`.** It uses the unreserved runs, which the assistant can no longer take. | Reserving some: it would also cap the directory, the part that must not be refused. |
| D-4 | **No change to how a refusal is answered.** When Lambda refuses a run, API Gateway answers with an error. AWS's documentation does not say which status, and public reports differ between `429` and `500`. The result is the same: the gateway responses `DEFAULT_4XX` and `DEFAULT_5XX` already send the frontend's origin, and `streamAssistant` treats any status other than `200` as a failure, with tests for `429`, `500`, and `503`. Task 1.2 records the real status. | Mapping it to `429`: it would also change the status of real failures, since one gateway response covers every `5xx`. |

### Versions checked

On 2026-12-17, in the current AWS documentation:

| Source | What it says |
|---|---|
| Lambda, "Configuring reserved concurrency for a function" | It is both the minimum and the maximum of the function. Up to the unreserved value minus 100 can be reserved. It has no additional charge |
| SAM, `AWS::Serverless::Function` | `ReservedConcurrentExecutions` is an integer passed directly to `AWS::Lambda::Function` |
| CloudFormation, `AWS::Lambda::Function` | `ReservedConcurrentExecutions`: minimum 0, "Update requires: No interruption" |
| The account, `aws lambda get-account-settings` in `us-east-1` | `ConcurrentExecutions` 1,000 and `UnreservedConcurrentExecutions` 1,000 |

## Risks / Trade-offs

- **[A burst of long questions is partly refused]** → 5 runs at once can still be busy when the next requests arrive. Those visitors see the error text and can press Enter to try again. The `Throttles` metric of the function in CloudWatch counts the refusals. If it grows in normal use, raise the value.
- **[A new AWS account has a low quota]** → The deploy would fail there. `infra/README.md` gets the quota needed and the command to check it.

## Migration Plan

1. `infra/deploy.sh dev` updates the function in place, without interruption. Then the check of task 1.2.
2. `prod` gets it with its first deploy of the template (`finish-mvp-rollout`), so this change should be merged before that.
3. Rollback: deploy the previous commit, which removes the limit.

## Check in `dev`

Done on 2026-12-17 with commit `9df7d61`. The first `infra/deploy.sh dev` updated the stack and stopped at the migrations, since the paused database was resuming. The second run finished.

| Check | Result |
|---|---|
| The change set | Passed. It modified `AssistantFunction`, only in `ReservedConcurrentExecutions`, and `AssistantApi`, only because its definition refers to the function's ARN. `ApiFunction` was not in it |
| `aws lambda get-function-concurrency` | Passed: 5. The account keeps 995 unreserved |
| A sixth question, 2 seconds after 5 sent at once to the function | Passed: refused in 0.3 seconds with `500`, `{"message": "Internal server error"}`, and the frontend's origin in `Access-Control-Allow-Origin`. So a refusal by Lambda is a `500`, unlike the `429` of the route's throttling |
| `GET /businesses` at the same moment | Passed: `200`, with the 60 businesses |
| CloudWatch, for the assistant function | Passed: `Throttles` 1, and a maximum of 5 `ConcurrentExecutions` |
| A question asked after the five ended | Passed, on a later try. 3 seconds after, the function ran again but answered with the `fallback` event, since Anthropic refused the model call with a `400`: the account's credit balance was too low. The limit was not the cause. After the owner replaced the Anthropic key of `dev` with one of an account with credit, the same question got an `answer` event in 8.1 seconds, with the limit still at 5 |
