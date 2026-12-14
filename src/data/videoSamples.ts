export interface VideoSampleItem {
  id: string;
  title: string;
  creator: string;
  prompt: string;
  videoUrl: string;
  posterUrl: string;
  aspectClass: string;
  likes: string;
  tag: string;
}

export const VIDEO_SAMPLES: VideoSampleItem[] = [
  {
    id: "vid-1",
    title: "Neon Rain Cyberpunk",
    creator: "@solaris_dir",
    prompt: "Anamorphic 35mm shot of a lone figure walking through neon-lit Tokyo rain at midnight, volumetric fog, wet asphalt reflections, 24fps film grain",
    videoUrl: "https://videos.pexels.com/video-files/3129671/3129671-sd_640_360_30fps.mp4",
    posterUrl: "https://images.pexels.com/photos/3129671/pexels-photo-3129671.jpeg?auto=compress&cs=tinysrgb&w=600",
    aspectClass: "aspect-[9/16]",
    likes: "1.2k",
    tag: "Cinema 4K",
  },
  {
    id: "vid-2",
    title: "Desert Dune Expedition",
    creator: "@aria_vfx",
    prompt: "Sweeping drone push-in over golden Sahara sand dunes at sunset, dramatic amber rim lighting, dust particles catching the light",
    videoUrl: "https://videos.pexels.com/video-files/2169880/2169880-sd_640_360_30fps.mp4",
    posterUrl: "https://images.pexels.com/photos/2169880/pexels-photo-2169880.jpeg?auto=compress&cs=tinysrgb&w=600",
    aspectClass: "aspect-[4/3]",
    likes: "845",
    tag: "Drone Rig",
  },
  {
    id: "vid-3",
    title: "Ocean Cliff Waves",
    creator: "@kuro_frames",
    prompt: "Slow motion crashing ocean waves against dark volcanic basalt cliffs, moody overcast sky, hyper-realistic water spray",
    videoUrl: "https://videos.pexels.com/video-files/1093662/1093662-sd_640_360_30fps.mp4",
    posterUrl: "https://images.pexels.com/photos/1093662/pexels-photo-1093662.jpeg?auto=compress&cs=tinysrgb&w=600",
    aspectClass: "aspect-[9/16]",
    likes: "2.4k",
    tag: "Slow-Mo",
  },
  {
    id: "vid-4",
    title: "Abstract Liquid Gold",
    creator: "@gruman_lab",
    prompt: "Macro studio shot of molten liquid gold and obsidian fluid swirling in zero gravity, sharp specular highlights, commercial product aesthetic",
    videoUrl: "https://videos.pexels.com/video-files/3141208/3141208-sd_640_360_25fps.mp4",
    posterUrl: "https://images.pexels.com/photos/3141208/pexels-photo-3141208.jpeg?auto=compress&cs=tinysrgb&w=600",
    aspectClass: "aspect-square",
    likes: "530",
    tag: "Macro VFX",
  },
  {
    id: "vid-5",
    title: "Alpine Mist Forest",
    creator: "@nova_lens",
    prompt: "Mystical pine forest shrouded in morning mist, sunbeams piercing through tall trees, steady dolly forward movement",
    videoUrl: "https://videos.pexels.com/video-files/1448735/1448735-sd_640_360_24fps.mp4",
    posterUrl: "https://images.pexels.com/photos/1448735/pexels-photo-1448735.jpeg?auto=compress&cs=tinysrgb&w=600",
    aspectClass: "aspect-[4/5]",
    likes: "910",
    tag: "Dolly In",
  },
  {
    id: "vid-6",
    title: "Cybernetic Light Trails",
    creator: "@zeroloss_ai",
    prompt: "High-speed night highway light trails curving through futuristic metropolis skyscrapers, cyberpunk blue and magenta color grade",
    videoUrl: "https://videos.pexels.com/video-files/856973/856973-sd_640_360_25fps.mp4",
    posterUrl: "https://images.pexels.com/photos/856973/pexels-photo-856973.jpeg?auto=compress&cs=tinysrgb&w=600",
    aspectClass: "aspect-[9/16]",
    likes: "1.8k",
    tag: "Hyperlapse",
  },
];