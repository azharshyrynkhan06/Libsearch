#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
repo="${1:-azharshyrynkhan06/Libsearch}"
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT

gh api --paginate "repos/$repo/pages/builds?per_page=100" |
  jq -s 'add | map({status,commit,created_at,updated_at})' |
  jq -c '.[]' |
  while IFS= read -r build; do
    sha="$(jq -r '.commit' <<< "$build")"
    committed="$(gh api "repos/$repo/commits/$sha" --jq '.commit.committer.date')"
    jq -c --arg committed "$committed" '. + {committed_at:$committed}' <<< "$build"
  done |
  jq -s --arg repository "$repo" '{repository:$repository,deployments:sort_by(.updated_at)}' > "$tmp"
mv "$tmp" dora-deployments.json
