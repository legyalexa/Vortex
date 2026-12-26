import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  const zipPath = path.resolve(process.cwd(), 'downloads', 'Vortex-Windows-x64.zip');
  const exePath = path.resolve(process.cwd(), 'downloads', 'Vortex-Windows-x64.exe');

  const DEFAULT_CHUNK_SIZE = 4 * 1024 * 1024; // 4 MiB per chunk (safe for all proxies)
  const MAX_CHUNK_SIZE = 8 * 1024 * 1024;

  const getActiveDesktopFile = () => {
    if (fs.existsSync(zipPath)) {
      const stat = fs.statSync(zipPath);
      return {
        path: zipPath,
        filename: 'Vortex-Windows-x64.zip',
        sizeBytes: stat.size,
        contentType: 'application/zip',
        downloadUrl: '/downloads/Vortex-Windows-x64.zip',
      };
    }
    if (fs.existsSync(exePath)) {
      const stat = fs.statSync(exePath);
      return {
        path: exePath,
        filename: 'Vortex-Windows-x64.exe',
        sizeBytes: stat.size,
        contentType: 'application/octet-stream',
        downloadUrl: '/downloads/Vortex-Windows-x64.exe',
      };
    }
    return null;
  };

  app.get('/api/desktop-build', (_req, res) => {
    try {
      const file = getActiveDesktopFile();
      if (file) {
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          available: true,
          filename: file.filename,
          sizeBytes: file.sizeBytes,
          chunkSize: DEFAULT_CHUNK_SIZE,
          totalChunks: Math.ceil(file.sizeBytes / DEFAULT_CHUNK_SIZE),
          downloadUrl: file.downloadUrl,
          chunkUrl: '/api/desktop-build/chunk',
        });
        return;
      }
    } catch {
      // ignore
    }
    res.json({ available: false });
  });

  app.get('/api/desktop-build/chunk', (req, res) => {
    try {
      const file = getActiveDesktopFile();
      if (!file) {
        res.status(404).json({ error: 'Desktop bundle not generated yet.' });
        return;
      }

      const rawIndex = String(req.query.index ?? '');
      const rawSize = req.query.size !== undefined ? String(req.query.size) : String(DEFAULT_CHUNK_SIZE);
      if (!/^\d+$/.test(rawIndex) || !/^\d+$/.test(rawSize)) {
        res.status(400).json({ error: 'Invalid chunk parameters.' });
        return;
      }

      const index = Number(rawIndex);
      const chunkSize = Number(rawSize);
      if (!Number.isSafeInteger(index) || !Number.isSafeInteger(chunkSize) || chunkSize <= 0 || chunkSize > MAX_CHUNK_SIZE) {
        res.status(400).json({ error: 'Chunk parameters out of allowed range.' });
        return;
      }

      const start = index * chunkSize;
      if (start >= file.sizeBytes) {
        res.status(416).json({ error: 'Chunk index past end of file.' });
        return;
      }

      const length = Math.min(chunkSize, file.sizeBytes - start);
      const end = start + length - 1;

      res.status(200);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Length', String(length));
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Chunk-Start', String(start));
      res.setHeader('X-Chunk-End', String(end));
      res.setHeader('X-Total-Size', String(file.sizeBytes));

      const stream = fs.createReadStream(file.path, { start, end });
      stream.on('error', () => {
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed to read desktop bundle chunk.' });
        } else {
          res.end();
        }
      });
      stream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to serve desktop bundle chunk.' });
      }
    }
  });

  app.get('/downloads/Vortex-Windows-x64.zip', (_req, res) => {
    if (!fs.existsSync(zipPath)) {
      res.status(404).send('Windows desktop zip bundle not generated yet.');
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.download(zipPath, 'Vortex-Windows-x64.zip');
  });

  app.get('/downloads/Vortex-Windows-x64.exe', (_req, res) => {
    if (!fs.existsSync(exePath)) {
      res.status(404).send('Windows desktop build not generated yet.');
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.download(exePath, 'Vortex-Windows-x64.exe');
  });

  // Safe media upload & streaming for MP3/MP4/audio/video/image chat attachments (> Firestore 1 MB cap)
  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  const MAX_MEDIA_BYTES = 50 * 1024 * 1024; // 50 MB
  const ALLOWED_MEDIA_EXTS: Record<string, string> = {
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.oga': 'audio/ogg',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.flac': 'audio/flac',
    '.opus': 'audio/opus',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.m4v': 'video/x-m4v',
    '.ogv': 'video/ogg',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.txt': 'text/plain; charset=utf-8',
    '.pdf': 'application/pdf',
    '.zip': 'application/zip',
  };

  const SAFE_MEDIA_NAME = /^[a-f0-9-]{36}\.[a-z0-9]{1,8}$/;

  app.post('/api/media/upload', (req, res) => {
    try {
      const rawName = String(req.query.name || req.headers['x-file-name'] || 'upload.bin');
      const ext = path.extname(rawName).toLowerCase();
      const contentType = ALLOWED_MEDIA_EXTS[ext];
      if (!contentType) {
        res.status(400).json({ error: 'Unsupported file type for upload.' });
        return;
      }

      const contentLengthHeader = Number(req.headers['content-length'] || 0);
      if (contentLengthHeader > MAX_MEDIA_BYTES) {
        res.status(413).json({ error: 'File exceeds the 50 MB upload limit.' });
        return;
      }

      fs.mkdirSync(uploadsDir, { recursive: true });
      const storedName = `${crypto.randomUUID()}${ext}`;
      const targetPath = path.resolve(uploadsDir, storedName);
      if (!targetPath.startsWith(uploadsDir + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }

      const writeStream = fs.createWriteStream(targetPath);
      let written = 0;
      let aborted = false;

      const failAndCleanup = (status: number, message: string) => {
        if (aborted) return;
        aborted = true;
        writeStream.destroy();
        fs.unlink(targetPath, () => {});
        if (!res.headersSent) {
          res.status(status).json({ error: message });
        }
      };

      req.on('data', (chunk: Buffer) => {
        if (aborted) return;
        written += chunk.length;
        if (written > MAX_MEDIA_BYTES) {
          failAndCleanup(413, 'File exceeds the 50 MB upload limit.');
        }
      });

      req.on('error', () => failAndCleanup(500, 'Upload interrupted.'));
      writeStream.on('error', () => failAndCleanup(500, 'Unable to store uploaded file.'));

      writeStream.on('finish', () => {
        if (aborted) return;
        res.status(201).json({
          url: `/api/media/${storedName}`,
          size: written,
          mimeType: contentType,
        });
      });

      req.pipe(writeStream);
    } catch {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to process upload.' });
      }
    }
  });

  app.get('/api/media/:filename', (req, res) => {
    const filename = String(req.params.filename || '');
    if (!SAFE_MEDIA_NAME.test(filename)) {
      res.status(400).send('Invalid media filename.');
      return;
    }
    const targetPath = path.resolve(uploadsDir, filename);
    if (!targetPath.startsWith(uploadsDir + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).send('Media file not found.');
      return;
    }
    const ext = path.extname(filename).toLowerCase();
    const contentType = ALLOWED_MEDIA_EXTS[ext] || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(targetPath);
  });

  // ============================================================
  // KLIPY GIF DATABASE PROXY (keeps KLIPY_API_KEY server-side)
  // ============================================================
  const getKlipyApiKey = (): string | null => {
    const raw = (process.env.KLIPY_API_KEY || '').trim();
    if (!raw || raw === 'MY_KLIPY_API_KEY') return null;
    return raw;
  };

  const isSafeHttpsUrl = (val: unknown): val is string =>
    typeof val === 'string' && val.startsWith('https://');

  interface KlipyVariant {
    url?: string;
    width?: number;
    height?: number;
    size?: number;
  }

  interface KlipyRawItem {
    id?: string | number;
    slug?: string;
    title?: string;
    file?: {
      hd?: { gif?: KlipyVariant; webp?: KlipyVariant; mp4?: KlipyVariant };
      md?: { gif?: KlipyVariant; webp?: KlipyVariant; mp4?: KlipyVariant };
      sm?: { gif?: KlipyVariant; webp?: KlipyVariant; mp4?: KlipyVariant };
    };
  }

  const normalizeKlipyItems = (rawItems: unknown) => {
    if (!Array.isArray(rawItems)) return [];
    const out: Array<{
      id: string;
      slug: string;
      title: string;
      previewUrl: string;
      url: string;
      width?: number;
      height?: number;
      size?: number;
    }> = [];

    for (const entry of rawItems as KlipyRawItem[]) {
      const f = entry?.file;
      const preview =
        (isSafeHttpsUrl(f?.sm?.webp?.url) && f.sm.webp) ||
        (isSafeHttpsUrl(f?.md?.webp?.url) && f.md.webp) ||
        (isSafeHttpsUrl(f?.sm?.gif?.url) && f.sm.gif) ||
        (isSafeHttpsUrl(f?.md?.gif?.url) && f.md.gif) ||
        null;
      const full =
        (isSafeHttpsUrl(f?.md?.gif?.url) && f.md.gif) ||
        (isSafeHttpsUrl(f?.hd?.gif?.url) && f.hd.gif) ||
        (isSafeHttpsUrl(f?.sm?.gif?.url) && f.sm.gif) ||
        (isSafeHttpsUrl(f?.hd?.webp?.url) && f.hd.webp) ||
        (isSafeHttpsUrl(f?.md?.webp?.url) && f.md.webp) ||
        preview;

      if (!preview?.url || !full?.url) continue;
      out.push({
        id: String(entry.id ?? entry.slug ?? full.url),
        slug: typeof entry.slug === 'string' ? entry.slug.slice(0, 128) : '',
        title: typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim().slice(0, 120) : 'KLIPY GIF',
        previewUrl: preview.url,
        url: full.url,
        width: typeof full.width === 'number' ? full.width : undefined,
        height: typeof full.height === 'number' ? full.height : undefined,
        size: typeof full.size === 'number' ? full.size : undefined,
      });
    }
    return out;
  };

  app.get('/api/klipy/gifs', async (req, res) => {
    const apiKey = getKlipyApiKey();
    if (!apiKey) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(503).json({
        configured: false,
        items: [],
        hasNext: false,
        error: 'KLIPY API key is not configured on the server yet.',
      });
      return;
    }

    const q = String(req.query.q ?? '').trim().slice(0, 100);
    const pageRaw = Number(req.query.page ?? 1);
    const perPageRaw = Number(req.query.per_page ?? 24);
    const page = Number.isFinite(pageRaw) ? Math.min(100, Math.max(1, Math.floor(pageRaw))) : 1;
    const perPage = Number.isFinite(perPageRaw)
      ? Math.min(50, Math.max(1, Math.floor(perPageRaw)))
      : 24;
    const rawCustomerId = String(req.query.customer_id ?? 'vortex_user')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64) || 'vortex_user';

    const endpoint = q ? 'search' : 'trending';
    const upstream = new URL(
      `https://api.klipy.com/api/v1/${encodeURIComponent(apiKey)}/gifs/${endpoint}`
    );
    upstream.searchParams.set('page', String(page));
    upstream.searchParams.set('per_page', String(perPage));
    upstream.searchParams.set('customer_id', rawCustomerId);
    upstream.searchParams.set('locale', 'en_US');
    upstream.searchParams.set('content_filter', 'medium');
    if (q) upstream.searchParams.set('q', q);

    try {
      const apiRes = await fetch(upstream.toString(), {
        headers: { Accept: 'application/json' },
      });
      if (!apiRes.ok) {
        res.status(apiRes.status === 401 || apiRes.status === 403 ? 502 : apiRes.status).json({
          configured: true,
          items: [],
          hasNext: false,
          error: `KLIPY returned HTTP ${apiRes.status}. Check your KLIPY_API_KEY configuration.`,
        });
        return;
      }
      const payload = (await apiRes.json()) as {
        data?: { data?: unknown[]; has_next?: boolean; current_page?: number };
      };
      const items = normalizeKlipyItems(payload?.data?.data);
      const hasNext =
        typeof payload?.data?.has_next === 'boolean'
          ? payload.data.has_next
          : items.length >= perPage;
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json({
        configured: true,
        items,
        page,
        hasNext,
      });
    } catch {
      res.status(502).json({
        configured: true,
        items: [],
        hasNext: false,
        error: 'Unable to reach KLIPY right now. Please try again.',
      });
    }
  });

  app.get('/api/klipy/categories', async (_req, res) => {
    const apiKey = getKlipyApiKey();
    if (!apiKey) {
      res.status(503).json({ configured: false, categories: [] });
      return;
    }
    try {
      const upstream = `https://api.klipy.com/api/v1/${encodeURIComponent(apiKey)}/gifs/categories?locale=en_US`;
      const apiRes = await fetch(upstream, { headers: { Accept: 'application/json' } });
      if (!apiRes.ok) {
        res.json({ configured: true, categories: [] });
        return;
      }
      const payload = (await apiRes.json()) as {
        data?: { categories?: Array<{ category?: string; query?: string }> } | Array<{ category?: string; query?: string }>;
      };
      const rawList = Array.isArray(payload?.data)
        ? payload.data
        : Array.isArray(payload?.data?.categories)
        ? payload.data.categories
        : [];
      const categories = rawList
        .map((c) => ({
          label: String(c.category || c.query || '').trim().slice(0, 32),
          query: String(c.query || c.category || '').trim().slice(0, 64),
        }))
        .filter((c) => c.label && c.query)
        .slice(0, 14);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ configured: true, categories });
    } catch {
      res.json({ configured: true, categories: [] });
    }
  });

  app.post('/api/klipy/share/:slug', async (req, res) => {
    const apiKey = getKlipyApiKey();
    const slug = String(req.params.slug || '');
    if (!apiKey || !/^[a-zA-Z0-9_-]{1,128}$/.test(slug)) {
      res.status(204).end();
      return;
    }
    try {
      await fetch(
        `https://api.klipy.com/api/v1/${encodeURIComponent(apiKey)}/gifs/share/${encodeURIComponent(slug)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }
      );
    } catch {
      // non-fatal share tracking
    }
    res.status(204).end();
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = http.createServer(app);
  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Vortex server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});
