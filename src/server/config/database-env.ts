import "server-only";
import { z } from "zod";

export type DatabaseRole = "app" | "worker" | "webhook" | "auth";

const roleConfig = {
  auth: {
    env: "DATABASE_URL_AUTH",
    username: "gruman_auth_user",
    max: 5,
  },
  app: {
    env: "DATABASE_URL_APP",
    username: "gruman_app_user",
    max: 10,
  },
  worker: {
    env: "DATABASE_URL_WORKER",
    username: "gruman_worker_user",
    max: 5,
  },
  webhook: {
    env: "DATABASE_URL_WEBHOOK",
    username: "gruman_webhook_ingestor",
    max: 3,
  },
} as const;

const urlSchema = z.string().min(1).max(4096);

export function getDatabaseConfig(role: DatabaseRole) {
  const config = roleConfig[role];

  const parsed = urlSchema.safeParse(
    process.env[config.env]
  );

  if (!parsed.success) {
    throw new Error(
      `Missing or invalid database configuration: ${config.env}`
    );
  }

  let url: URL;
  let username: string;
  let password: string;

  try {
    url = new URL(parsed.data);
    username = decodeURIComponent(url.username);
    password = decodeURIComponent(url.password);
  } catch {
    throw new Error(
      `Invalid database URL: ${config.env}`
    );
  }

  if (
    url.protocol !== "postgresql:" ||
    username !== config.username ||
    password.length < 16 ||
    url.pathname !== "/gruman_ai" ||
    url.hostname !== "127.0.0.1" ||
    url.port !== "5432" ||
    url.search !== "" ||
    url.hash !== ""
  ) {
    throw new Error(
      `Unsafe database configuration: ${config.env}`
    );
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Production database configuration is not enabled"
    );
  }

  return Object.freeze({
    host: url.hostname,
    port: Number(url.port),
    database: "gruman_ai",
    user: username,
    password,
    max: config.max,
  });
}
