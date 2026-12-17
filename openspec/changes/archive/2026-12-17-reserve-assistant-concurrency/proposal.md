# Proposal: Reserve concurrency for the assistant

## Why

The assistant and the directory's API share one pool of simultaneous Lambda runs. Nothing caps the assistant's part of it, so many slow runs at once could keep `GET /businesses` from answering.

`add-directory-assistant` left the cap out because the account's quota was 10, and AWS keeps 100 runs that no function can reserve. On 2026-12-17 AWS raised the quota in `us-east-1` to 1,000, so the cap is now possible. It should be in place before the assistant reaches `prod`.

## What Changes

- The assistant function of each environment gets 5 reserved simultaneous runs. It always has those 5, and it never uses more.
- A question that arrives while all 5 are busy is refused, and the visitor sees the assistant's existing error text. The business list and the local filter keep working.
- "A reserved concurrency for the assistant function" leaves the "Deliberate exclusions" of the `infrastructure` spec.

## Out of scope

- The route's throttling, which stays at 1 request per second with bursts of 5.
- A reserved concurrency for the API function. It uses the rest of the quota, which nothing else needs.
- Provisioned concurrency, which keeps functions warm and has a cost.
- Limits per visitor, alarms, and any change to the frontend or the backend code.
- The `prod` deploy, which belongs to `finish-mvp-rollout`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `infrastructure`: "Backend deployment" gains the assistant's reserved concurrency and what happens when it is used up. "Deliberate exclusions" loses its row.

## Impact

- **Infrastructure:** one property on `AssistantFunction` in `infra/template.yaml`, and `infra/README.md`.
- **Cost:** none. AWS does not charge for reserved concurrency.
- **Permissions and dependencies:** none new.
