export interface DocumentSummary {
  versionId?: string;
  id: string;
  code: string;
  organizationId: string;
  entityType: string;
  entityId: string;
  documentType: string;
  fileName: string;
  fileExtension: string;
  mimeType: string;
  fileSizeBytes: number;
  versionNumber: number;
  uploadedBy: string;
  uploadedAt: string;
  createdAt: string;
  updatedAt: string;
}
export interface DocumentVersion {
  id: string;
  documentId: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  versionNumber: number;
  uploadedBy: string;
  uploadedAt: string;
}
export interface StoredDocumentVersion extends DocumentVersion {
  storageBucket: string;
  storagePath: string;
  sha256: string;
}
export interface UploadReservation {
  id: string;
  documentId: string;
  organizationId: string;
  storageBucket: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  expiresAt: string;
  status: string;
}
