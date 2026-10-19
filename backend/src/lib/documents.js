
import { randomUUID } from "node:crypto";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const s3 = new S3Client({});

export const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

const EXTENSIONS = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};

function getBucketName() {
  const bucket = process.env.DOCUMENTS_BUCKET;

  if (!bucket) {
    throw new Error("DOCUMENTS_BUCKET is not configured");
  }

  return bucket;
}

function validateDocumentKey(key) {
  if (
    typeof key !== "string" ||
    key.length > 1024 ||
    !/^patients\/[^/]+\/records\/[^/]+\/[0-9a-f-]+\.(pdf|jpg|png)$/i.test(key)
  ) {
    throw new Error("Invalid document key");
  }
}

export async function createDocumentUpload({
  patientSub,
  recordId,
  contentType,
  fileSize,
}) {
  if (
    typeof patientSub !== "string" ||
    !patientSub ||
    typeof recordId !== "string" ||
    !recordId
  ) {
    throw new Error("Patient and record are required");
  }

  if (!ALLOWED_TYPES.has(contentType)) {
    throw new Error("Only PDF, JPEG, and PNG files are allowed");
  }

  if (
    !Number.isInteger(fileSize) ||
    fileSize < 1 ||
    fileSize > MAX_FILE_BYTES
  ) {
    throw new Error("File size must be between 1 byte and 5 MB");
  }

  const documentId = randomUUID();
  const extension = EXTENSIONS[contentType];
  const key =
    `patients/${patientSub}/records/${recordId}/${documentId}.${extension}`;

  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: getBucketName(),
      Key: key,
      ContentType: contentType,
      ContentLength: fileSize,
      Metadata: {
        "document-id": documentId,
        "record-id": recordId,
      },
    }),
    { expiresIn: 300 },
  );

  return {
    documentId,
    key,
    uploadUrl,
    expiresInSeconds: 300,
    contentType,
    fileSize,
  };
}

/**
 * Verify an uploaded object before registering it as a document.
 * Call this only after checking the caller's access to the record.
 */
export async function verifyUploadedDocument({
  key,
  documentId,
  recordId,
  expectedSize,
  expectedContentType,
}) {
  validateDocumentKey(key);

  if (
    !Number.isInteger(expectedSize) ||
    expectedSize < 1 ||
    expectedSize > MAX_FILE_BYTES ||
    !ALLOWED_TYPES.has(expectedContentType)
  ) {
    throw new Error("Invalid expected document properties");
  }

  const result = await s3.send(
    new HeadObjectCommand({
      Bucket: getBucketName(),
      Key: key,
    }),
  );

  if (
    result.ContentLength !== expectedSize ||
    result.ContentLength > MAX_FILE_BYTES ||
    result.ContentType !== expectedContentType ||
    result.Metadata?.["document-id"] !== documentId ||
    result.Metadata?.["record-id"] !== recordId
  ) {
    throw new Error("Uploaded document verification failed");
  }

  return {
    size: result.ContentLength,
    contentType: result.ContentType,
    verifiedAt: new Date().toISOString(),
  };
}

export async function createDocumentDownload({ key }) {
  validateDocumentKey(key);

  const downloadUrl = await getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: getBucketName(),
      Key: key,
    }),
    { expiresIn: 60 },
  );

  return {
    downloadUrl,
    expiresInSeconds: 60,
  };
}
