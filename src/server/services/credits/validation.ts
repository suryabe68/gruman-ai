import "server-only";

import { z } from "zod";

import {
  CreditEngineError,
  type ReserveCreditInput,
  type ResolveCreditInput,
  type CreditReservationResult,
  type CreditResolutionResult,
} from "./types";

const MAX_BIGINT = BigInt(
  "9223372036854775807"
);

const uuidSchema = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
);

const sessionTokenSchema = z.string().regex(
  /^[0-9a-f]{64}$/
);

const idempotencyKeySchema = z.string().regex(
  /^[A-Za-z0-9_-]{16,128}$/
);

const creditAmountSchema = z.string()
  .max(19)
  .regex(/^(0|[1-9][0-9]*)$/)
  .refine(
    (value) =>
      /^(0|[1-9][0-9]{0,18})$/.test(value) &&
      BigInt(value) <= MAX_BIGINT
  );

const positiveCreditSchema =
  creditAmountSchema.refine(
    (value) => value !== "0"
  );

const timestampSchema = z.string()
  .max(64)
  .refine(
    (value) => Number.isFinite(Date.parse(value))
  );

const reserveInputSchema = z.object({
  sessionToken: sessionTokenSchema,
  workspaceId: uuidSchema,
  referenceId: uuidSchema,
  credits: positiveCreditSchema,
  idempotencyKey: idempotencyKeySchema,
}).strict();

const resolveInputSchema = z.object({
  workspaceId: uuidSchema,
  reservationId: uuidSchema,
  captureCredits: creditAmountSchema,
  idempotencyKey: idempotencyKeySchema,
}).strict();

const balanceFields = {
  credit_balance: creditAmountSchema,
  workspace_reserved_credits: creditAmountSchema,
  available_credits: creditAmountSchema,
};

const reservationResultSchema = z.object({
  ...balanceFields,
  reservation_id: uuidSchema,
  workspace_id: uuidSchema,
  reference_id: uuidSchema,
  status: z.literal("reserved"),
  reserved_credits: positiveCreditSchema,
  expires_at: timestampSchema,
}).strict();

const resolutionResultSchema = z.object({
  ...balanceFields,
  reservation_id: uuidSchema,
  workspace_id: uuidSchema,
  reference_id: uuidSchema,
  status: z.enum([
    "captured",
    "released",
    "partially_captured",
  ]),
  original_reserved_credits: positiveCreditSchema,
  captured_credits: creditAmountSchema,
  released_credits: creditAmountSchema,
  resolved_at: timestampSchema,
}).strict();

function assertBalanceInvariant(
  balance: string,
  reserved: string,
  available: string
): void {
  const b = BigInt(balance);
  const r = BigInt(reserved);
  const a = BigInt(available);

  if (r > b || b - r !== a) {
    throw new CreditEngineError(
      "INVALID_CREDIT_RESPONSE"
    );
  }
}

export function validateReserveInput(
  input: unknown
): ReserveCreditInput {
  const result =
    reserveInputSchema.safeParse(input);

  if (!result.success) {
    throw new CreditEngineError(
      "INVALID_CREDIT_REQUEST"
    );
  }

  return Object.freeze(result.data);
}

export function validateResolveInput(
  input: unknown
): ResolveCreditInput {
  const result =
    resolveInputSchema.safeParse(input);

  if (!result.success) {
    throw new CreditEngineError(
      "INVALID_CREDIT_REQUEST"
    );
  }

  return Object.freeze(result.data);
}

export function validateReservationResult(
  input: unknown,
  expected: ReserveCreditInput
): CreditReservationResult {
  const result =
    reservationResultSchema.safeParse(input);

  if (!result.success) {
    throw new CreditEngineError(
      "INVALID_CREDIT_RESPONSE"
    );
  }

  const data = result.data;

  assertBalanceInvariant(
    data.credit_balance,
    data.workspace_reserved_credits,
    data.available_credits
  );

  if (
    data.workspace_id !== expected.workspaceId ||
    data.reference_id !== expected.referenceId ||
    data.reserved_credits !== expected.credits ||
    BigInt(data.workspace_reserved_credits) <
      BigInt(data.reserved_credits)
  ) {
    throw new CreditEngineError(
      "INVALID_CREDIT_RESPONSE"
    );
  }

  return Object.freeze(data);
}

export function validateResolutionResult(
  input: unknown,
  expected: ResolveCreditInput
): CreditResolutionResult {
  const result =
    resolutionResultSchema.safeParse(input);

  if (!result.success) {
    throw new CreditEngineError(
      "INVALID_CREDIT_RESPONSE"
    );
  }

  const data = result.data;

  assertBalanceInvariant(
    data.credit_balance,
    data.workspace_reserved_credits,
    data.available_credits
  );

  const original =
    BigInt(data.original_reserved_credits);

  const captured =
    BigInt(data.captured_credits);

  const released =
    BigInt(data.released_credits);

  const zero = BigInt(0);

  const expectedStatus =
    captured === zero
      ? "released"
      : released === zero
        ? "captured"
        : "partially_captured";

  if (
    data.workspace_id !== expected.workspaceId ||
    data.reservation_id !== expected.reservationId ||
    data.captured_credits !== expected.captureCredits ||
    captured + released !== original ||
    data.status !== expectedStatus
  ) {
    throw new CreditEngineError(
      "INVALID_CREDIT_RESPONSE"
    );
  }

  return Object.freeze(data);
}