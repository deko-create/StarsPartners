#!/usr/bin/env bash
set -euo pipefail

if ! command -v brew >/dev/null 2>&1; then
	echo "Homebrew is required for qa extras installation."
	exit 1
fi

PROFILE="${1:-core}"

CORE_FORMULAE=(
	shellcheck
	actionlint
	hadolint
	yamllint
	openapi-generator
	semgrep
	trivy
	gitleaks
	syft
	osv-scanner
	docker-compose
	crane
	lychee
	markdownlint-cli2
	dive
	zizmor
	cosign
)

MOBILE_FORMULAE=(
	scrcpy
	websocat
)

PERFORMANCE_FORMULAE=(
	k6
)

DEV_FORMULAE=(
	fd
	bat
	git-delta
	fzf
	httpie
	hyperfine
	gron
	watchexec
	just
)

FORMULAE=("${CORE_FORMULAE[@]}")

case "${PROFILE}" in
core) ;;
mobile)
	FORMULAE=("${MOBILE_FORMULAE[@]}")
	;;
performance)
	FORMULAE=("${PERFORMANCE_FORMULAE[@]}")
	;;
dev)
	FORMULAE=("${DEV_FORMULAE[@]}")
	;;
all)
	FORMULAE=(
		"${CORE_FORMULAE[@]}"
		"${MOBILE_FORMULAE[@]}"
		"${PERFORMANCE_FORMULAE[@]}"
		"${DEV_FORMULAE[@]}"
	)
	;;
*)
	echo "Unknown profile: ${PROFILE}. Use core, mobile, performance, dev, or all."
	exit 2
	;;
esac

echo "Installing QA tools profile '${PROFILE}' with Homebrew..."
for formula in "${FORMULAE[@]}"; do
	if brew list --versions "$formula" >/dev/null 2>&1; then
		echo "  - $formula already installed"
		continue
	fi
	echo "  - installing $formula"
	brew install "$formula"
done

echo "QA extra tools installation completed."
