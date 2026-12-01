"use client";

import AudioPlayer from "@/components/audio/AudioPlayer";

const TRACKS = [
  { name: "Rain, Rain, Rain", artist: "Konstantin Pazuzu Studio", file: "/music/rain-thunder-piano.mp3", license: "Pixabay License" },
  { name: "Quiet Rain",       artist: "Konstantin Pazuzu Studio", file: "/music/quiet-rain-piano.mp3",  license: "Pixabay License" },
  { name: "Sleepy Rain",      artist: "Lorenzo Buczek",           file: "/music/sleepy-rain.mp3",       license: "Pixabay License" },
  { name: "Tokyo Cafe",       artist: "Tvari",                    file: "/music/tokyo-cafe.mp3",        license: "Pixabay License" },
  { name: "Wallpaper",        artist: "Kevin MacLeod",            file: "/music/wallpaper.mp3",         license: "CC BY 4.0" },
  { name: "Chill",            artist: "Kevin MacLeod",            file: "/music/chill.mp3",             license: "CC BY 4.0" },
  { name: "Chill Wave",       artist: "Kevin MacLeod",            file: "/music/chill-wave.mp3",        license: "CC BY 4.0" },
];

export default function MusicPlayerWindow() {
  return <AudioPlayer tracks={TRACKS} loop showAttribution className="h-full justify-center" />;
}
