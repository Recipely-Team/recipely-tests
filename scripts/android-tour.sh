#!/usr/bin/env bash
# Signs the installed Android app in with the dev test account and opens every screen of it.
#
#   npm run android:tour             from a fresh install
#   npm run android:tour -- --create also creates a recipe in every way the app offers (about 15 model calls)
#   SKIP_SIGN_IN=1 npm run android:tour
#
# The app must be a RELEASE build that talks to dev (docs: maestro/README.md). Required before
# every app release: v1.19.0-v1.21.1 went white on Android after an AI recipe, past every other check.
set -euo pipefail
cd "$(dirname "$0")/.."
read_env() { grep -E "^$1=" .env | head -1 | cut -d= -f2- | sed -E "s/^[\"']|[\"']$//g"; }
export MAESTRO_EMAIL="${RECIPELY_TEST_EMAIL:-$(read_env RECIPELY_TEST_EMAIL)}"
export MAESTRO_PASSWORD="${RECIPELY_TEST_PASSWORD:-$(read_env RECIPELY_TEST_PASSWORD)}"
export MAESTRO_CLI_NO_ANALYTICS=1
# The ids it opens must come from the server the installed app talks to.
export RECIPELY_API_URL="${ANDROID_TOUR_API_URL:-https://dev-api.recipely.net}"

if [ -z "${SKIP_SIGN_IN:-}" ]; then maestro test maestro/subflows/sign-in.yaml; fi
if [ "${1:-}" = "--create" ]; then export RECIPELY_CREATE_E2E=1; shift; fi
npx playwright test --project=android-native --workers=1 --reporter=list "$@"
