import "server-only";

import { z } from "zod";

export const loginSchema = z.object({
  email: z.string()
    .max(254)
    .trim()
    .toLowerCase()
    .pipe(z.email())
    .refine(
      (value) =>
        Buffer.byteLength(value, "utf8") <= 254
    ),

  password: z.string()
    .min(1)
    .max(1024)
    .refine(
      (value) =>
        Buffer.byteLength(value, "utf8") <= 1024
    ),
}).strict();

export type LoginInput = z.infer<
  typeof loginSchema
>;
