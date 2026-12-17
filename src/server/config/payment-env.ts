import "server-only";

import { z } from "zod";

import {
  PaymentError,
} from "../services/payment/types";

const paymentEnvironmentSchema = z.object({
  NODE_ENV: z.enum([
    "development",
    "test",
    "production",
  ]),

  PAYMENT_PROVIDER:
    z.literal("razorpay"),

  PAYMENT_MODE: z.enum([
    "mock",
    "test",
    "live",
  ]),

  PAYMENT_LIVE_ENABLED: z.enum([
    "true",
    "false",
  ]),

  RAZORPAY_KEY_ID:
    z.string().max(256).optional(),

  RAZORPAY_KEY_SECRET:
    z.string().max(256).optional(),

  RAZORPAY_WEBHOOK_SECRET:
    z.string().max(256).optional(),
}).strict();

const testKeyIdSchema = z.string().regex(
  /^rzp_test_[A-Za-z0-9]{8,100}$/
);

const secretSchema = z.string().regex(
  /^[!-~]{16,256}$/
);

export type MockPaymentConfig = Readonly<{
  provider: "razorpay";
  mode: "mock";
  liveEnabled: false;
  networkEnabled: false;
}>;

export type TestPaymentConfig = Readonly<{
  provider: "razorpay";
  mode: "test";
  liveEnabled: false;
  networkEnabled: false;
  keyId: string;
  keySecret: string;
  webhookSecret: string | undefined;
}>;

export type PaymentConfig =
  | MockPaymentConfig
  | TestPaymentConfig;

export function validatePaymentEnvironment(
  input: unknown
): PaymentConfig {

  const result =
    paymentEnvironmentSchema.safeParse(input);

  if (!result.success) {
    throw new PaymentError(
      "PAYMENT_CONFIGURATION_INVALID"
    );
  }

  const env = result.data;

  if (
    env.PAYMENT_MODE === "live" ||
    env.PAYMENT_LIVE_ENABLED === "true"
  ) {
    throw new PaymentError(
      "PAYMENT_LIVE_DISABLED"
    );
  }

  if (env.NODE_ENV === "production") {
    throw new PaymentError(
      "PAYMENT_PRODUCTION_DISABLED"
    );
  }

  const keyId =
    env.RAZORPAY_KEY_ID ?? "";

  const keySecret =
    env.RAZORPAY_KEY_SECRET ?? "";

  const webhookSecret =
    env.RAZORPAY_WEBHOOK_SECRET ?? "";

  if (env.PAYMENT_MODE === "mock") {

    if (
      keyId !== "" ||
      keySecret !== "" ||
      webhookSecret !== ""
    ) {
      throw new PaymentError(
        "PAYMENT_CREDENTIALS_NOT_ALLOWED"
      );
    }

    return Object.freeze({
      provider: "razorpay",
      mode: "mock",
      liveEnabled: false,
      networkEnabled: false,
    });
  }

  if (
    !testKeyIdSchema.safeParse(keyId).success ||
    !secretSchema.safeParse(keySecret).success
  ) {
    throw new PaymentError(
      "PAYMENT_CREDENTIALS_INVALID"
    );
  }

  if (
    webhookSecret !== "" &&
    (
      !secretSchema.safeParse(
        webhookSecret
      ).success ||
      webhookSecret === keySecret ||
      webhookSecret === keyId
    )
  ) {
    throw new PaymentError(
      "PAYMENT_CREDENTIALS_INVALID"
    );
  }

  return Object.freeze({
    provider: "razorpay",
    mode: "test",
    liveEnabled: false,
    networkEnabled: false,
    keyId,
    keySecret,
    webhookSecret:
      webhookSecret || undefined,
  });
}

export function getPaymentConfig():
  PaymentConfig {

  return validatePaymentEnvironment({
    NODE_ENV:
      process.env.NODE_ENV,

    PAYMENT_PROVIDER:
      process.env.PAYMENT_PROVIDER,

    PAYMENT_MODE:
      process.env.PAYMENT_MODE,

    PAYMENT_LIVE_ENABLED:
      process.env.PAYMENT_LIVE_ENABLED,

    RAZORPAY_KEY_ID:
      process.env.RAZORPAY_KEY_ID,

    RAZORPAY_KEY_SECRET:
      process.env.RAZORPAY_KEY_SECRET,

    RAZORPAY_WEBHOOK_SECRET:
      process.env.RAZORPAY_WEBHOOK_SECRET,
  });
}

export function getPaymentConfigStatus() {

  const config = getPaymentConfig();

  return Object.freeze({
    provider: config.provider,
    mode: config.mode,
    liveEnabled: false,
    networkEnabled: false,
    credentialsConfigured:
      config.mode === "test",

    webhookConfigured:
      config.mode === "test" &&
      config.webhookSecret !== undefined,
  });
}