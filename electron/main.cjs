const { app, BrowserWindow, desktopCapturer, ipcMain, session } = require('electron');
const fs = require('fs');
const http = require('http');
const path = require('path');

const PREFERRED_PORT = 45912;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

let mainWindow = null;
let staticServer = null;

// Allow incoming call ringtones & notifications to play cleanly without waiting for click
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  app.quit();
}

function getCleanUserAgent(rawUa) {
  return String(rawUa || '')
    .replace(/\sElectron\/[^\s]+/g, '')
    .replace(/\svortex[^\s]*/gi, '');
}

const DEFAULT_SHARED_ORIGIN =
  'https://ais-pre-qdstoa7brx4gldldjwv7w4-1021562081309.europe-west2.run.app';

function sendJson(res, status, data, cacheControl = 'no-store') {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(data));
}

function getSafeOrigin() {
  const candidate = String(process.env.VORTEX_API_ORIGIN || '').trim().replace(/\/+$/, '');
  if (candidate.startsWith('https://')) return candidate;
  return DEFAULT_SHARED_ORIGIN;
}

function getLocalKlipyKey() {
  const raw = String(process.env.KLIPY_API_KEY || '').trim();
  if (!raw || raw === 'MY_KLIPY_API_KEY') return null;
  return raw;
}

function isSafeHttpsUrl(val) {
  return typeof val === 'string' && val.startsWith('https://');
}

function normalizeKlipyItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  const out = [];
  for (const entry of rawItems) {
    const f = entry && entry.file;
    const preview =
      (f && f.sm && f.sm.webp && isSafeHttpsUrl(f.sm.webp.url) && f.sm.webp) ||
      (f && f.md && f.md.webp && isSafeHttpsUrl(f.md.webp.url) && f.md.webp) ||
      (f && f.sm && f.sm.gif && isSafeHttpsUrl(f.sm.gif.url) && f.sm.gif) ||
      (f && f.md && f.md.gif && isSafeHttpsUrl(f.md.gif.url) && f.md.gif) ||
      null;
    const full =
      (f && f.md && f.md.gif && isSafeHttpsUrl(f.md.gif.url) && f.md.gif) ||
      (f && f.hd && f.hd.gif && isSafeHttpsUrl(f.hd.gif.url) && f.hd.gif) ||
      (f && f.sm && f.sm.gif && isSafeHttpsUrl(f.sm.gif.url) && f.sm.gif) ||
      (f && f.hd && f.hd.webp && isSafeHttpsUrl(f.hd.webp.url) && f.hd.webp) ||
      (f && f.md && f.md.webp && isSafeHttpsUrl(f.md.webp.url) && f.md.webp) ||
      preview;
    if (!preview || !full || !preview.url || !full.url) continue;
    out.push({
      id: String(entry.id ?? entry.slug ?? full.url),
      slug: typeof entry.slug === 'string' ? entry.slug.slice(0, 128) : '',
      title:
        typeof entry.title === 'string' && entry.title.trim()
          ? entry.title.trim().slice(0, 120)
          : 'KLIPY GIF',
      previewUrl: preview.url,
      url: full.url,
      width: typeof full.width === 'number' ? full.width : undefined,
      height: typeof full.height === 'number' ? full.height : undefined,
      size: typeof full.size === 'number' ? full.size : undefined,
    });
  }
  return out;
}

