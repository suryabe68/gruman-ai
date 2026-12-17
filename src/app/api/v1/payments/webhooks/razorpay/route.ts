import {
    assertWebhookRuntimeEnabled,
} from "@/server/security/webhook-policy";

export const runtime = "nodejs";

export async function POST(): Promise<Response> {

    try {

        assertWebhookRuntimeEnabled();

    } catch {

        return Response.json(
            {
                error: {
                    code: "WEBHOOK_UNAVAILABLE",
                    message:
                        "Webhook processing is unavailable.",
                },
            },
            {
                status: 503,

                headers: {
                    "Cache-Control": "no-store",
                    "Pragma": "no-cache",
                    "X-Content-Type-Options": "nosniff",
                },
            }
        );
    }
}