import { randomUUID } from "node:crypto";
import {
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

import { docClient } from "../lib/db.js";
import { getIdentity, requireRole } from "../lib/auth.js";
import { isConsentActive } from "../lib/consent.js";
import { audit } from "../lib/audit.js";
import {
  response,
  parseBody,
  fail,
  requireString,
} from "../lib/http.js";
import { httpError } from "../lib/errors.js";
import {
  createDocumentUpload,
  verifyUploadedDocument,
  createDocumentDownload,
} from "../lib/documents.js";

const RECORDS = () => process.env.RECORDS_TABLE;
const CONSENTS = () => process.env.CONSENTS_TABLE;
const DOCUMENTS = () => process.env.DOCUMENTS_TABLE;

async function getRecord(recordId) {
  const result = await docClient.send(
    new GetCommand({
      TableName: RECORDS(),
      Key: { recordId },
    }),
  );
  return result.Item || null;
}

async function getConsent(consentId) {
  const result = await docClient.send(
    new GetCommand({
      TableName: CONSENTS(),
      Key: { consentId },
    }),
  );
  return result.Item || null;
}

async function activeConsentFor({
  doctorSub,
  patientSub,
  recordId,
  scope = "read",
}) {
  const result = await docClient.send(
    new QueryCommand({
      TableName: CONSENTS(),
      IndexName: "byPatient",
      KeyConditionExpression: "patientSub = :p",
      ExpressionAttributeValues: {
        ":p": patientSub,
      },
    }),
  );

  return (
    (result.Items || []).find((consent) => {
      if (
        consent.doctorSub !== doctorSub ||
        !isConsentActive(consent)
      ) {
        return false;
      }

      if (
        !Array.isArray(consent.scopes) ||
        !consent.scopes.includes(scope) ||
        !Array.isArray(consent.recordIds)
      ) {
        return false;
      }

      if (recordId === undefined) return true;

      return (
        consent.recordIds.includes("*") ||
        consent.recordIds.includes(recordId)
      );
    }) || null
  );
}

function cleanRecord(item) {
  if (!item) return item;
  const { patientSub, ...publicRecord } = item;
  return publicRecord;
}

function ensureKnownRole(identity) {
  if (!identity || !identity.sub) {
    throw httpError("Unauthorized", 401);
  }

  if (!["patient", "doctor"].includes(identity.role)) {
    throw httpError("A patient or doctor role is required", 403);
  }
}

async function authorizeRecordAccess(identity, record, scope) {
  if (!record) {
    throw httpError("Record not found", 404);
  }

  if (identity.role === "patient") {
    if (record.patientSub !== identity.sub) {
      throw httpError("Forbidden", 403);
    }
    return;
  }

  requireRole(identity, "doctor");

  const consent = await activeConsentFor({
    doctorSub: identity.sub,
    patientSub: record.patientSub,
    recordId: record.recordId,
    scope,
  });

  if (!consent) {
    throw httpError(`Active ${scope} consent required`, 403);
  }
}

async function handle(event) {
  const method = event.requestContext?.http?.method;
  const path = event.rawPath || "/";

  if (method === "OPTIONS") {
    return response(204, {});
  }

  if (method === "GET" && path === "/health") {
    return response(200, {
      status: "ok",
      service: "ehr-hie-api",
    });
  }

  const identity = getIdentity(event);
  ensureKnownRole(identity);

  if (method === "GET" && path === "/me") {
    return response(200, {
      sub: identity.sub,
      username: identity.username,
      role: identity.role,
    });
  }

  // GET /records
  if (method === "GET" && path === "/records") {
    if (identity.role === "patient") {
      const result = await docClient.send(
        new QueryCommand({
          TableName: RECORDS(),
          IndexName: "byPatient",
          KeyConditionExpression: "patientSub = :p",
          ExpressionAttributeValues: {
            ":p": identity.sub,
          },
        }),
      );

      return response(200, {
        records: (result.Items || []).map(cleanRecord),
      });
    }

    requireRole(identity, "doctor");

    const consentResult = await docClient.send(
      new QueryCommand({
        TableName: CONSENTS(),
        IndexName: "byDoctor",
        KeyConditionExpression: "doctorSub = :d",
        ExpressionAttributeValues: {
          ":d": identity.sub,
        },
      }),
    );

    const activeReadConsents = (consentResult.Items || []).filter(
      (consent) =>
        isConsentActive(consent) &&
        Array.isArray(consent.scopes) &&
        consent.scopes.includes("read") &&
        Array.isArray(consent.recordIds),
    );

    const recordsById = new Map();

    for (const consent of activeReadConsents) {
      const patientRecords = await docClient.send(
        new QueryCommand({
          TableName: RECORDS(),
          IndexName: "byPatient",
          KeyConditionExpression: "patientSub = :p",
          ExpressionAttributeValues: {
            ":p": consent.patientSub,
          },
        }),
      );

      for (const record of patientRecords.Items || []) {
        if (
          consent.recordIds.includes("*") ||
          consent.recordIds.includes(record.recordId)
        ) {
          recordsById.set(record.recordId, record);
        }

        if (recordsById.size >= 100) break;
      }

      if (recordsById.size >= 100) break;
    }

    return response(200, {
      records: [...recordsById.values()].map(cleanRecord),
    });
  }

  // POST /records
  if (method === "POST" && path === "/records") {
    const body = parseBody(event);
    let patientSub;

    if (identity.role === "patient") {
      patientSub = identity.sub;
    } else {
      requireRole(identity, "doctor");

      patientSub = requireString(
        body.patientSub,
        "patientSub",
        200,
      );

      const consent = await activeConsentFor({
        doctorSub: identity.sub,
        patientSub,
        recordId: "*",
        scope: "write",
      });

      if (!consent || !consent.recordIds.includes("*")) {
        throw httpError(
          "Active write consent for all records is required",
          403,
        );
      }
    }

    const title = requireString(body.title, "title", 120);
    const recordType = requireString(
      body.recordType,
      "recordType",
      60,
    );
    const summary = requireString(body.summary, "summary", 3000);
    const now = new Date().toISOString();

    const item = {
      recordId: randomUUID(),
      patientSub,
      title,
      recordType,
      summary,
      createdAt: now,
      updatedAt: now,
      createdBy: identity.sub,
      entries: [],
    };

    await docClient.send(
      new PutCommand({
        TableName: RECORDS(),
        Item: item,
        ConditionExpression: "attribute_not_exists(recordId)",
      }),
    );

    await audit({
      actorSub: identity.sub,
      actorRole: identity.role,
      action: "RECORD_CREATE",
      targetId: item.recordId,
    });

    return response(201, {
      record: cleanRecord(item),
    });
  }

  // Match individual records without matching nested routes.
  const recordMatch = path.match(/^\/records\/([^/]+)$/);

  // GET /records/{recordId}
  if (recordMatch && method === "GET") {
    const record = await getRecord(recordMatch[1]);

    await authorizeRecordAccess(identity, record, "read");

    await audit({
      actorSub: identity.sub,
      actorRole: identity.role,
      action: "RECORD_READ",
      targetId: record.recordId,
    });

    return response(200, {
      record: cleanRecord(record),
    });
  }

  // PATCH /records/{recordId}
  if (recordMatch && method === "PATCH") {
    const record = await getRecord(recordMatch[1]);

    if (!record) {
      throw httpError("Record not found", 404);
    }

    const body = parseBody(event);

    if (identity.role === "patient") {
      if (record.patientSub !== identity.sub) {
        throw httpError("Forbidden", 403);
      }

      const title =
        body.title === undefined
          ? record.title
          : requireString(body.title, "title", 120);

      const summary =
        body.summary === undefined
          ? record.summary
          : requireString(body.summary, "summary", 3000);

      await docClient.send(
        new UpdateCommand({
          TableName: RECORDS(),
          Key: { recordId: record.recordId },
          UpdateExpression:
            "SET title = :t, summary = :s, updatedAt = :u",
          ExpressionAttributeValues: {
            ":t": title,
            ":s": summary,
            ":u": new Date().toISOString(),
          },
        }),
      );
    } else {
      requireRole(identity, "doctor");

      const consent = await activeConsentFor({
        doctorSub: identity.sub,
        patientSub: record.patientSub,
        recordId: record.recordId,
        scope: "write",
      });

      if (!consent) {
        throw httpError("Active write consent required", 403);
      }

      const note = requireString(body.note, "note", 2000);
      const entry = {
        entryId: randomUUID(),
        authorSub: identity.sub,
        type: "visit-note",
        note,
        createdAt: new Date().toISOString(),
      };

      await docClient.send(
        new UpdateCommand({
          TableName: RECORDS(),
          Key: { recordId: record.recordId },
          UpdateExpression:
            "SET entries = list_append(if_not_exists(entries, :empty), :entry), updatedAt = :u",
          ExpressionAttributeValues: {
            ":empty": [],
            ":entry": [entry],
            ":u": new Date().toISOString(),
          },
        }),
      );
    }

    await audit({
      actorSub: identity.sub,
      actorRole: identity.role,
      action: "RECORD_UPDATE",
      targetId: record.recordId,
    });

    return response(200, {
      message: "Record updated",
    });
  }

  // POST /records/{recordId}/documents/upload-url
  if (
    method === "POST" &&
    /^\/records\/[^/]+\/documents\/upload-url$/.test(path)
  ) {
    const match = path.match(
      /^\/records\/([^/]+)\/documents\/upload-url$/,
    );
    const record = await getRecord(match[1]);

    await authorizeRecordAccess(identity, record, "write");

    const body = parseBody(event);
    const contentType = requireString(
      body.contentType,
      "contentType",
      100,
    );

    const fileSize = Number(body.fileSize);

    const upload = await createDocumentUpload({
      patientSub: record.patientSub,
      recordId: record.recordId,
      contentType,
      fileSize,
    });

    const documentItem = {
      documentId: upload.documentId,
      patientSub: record.patientSub,
      recordId: record.recordId,
      s3Key: upload.key,
      contentType: upload.contentType,
      fileSize: upload.fileSize,
      status: "PENDING_UPLOAD",
      createdBy: identity.sub,
      createdAt: new Date().toISOString(),
    };

    await docClient.send(
      new PutCommand({
        TableName: DOCUMENTS(),
        Item: documentItem,
        ConditionExpression: "attribute_not_exists(documentId)",
      }),
    );

    await audit({
      actorSub: identity.sub,
      actorRole: identity.role,
      action: "DOCUMENT_UPLOAD_URL_CREATE",
      targetId: upload.documentId,
    });

    return response(201, {
      documentId: upload.documentId,
      uploadUrl: upload.uploadUrl,
      expiresInSeconds: upload.expiresInSeconds,
      contentType: upload.contentType,
      fileSize: upload.fileSize,
    });
  }

  // POST /records/{recordId}/documents/complete
  if (
    method === "POST" &&
    /^\/records\/[^/]+\/documents\/complete$/.test(path)
  ) {
    const match = path.match(
      /^\/records\/([^/]+)\/documents\/complete$/,
    );
    const record = await getRecord(match[1]);

    await authorizeRecordAccess(identity, record, "write");

    const body = parseBody(event);
    const documentId = requireString(
      body.documentId,
      "documentId",
      100,
    );

    const result = await docClient.send(
      new GetCommand({
        TableName: DOCUMENTS(),
        Key: { documentId },
      }),
    );

    const document = result.Item;

    if (
      !document ||
      document.recordId !== record.recordId ||
      document.patientSub !== record.patientSub
    ) {
      throw httpError("Document not found", 404);
    }

    if (document.status !== "PENDING_UPLOAD") {
      throw httpError("Document is not awaiting upload completion", 409);
    }

    const verification = await verifyUploadedDocument({
      key: document.s3Key,
      documentId: document.documentId,
      recordId: document.recordId,
      expectedSize: document.fileSize,
      expectedContentType: document.contentType,
    });

    await docClient.send(
      new UpdateCommand({
        TableName: DOCUMENTS(),
        Key: { documentId },
        UpdateExpression:
          "SET #status = :status, verifiedAt = :verifiedAt",
        ConditionExpression: "#status = :pending",
        ExpressionAttributeNames: {
          "#status": "status",
        },
        ExpressionAttributeValues: {
          ":status": "AVAILABLE",
          ":pending": "PENDING_UPLOAD",
          ":verifiedAt": verification.verifiedAt,
        },
      }),
    );

    await audit({
      actorSub: identity.sub,
      actorRole: identity.role,
      action: "DOCUMENT_UPLOAD_COMPLETE",
      targetId: documentId,
    });

    return response(200, {
      documentId,
      status: "AVAILABLE",
      message: "Document upload verified",
    });
  }

  // GET /documents/{documentId}/download-url
  const downloadUrlMatch = path.match(
    /^\/documents\/([^/]+)\/download-url$/,
  );

  if (downloadUrlMatch && method === "GET") {
    const documentId = downloadUrlMatch[1];

    const result = await docClient.send(
      new GetCommand({
        TableName: DOCUMENTS(),
        Key: { documentId },
      }),
    );

    const document = result.Item;

    if (!document || document.status !== "AVAILABLE") {
      throw httpError("Document not found", 404);
    }

    const record = await getRecord(document.recordId);

    if (
      !record ||
      record.patientSub !== document.patientSub
    ) {
      throw httpError("Document not found", 404);
    }

    await authorizeRecordAccess(identity, record, "read");

    const download = await createDocumentDownload({
      key: document.s3Key,
    });

    await audit({
      actorSub: identity.sub,
      actorRole: identity.role,
      action: "DOCUMENT_DOWNLOAD_URL_CREATE",
      targetId: documentId,
    });

    return response(200, {
      documentId,
      downloadUrl: download.downloadUrl,
      expiresInSeconds: download.expiresInSeconds,
    });
  }

  // GET /consents
  if (method === "GET" && path === "/consents") {
    const isPatient = identity.role === "patient";

    const result = await docClient.send(
      new QueryCommand({
        TableName: CONSENTS(),
        IndexName: isPatient ? "byPatient" : "byDoctor",
        KeyConditionExpression: isPatient
          ? "patientSub = :v"
          : "doctorSub = :v",
        ExpressionAttributeValues: {
          ":v": identity.sub,
        },
      }),
    );

    return response(200, {
      consents: result.Items || [],
    });
  }

  // POST /consents
  if (method === "POST" && path === "/consents") {
    requireRole(identity, "doctor");

    const body = parseBody(event);
    const patientSub = requireString(
      body.patientSub,
      "patientSub",
      200,
    );

    const scopeInput = Array.isArray(body.scopes)
      ? body.scopes
      : ["read"];

    const scopes = [...new Set(scopeInput)].filter((scope) =>
      ["read", "write"].includes(scope),
    );

    if (
      !scopes.includes("read") ||
      scopes.length !== scopeInput.length
    ) {
      throw httpError(
        "Scopes must contain read and optionally write",
        400,
      );
    }

    const recordIds =
      Array.isArray(body.recordIds) && body.recordIds.length
        ? [...new Set(body.recordIds)]
        : ["*"];

    if (
      recordIds.some(
        (id) =>
          typeof id !== "string" ||
          id.length === 0 ||
          id.length > 100,
      )
    ) {
      throw httpError("Invalid recordIds", 400);
    }

    const expiresInHours = Number(body.expiresInHours ?? 24);

    if (
      !Number.isFinite(expiresInHours) ||
      expiresInHours < 1 ||
      expiresInHours > 168
    ) {
      throw httpError(
        "expiresInHours must be between 1 and 168",
        400,
      );
    }

    const item = {
      consentId: randomUUID(),
      patientSub,
      doctorSub: identity.sub,
      status: "PENDING",
      scopes,
      recordIds,
      createdAt: new Date().toISOString(),
      expiresAt: Date.now() + expiresInHours * 60 * 60 * 1000,
    };

    await docClient.send(
      new PutCommand({
        TableName: CONSENTS(),
        Item: item,
        ConditionExpression: "attribute_not_exists(consentId)",
      }),
    );

    await audit({
      actorSub: identity.sub,
      actorRole: identity.role,
      action: "CONSENT_REQUEST",
      targetId: item.consentId,
    });

    return response(201, {
      consent: item,
    });
  }

  // PATCH /consents/{consentId}
  const consentMatch = path.match(/^\/consents\/([^/]+)$/);

  if (consentMatch && method === "PATCH") {
    requireRole(identity, "patient");

    const consent = await getConsent(consentMatch[1]);

    if (!consent) {
      throw httpError("Consent not found", 404);
    }

    if (consent.patientSub !== identity.sub) {
      throw httpError("Forbidden", 403);
    }

    const body = parseBody(event);
    const action = body.action;
    let status;

    if (
      action === "approve" &&
      consent.status === "PENDING" &&
      consent.expiresAt > Date.now()
    ) {
      status = "APPROVED";
    } else if (
      action === "reject" &&
      consent.status === "PENDING"
    ) {
      status = "REJECTED";
    } else if (
      action === "revoke" &&
      consent.status === "APPROVED"
    ) {
      status = "REVOKED";
    } else {
      throw httpError(
        "Invalid consent action or consent state",
        400,
      );
    }

    await docClient.send(
      new UpdateCommand({
        TableName: CONSENTS(),
        Key: { consentId: consent.consentId },
        UpdateExpression: "SET #s = :s, updatedAt = :u",
        ConditionExpression: "#s = :oldStatus",
        ExpressionAttributeNames: {
          "#s": "status",
        },
        ExpressionAttributeValues: {
          ":s": status,
          ":u": new Date().toISOString(),
          ":oldStatus": consent.status,
        },
      }),
    );

    await audit({
      actorSub: identity.sub,
      actorRole: identity.role,
      action: `CONSENT_${status}`,
      targetId: consent.consentId,
    });

    return response(200, {
      consentId: consent.consentId,
      status,
    });
  }

  // GET /exchanges/{patientId}/records
  const exchangeMatch = path.match(
    /^\/exchanges\/([^/]+)\/records$/,
  );

  if (exchangeMatch && method === "GET") {
    requireRole(identity, "doctor");

    const patientSub = exchangeMatch[1];

    const consent = await activeConsentFor({
      doctorSub: identity.sub,
      patientSub,
      scope: "read",
    });

    if (!consent) {
      throw httpError(
        "Active consent for this patient is required",
        403,
      );
    }

    const result = await docClient.send(
      new QueryCommand({
        TableName: RECORDS(),
        IndexName: "byPatient",
        KeyConditionExpression: "patientSub = :p",
        ExpressionAttributeValues: {
          ":p": patientSub,
        },
      }),
    );

    const records = (result.Items || []).filter(
      (record) =>
        consent.recordIds.includes("*") ||
        consent.recordIds.includes(record.recordId),
    );

    await audit({
      actorSub: identity.sub,
      actorRole: identity.role,
      action: "HEALTH_EXCHANGE",
      targetId: patientSub,
      details: {
        count: records.length,
      },
    });

    return response(200, {
      records: records.map(cleanRecord),
    });
  }

  throw httpError("Route not found", 404);
}

export async function handler(event) {
  try {
    return await handle(event);
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        name: error?.name || "Error",
        statusCode: error?.statusCode || 500,
        message: error?.statusCode
          ? error.message
          : "Internal server error",
      }),
    );

    // Audit failures must not hide the original response.
    try {
      const claims =
        event?.requestContext?.authorizer?.jwt?.claims || {};

      const groupsRaw = claims["cognito:groups"];

      const groups = Array.isArray(groupsRaw)
        ? groupsRaw
        : typeof groupsRaw === "string"
          ? groupsRaw.split(",").map((group) => group.trim())
          : [];

      await audit({
        actorSub: claims.sub || "anonymous",
        actorRole: groups.includes("doctor")
          ? "doctor"
          : groups.includes("patient")
            ? "patient"
            : "unknown",
        action: "REQUEST_ERROR",
        outcome: "DENIED",
        details: {
          statusCode: error?.statusCode || 500,
        },
      });
    } catch {
      // Do not expose sensitive information if auditing fails.
    }

    return fail(error);
  }
}