import React, { useEffect, useState } from 'react';
import { ExternalLink, Loader2, Search, X } from 'lucide-react';

export interface KlipyGifItem {
  id: string;
  slug: string;
  title: string;
  previewUrl: string;
  url: string;
  width?: number;
  height?: number;
  size?: number;
}

interface KlipyCategory {
  label: string;
  query: string;
}

interface KlipyGifPickerProps {
  customerId: string;
  initialQuery?: string;
  onSelect: (gif: KlipyGifItem) => void;
  onClose: () => void;
}

export const KlipyGifPicker: React.FC<KlipyGifPickerProps> = ({
  customerId,
  initialQuery = '',
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery.trim());
  const [items, setItems] = useState<KlipyGifItem[]>([]);
  const [categories, setCategories] = useState<KlipyCategory[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Load KLIPY categories once
  useEffect(() => {
    let active = true;
    fetch('/api/klipy/categories')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.categories && Array.isArray(data.categories)) {
          setCategories(data.categories);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Fetch trending or search GIFs when query changes
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError(null);
    setPage(1);

    const params = new URLSearchParams({
      page: '1',
      per_page: '24',
      customer_id: customerId || 'vortex_user',
    });
    if (debouncedQuery) params.set('q', debouncedQuery);

    fetch(`/api/klipy/gifs?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) {
          return {
            configured: false,
            items: [] as KlipyGifItem[],
            hasNext: false,
            error:
              'KLIPY GIF search requires the Vortex web server with KLIPY_API_KEY configured.',
          };
        }
        return (await res.json()) as {
          configured?: boolean;
          items?: KlipyGifItem[];
          hasNext?: boolean;
          error?: string;
        };
      })
      .then((data) => {
        if (!active) return;
        setConfigured(data.configured !== false);
        setItems(Array.isArray(data.items) ? data.items : []);
        setHasNext(Boolean(data.hasNext));
        if (data.error) setError(data.error);
      })
      .catch((err) => {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) return;
        setError('Unable to load GIFs from KLIPY right now.');
        setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [debouncedQuery, customerId]);

  const loadMore = async () => {
    if (loadingMore || !hasNext) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        per_page: '24',
        customer_id: customerId || 'vortex_user',
      });
      if (debouncedQuery) params.set('q', debouncedQuery);
      const res = await fetch(`/api/klipy/gifs?${params.toString()}`);
      if (!res.ok) return;
      const data = (await res.json()) as { items?: KlipyGifItem[]; hasNext?: boolean };
      const extra = Array.isArray(data.items) ? data.items : [];
      setItems((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...extra.filter((x) => !seen.has(x.id))];
      });
      setPage(nextPage);
      setHasNext(Boolean(data.hasNext));
    } catch {
      // ignore transient pagination error
    } finally {
      setLoadingMore(false);
    }
  };

  const handlePick = (gif: KlipyGifItem) => {
    if (gif.slug) {
      void fetch(`/api/klipy/share/${encodeURIComponent(gif.slug)}`, { method: 'POST' }).catch(
        () => {}
      );
    }
    onSelect(gif);
  };

  return (
    <div className="mb-2 p-3 rounded-xl bg-[var(--vx-elevated)] border border-[var(--vx-border)] shadow-2xl space-y-2.5 animate-vx-pop max-w-lg w-full ml-auto">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-[var(--vx-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search KLIPY GIFs..."
            autoFocus
            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[var(--vx-input)] border border-[var(--vx-border)] text-xs focus:outline-none focus:border-[var(--vx-accent)]"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close GIF Picker"
          className="p-1 rounded-lg hover:bg-[var(--vx-hover)] text-[var(--vx-text-muted)] hover:text-[var(--vx-text-primary)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {configured && categories.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setQuery('')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 cursor-pointer transition-colors ${
              !debouncedQuery
                ? 'bg-[var(--vx-accent)] text-white'
                : 'bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-[var(--vx-text-secondary)]'
            }`}
          >
            Trending
          </button>
          {categories.map((cat) => (
            <button
              key={cat.query}
              type="button"
              onClick={() => setQuery(cat.query)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 cursor-pointer transition-colors ${
                debouncedQuery.toLowerCase() === cat.query.toLowerCase()
                  ? 'bg-[var(--vx-accent)] text-white'
                  : 'bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-[var(--vx-text-secondary)]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      )}

      <div className="max-h-72 overflow-y-auto pr-0.5">
        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[var(--vx-text-muted)]">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--vx-accent)]" />
            <span>Loading KLIPY GIFs...</span>
          </div>
        ) : !configured ? (
          <div className="py-6 px-4 rounded-lg bg-[var(--vx-surface)] border border-[var(--vx-border)] text-center space-y-2.5">
            <div className="text-xs font-semibold text-[var(--vx-text-primary)]">
              Connect KLIPY GIF Database
            </div>
            <p className="text-[11px] text-[var(--vx-text-secondary)] leading-relaxed">
              Add one shared <code className="font-mono">KLIPY_API_KEY</code> to the app&apos;s
              Secrets / server environment variables to enable trending and searched GIFs for every
              account automatically.
            </p>
            <a
              href="https://partner.klipy.com/api-keys"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--vx-accent)] hover:bg-[var(--vx-accent-hover)] text-white text-xs font-semibold"
            >
              <span>Get KLIPY API Key</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        ) : error ? (
          <div className="py-8 px-4 text-center text-xs text-[#ff8f92]">{error}</div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--vx-text-muted)]">
            No GIFs found for &ldquo;{debouncedQuery}&rdquo;.
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              {items.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => handlePick(g)}
                  title={g.title}
                  className="rounded-lg overflow-hidden border border-[var(--vx-border)] hover:border-[var(--vx-accent)] bg-[var(--vx-surface)] cursor-pointer transition-transform hover:scale-[1.02]"
                >
                  <img
                    src={g.previewUrl}
                    alt={g.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-24 object-cover"
                  />
                </button>
              ))}
            </div>
            {hasNext && (
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="w-full py-1.5 rounded-lg bg-[var(--vx-input)] hover:bg-[var(--vx-active)] text-xs font-medium text-[var(--vx-text-secondary)] cursor-pointer disabled:opacity-60"
              >
                {loadingMore ? 'Loading more...' : 'Load more GIFs'}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="pt-1 border-t border-[var(--vx-border)] flex items-center justify-between text-[10px] text-[var(--vx-text-muted)]">
        <span>{debouncedQuery ? `Results for "${debouncedQuery}"` : 'Trending on KLIPY'}</span>
        <a
          href="https://klipy.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold tracking-wide hover:text-[var(--vx-text-primary)]"
        >
          Powered by KLIPY
        </a>
      </div>
    </div>
  );
};
