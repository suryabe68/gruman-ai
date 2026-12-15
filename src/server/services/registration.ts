import "server-only";

import { randomUUID } from "node:crypto";

import {
  generateOtp,
  hashOtp,
} from "../security/otp";

import {
  hashPassword,
} from "../security/password";

import {
  createRateLimitIdentities,
  normalizeRegistrationEmail,
} from "../security/rate-limit-identity";

import {
  reserveOtpOperation,
  issueRegistrationOtp,
  registerVerifiedUser,
} from "../repositories/otp";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface RegistrationInput {
  email: string;
  fullName: string;
  password: string;
  challengeId: string;
  otp: string;
}

type RegistrationResult =
  | { status: "rejected" }
  | {
      status: "created";
      userId: string;
      workspaceId: string;
    };

export async function prepareRegistrationEmail(
  rawEmail: string,
  trustedClientIp: string,
) {
  const email = normalizeRegistrationEmail(rawEmail);

  const identities = createRateLimitIdentities(
    email,
    trustedClientIp,
  );

  const ticketId = await reserveOtpOperation(
    "send",
    email,
    identities.emailHash,
    identities.ipHash,
  );

  if (!ticketId) {
    return null;
  }

  const challengeId = randomUUID();
  const code = generateOtp();

  const codeHash = hashOtp(
    code,
    {
      challengeId,
      email,
      purpose: "registration",
    },
  );

  const issued = await issueRegistrationOtp(
    ticketId,
    challengeId,
    email,
    codeHash,
  );

  if (!issued) {
    return null;
  }

  // Internal delivery payload only.
  // Never return this object from a public API.
  return {
    email,
    challengeId,
    code,
  };
}

export async function completeRegistration(
  input: RegistrationInput,
  trustedClientIp: string,
): Promise<RegistrationResult> {
  if (
    !input ||
    typeof input.fullName !== "string" ||
    Buffer.byteLength(input.fullName, "utf8") > 800
  ) {
    return { status: "rejected" };
  }

  const email = normalizeRegistrationEmail(input.email);
  const fullName = input.fullName.trim();

  const identities = createRateLimitIdentities(
    email,
    trustedClientIp,
  );

  const ticketId = await reserveOtpOperation(
    "verify",
    email,
    identities.emailHash,
    identities.ipHash,
  );

  if (!ticketId) {
    return { status: "rejected" };
  }

  if (
    [...fullName].length < 1 ||
    [...fullName].length > 200 ||
    /\p{Cc}/u.test(fullName) ||
    typeof input.challengeId !== "string" ||
    !UUID_PATTERN.test(input.challengeId) ||
    typeof input.otp !== "string" ||
    !/^[0-9]{6}$/.test(input.otp) ||
    typeof input.password !== "string" ||
    Buffer.byteLength(input.password, "utf8") > 1024 ||
    [...input.password].length < 15
  ) {
    return { status: "rejected" };
  }

  const candidateHash = hashOtp(
    input.otp,
    {
      challengeId: input.challengeId,
      email,
      purpose: "registration",
    },
  );

  const passwordHash = await hashPassword(
    input.password,
  );

  const result = await registerVerifiedUser(
    ticketId,
    input.challengeId,
    email,
    fullName,
    passwordHash,
    candidateHash,
  );

  if (result.registration_status === "rejected") {
    return { status: "rejected" };
  }

  if (
    result.registration_status !== "created" ||
    !result.user_id ||
    !result.workspace_id
  ) {
    throw new Error("REGISTRATION_RESULT_INVALID");
  }

  return {
    status: "created",
    userId: result.user_id,
    workspaceId: result.workspace_id,
  };
}
