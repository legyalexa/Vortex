export interface DesktopBuildInfo {
  available: boolean;
  filename?: string;
  sizeBytes?: number;
  chunkSize?: number;
  totalChunks?: number;
  downloadUrl?: string;
  chunkUrl?: string;
}

export interface DownloadProgress {
  loadedBytes: number;
  totalBytes: number;
  percent: number;
}

interface WritableFileStreamLike {
  write: (data: Uint8Array) => Promise<void>;
  close: () => Promise<void>;
  abort: () => Promise<void>;
}

interface FileSystemFileHandleLike {
  createWritable: () => Promise<WritableFileStreamLike>;
}

interface SaveFilePickerWindow {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandleLike>;
}

const DEFAULT_CHUNK_SIZE = 4 * 1024 * 1024;
const BATCH_CONCURRENCY = 3;
const MAX_RETRIES = 3;

async function fetchChunkWithRetry(
  url: string,
  expectedLength: number,
  signal: AbortSignal
): Promise<Uint8Array> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const res = await fetch(url, {
        signal,
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`Server returned HTTP ${res.status} while downloading.`);
      }
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/html')) {
        throw new Error('Download was interrupted by a sign-in redirect. Please refresh the page and try again.');
      }
      const buf = new Uint8Array(await res.arrayBuffer());
      if (expectedLength > 0 && buf.byteLength !== expectedLength) {
        throw new Error(`Incomplete chunk received (${buf.byteLength} of ${expectedLength} bytes).`);
      }
      return buf;
    } catch (err) {
      if (signal.aborted) {
        throw new DOMException('Download cancelled', 'AbortError');
      }
      lastError = err;
      if (attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Download failed after multiple attempts.');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Give the browser ample time to stream a large Blob to disk before revoking
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export async function downloadDesktopBundle(
  info: DesktopBuildInfo,
  onProgress: (progress: DownloadProgress) => void,
  signal: AbortSignal
): Promise<'saved' | 'cancelled'> {
  // Always refresh metadata from server so size/chunk count are accurate
  let meta = info;
  try {
    const res = await fetch('/api/desktop-build', {
      signal,
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (res.ok) {
      const fresh = (await res.json()) as DesktopBuildInfo;
      if (fresh?.available) meta = fresh;
    }
  } catch (err) {
    if (signal.aborted) return 'cancelled';
    throw err;
  }

  const filename = meta.filename || 'Vortex-Windows-x64.zip';
  const totalBytes = meta.sizeBytes || 0;
  const chunkSize = meta.chunkSize || DEFAULT_CHUNK_SIZE;
  const totalChunks = meta.totalChunks || (totalBytes > 0 ? Math.ceil(totalBytes / chunkSize) : 0);
  const chunkUrl = meta.chunkUrl || '/api/desktop-build/chunk';

  if (!meta.available || totalBytes <= 0 || totalChunks <= 0) {
    throw new Error('The Windows desktop bundle is not available right now.');
  }

  // Try streaming straight to disk when supported (top-level Chrome/Edge).
  // Inside cross-origin iframes this throws SecurityError, so we fall back seamlessly to Blob.
  let writable: WritableFileStreamLike | null = null;
  const pickerWin = window as unknown as SaveFilePickerWindow;
  if (typeof pickerWin.showSaveFilePicker === 'function') {
    try {
      const handle = await pickerWin.showSaveFilePicker({
        suggestedName: filename,
        types: filename.endsWith('.zip')
          ? [{ description: 'ZIP Archive', accept: { 'application/zip': ['.zip'] } }]
          : [{ description: 'Windows Executable', accept: { 'application/octet-stream': ['.exe'] } }],
      });
      writable = await handle.createWritable();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // SecurityError (iframe) or unsupported context -> use Blob fallback
      writable = null;
    }
  }

  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;
  onProgress({ loadedBytes: 0, totalBytes, percent: 0 });

  try {
    for (let startIdx = 0; startIdx < totalChunks; startIdx += BATCH_CONCURRENCY) {
      if (signal.aborted) {
        if (writable) await writable.abort().catch(() => {});
        return 'cancelled';
      }

      const endIdx = Math.min(startIdx + BATCH_CONCURRENCY, totalChunks);
      const batchPromises: Array<Promise<Uint8Array>> = [];

      for (let i = startIdx; i < endIdx; i += 1) {
        const expectedLen = Math.min(chunkSize, totalBytes - i * chunkSize);
        const url = `${chunkUrl}?index=${i}&size=${chunkSize}`;
        batchPromises.push(fetchChunkWithRetry(url, expectedLen, signal));
      }

      const batchResults = await Promise.all(batchPromises);
      for (const data of batchResults) {
        if (writable) {
          await writable.write(data);
        } else {
          chunks.push(data);
        }
        loadedBytes += data.byteLength;
        onProgress({
          loadedBytes,
          totalBytes,
          percent: Math.min(100, Math.round((loadedBytes / totalBytes) * 100)),
        });
      }
    }

    if (writable) {
      await writable.close();
      return 'saved';
    }

    const mimeType = filename.endsWith('.zip') ? 'application/zip' : 'application/octet-stream';
    const blob = new Blob(chunks as BlobPart[], { type: mimeType });
    chunks.length = 0;
    triggerBlobDownload(blob, filename);
    return 'saved';
  } catch (err) {
    chunks.length = 0;
    if (writable) await writable.abort().catch(() => {});
    if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      return 'cancelled';
    }
    throw err;
  }
}
