# Architecture

## Request path
1. React SPA is hosted as static assets (Amplify Hosting planned as the next stage).
2. Cognito authenticates a user and issues JWTs.
3. Browser sends the JWT to API Gateway HTTP API.
4. API Gateway JWT authorizer verifies issuer, signature, and audience.
5. Lambda validates the user's Cognito group and checks ownership/consent on every protected operation.
6. Lambda reads/writes DynamoDB.
7. Lambda emits limited audit events to DynamoDB and operational logs to CloudWatch.

## DynamoDB tables
- Records: partition key `recordId`; GSI `byPatient` on `patientSub`.
- Consents: partition key `consentId`; GSIs `byPatient` and `byDoctor`.
- AuditLogs: partition key `auditId`.

## Security boundary
Frontend role-specific navigation is for usability only. Backend authorization is authoritative. No table is public. Lambda uses execution roles. Do not store credentials in source code.

## Prototype limitation
This is not a production clinical platform. It does not provide verified healthcare identities, clinical workflow governance, full FHIR conformance, legal consent signatures, or formal regulatory certification.
