// Intentionally not an auto-run seed script.
// Create synthetic Cognito users through the AWS Console or a separately reviewed script,
// assign each user to exactly one group (patient or doctor), then use the user's Cognito `sub`
// to create records in DynamoDB. Never seed real medical information.
console.log("Seed guidance only. Create synthetic Cognito users and use their sub claim for patientSub.");
