export interface AudioDeviceOption {
  deviceId: string;
  label: string;
  groupId: string;
  kind: 'audioinput' | 'audiooutput';
  isDefault: boolean;
}

export interface AudioDeviceListResult {
  inputs: AudioDeviceOption[];
  outputs: AudioDeviceOption[];
  hasLabels: boolean;
  outputSelectionSupported: boolean;
  error: string | null;
}

const LEGACY_PLACEHOLDERS = new Set([
  'Default — Studio Condenser Mic',
  'Built-in Array Microphone',
  'USB Broadcast Interface',
  'Default — Reference Headphones',
  'Desktop Studio Monitors',
  'HDMI Display Audio',
]);

export function normalizeDeviceId(raw: string | undefined | null): string {
  const val = String(raw || '').trim();
  if (!val || LEGACY_PLACEHOLDERS.has(val)) return 'default';
  return val;
}

export function isOutputSelectionSupported(): boolean {
  if (typeof window === 'undefined' || typeof HTMLMediaElement === 'undefined') return false;
  return typeof (HTMLMediaElement.prototype as HTMLMediaElement & { setSinkId?: unknown }).setSinkId === 'function';
}

export async function applySinkId(el: HTMLMediaElement | null | undefined, deviceId: string | undefined | null): Promise<void> {
  if (!el) return;
  const sinkable = el as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };
  if (typeof sinkable.setSinkId !== 'function') return;
  const normalized = normalizeDeviceId(deviceId);
  try {
    await sinkable.setSinkId(normalized === 'default' ? '' : normalized);
  } catch {
    // Saved device may be unplugged or blocked; fall back to system default silently
    if (normalized !== 'default') {
      try {
        await sinkable.setSinkId('');
      } catch {
        // ignore
      }
    }
  }
}

export async function listAudioDevices(): Promise<AudioDeviceListResult> {
  const outputSelectionSupported = isOutputSelectionSupported();
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return {
      inputs: [{ deviceId: 'default', label: 'System Default Microphone', groupId: '', kind: 'audioinput', isDefault: true }],
      outputs: [{ deviceId: 'default', label: 'System Default Speakers', groupId: '', kind: 'audiooutput', isDefault: true }],
      hasLabels: false,
      outputSelectionSupported,
      error: 'Audio device discovery is not available in this window.',
    };
  }

  try {
    const rawDevices = await navigator.mediaDevices.enumerateDevices();
    const rawInputs = rawDevices.filter((d) => d.kind === 'audioinput');
    const rawOutputs = rawDevices.filter((d) => d.kind === 'audiooutput');
    const hasLabels = rawInputs.some((d) => Boolean(d.label)) || rawOutputs.some((d) => Boolean(d.label));

    const mapList = (
      list: MediaDeviceInfo[],
      kind: 'audioinput' | 'audiooutput'
    ): AudioDeviceOption[] => {
      const seen = new Set<string>();
      const out: AudioDeviceOption[] = [];
      let unnamedIndex = 1;
      const fallbackPrefix = kind === 'audioinput' ? 'Microphone' : 'Audio Output';
      const defaultLabel = kind === 'audioinput' ? 'System Default Microphone' : 'System Default Speakers';

      for (const dev of list) {
        const id = dev.deviceId || 'default';
        if (seen.has(id)) continue;
        seen.add(id);
        const isDefault = id === 'default';
        const cleanLabel = dev.label?.trim();
        let label = cleanLabel || (isDefault ? defaultLabel : `${fallbackPrefix} ${unnamedIndex++}`);
        if (isDefault && cleanLabel && !cleanLabel.toLowerCase().startsWith('default')) {
          label = `Default — ${cleanLabel}`;
        }
        out.push({
          deviceId: id,
          label,
          groupId: dev.groupId || '',
          kind,
          isDefault,
        });
      }

      if (!seen.has('default')) {
        out.unshift({
          deviceId: 'default',
          label: defaultLabel,
          groupId: '',
          kind,
          isDefault: true,
        });
      } else {
        out.sort((a, b) => (a.isDefault ? -1 : b.isDefault ? 1 : 0));
      }
      return out;
    };

    return {
      inputs: mapList(rawInputs, 'audioinput'),
      outputs: mapList(rawOutputs, 'audiooutput'),
      hasLabels,
      outputSelectionSupported,
      error: null,
    };
  } catch {
    return {
      inputs: [{ deviceId: 'default', label: 'System Default Microphone', groupId: '', kind: 'audioinput', isDefault: true }],
      outputs: [{ deviceId: 'default', label: 'System Default Speakers', groupId: '', kind: 'audiooutput', isDefault: true }],
      hasLabels: false,
      outputSelectionSupported,
      error: 'Could not read audio devices from this system.',
    };
  }
}

export async function requestAudioPermissionAndList(): Promise<AudioDeviceListResult> {
  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    } catch {
      const res = await listAudioDevices();
      return {
        ...res,
        error: 'Microphone permission was denied. Allow mic access to see real device names.',
      };
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
    }
  }
  return listAudioDevices();
}

export function subscribeDeviceChanges(onChange: () => void): () => void {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) {
    return () => {};
  }
  navigator.mediaDevices.addEventListener('devicechange', onChange);
  return () => {
    navigator.mediaDevices.removeEventListener('devicechange', onChange);
  };
}
