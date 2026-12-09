import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { mode, prompt, aspectRatio, cameraMotion, duration, imageDataUrl, audioDataUrl } = body;

    const falKey = process.env.FAL_KEY;
    const elevenLabsKey = process.env.ELEVENLABS_API_KEY;

    // 1. TEXT-TO-AUDIO via ElevenLabs Sound Generation (if key provided)
    if (mode === "t2a" && elevenLabsKey) {
      const elRes = await fetch("https://api.elevenlabs.io/v1/sound-generation", {
        method: "POST",
        headers: {
          "xi-api-key": elevenLabsKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text: prompt || "Cinematic atmospheric whoosh and deep bass impact",
          duration_seconds: 5,
        }),
      });

      if (elRes.ok) {
        const audioBuffer = await elRes.arrayBuffer();
        const base64Audio = Buffer.from(audioBuffer).toString("base64");
        return NextResponse.json({
          status: "completed",
          mode,
          type: "audio",
          outputUrl: `data:audio/mpeg;base64,${base64Audio}`,
          provider: "GRUMAN Audio (ElevenLabs)",
        });
      }
    }

    // 2. FAL.AI MULTIMODAL ENGINE (if FAL_KEY provided)
    if (falKey) {
      let endpoint = "https://fal.run/fal-ai/flux/schnell";
      let payload: Record<string, unknown> = {
        prompt,
        image_size: aspectRatio === "9:16" ? "portrait_16_9" : aspectRatio === "1:1" ? "square_hd" : "landscape_16_9",
      };

      const motionSuffix =
        cameraMotion && cameraMotion !== "None" ? `, ${cameraMotion} camera movement, cinematic 4k` : "";

      if (mode === "t2v") {
        endpoint = "https://fal.run/fal-ai/kling-video/v1.6/standard/text-to-video";
        payload = {
          prompt: `${prompt}${motionSuffix}`,
          duration: duration || "5",
          aspect_ratio: aspectRatio || "16:9",
        };
      } else if (mode === "i2v") {
        if (!imageDataUrl) {
          return NextResponse.json({ error: "Reference image is required for Image-to-Video" }, { status: 400 });
        }
        endpoint = "https://fal.run/fal-ai/kling-video/v1.6/standard/image-to-video";
        payload = {
          prompt: `${prompt || "Animate smoothly"}${motionSuffix}`,
          image_url: imageDataUrl,
          duration: duration || "5",
        };
      } else if (mode === "a2i") {
        // Audio-to-Image: Uses prompt/mood description to render visual art
        endpoint = "https://fal.run/fal-ai/flux/schnell";
        payload = {
          prompt: `Visual album artwork inspired by audio rhythm and mood: ${prompt || "ethereal electronic synthwave landscape"}`,
          image_size: aspectRatio === "9:16" ? "portrait_16_9" : aspectRatio === "1:1" ? "square_hd" : "landscape_16_9",
        };
      } else if (mode === "a2v") {
        if (!imageDataUrl || !audioDataUrl) {
          return NextResponse.json(
            { error: "Both Portrait Image and Audio file are required for Audio-to-Video" },
            { status: 400 }
          );
        }
        endpoint = "https://fal.run/fal-ai/sadtalker";
        payload = {
          source_image_url: imageDataUrl,
          driven_audio_url: audioDataUrl,
        };
      }

      const falRes = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Key ${falKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = await falRes.json();
      const outputUrl = data?.images?.[0]?.url || data?.video?.url || data?.audio?.url;

      if (!outputUrl) {
        return NextResponse.json(
          { error: data?.detail || "Model provider returned no media output" },
          { status: 502 }
        );
      }

      return NextResponse.json({
        status: "completed",
        mode,
        type: mode.includes("v") ? "video" : mode === "t2a" ? "audio" : "image",
        outputUrl,
        provider: "GRUMAN Live Engine",
      });
    }

    // 3. DEMO PREVIEW ENGINE (Active when API keys are empty)
    await new Promise((resolve) => setTimeout(resolve, 1500));

    const demoOutputs: Record<string, { type: "image" | "video" | "audio"; url: string }> = {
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

    const selected = demoOutputs[mode] || demoOutputs.t2i;

    return NextResponse.json({
      status: "completed",
      mode,
      type: selected.type,
      outputUrl: selected.url,
      provider: "GRUMAN Studio Preview",
    });
  } catch (error) {
    console.error("Generation error:", error);
    return NextResponse.json({ error: "Internal server error during generation" }, { status: 500 });
  }
}