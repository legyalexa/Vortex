// Audio engine backed by user-provided MP3 sound effects + Web Audio voice chimes
import { applySinkId, normalizeDeviceId } from './audioDevices';

const SOUND_URLS: Record<string, string> = {
  airhorn: '/assets/aistudio/air-horn-sound-effect_94fe3df2.mp3',
  rimshot: '/assets/aistudio/ba-dum-tss_4_196166c0.mp3',
  applause: '/assets/aistudio/applause-4_a14fb13d.mp3',
  bruh: '/assets/aistudio/movie_1_6a04c344.mp3',
  fanfare: '/assets/aistudio/victory_6_efa17310.mp3',
  ping: '/assets/aistudio/discord_ping_sound_effect_78b2688e.mp3',
  callRing: '/assets/aistudio/discord-call-sound_1dab60b4.mp3',
  voiceJoin: '/assets/aistudio/discord_join_call_d7173186.mp3',
  voiceLeave: '/assets/aistudio/discord-leave-noise_d6df15ca.mp3',
  mute: '/assets/aistudio/discordmute_4c73fcd4.mp3',
  streamStart: '/assets/aistudio/discord-stream-start_7MsfgpB_8fa51b7e.mp3',
  streamStop: '/assets/aistudio/discord-stream-stop_482f06f2.mp3',
};

class VortexAudioEngine {
  private audioCache: Record<string, HTMLAudioElement> = {};
  private soundboardMuted = false;
  private outputDeviceId = 'default';
  private activeRingEl: HTMLAudioElement | null = null;
  private ringToken = 0;

  setOutputDevice(deviceId: string | undefined | null) {
    this.outputDeviceId = normalizeDeviceId(deviceId);
    if (this.activeRingEl) {
      void applySinkId(this.activeRingEl, this.outputDeviceId);
    }
  }

  setSoundboardMuted(muted: boolean) {
    this.soundboardMuted = muted;
  }

  isSoundboardMuted(): boolean {
    return this.soundboardMuted;
  }

  private playClipUrl(url: string, volume = 0.7) {
    if (typeof window === 'undefined') return;
    try {
      let base = this.audioCache[url];
      if (!base) {
        base = new Audio(url);
        this.audioCache[url] = base;
      }
      const instance = base.cloneNode(true) as HTMLAudioElement;
      instance.volume = volume;
      instance.currentTime = 0;
      void applySinkId(instance, this.outputDeviceId).finally(() => {
        instance.play().catch(() => {});
      });
    } catch {
      // ignore playback restrictions before first user gesture
    }
  }

  playIncomingCallRing(repeatCount = 3) {
    if (typeof window === 'undefined') return;
    this.stopIncomingCallRing();
    const myToken = ++this.ringToken;
    let remaining = Math.max(1, repeatCount);

    const playNext = () => {
      if (myToken !== this.ringToken || remaining <= 0) {
        if (myToken === this.ringToken) {
          this.activeRingEl = null;
        }
        return;
      }
      remaining -= 1;
      try {
        const audio = new Audio(SOUND_URLS.callRing);
        audio.volume = 0.85;
        this.activeRingEl = audio;
        void applySinkId(audio, this.outputDeviceId);
        audio.addEventListener(
          'ended',
          () => {
            if (myToken !== this.ringToken) return;
            if (remaining > 0) {
              setTimeout(() => {
                if (myToken === this.ringToken) playNext();
              }, 220);
            } else {
              this.activeRingEl = null;
            }
          },
          { once: true }
        );
        audio.play().catch(() => {
          if (myToken === this.ringToken) {
            this.activeRingEl = null;
          }
        });
      } catch {
        this.activeRingEl = null;
      }
    };

    playNext();
  }

  stopIncomingCallRing() {
    this.ringToken += 1;
    if (this.activeRingEl) {
      try {
        this.activeRingEl.pause();
        this.activeRingEl.currentTime = 0;
      } catch {
        // ignore
      }
      this.activeRingEl = null;
    }
  }

  playMessagePing() {
    this.playClipUrl(SOUND_URLS.ping, 0.75);
  }

  playVoiceJoin() {
    this.playClipUrl(SOUND_URLS.voiceJoin, 0.75);
  }

  playVoiceLeave() {
    this.playClipUrl(SOUND_URLS.voiceLeave, 0.75);
  }

  playMuteToggle(_muted: boolean) {
    this.playClipUrl(SOUND_URLS.mute, 0.7);
  }

  playStreamStart() {
    this.playClipUrl(SOUND_URLS.streamStart, 0.75);
  }

  playStreamStop() {
    this.playClipUrl(SOUND_URLS.streamStop, 0.75);
  }

  playSoundboard(clipId: string) {
    if (this.soundboardMuted) return;
    const url = SOUND_URLS[clipId];
    if (url) {
      this.playClipUrl(url, 0.8);
    }
  }
}

export const audioEngine = new VortexAudioEngine();

export const SOUNDBOARD_CLIPS = [
  { id: 'airhorn', name: 'Airhorn', emoji: '📣' },
  { id: 'rimshot', name: 'Ba Dum Tss', emoji: '🥁' },
  { id: 'applause', name: 'Applause', emoji: '👏' },
  { id: 'bruh', name: 'Bruh', emoji: '🗿' },
  { id: 'fanfare', name: 'Victory', emoji: '🏆' },
  { id: 'ping', name: 'Ping', emoji: '🔔' },
];
