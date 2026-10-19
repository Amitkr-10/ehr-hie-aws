# Cloud-Based EHR and Secure Health Information Exchange

A student demonstration project using React/Vite (frontend to be added in the next implementation stage), AWS Lambda, API Gateway HTTP API, DynamoDB, Cognito, and AWS SAM.

**Safety:** synthetic data only. This is an educational prototype, not a production medical system or a compliance-certified healthcare application.

## Current package contents

- `backend/`: Node.js 20 Lambda handlers, shared authorization/consent/audit helpers, and unit tests.
- `infra/template.yaml`: AWS SAM template for API Gateway, Lambda, Cognito, DynamoDB, and CloudWatch log retention.
- `docs/`: architecture, security, cost checklist, and manual test matrix.
- `seed/`: synthetic JSON data and a seed script.
- `frontend/`: placeholder README for the next stage.
- `scripts/`: deployment preflight and cleanup guidance.

## Architecture

Browser → Amplify Hosting (frontend, planned) → API Gateway HTTP API (Cognito JWT authorizer) → Lambda → DynamoDB. Lambda logs go to CloudWatch. IAM roles grant each Lambda only the table permissions it needs.

## Important cost warning

This template does not deploy automatically. Review the template and current AWS account-plan eligibility, region pricing, quotas, and credits before deploying. AWS Budgets alerts are not a hard spending cap. Do not upgrade the account plan. The available $100 credit balance is not a guarantee that every service/feature is eligible or that no out-of-pocket charge is possible.

## Requirements

- Node.js 20+
- AWS CLI configured using a secure local profile (never paste credentials into chat)
- AWS SAM CLI
- An AWS region supported by the services in the template

## Local tests

From the project root:

```bash
cd backend
npm install
npm test
```

Tests use Node's built-in test runner and do not require AWS credentials.

## Build and deployment (NOT RUN)

1. Confirm your AWS account is still on the Free plan and verify each resource/service's eligibility and current pricing in your chosen region.
2. Configure a local AWS CLI profile using an approved authentication method.
3. From the project root, run `sam validate --lint --template-file infra/template.yaml`.
4. Run `sam build --template-file infra/template.yaml`.
5. Inspect the changes and costs before deploying. Deployment may create billable resources.
6. Only after you explicitly approve the resource list and cost risk, run `sam deploy --guided --template-file .aws-sam/build/template.yaml`.
7. Save the stack outputs; use the API URL and Cognito details to configure the frontend when it is implemented.
8. Test with synthetic accounts and records only.

The template intentionally has no automatic deployment command or credentials.

## API overview

- `GET /health` — health check
- `GET /me` — authenticated identity and role
- `GET /records` — patient sees own records; doctor sees records explicitly shared with them
- `POST /records` — patient creates a record for self; doctor can create a record only for a patient with active consent
- `GET /records/{recordId}` — record access enforced by owner or active doctor consent
- `PATCH /records/{recordId}` — patient updates own record; doctor can append a visit note only with active consent
- `GET /consents` — patient sees own consents; doctor sees requests/consents involving them
- `POST /consents` — doctor requests access to a patient record scope
- `PATCH /consents/{consentId}` — patient approves/rejects/revokes consent
- `GET /exchanges/{patientId}/records` — doctor fetches records for a patient only with active consent

## Important prototype limitations

- Consent approval/revocation is a simple demo workflow; no legal signature or identity-proofing workflow.
- The API uses Cognito groups (`patient`, `doctor`) and a `sub` claim. Patient records must store the patient's Cognito `sub` as `patientSub`.
- For the demo, create Cognito users and assign groups manually. Production provisioning requires stronger verification.
- No file uploads, external hospital integrations, FHIR validation, or production compliance controls are included in this first stage.
