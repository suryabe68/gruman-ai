import "server-only";

import { verifyPassword } from "./password";

const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=65536,t=3,p=1$" +
  "AAAAAAAAAAAAAAAAAAAAAA" +
  "$" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export type LoginIdentity = Readonly<{
  userId: string;
  passwordHash: string | null;
  accountStatus: string;
  emailVerified: boolean;
}>;

export async function authenticatePassword(
  password: string,
  identity: LoginIdentity | null,
): Promise<boolean> {

  if (
    typeof password !== "string" ||
    password.length === 0 ||
    Buffer.byteLength(password, "utf8") > 1024
  ) {
    return false;
  }

  const eligible =
    identity !== null &&
    identity.accountStatus === "active" &&
    identity.emailVerified === true &&
    typeof identity.passwordHash === "string" &&
    identity.passwordHash.length > 0;

  const candidateHash =
    eligible && identity?.passwordHash
      ? identity.passwordHash
      : DUMMY_PASSWORD_HASH;

  const matched = await verifyPassword(
    password,
    candidateHash
  );

  return eligible && matched;
}
