import { VoiceMeshSignal } from '../types/vortex';
import { applySinkId, normalizeDeviceId } from './audioDevices';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

export interface VoiceMeshHooks {
  onWriteSignal: (
    toUid: string,
    payload: {
      sessionId: string;
      channelId?: string;
      offer?: string;
      answer?: string;
      candidates?: string[];
      reset?: boolean;
    }
  ) => void;
  onSpeakingChange: (speaking: boolean) => void;
  onMicStatusChange: (hasMic: boolean, error: string | null) => void;
  onRemoteScreenStream?: (peerUid: string, stream: MediaStream | null) => void;
}

interface PeerEntry {
  peerUid: string;
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement | null;
  remoteMicStream: MediaStream | null;
  remoteMicStreamId: string | null;
  remoteScreenStream: MediaStream | null;
  remoteScreenStreamId: string | null;
  screenVideoSender: RTCRtpSender | null;
  screenAudioSender: RTCRtpSender | null;
  lastAudioStreamId: string | null;
  lastAudioTrack: MediaStreamTrack | null;
  remoteSessionId: string | null;
  offerSent: boolean;
  makingOffer: boolean;
  needsRenegotiation: boolean;
  appliedOfferRaw: string | null;
  appliedAnswerRaw: string | null;
  appliedCandidates: Set<string>;
  queuedCandidates: RTCIceCandidateInit[];
  outgoingCandidates: string[];
  flushTimer: ReturnType<typeof setTimeout> | null;
  hasSentLocalTrack: boolean;
}

/**
 * Multi-party WebRTC audio & screen-share mesh manager.
 * Works identically for 1-on-1 DM calls, Group DM calls (3+ participants),
 * and Server Voice Channels using deterministic initial offerer tie-breaking
 * (`myUid < peerUid` sends initial offer) plus polite-peer rollback for
 * mid-session renegotiation (e.g., starting/stopping screen sharing).
 */
export class WebRTCAudioMeshManager {
  private myUid: string | null = null;
  private sessionId: string | null = null;
  private channelId: string | undefined = undefined;
  private hooks: VoiceMeshHooks | null = null;

  private localStream: MediaStream | null = null;
  private localScreenStream: MediaStream | null = null;
  private hasMic = false;
  private micError: string | null = null;
  private muted = false;
  private deafened = false;
  private inputDeviceId = 'default';
  private outputDeviceId = 'default';
  private noiseSuppression = true;

  private peers = new Map<string, PeerEntry>();
  private audioContainer: HTMLDivElement | null = null;
  private analyserCtx: AudioContext | null = null;
  private speakingRaf: number | null = null;
  private lastSpeaking = false;

  async startSession(params: {
    myUid: string;
    sessionId: string;
    channelId?: string;
    noiseSuppression?: boolean;
    inputDeviceId?: string;
    outputDeviceId?: string;
    initialScreenStream?: MediaStream | null;
    hooks: VoiceMeshHooks;
  }): Promise<{ hasMic: boolean; micError: string | null }> {
    this.cleanup();
    this.myUid = params.myUid;
    this.sessionId = params.sessionId;
    this.channelId = params.channelId;
    this.noiseSuppression = params.noiseSuppression !== false;
    this.inputDeviceId = normalizeDeviceId(params.inputDeviceId);
    this.outputDeviceId = normalizeDeviceId(params.outputDeviceId);
    this.localScreenStream = params.initialScreenStream || null;
    this.hooks = params.hooks;

    const micResult = await this.captureMicrophone(this.noiseSuppression);
    this.hooks?.onMicStatusChange(micResult.hasMic, micResult.micError);
    return micResult;
  }

  setOutputDevice(deviceId: string | undefined | null) {
    this.outputDeviceId = normalizeDeviceId(deviceId);
    this.peers.forEach((entry) => {
      if (entry.audioEl) {
        void applySinkId(entry.audioEl, this.outputDeviceId);
      }
    });
  }

  async setInputDevice(
    deviceId: string | undefined | null,
    noiseSuppression?: boolean
  ): Promise<void> {
    const nextId = normalizeDeviceId(deviceId);
    const nextNs = noiseSuppression !== undefined ? noiseSuppression : this.noiseSuppression;
    if (nextId === this.inputDeviceId && nextNs === this.noiseSuppression) return;
    this.inputDeviceId = nextId;
    this.noiseSuppression = nextNs;
    if (this.sessionId) {
      await this.retryMicrophone(this.noiseSuppression);
    }
  }

