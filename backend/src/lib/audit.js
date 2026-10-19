import { randomUUID } from "node:crypto";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { docClient } from "./db.js";

export async function audit({
  actorSub,
  actorRole,
  action,
  targetId = "none",
  outcome = "SUCCESS",
  details = {},
}) {
  const tableName = process.env.AUDIT_TABLE;

  if (!tableName) {
    throw new Error("AUDIT_TABLE environment variable is not configured");
  }

  if (
    typeof actorSub !== "string" ||
    typeof actorRole !== "string" ||
    typeof action !== "string"
  ) {
    throw new Error("Invalid audit event fields");
  }

  if (
    !details ||
    typeof details !== "object" ||
    Array.isArray(details)
  ) {
    throw new Error("Audit details must be an object");
  }

  const item = {
    auditId: randomUUID(),
    createdAt: new Date().toISOString(),
    actorSub,
    actorRole,
    action,
    targetId,
    outcome,
    details,
  };

  await docClient.send(
    new PutCommand({
      TableName: tableName,
      Item: item,
      ConditionExpression: "attribute_not_exists(auditId)",
    }),
  );
}