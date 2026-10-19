#!/usr/bin/env bash
set -euo pipefail
echo "Preflight only; this script does not deploy resources."
command -v node >/dev/null || { echo "Install Node.js 20+"; exit 1; }
command -v npm >/dev/null || { echo "Install npm"; exit 1; }
command -v sam >/dev/null || { echo "Install AWS SAM CLI"; exit 1; }
command -v aws >/dev/null || { echo "Install AWS CLI"; exit 1; }
node --version
sam --version
aws --version
echo "Review AWS account plan, region pricing, credits, and resource list before deployment."
