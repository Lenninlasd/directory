#!/usr/bin/env bash
# Deploys one environment (spec 002 FR-6, plan section 6): backend, migrations, frontend.
# Usage: infra/deploy.sh dev|prod
set -euo pipefail

readonly WRANGLER_VERSION=4.151.1
readonly REGION=us-east-1

environment="${1:-}"
if [[ "$environment" != dev && "$environment" != prod ]]; then
  echo "Usage: infra/deploy.sh dev|prod" >&2
  exit 1
fi

cd "$(dirname "$0")/.."

# What is deployed must match a commit, so a rollback can redeploy an earlier one.
if [[ -n "$(git status --porcelain)" ]]; then
  echo "The working tree has uncommitted or untracked files. Commit or remove them before deploying:" >&2
  git status --short >&2
  exit 1
fi

# prod never changes as a side effect of anything else (spec AC-6.2).
if [[ "$environment" == prod ]]; then
  read -r -p "Deploying to prod. Type 'prod' to continue: " answer
  if [[ "$answer" != prod ]]; then
    echo "Aborted. Nothing was changed." >&2
    exit 1
  fi
fi

# Cloudflare takes the site's address from the project's name, and visitors see the one of prod (infrastructure spec,
# "Address of the `prod` site").
pages_project="alameda-$environment"
if [[ "$environment" == prod ]]; then
  pages_project=alamedapp
fi

stack_output() {
  aws cloudformation describe-stacks --region "$REGION" --stack-name "alameda-$environment" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

echo "==> 1/4 Backend: sam build and sam deploy ($environment)"
(
  cd infra
  sam build --config-env "$environment"
  # A frontend-only release has no stack changes; that is not an error.
  sam deploy --config-env "$environment" --no-fail-on-empty-changeset
)

# Runs after the stack update, so migrations must work with the previous and the new backend (spec AC-5.3).
echo "==> 2/4 Migrations ($environment)"
node backend/scripts/migrate.ts "$environment"

echo "==> 3/4 Frontend build"
api_url="$(stack_output ApiUrl)"
assistant_url="$(stack_output AssistantUrl)"
# Product photos are added only in dev; prod gets them with promote-catalog (add-product-photos design D-24).
photo_uploads=off
if [[ "$environment" == dev ]]; then
  photo_uploads=on
fi
VITE_API_BASE_URL="$api_url" VITE_ASSISTANT_URL="$assistant_url" VITE_PHOTO_UPLOADS="$photo_uploads" \
  pnpm --filter frontend build

# stdin from /dev/null: without a terminal, pnpm skips dependency build scripts instead of asking
# which to approve. Wrangler runs from frontend/ because it looks for the Pages Functions in the `functions/`
# folder of the directory it runs from, and bundles them with the site (add-product-photos design D-7).
echo "==> 4/4 Frontend upload to Cloudflare Pages ($pages_project)"
(
  cd frontend
  pnpm dlx "wrangler@$WRANGLER_VERSION" pages deploy dist \
    --project-name "$pages_project" --branch main </dev/null
)

echo "Done. $environment is live at $(stack_output FrontendUrl)"
