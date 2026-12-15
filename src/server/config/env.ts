import "server-only";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  AI_GATEWAY_MODE: z.literal("mock").default("mock"),

  NEXT_PUBLIC_APP_URL: z
    .url()
    .default("http://localhost:3000"),
});

export function getServerEnv() {
  const result = envSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    AI_GATEWAY_MODE: process.env.AI_GATEWAY_MODE,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  });

  if (!result.success) {
    const invalidFields = result.error.issues
      .map((issue) => issue.path.join("."))
      .join(", ");

    throw new Error(
      `Invalid server environment configuration: ${invalidFields}`
    );
  }

  return Object.freeze(result.data);
}