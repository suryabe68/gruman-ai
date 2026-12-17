import "server-only";

import type Razorpay from "razorpay";

import {
  assertRazorpayNetworkEnabled,
} from "../../security/payment-policy";

/**
 * Razorpay SDK access is intentionally disabled
 * during the payment foundation stage.
 *
 * External network access, merchant authorization,
 * and credential binding require a separate
 * activation review.
 */
export function getRazorpayClient(): Razorpay {

  return assertRazorpayNetworkEnabled();

}