  setLocalScreenStream(stream: MediaStream | null) {
    const activeStream =
      stream && stream.getVideoTracks().some((t) => t.readyState === 'live') ? stream : null;
    if (this.localScreenStream === activeStream) return;
    this.localScreenStream = activeStream;

    if (!this.sessionId) return;
    this.peers.forEach((entry) => {
      const changed = this.syncLocalScreenTracksForPeer(entry);
      if (changed) {
        void this.renegotiatePeer(entry, false);
      }
    });
  }

  getMicStatus(): { hasMic: boolean; micError: string | null } {
    return { hasMic: this.hasMic, micError: this.micError };
  }

  isActiveSession(sessionId: string): boolean {
    return this.sessionId === sessionId;
  }

  async retryMicrophone(noiseSuppression = true): Promise<{ hasMic: boolean; micError: string | null }> {
    if (!this.sessionId) return { hasMic: false, micError: null };
    this.stopLocalMedia();
    const res = await this.captureMicrophone(noiseSuppression);
    if (res.hasMic && this.localStream) {
      const track = this.localStream.getAudioTracks()[0];
      if (track) {
        track.enabled = !this.muted && !this.deafened;
        this.peers.forEach((entry) => {
          const sender = entry.pc
            .getSenders()
            .find((s) => s !== entry.screenAudioSender && s.track?.kind === 'audio');
          if (sender) {
            sender.replaceTrack(track).catch(() => {});
            entry.hasSentLocalTrack = true;
          } else if (this.localStream) {
            try {
              entry.pc.addTrack(track, this.localStream);
              entry.hasSentLocalTrack = true;
              void this.renegotiatePeer(entry, false);
            } catch {
              // ignore
            }
          }
        });
      }
    }
    this.hooks?.onMicStatusChange(res.hasMic, res.micError);
    return res;
  }

  private async captureMicrophone(
    noiseSuppression: boolean
  ): Promise<{ hasMic: boolean; micError: string | null }> {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.hasMic = false;
      this.micError = 'Microphone API is unavailable in this window.';
      return { hasMic: false, micError: this.micError };
    }

    const attempts: MediaStreamConstraints[] = [];
    if (this.inputDeviceId && this.inputDeviceId !== 'default') {
      attempts.push({
        audio: {
          deviceId: { exact: this.inputDeviceId },
          echoCancellation: true,
          noiseSuppression,
          autoGainControl: true,
        },
        video: false,
      });
      attempts.push({
        audio: {
          deviceId: { ideal: this.inputDeviceId },
          echoCancellation: true,
          noiseSuppression,
          autoGainControl: true,
        },
        video: false,
      });
    }
    attempts.push(
      {
        audio: {
          echoCancellation: true,
          noiseSuppression,
          autoGainControl: true,
        },
        video: false,
      },
      { audio: true, video: false }
    );

