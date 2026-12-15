import "server-only";

import { z } from "zod";

const emailSchema = z.string()
  .max(254)
  .transform(value => value.trim().toLowerCase())
  .pipe(z.email())
  .refine(value => Buffer.byteLength(value, "utf8") <= 254);

export const registrationOtpRequestSchema = z.object({
  email: emailSchema,
}).strict();

export const registrationCompleteSchema = z.object({
  email: emailSchema,

  fullName: z.string()
    .max(400)
    .transform(value => value.trim())
    .refine(value =>
      [...value].length >= 1 &&
      [...value].length <= 200 &&
      Buffer.byteLength(value, "utf8") <= 800 &&
      !/\p{Cc}/u.test(value)
    ),

  password: z.string()
    .max(1024)
    .refine(value =>
      [...value].length >= 15 &&
      Buffer.byteLength(value, "utf8") <= 1024
    ),

  challengeId: z.string().regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
  ),

  otp: z.string().regex(/^[0-9]{6}$/),

}).strict();
