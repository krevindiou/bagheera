export class WebauthnCredentialSummaryDto {
  id!: string;
  deviceName!: string | null;
  createdAt!: Date;
  lastUsedAt!: Date | null;
  /** Synced to a password manager or cloud keychain; null until its next use. */
  backedUp!: boolean | null;
}
