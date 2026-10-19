# Frontend (next stage)

This first package focuses on the backend, tests, and infrastructure as requested. The next stage should add React + Vite pages for login, patient dashboard, doctor dashboard, records, consent requests, and exchange inbox, configured from the SAM stack outputs.

Use environment variables such as:
- `VITE_API_BASE_URL`
- `VITE_COGNITO_USER_POOL_ID`
- `VITE_COGNITO_CLIENT_ID`
- `VITE_AWS_REGION`

Do not put AWS secret access keys in frontend variables.
