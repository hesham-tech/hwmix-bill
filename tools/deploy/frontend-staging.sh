#!/usr/bin/env bash
set -euo pipefail
revision="${1:?Git revision required}"
[[ "$revision" =~ ^[a-f0-9]{40}$ ]] || exit 2
base=/home/u715355537/apps/hwnix-frontend-staging
web=/home/u715355537/domains/hwnix.com/public_html/staging
release="$base/releases/$revision"
[[ "$(whoami)" == u715355537 && "$(realpath "$base")" == "$base" ]] || exit 2
exec 9>"$base/deploy.lock"
flock -w 300 9

# Initial physical-directory conversion is an explicit provisioning operation.
[[ -L "$web" && "$(readlink "$web")" == "$base/current" ]] || {
    echo 'Expected provisioned staging symlink; refusing physical-root replacement'; exit 2;
}
[[ "$(realpath "$base/releases")" == "$base/releases" ]] || exit 2
[[ ! -e "$release" && ! -L "$release" ]] || {
    echo 'Release directory already exists; refusing to overwrite an immutable revision'; exit 2;
}

mkdir "$release"
[[ "$(realpath "$release")" == "$release" ]] || exit 2
tar -xzf "$base/incoming/$revision.tgz" -C "$release"
test -s "$release/index.html"
test -s "$release/.htaccess"
[[ "$(cat "$release/staging-revision.txt")" == "$revision" ]] || exit 2
previous="$(readlink "$base/current" || true)"
# Existing tabs can still request old hashed chunks after a deployment.
if [[ "$previous" == "$base/releases/"* && -d "$previous/assets" ]]; then
    [[ "$(realpath "$previous")" == "$previous" ]] || exit 2
    cp -an "$previous/assets/." "$release/assets/"
fi
health_check() {
    local actual
    for attempt in 1 2 3 4; do
        actual="$(curl --fail --silent --show-error --max-time 30 https://staging.hwnix.com/staging-revision.txt || true)"
        if [[ "$actual" == "$revision" ]] && curl --fail --silent --show-error --max-time 30 https://staging.hwnix.com/ > /dev/null; then
            return 0
        fi
        sleep 5
    done
    return 1
}
# This script is sent through SSH; its companion is sent in the same stream.
switch_release
echo "Activated staging frontend revision $revision"
