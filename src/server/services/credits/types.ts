export type CreditReservationStatus =
  | "reserved"
  | "captured"
  | "released"
  | "partially_captured";

export type ReserveCreditInput = Readonly<{
  sessionToken: string;
  workspaceId: string;
  referenceId: string;
  credits: string;
  idempotencyKey: string;
}>;

export type ResolveCreditInput = Readonly<{
  workspaceId: string;
  reservationId: string;
  captureCredits: string;
  idempotencyKey: string;
}>;

export type CreditBalanceSnapshot = Readonly<{
  credit_balance: string;
  workspace_reserved_credits: string;
  available_credits: string;
}>;

export type CreditReservationResult =
  CreditBalanceSnapshot &
    Readonly<{
      reservation_id: string;
      workspace_id: string;
      reference_id: string;
      status: "reserved";
      reserved_credits: string;
      expires_at: string;
    }>;

export type CreditResolutionResult =
  CreditBalanceSnapshot &
    Readonly<{
      reservation_id: string;
      workspace_id: string;
      reference_id: string;
      status: Exclude<
        CreditReservationStatus,
        "reserved"
      >;
      original_reserved_credits: string;
      captured_credits: string;
      released_credits: string;
      resolved_at: string;
    }>;

export type CreditEngineErrorCode =
  | "INVALID_CREDIT_REQUEST"
  | "CREDIT_ACCESS_DENIED"
  | "CREDIT_ENGINE_DISABLED"
  | "INVALID_CREDIT_RESPONSE"
  | "CREDIT_TRANSACTION_OUTCOME_UNKNOWN";

export class CreditEngineError extends Error {
  constructor(
    public readonly code: CreditEngineErrorCode
  ) {
    super(code);
    this.name = "CreditEngineError";
  }
}