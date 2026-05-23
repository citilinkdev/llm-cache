# llm-cache

> **A RAG bot called MiMo 10,000 times a day. 60% were exact duplicates. Without caching, that is $150/day in wasted tokens. With semantic matching, it dropped to $60.**

[![npm](https://img.shields.io/npm/v/llm-cache)](https://www.npmjs.com/package/llm-cache)
[![license](https://img.shields.io/npm/l/llm-cache)](./LICENSE)
[![zero deps](https://img.shields.io/badge/dependencies-0-brightgreen)](./package.json)
[![node](https://img.shields.io/node/v/llm-cache)](./package.json)

Cache LLM responses. Eliminate 60%+ duplicate API calls. Zero dependencies.

---

## Features

- **Zero dependencies** — no `node_modules`, no supply chain risk
- **ESM throughout** — native `import` / `export`, modern Node.js
- **SHA-256 cache keys** — normalized prompt + model + temperature
- **Semantic matching** — n-gram Jaccard similarity finds fuzzy duplicates
- **Multiple backends** — memory (default), file (JSON), SQLite (optional)
- **TTL-based expiry** — default 24h, configurable per-entry
- **Hit/miss statistics** — track savings in real time
- **CLI + library API** — use from terminal or code

## Quick Start

```bash
npm install llm-cache
```

```js
import { createCache } from 'llm-cache';

const cache = await createCache({ backend: 'memory', ttl: 60 * 60 * 1000 });

// Store a response
cache.set('What is the capital of France?', 'Paris is the capital of France.', {
  model: 'gpt-4',
  temperature: 0.7,
});

// Exact cache hit
const exact = cache.get('What is the capital of France?');
console.log(exact.response); // "Paris is the capital of France."
console.log(exact.match);    // "exact"

// Semantic (fuzzy) match
const fuzzy = cache.get('What is the capital of France');
console.log(fuzzy.match);      // "semantic"
console.log(fuzzy.similarity); // 0.92

// Check stats
console.log(cache.stats());
// { hits: 2, misses: 0, semanticHits: 1, evictions: 0, size: 1 }
```

## CLI

```bash
# Store a response
llm-cache set "What is 2+2?" "4"

# Retrieve cached response
llm-cache get "What is 2+2?"

# Show statistics
llm-cache stats

# Clear cache
llm-cache clear
```

## API Reference

### `createCache(options) → Promise<Cache>`

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `backend` | `string` | `'memory'` | `'memory'`, `'file'`, or `'sqlite'` |
| `filePath` | `string` | `'.llm-cache.json'` | Path for file backend |
| `dbPath` | `string` | `'.llm-cache.db'` | Path for SQLite backend |
| `ttl` | `number` | `86400000` | Default TTL in ms (24h) |
| `similarityThreshold` | `number` | `0.85` | Jaccard threshold for semantic match |

### `cache.get(prompt, options?) → object | null`

Returns cached entry or `null`. Options: `model`, `temperature`, `threshold`.

### `cache.set(prompt, response, metadata?) → object`

Store a response. Metadata: `model`, `temperature`, `ttl`.

### `cache.stats() → object`

Returns `{ hits, misses, semanticHits, evictions, size }`.

### `cache.clear()`

Clear all entries and reset stats.

## Cost Savings Calculator

| Requests/day | Duplicate % | Cost/call | Without cache | With llm-cache | Savings |
|-------------|-------------|-----------|---------------|----------------|---------|
| 10,000 | 60% | $0.015 | $150/day | $60/day | **$90/day** |
| 50,000 | 40% | $0.015 | $750/day | $450/day | **$300/day** |
| 100,000 | 50% | $0.010 | $1,000/day | $500/day | **$500/day** |

## Examples

```bash
node examples/basic.js
```

## License

[MIT](./LICENSE)
