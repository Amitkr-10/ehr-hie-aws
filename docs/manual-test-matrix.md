# Manual test matrix

Use only synthetic test users and records.

| Scenario | Expected result |
|---|---|
| Unauthenticated request to `/me` | API Gateway rejects request |
| Patient requests own `/records` | Only own records returned |
| Patient requests another patient's record ID | 403 |
| Doctor requests record without consent | 403 |
| Doctor requests record with approved, unexpired read consent | 200 |
| Doctor requests after consent revoked | 403 |
| Doctor requests after consent expiry | 403 |
| Patient approves pending request | Consent status becomes APPROVED |
| Patient rejects pending request | Consent status becomes REJECTED |
| Patient revokes approved request | Consent status becomes REVOKED |
| Invalid JSON body | 400 |
| Missing required fields | 400 |
| Record create/update | Audit event written |
| Unauthorized access attempt | Denied response and limited audit event if audit storage is available |

Note: run `npm test` for local pure-function tests. Integration tests require a deployed stack and test accounts.
