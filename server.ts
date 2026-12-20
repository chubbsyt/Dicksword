import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type GifProvider = 'klipy' | 'tenor' | 'giphy';

interface NormalizedGif {
  id: string;
  title: string;
  previewUrl: string;
  url: string;
  source: GifProvider;
}

function getProviderKey(provider: GifProvider): string {
  if (provider === 'klipy') return process.env.KLIPY_API_KEY?.trim() || '';
  if (provider === 'tenor') return process.env.TENOR_API_KEY?.trim() || '';
  return process.env.GIPHY_API_KEY?.trim() || '';
}

function safeLimit(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 16;
  return Math.max(4, Math.min(24, Math.round(num)));
}

async function fetchKlipy(query: string, limit: number, key: string): Promise<NormalizedGif[]> {
  const q = encodeURIComponent(query);
  const endpoint = query
    ? `https://api.klipy.com/api/v1/${encodeURIComponent(key)}/gifs/search?q=${q}&per_page=${limit}`
    : `https://api.klipy.com/api/v1/${encodeURIComponent(key)}/gifs/trending?per_page=${limit}`;
  const res = await fetch(endpoint);
  if (!res.ok) throw new Error(`KLIPY returned ${res.status}`);
  const payload = (await res.json()) as {
    data?: { data?: Array<{ id?: number | string; title?: string; file?: { hd?: { gif?: { url?: string } }; md?: { gif?: { url?: string } }; sm?: { gif?: { url?: string } } } }> };
  };
  const items = payload?.data?.data ?? [];
  return items
    .map((item) => {
      const full = item.file?.md?.gif?.url || item.file?.hd?.gif?.url || item.file?.sm?.gif?.url || '';
      const preview = item.file?.sm?.gif?.url || full;
      return {
        id: String(item.id ?? full),
        title: item.title || 'GIF',
        previewUrl: preview,
        url: full,
        source: 'klipy' as const,
      };
    })
    .filter((item) => item.url.startsWith('http'));
}

async function fetchTenor(query: string, limit: number, key: string): Promise<NormalizedGif[]> {
  const params = new URLSearchParams({
    key,
    limit: String(limit),
    client_key: 'dicksword_native_preview',
    media_filter: 'gif,tinygif',
  });
  const base = query
    ? 'https://tenor.googleapis.com/v2/search'
    : 'https://tenor.googleapis.com/v2/featured';
  if (query) params.set('q', query);
  const res = await fetch(`${base}?${params.toString()}`);
  if (!res.ok) throw new Error(`Tenor returned ${res.status}`);
  const payload = (await res.json()) as {
    results?: Array<{
      id?: string;
      content_description?: string;
      media_formats?: {
        gif?: { url?: string };
        tinygif?: { url?: string };
      };
    }>;
  };
  return (payload.results ?? [])
    .map((item) => {
      const full = item.media_formats?.gif?.url || '';
      const preview = item.media_formats?.tinygif?.url || full;
      return {
        id: String(item.id ?? full),
        title: item.content_description || 'Tenor GIF',
        previewUrl: preview,
        url: full,
        source: 'tenor' as const,
      };
    })
    .filter((item) => item.url.startsWith('http'));
}

async function fetchGiphy(query: string, limit: number, key: string): Promise<NormalizedGif[]> {
  const params = new URLSearchParams({
    api_key: key,
    limit: String(limit),
    rating: 'pg-13',
  });
  const base = query
    ? 'https://api.giphy.com/v1/gifs/search'
    : 'https://api.giphy.com/v1/gifs/trending';
  if (query) params.set('q', query);
  const res = await fetch(`${base}?${params.toString()}`);
  if (!res.ok) throw new Error(`GIPHY returned ${res.status}`);
  const payload = (await res.json()) as {
    data?: Array<{
      id?: string;
      title?: string;
      images?: {
        fixed_height?: { url?: string };
        fixed_width_small?: { url?: string };
        original?: { url?: string };
      };
    }>;
  };
  return (payload.data ?? [])
    .map((item) => {
      const full = item.images?.fixed_height?.url || item.images?.original?.url || '';
      const preview = item.images?.fixed_width_small?.url || full;
      return {
        id: String(item.id ?? full),
        title: item.title || 'GIPHY GIF',
        previewUrl: preview,
        url: full,
        source: 'giphy' as const,
      };
    })
    .filter((item) => item.url.startsWith('http'));
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.get('/api/gifs/providers', (_req: Request, res: Response) => {
    res.json({
      klipy: Boolean(getProviderKey('klipy')),
      tenor: Boolean(getProviderKey('tenor')),
      giphy: Boolean(getProviderKey('giphy')),
    });
  });

  app.get('/api/gifs', async (req: Request, res: Response) => {
    const rawProvider = String(req.query.provider || 'tenor').toLowerCase();
    if (rawProvider !== 'klipy' && rawProvider !== 'tenor' && rawProvider !== 'giphy') {
      res.status(400).json({ error: 'invalid_provider' });
      return;
    }
    const provider: GifProvider = rawProvider;
    const key = getProviderKey(provider);
    if (!key) {
      res.status(503).json({ error: 'key_missing', provider });
      return;
    }
    const query = String(req.query.q || '').trim().slice(0, 80);
    const limit = safeLimit(req.query.limit);
    try {
      const results =
        provider === 'klipy'
          ? await fetchKlipy(query, limit, key)
          : provider === 'tenor'
            ? await fetchTenor(query, limit, key)
            : await fetchGiphy(query, limit, key);
      res.json({ provider, query, results });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upstream GIF request failed';
      res.status(502).json({ error: 'upstream_error', provider, message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
