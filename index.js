import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createRequire } from 'node:module';

// --- Hashing ---
function makeKey(prompt, model = '', temperature = '') {
  const normalized = `${prompt.trim().toLowerCase()}|${model}|${temperature}`;
  return createHash('sha256').update(normalized).digest('hex');
}

// --- N-gram Jaccard Similarity ---
function ngrams(text, n = 3) {
  const words = text.toLowerCase().trim().split(/\s+/);
  const grams = new Set();
  for (let i = 0; i <= words.length - n; i++) {
    grams.add(words.slice(i, i + n).join(' '));
  }
  for (const w of words) grams.add(w);
  return grams;
}

function jaccardSimilarity(a, b) {
  const setA = ngrams(a);
  const setB = ngrams(b);
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

// --- Backends ---
class MemoryBackend {
  constructor() { this.store = new Map(); }
  get(key) { return this.store.get(key) || null; }
  set(key, value) { this.store.set(key, value); }
  delete(key) { this.store.delete(key); }
  entries() { return [...this.store.entries()]; }
  clear() { this.store.clear(); }
  size() { return this.store.size; }
}

class FileBackend {
  constructor(filePath) {
    this.path = filePath;
    this._cache = new Map();
    this._load();
  }
  _load() {
    try {
      if (existsSync(this.path)) {
        const data = JSON.parse(readFileSync(this.path, 'utf8'));
        for (const [k, v] of Object.entries(data)) this._cache.set(k, v);
      }
    } catch { /* ignore corrupt file */ }
  }
  _save() {
    try {
      mkdirSync(dirname(this.path), { recursive: true });
      writeFileSync(this.path, JSON.stringify(Object.fromEntries(this._cache), null, 2));
    } catch { /* ignore write errors */ }
  }
  get(key) { return this._cache.get(key) || null; }
  set(key, value) { this._cache.set(key, value); this._save(); }
  delete(key) { this._cache.delete(key); this._save(); }
  entries() { return [...this._cache.entries()]; }
  clear() { this._cache.clear(); this._save(); }
  size() { return this._cache.size; }
}

function trySQLiteBackend(dbPath) {
  try {
    const require = createRequire(import.meta.url);
    const Database = require('better-sqlite3');
    const db = new Database(dbPath);
    db.exec(`CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT)`);
    return {
      get(key) { const row = db.prepare('SELECT value FROM cache WHERE key = ?').get(key); return row ? JSON.parse(row.value) : null; },
      set(key, value) { db.prepare('INSERT OR REPLACE INTO cache (key, value) VALUES (?, ?)').run(key, JSON.stringify(value)); },
      delete(key) { db.prepare('DELETE FROM cache WHERE key = ?').run(key); },
      entries() { return db.prepare('SELECT key, value FROM cache').all().map(r => [r.key, JSON.parse(r.value)]); },
      clear() { db.exec('DELETE FROM cache'); },
      size() { return db.prepare('SELECT COUNT(*) as c FROM cache').get().c; },
    };
  } catch {
    return null;
  }
}

// --- Main Cache ---
export async function createCache(options = {}) {
  const {
    backend = 'memory',
    filePath = '.llm-cache.json',
    dbPath = '.llm-cache.db',
    ttl = 24 * 60 * 60 * 1000,
    similarityThreshold = 0.85,
  } = options;

  let store;
  if (backend === 'file') {
    store = new FileBackend(filePath);
  } else if (backend === 'sqlite') {
    store = trySQLiteBackend(dbPath) || new MemoryBackend();
  } else {
    store = new MemoryBackend();
  }

  const stats = { hits: 0, misses: 0, semanticHits: 0, evictions: 0 };

  function isExpired(entry) {
    return entry.expiresAt && Date.now() > entry.expiresAt;
  }

  function evictExpired() {
    for (const [key, entry] of store.entries()) {
      if (isExpired(entry)) {
        store.delete(key);
        stats.evictions++;
      }
    }
  }

  function get(prompt, opts = {}) {
    const { model = '', temperature = '', threshold = similarityThreshold } = opts;
    const key = makeKey(prompt, model, temperature);
    evictExpired();

    const exact = store.get(key);
    if (exact && !isExpired(exact)) {
      stats.hits++;
      return { ...exact, match: 'exact', similarity: 1.0 };
    }

    let bestMatch = null;
    let bestSim = 0;
    for (const [, entry] of store.entries()) {
      if (isExpired(entry)) continue;
      if (model && entry.model !== model) continue;
      const sim = jaccardSimilarity(prompt, entry.prompt);
      if (sim >= threshold && sim > bestSim) {
        bestSim = sim;
        bestMatch = entry;
      }
    }

    if (bestMatch) {
      stats.hits++;
      stats.semanticHits++;
      return { ...bestMatch, match: 'semantic', similarity: bestSim };
    }

    stats.misses++;
    return null;
  }

  function set(prompt, response, metadata = {}) {
    const { model = '', temperature = '', ttl: entryTtl } = metadata;
    const key = makeKey(prompt, model, temperature);
    const entry = {
      prompt,
      response,
      model,
      temperature,
      createdAt: Date.now(),
      expiresAt: entryTtl ? Date.now() + entryTtl : (ttl ? Date.now() + ttl : null),
      metadata,
    };
    store.set(key, entry);
    return entry;
  }

  function cacheStats() {
    evictExpired();
    return { ...stats, size: store.size() };
  }

  function clear() {
    store.clear();
    stats.hits = 0;
    stats.misses = 0;
    stats.semanticHits = 0;
    stats.evictions = 0;
  }

  return { get, set, stats: cacheStats, clear, _store: store };
}