    let lastErr: unknown = null;
    for (const constraints of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (!this.sessionId) {
          stream.getTracks().forEach((t) => t.stop());
          return { hasMic: false, micError: null };
        }
        this.localStream = stream;
        this.hasMic = true;
        this.micError = null;
        stream.getAudioTracks().forEach((track) => {
          track.enabled = !this.muted && !this.deafened;
        });
        this.startSpeakingDetector(stream);
        return { hasMic: true, micError: null };
      } catch (err) {
        lastErr = err;
        const name = (err as { name?: string })?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          break;
        }
      }
    }

    this.hasMic = false;
    const errName = (lastErr as { name?: string })?.name || '';
    if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
      this.micError =
        'Microphone permission denied. Allow mic access in Windows/browser settings, then unmute.';
    } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
      this.micError = 'No microphone detected. Connected in listen-only mode.';
    } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
      this.micError = 'Microphone is in use by another app.';
    } else {
      this.micError = 'Unable to access microphone. Connected in listen-only mode.';
    }
    return { hasMic: false, micError: this.micError };
  }

  syncPeers(participantIds: string[]) {
    if (!this.myUid || !this.sessionId || typeof RTCPeerConnection === 'undefined') return;
    const desired = new Set(participantIds.filter((id) => id && id !== this.myUid));

    // Close removed peers
    this.peers.forEach((entry, peerUid) => {
      if (!desired.has(peerUid)) {
        this.destroyPeer(entry);
        this.peers.delete(peerUid);
      }
    });

    // Ensure peer connections and initiate offers where myUid < peerUid
    // (or immediately if we already have an active local screen share so late joiners see it)
    desired.forEach((peerUid) => {
      let entry = this.peers.get(peerUid);
      if (!entry) {
        entry = this.createPeer(peerUid);
        this.peers.set(peerUid, entry);
      }
      if (!entry.offerSent && this.myUid! < peerUid) {
        void this.renegotiatePeer(entry, true);
      }
    });
  }

  async syncSignals(signals: VoiceMeshSignal[]) {
    if (!this.myUid || !this.sessionId) return;

    for (const sig of signals) {
      if (sig.toUid !== this.myUid) continue;
      if (this.channelId && sig.channelId && sig.channelId !== this.channelId) continue;

      const peerUid = sig.fromUid;
      let entry = this.peers.get(peerUid);
      if (!entry) {
        entry = this.createPeer(peerUid);
        this.peers.set(peerUid, entry);
      }

      // If peer restarted its session, rebuild this peer connection cleanly
      if (entry.remoteSessionId && entry.remoteSessionId !== sig.sessionId) {
        this.destroyPeer(entry);
        entry = this.createPeer(peerUid);
        this.peers.set(peerUid, entry);
      }
      entry.remoteSessionId = sig.sessionId;

      try {
        // Handle incoming offer with polite-peer glare resolution for bidirectional screen renegotiation
        if (sig.offer && sig.offer !== entry.appliedOfferRaw) {
          const isPolite = this.myUid > peerUid;
          const offerCollision = entry.makingOffer || entry.pc.signalingState !== 'stable';
          if (offerCollision) {
            if (!isPolite) {
              continue;
            }
            try {
              await entry.pc.setLocalDescription({ type: 'rollback' });
            } catch {
              continue;
            }
          }

          entry.appliedOfferRaw = sig.offer;
          const offerDesc = JSON.parse(sig.offer) as RTCSessionDescriptionInit;
          await entry.pc.setRemoteDescription(new RTCSessionDescription(offerDesc));
          await this.flushQueuedCandidates(entry);

          const answer = await entry.pc.createAnswer();
          await entry.pc.setLocalDescription(answer);
          this.checkRemoteScreenStopped(entry);

          if (this.sessionId) {
            this.hooks?.onWriteSignal(peerUid, {
              sessionId: this.sessionId,
              channelId: this.channelId,
              answer: JSON.stringify(answer),
            });
          }

          if (entry.needsRenegotiation && entry.pc.signalingState === 'stable') {
            void this.renegotiatePeer(entry, false);
          }
        }

        // Handle incoming answer (to our offer)
        if (
          sig.answer &&
          sig.answer !== entry.appliedAnswerRaw &&
          entry.pc.signalingState === 'have-local-offer'
        ) {
          entry.appliedAnswerRaw = sig.answer;
          const answerDesc = JSON.parse(sig.answer) as RTCSessionDescriptionInit;
          await entry.pc.setRemoteDescription(new RTCSessionDescription(answerDesc));
          await this.flushQueuedCandidates(entry);
          this.checkRemoteScreenStopped(entry);

          if (entry.needsRenegotiation) {
            void this.renegotiatePeer(entry, false);
          }
        }

        // Handle incoming ICE candidates
        if (Array.isArray(sig.candidates)) {
          await this.applyRemoteCandidates(entry, sig.candidates);
        }
      } catch (err) {
        console.warn(`WebRTC mesh signal warning (${peerUid}):`, err);
      }
    }
  }

  setMuteAndDeafen(muted: boolean, deafened: boolean) {
    this.muted = muted;
    this.deafened = deafened;
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((t) => {
        t.enabled = !muted && !deafened;
      });
    }
    this.peers.forEach((entry) => {
      if (entry.audioEl) {
        entry.audioEl.muted = deafened;
        if (!deafened && entry.audioEl.paused) {
          entry.audioEl.play().catch(() => {});
        }
      }
    });
    if ((muted || deafened) && this.lastSpeaking) {
      this.lastSpeaking = false;
      this.hooks?.onSpeakingChange(false);
    }
  }

  private ensureAudioContainer(): HTMLDivElement | null {
    if (typeof document === 'undefined') return null;
    if (!this.audioContainer || !document.body.contains(this.audioContainer)) {
      const div = document.createElement('div');
      div.style.display = 'none';
      div.setAttribute('aria-hidden', 'true');
      document.body.appendChild(div);
      this.audioContainer = div;
    }
    return this.audioContainer;
  }

  private attachMicAudioElement(entry: PeerEntry, stream: MediaStream) {
    if (!entry.audioEl) {
      const audio = document.createElement('audio');
      audio.autoplay = true;
      audio.setAttribute('playsinline', 'true');
      audio.volume = 1;
      const container = this.ensureAudioContainer();
      if (container) container.appendChild(audio);
      entry.audioEl = audio;
    }
    entry.remoteMicStream = stream;
    entry.audioEl.srcObject = stream;
    entry.audioEl.muted = this.deafened;
    void applySinkId(entry.audioEl, this.outputDeviceId);
    entry.audioEl.play().catch(() => {});
  }

  private clearRemoteScreen(entry: PeerEntry) {
    if (!entry.remoteScreenStream && !entry.remoteScreenStreamId) return;
    entry.remoteScreenStream = null;
    entry.remoteScreenStreamId = null;
    this.hooks?.onRemoteScreenStream?.(entry.peerUid, null);
  }

  private checkRemoteScreenStopped(entry: PeerEntry) {
    if (!entry.remoteScreenStream) return;
    const vTrack = entry.remoteScreenStream.getVideoTracks()[0];
    if (!vTrack || vTrack.readyState === 'ended') {
      this.clearRemoteScreen(entry);
      return;
    }
    const transceiver = entry.pc.getTransceivers().find((t) => t.receiver.track === vTrack);
    if (transceiver) {
      const dir = transceiver.currentDirection;
      if (dir === 'inactive' || dir === 'sendonly') {
        this.clearRemoteScreen(entry);
      }
    }
  }

  private syncLocalScreenTracksForPeer(entry: PeerEntry): boolean {
    let changed = false;
    const stream = this.localScreenStream;

    if (!stream) {
      if (entry.screenVideoSender) {
        try {
          entry.pc.removeTrack(entry.screenVideoSender);
          changed = true;
        } catch {
          // ignore
        }
        entry.screenVideoSender = null;
      }
      if (entry.screenAudioSender) {
        try {
          entry.pc.removeTrack(entry.screenAudioSender);
          changed = true;
        } catch {
          // ignore
        }
        entry.screenAudioSender = null;
      }
      return changed;
    }

    const vTrack = stream.getVideoTracks().find((t) => t.readyState === 'live') || null;
    const aTrack = stream.getAudioTracks().find((t) => t.readyState === 'live') || null;

    if (entry.screenVideoSender && entry.screenVideoSender.track !== vTrack) {
      try {
        entry.pc.removeTrack(entry.screenVideoSender);
        changed = true;
      } catch {
        // ignore
      }
      entry.screenVideoSender = null;
    }
    if (vTrack && !entry.screenVideoSender) {
      try {
        entry.screenVideoSender = entry.pc.addTrack(vTrack, stream);
        changed = true;
      } catch {
        // ignore
      }
    }

    if (entry.screenAudioSender && entry.screenAudioSender.track !== aTrack) {
      try {
        entry.pc.removeTrack(entry.screenAudioSender);
        changed = true;
      } catch {
        // ignore
      }
      entry.screenAudioSender = null;
    }
    if (aTrack && !entry.screenAudioSender) {
      try {
        entry.screenAudioSender = entry.pc.addTrack(aTrack, stream);
        changed = true;
      } catch {
        // ignore
      }
    }

    return changed;
  }

  private createPeer(peerUid: string): PeerEntry {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    const entry: PeerEntry = {
      peerUid,
      pc,
      audioEl: null,
      remoteMicStream: null,
      remoteMicStreamId: null,
      remoteScreenStream: null,
      remoteScreenStreamId: null,
      screenVideoSender: null,
      screenAudioSender: null,
      lastAudioStreamId: null,
      lastAudioTrack: null,
      remoteSessionId: null,
      offerSent: false,
      makingOffer: false,
      needsRenegotiation: false,
      appliedOfferRaw: null,
      appliedAnswerRaw: null,
      appliedCandidates: new Set(),
      queuedCandidates: [],
      outgoingCandidates: [],
      flushTimer: null,
      hasSentLocalTrack: false,
    };

    if (this.localStream && this.localStream.getAudioTracks().length > 0) {
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = !this.muted && !this.deafened;
        pc.addTrack(track, this.localStream!);
      });
      entry.hasSentLocalTrack = true;
    } else {
      try {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      } catch {
        // ignore
      }
    }

    // If we are already sharing our screen when a new peer joins, attach it immediately
    if (this.localScreenStream) {
      this.syncLocalScreenTracksForPeer(entry);
    }

    pc.onicecandidate = (ev) => {
      if (!ev.candidate || !this.sessionId) return;
      entry.outgoingCandidates.push(JSON.stringify(ev.candidate.toJSON()));
      if (!entry.flushTimer) {
        entry.flushTimer = setTimeout(() => {
          entry.flushTimer = null;
          if (entry.outgoingCandidates.length > 0 && this.sessionId) {
            const batch = entry.outgoingCandidates.splice(0, 20);
            this.hooks?.onWriteSignal(peerUid, {
              sessionId: this.sessionId,
              channelId: this.channelId,
              candidates: batch,
            });
          }
        }, 200);
      }
    };

    pc.ontrack = (ev) => {
      const incomingStream = ev.streams[0] || null;
      const incomingStreamId = incomingStream?.id || null;

      if (ev.track.kind === 'video') {
        entry.remoteScreenStreamId = incomingStreamId;
        const tracks: MediaStreamTrack[] = [ev.track];

        // If screen audio already arrived on the same stream just before video, move it over
        if (incomingStream) {
          incomingStream.getAudioTracks().forEach((at) => {
            if (!tracks.includes(at)) tracks.push(at);
          });
        }
        if (
          incomingStreamId &&
          entry.lastAudioStreamId === incomingStreamId &&
          entry.lastAudioTrack &&
          entry.lastAudioTrack.readyState === 'live'
        ) {
          if (!tracks.includes(entry.lastAudioTrack)) {
            tracks.push(entry.lastAudioTrack);
          }
          if (entry.remoteMicStreamId === incomingStreamId && entry.audioEl) {
            entry.audioEl.srcObject = null;
            entry.remoteMicStream = null;
            entry.remoteMicStreamId = null;
          }
        }

        const nextScreenStream = new MediaStream(tracks);
        entry.remoteScreenStream = nextScreenStream;
        this.hooks?.onRemoteScreenStream?.(peerUid, nextScreenStream);

        ev.track.onended = () => {
          if (entry.remoteScreenStream?.getVideoTracks()[0] === ev.track) {
            this.clearRemoteScreen(entry);
          }
        };
        if (incomingStream) {
          incomingStream.onremovetrack = (rmEv) => {
            if (rmEv.track.kind === 'video') {
              this.clearRemoteScreen(entry);
            }
          };
        }
        return;
      }

      if (ev.track.kind === 'audio') {
        // Check if this audio track belongs to the peer's active screen share stream
        if (
          incomingStreamId &&
          entry.remoteScreenStreamId === incomingStreamId &&
          entry.remoteScreenStream
        ) {
          const existingTracks = entry.remoteScreenStream
            .getTracks()
            .filter((t) => t.id !== ev.track.id && t.readyState === 'live');
          const updatedStream = new MediaStream([...existingTracks, ev.track]);
          entry.remoteScreenStream = updatedStream;
          this.hooks?.onRemoteScreenStream?.(peerUid, updatedStream);
          return;
        }

        // Otherwise route as peer microphone audio
        entry.lastAudioStreamId = incomingStreamId;
        entry.lastAudioTrack = ev.track;
        entry.remoteMicStreamId = incomingStreamId;
        const micStream = new MediaStream([ev.track]);
        this.attachMicAudioElement(entry, micStream);
      }
    };

    return entry;
  }

  private async renegotiatePeer(entry: PeerEntry, resetSignal: boolean) {
    if (!this.sessionId) return;
    if (entry.pc.signalingState === 'closed') return;
    if (entry.makingOffer || entry.pc.signalingState !== 'stable') {
      entry.needsRenegotiation = true;
      return;
    }

    entry.makingOffer = true;
    entry.offerSent = true;
    entry.needsRenegotiation = false;
    try {
      const offer = await entry.pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
      });
      if (entry.pc.signalingState !== 'stable') {
        entry.needsRenegotiation = true;
        return;
      }
      await entry.pc.setLocalDescription(offer);
      this.hooks?.onWriteSignal(entry.peerUid, {
        sessionId: this.sessionId,
        channelId: this.channelId,
        offer: JSON.stringify(offer),
        reset: resetSignal || undefined,
      });
    } catch (err) {
      if (resetSignal) entry.offerSent = false;
      console.warn(`WebRTC createOffer failed (${entry.peerUid}):`, err);
    } finally {
      entry.makingOffer = false;
    }
  }

  private async applyRemoteCandidates(entry: PeerEntry, rawList: string[]) {
    for (const raw of rawList) {
      if (entry.appliedCandidates.has(raw)) continue;
      entry.appliedCandidates.add(raw);
      try {
        const parsed = JSON.parse(raw) as RTCIceCandidateInit;
        if (entry.pc.remoteDescription) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(parsed));
        } else {
          entry.queuedCandidates.push(parsed);
        }
      } catch {
        // ignore stale candidate
      }
    }
  }

  private async flushQueuedCandidates(entry: PeerEntry) {
    if (!entry.pc.remoteDescription) return;
    const pending = entry.queuedCandidates.splice(0, entry.queuedCandidates.length);
    for (const cand of pending) {
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore
      }
    }
  }

  private startSpeakingDetector(stream: MediaStream) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.analyserCtx = ctx;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      src.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      let silentFrames = 0;

      const tick = () => {
        if (!this.analyserCtx || this.analyserCtx !== ctx) return;
        if (!this.muted && !this.deafened) {
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length;
          if (avg > 12) {
            silentFrames = 0;
            if (!this.lastSpeaking) {
              this.lastSpeaking = true;
              this.hooks?.onSpeakingChange(true);
            }
          } else {
            silentFrames += 1;
            if (silentFrames > 14 && this.lastSpeaking) {
              this.lastSpeaking = false;
              this.hooks?.onSpeakingChange(false);
            }
          }
        }
        this.speakingRaf = requestAnimationFrame(tick);
      };
      this.speakingRaf = requestAnimationFrame(tick);
    } catch {
      // ignore analyser errors
    }
  }

  private destroyPeer(entry: PeerEntry) {
    if (entry.flushTimer) {
      clearTimeout(entry.flushTimer);
      entry.flushTimer = null;
    }
    this.clearRemoteScreen(entry);
    if (entry.audioEl) {
      entry.audioEl.pause();
      entry.audioEl.srcObject = null;
      entry.audioEl.remove();
      entry.audioEl = null;
    }
    try {
      entry.pc.close();
    } catch {
      // ignore
    }
  }

  private stopLocalMedia() {
    if (this.speakingRaf !== null) {
      cancelAnimationFrame(this.speakingRaf);
      this.speakingRaf = null;
    }
    if (this.analyserCtx) {
      this.analyserCtx.close().catch(() => {});
      this.analyserCtx = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.lastSpeaking = false;
  }

  cleanup() {
    this.sessionId = null;
    this.myUid = null;
    this.channelId = undefined;
    this.localScreenStream = null;
    this.hasMic = false;
    this.micError = null;
    this.muted = false;
    this.deafened = false;

    this.stopLocalMedia();
    this.peers.forEach((entry) => this.destroyPeer(entry));
    this.peers.clear();
    this.hooks = null;
    if (this.audioContainer) {
      this.audioContainer.remove();
      this.audioContainer = null;
    }
  }
}

export const dmVoiceManager = new WebRTCAudioMeshManager();
export const serverVoiceManager = new WebRTCAudioMeshManager();
