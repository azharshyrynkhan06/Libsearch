#!/usr/bin/env bash
set -euo pipefail
repo="${1:-azharshyrynkhan06/Libsearch}"
gh run list -R "$repo" --limit 50 --json workflowName,conclusion,createdAt,updatedAt,headSha,url
gh api "repos/$repo/pages/builds/latest" --jq '{status,commit,created_at,updated_at,duration}'
sha=$(gh api "repos/$repo/pages/builds/latest" --jq .commit)
gh api "repos/$repo/commits/$sha" --jq '{sha,committed_at:.commit.committer.date}'
