// One preview at a time: Apple's 30-second clips, played inside Nava.
export const player = $state({ src: '', playing: false });

let audio: HTMLAudioElement | undefined;

export function toggle(src: string | undefined) {
  if (!src) return;
  audio ??= Object.assign(new Audio(), { preload: 'none' });
  if (player.src === src && player.playing) {
    audio.pause();
    return;
  }
  audio.onplay = () => (player.playing = true);
  audio.onpause = audio.onended = () => (player.playing = false);
  if (player.src !== src) audio.src = src;
  player.src = src;
  audio.play().catch(() => (player.playing = false));
}

export function stop() {
  audio?.pause();
}
