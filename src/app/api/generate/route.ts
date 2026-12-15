import { NextResponse } from "next/server";
import { getServerEnv } from "@/server/config/env";

type MediaType = "image" | "video" | "audio";

const demoOutputs: Record<
  string,
  { type: MediaType; url: string }
> = {
  t2i: {
    type: "image",
    url: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1200&auto=format&fit=crop",
  },

  a2i: {
    type: "image",
    url: "https://images.unsplash.com/photo-1511379938547-c1f69419868d?q=80&w=1200&auto=format&fit=crop",
  },

  t2v: {
    type: "video",
    url: "https://assets.mixkit.co/videos/preview/mixkit-stars-in-space-1610-large.mp4",
  },

  i2v: {
    type: "video",
    url: "https://assets.mixkit.co/videos/preview/mixkit-aerial-view-of-city-traffic-at-night-11-large.mp4",
  },

  a2v: {
    type: "video",
    url: "https://assets.mixkit.co/videos/preview/mixkit-waves-in-the-water-1164-large.mp4",
  },

  t2a: {
    type: "audio",
    url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
  },
};

export async function POST(req: Request) {
  // Validate server configuration before generation.
  try {
    getServerEnv();
  } catch {
    console.error("Generation environment validation failed");

    return NextResponse.json(
      {
        error: "Generation service is unavailable",
      },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      typeof body.mode !== "string" ||
      !Object.hasOwn(demoOutputs, body.mode)
    ) {
      return NextResponse.json(
        {
          error: "Invalid generation mode",
        },
        { status: 400 }
      );
    }

    const mode = body.mode;

    // Mock-only generation.
    // No external AI provider calls are permitted.

    await new Promise((resolve) =>
      setTimeout(resolve, 1500)
    );

    const selected = demoOutputs[mode];

    return NextResponse.json({
      status: "completed",
      mode,
      type: selected.type,
      outputUrl: selected.url,
      provider: "GRUMAN Studio Preview",
    });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        {
          error: "Invalid JSON request",
        },
        { status: 400 }
      );
    }

    console.error("Mock generation failed");

    return NextResponse.json(
      {
        error: "Internal server error during generation",
      },
      { status: 500 }
    );
  }
}