async function handleKlipyRequest(req, res, parsedUrl) {
  const pathname = parsedUrl.pathname;
  const apiKey = getLocalKlipyKey();

  // 1. Direct KLIPY call if KLIPY_API_KEY is present in local environment
  if (apiKey) {
    if (pathname === '/api/klipy/gifs' && req.method === 'GET') {
      const q = String(parsedUrl.searchParams.get('q') || '').trim().slice(0, 100);
      const pageRaw = Number(parsedUrl.searchParams.get('page') || 1);
      const perPageRaw = Number(parsedUrl.searchParams.get('per_page') || 24);
      const page = Number.isFinite(pageRaw) ? Math.min(100, Math.max(1, Math.floor(pageRaw))) : 1;
      const perPage = Number.isFinite(perPageRaw)
        ? Math.min(50, Math.max(1, Math.floor(perPageRaw)))
        : 24;
      const customerId =
        String(parsedUrl.searchParams.get('customer_id') || 'vortex_user')
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 64) || 'vortex_user';

      const endpoint = q ? 'search' : 'trending';
      const upstream = new URL(
        `https://api.klipy.com/api/v1/${encodeURIComponent(apiKey)}/gifs/${endpoint}`
      );
      upstream.searchParams.set('page', String(page));
      upstream.searchParams.set('per_page', String(perPage));
      upstream.searchParams.set('customer_id', customerId);
      upstream.searchParams.set('locale', 'en_US');
      upstream.searchParams.set('content_filter', 'medium');
      if (q) upstream.searchParams.set('q', q);

      try {
        const apiRes = await fetch(upstream.toString(), { headers: { Accept: 'application/json' } });
        if (!apiRes.ok) {
          sendJson(res, 502, {
            configured: true,
            items: [],
            hasNext: false,
            error: `KLIPY returned HTTP ${apiRes.status}. Check KLIPY_API_KEY.`,
          });
          return;
        }
        const payload = await apiRes.json();
        const items = normalizeKlipyItems(payload && payload.data && payload.data.data);
        const hasNext =
          payload && payload.data && typeof payload.data.has_next === 'boolean'
            ? payload.data.has_next
            : items.length >= perPage;
        sendJson(res, 200, { configured: true, items, page, hasNext }, 'public, max-age=60');
        return;
      } catch {
        sendJson(res, 502, {
          configured: true,
          items: [],
          hasNext: false,
          error: 'Unable to reach KLIPY right now.',
        });
        return;
      }
    }

    if (pathname === '/api/klipy/categories' && req.method === 'GET') {
      try {
        const upstream = `https://api.klipy.com/api/v1/${encodeURIComponent(apiKey)}/gifs/categories?locale=en_US`;
        const apiRes = await fetch(upstream, { headers: { Accept: 'application/json' } });
        if (!apiRes.ok) {
          sendJson(res, 200, { configured: true, categories: [] });
          return;
        }
        const payload = await apiRes.json();
        const rawList = Array.isArray(payload && payload.data)
          ? payload.data
          : payload && payload.data && Array.isArray(payload.data.categories)
          ? payload.data.categories
          : [];
        const categories = rawList
          .map((c) => ({
            label: String((c && (c.category || c.query)) || '').trim().slice(0, 32),
            query: String((c && (c.query || c.category)) || '').trim().slice(0, 64),
          }))
          .filter((c) => c.label && c.query)
          .slice(0, 14);
        sendJson(res, 200, { configured: true, categories }, 'public, max-age=300');
        return;
      } catch {
        sendJson(res, 200, { configured: true, categories: [] });
        return;
      }
    }

    const shareMatch = pathname.match(/^\/api\/klipy\/share\/([a-zA-Z0-9_-]{1,128})$/);
    if (shareMatch && req.method === 'POST') {
      try {
        await fetch(
          `https://api.klipy.com/api/v1/${encodeURIComponent(apiKey)}/gifs/share/${encodeURIComponent(shareMatch[1])}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
          }
        );
      } catch {
        // non-fatal
      }
      res.writeHead(204);
      res.end();
      return;
    }
  }

  // 2. Otherwise proxy cleanly to the shared hosted Vortex backend (if reachable & returns JSON)
  const origin = getSafeOrigin();
  const isShare = /^\/api\/klipy\/share\/[a-zA-Z0-9_-]{1,128}$/.test(pathname);
  if (
    pathname === '/api/klipy/gifs' ||
    pathname === '/api/klipy/categories' ||
    (isShare && req.method === 'POST')
  ) {
    try {
      const target = new URL(pathname, origin);
      if (pathname === '/api/klipy/gifs') {
        for (const key of ['q', 'page', 'per_page', 'customer_id']) {
          const val = parsedUrl.searchParams.get(key);
          if (val !== null) target.searchParams.set(key, val.slice(0, 100));
        }
      }
      const proxyRes = await fetch(target.toString(), {
        method: isShare ? 'POST' : 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'manual',
      });
      if (isShare) {
        res.writeHead(204);
        res.end();
        return;
      }
      const contentType = proxyRes.headers.get('content-type') || '';
      if (proxyRes.status >= 200 && proxyRes.status < 600 && contentType.includes('application/json')) {
        const body = await proxyRes.text();
        res.writeHead(proxyRes.status, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(body);
        return;
      }
    } catch {
      // fall through to clean unconfigured response
    }
  }

  if (pathname === '/api/klipy/categories') {
    sendJson(res, 503, { configured: false, categories: [] });
    return;
  }
  if (isShare) {
    res.writeHead(204);
    res.end();
    return;
  }
  sendJson(res, 503, {
    configured: false,
    items: [],
    hasNext: false,
    error:
      'Publish the Vortex web app (or set VORTEX_API_ORIGIN / KLIPY_API_KEY) so the desktop app can share the server KLIPY GIF key across every account.',
  });
}

function startLocalStaticServer() {
  return new Promise((resolve, reject) => {
    const distDir = path.resolve(__dirname, '../dist');

    const server = http.createServer((req, res) => {
      try {
        const parsedUrl = new URL(req.url || '/', 'http://localhost');
        const reqPath = decodeURIComponent(parsedUrl.pathname);

        if (reqPath.startsWith('/api/klipy/')) {
          void handleKlipyRequest(req, res, parsedUrl);
          return;
        }

        let targetPath = path.normalize(path.join(distDir, reqPath === '/' ? 'index.html' : reqPath));

        if (!targetPath.startsWith(distDir)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
          targetPath = path.join(distDir, 'index.html');
        }

        const ext = path.extname(targetPath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': contentType });
        fs.createReadStream(targetPath).pipe(res);
      } catch {
        res.writeHead(500);
        res.end('Internal Error');
      }
    });

    server.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          resolve({ server, port: addr.port });
        });
      } else {
        reject(err);
      }
    });

    server.listen(PREFERRED_PORT, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function createMainWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    title: 'Vortex',
    backgroundColor: '#111215',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  const cleanUA = getCleanUserAgent(mainWindow.webContents.getUserAgent());
  mainWindow.webContents.setUserAgent(cleanUA);

  // Keep any popups native inside Electron, never opening an external browser
  mainWindow.webContents.setWindowOpenHandler(() => {
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: 540,
        height: 700,
        parent: mainWindow,
        autoHideMenuBar: true,
        backgroundColor: '#111215',
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
        },
      },
    };
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(`http://localhost:${port}`);
}

app.on('browser-window-created', (_event, win) => {
  win.setMenuBarVisibility(false);
  const cleanUA = getCleanUserAgent(win.webContents.getUserAgent());
  win.webContents.setUserAgent(cleanUA);
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  const allowedPermissions = new Set([
    'media',
    'microphone',
    'audioCapture',
    'display-capture',
    'window-placement',
    'notifications',
    'clipboard-sanitized-write',
    'fullscreen',
  ]);

  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(allowedPermissions.has(permission));
  });

  if (typeof session.defaultSession.setPermissionCheckHandler === 'function') {
    session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
      return allowedPermissions.has(permission);
    });
  }

  ipcMain.handle('vortex:get-desktop-sources', async () => {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 320, height: 180 },
        fetchWindowIcons: false,
      });
      return sources
        .filter((s) => s && s.id && s.name)
        .map((s) => ({
          id: s.id,
          name: s.name,
          isScreen: String(s.id).startsWith('screen:'),
          thumbnail: s.thumbnail ? s.thumbnail.toDataURL() : '',
        }));
    } catch {
      return [];
    }
  });

  if (typeof session.defaultSession.setDisplayMediaRequestHandler === 'function') {
    session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
        const picked = sources.find((s) => String(s.id).startsWith('screen:')) || sources[0];
        if (!picked) {
          callback({});
          return;
        }
        if (request && request.audioRequested && process.platform === 'win32') {
          callback({ video: picked, audio: 'loopback' });
        } else {
          callback({ video: picked });
        }
      } catch {
        callback({});
      }
    });
  }

  const started = await startLocalStaticServer();
  staticServer = started.server;
  createMainWindow(started.port);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && staticServer) {
      const addr = staticServer.address();
      if (addr && typeof addr === 'object') {
        createMainWindow(addr.port);
      }
    }
  });
});

app.on('window-all-closed', () => {
  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
