# Cost-control checklist

The stack may include:
- AWS SAM/CloudFormation stack
- Cognito User Pool and app client
- API Gateway HTTP API
- One Lambda function
- Three DynamoDB tables and three GSIs
- CloudWatch log group(s)
- Amplify Hosting (only when the frontend is added)

Before deployment:
1. Verify Free account plan eligibility for each service/feature in the AWS console.
2. Verify region-specific pricing, free-plan limits, quotas, and credits.
3. Check whether deployment artifacts in S3 are covered.
4. Keep traffic and synthetic data minimal.
5. Keep logs short (7 days) and avoid verbose request-body logging.
6. Set billing notifications, but remember alerts are not hard spending caps.
7. Inspect Cost and Usage after deployment.
8. Delete the stack and any separately created resources after the demo; verify deletion in CloudFormation, DynamoDB, Cognito, API Gateway, Lambda, CloudWatch, and S3.
9. Never upgrade to Paid plan as a workaround.

No precise cost promise is made here because prices and eligibility depend on account plan, region, usage, and current AWS terms.
