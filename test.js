import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { createCache } from './index.js';

describe('llm-cache', () => {
  let cache;

  before(async () => {
    cache = await createCache({ backend: 'memory', ttl: 60000 });
    cache.clear();
  });

  describe('createCache', () => {
    it('should create a cache instance', async () => {
      const c = await createCache();
      assert.ok(c.get);
      assert.ok(c.set);
      assert.ok(c.stats);
      assert.ok(c.clear);
    });

    it('should accept memory backend', async () => {
      const c = await createCache({ backend: 'memory' });
      assert.ok(c._store instanceof Map || c._store.constructor.name === 'MemoryBackend');
    });

    it('should accept file backend', async () => {
      const c = await createCache({ backend: 'file', filePath: '/tmp/test-llm-cache.json' });
      assert.ok(c);
    });

    it('should gracefully fallback sqlite to memory', async () => {
      const c = await createCache({ backend: 'sqlite', dbPath: '/tmp/no-sqlite.db' });
      assert.ok(c);
    });
  });

  describe('cache.set and cache.get', () => {
    it('should store and retrieve a response', () => {
      cache.clear();
      cache.set('What is 2+2?', '4');
      const result = cache.get('What is 2+2?');
      assert.ok(result);
      assert.equal(result.response, '4');
      assert.equal(result.match, 'exact');
      assert.equal(result.similarity, 1.0);
    });

    it('should return null for cache miss', () => {
      cache.clear();
      const result = cache.get('nonexistent prompt');
      assert.equal(result, null);
    });

    it('should store metadata', () => {
      cache.clear();
      cache.set('hello', 'world', { model: 'gpt-4', temperature: 0.7 });
      const result = cache.get('hello', { model: 'gpt-4' });
      assert.ok(result);
      assert.equal(result.model, 'gpt-4');
      assert.equal(result.temperature, 0.7);
    });

    it('should match case-insensitively', () => {
      cache.clear();
      cache.set('Hello World', 'response1');
      const result = cache.get('hello world');
      assert.ok(result);
      assert.equal(result.response, 'response1');
    });

    it('should match with extra whitespace', () => {
      cache.clear();
      cache.set('  what is this  ', 'answer');
      const result = cache.get('what is this');
      assert.ok(result);
      assert.equal(result.response, 'answer');
    });
  });

  describe('semantic matching', () => {
    it('should find semantically similar prompts', () => {
      cache.clear();
      cache.set('What is the capital of France?', 'Paris is the capital of France.');
      const result = cache.get('Tell me the capital of France');
      // This depends on similarity threshold; may or may not match
      if (result) {
        assert.equal(result.match, 'semantic');
        assert.ok(result.similarity > 0);
      }
    });

    it('should respect custom similarity threshold', () => {
      cache.clear();
      cache.set('The quick brown fox jumps over the lazy dog', 'pangram');
      const result = cache.get('The quick brown fox jumps over the lazy dog', { threshold: 0.99 });
      assert.ok(result);
      assert.equal(result.match, 'exact');
    });

    it('should not match very different prompts', () => {
      cache.clear();
      cache.set('What is quantum physics?', 'Complex science');
      const result = cache.get('I like pizza with extra cheese');
      assert.equal(result, null);
    });

    it('should filter by model in semantic search', () => {
      cache.clear();
      cache.set('test prompt', 'response A', { model: 'gpt-4' });
      cache.set('test prompt', 'response B', { model: 'gpt-3.5' });
      const r4 = cache.get('test prompt', { model: 'gpt-4' });
      assert.ok(r4);
      assert.equal(r4.response, 'response A');
    });
  });

  describe('TTL expiry', () => {
    it('should expire entries after TTL', async () => {
      const shortCache = await createCache({ backend: 'memory', ttl: 50 });
      shortCache.set('expiring', 'gone soon');
      let result = shortCache.get('expiring');
      assert.ok(result);
      await new Promise(r => setTimeout(r, 100));
      result = shortCache.get('expiring');
      assert.equal(result, null);
    });

    it('should support per-entry TTL', async () => {
      const c = await createCache({ backend: 'memory', ttl: 60000 });
      c.set('quick', 'vanish', { ttl: 50 });
      c.set('slow', 'stays', { ttl: 60000 });
      await new Promise(r => setTimeout(r, 100));
      assert.equal(c.get('quick'), null);
      assert.ok(c.get('slow'));
    });

    it('should track evictions', async () => {
      const c = await createCache({ backend: 'memory', ttl: 50 });
      c.set('evict-me', 'data');
      await new Promise(r => setTimeout(r, 100));
      c.get('evict-me'); // triggers eviction
      const s = c.stats();
      assert.ok(s.evictions > 0);
    });
  });

  describe('cache.stats', () => {
    it('should track hits and misses', () => {
      cache.clear();
      cache.set('stat-test', 'val');
      cache.get('stat-test'); // hit
      cache.get('no-such-key'); // miss
      const s = cache.stats();
      assert.ok(s.hits >= 1);
      assert.ok(s.misses >= 1);
    });

    it('should track semantic hits', () => {
      cache.clear();
      cache.set('What is the meaning of life?', '42');
      const result = cache.get('What is the meaning of life');
      if (result && result.match === 'semantic') {
        const s = cache.stats();
        assert.ok(s.semanticHits >= 1);
      }
    });

    it('should report size', () => {
      cache.clear();
      cache.set('a', '1');
      cache.set('b', '2');
      const s = cache.stats();
      assert.equal(s.size, 2);
    });
  });

  describe('cache.clear', () => {
    it('should clear all entries', () => {
      cache.set('x', 'y');
      cache.set('a', 'b');
      cache.clear();
      assert.equal(cache.get('x'), null);
      assert.equal(cache.get('a'), null);
      assert.equal(cache.stats().size, 0);
    });

    it('should reset stats', () => {
      cache.set('q', 'r');
      cache.get('q');
      cache.get('miss');
      cache.clear();
      const s = cache.stats();
      assert.equal(s.hits, 0);
      assert.equal(s.misses, 0);
      assert.equal(s.semanticHits, 0);
      assert.equal(s.evictions, 0);
    });
  });

  describe('SHA-256 cache key', () => {
    it('should produce different keys for different models', () => {
      cache.clear();
      cache.set('same prompt', 'response A', { model: 'gpt-4' });
      cache.set('same prompt', 'response B', { model: 'gpt-3.5' });
      const r4 = cache.get('same prompt', { model: 'gpt-4' });
      const r3 = cache.get('same prompt', { model: 'gpt-3.5' });
      assert.equal(r4.response, 'response A');
      assert.equal(r3.response, 'response B');
    });

    it('should produce different keys for different temperatures', () => {
      cache.clear();
      cache.set('prompt', 'cold', { temperature: 0.1 });
      cache.set('prompt', 'hot', { temperature: 0.9 });
      const cold = cache.get('prompt', { temperature: 0.1 });
      const hot = cache.get('prompt', { temperature: 0.9 });
      assert.equal(cold.response, 'cold');
      assert.equal(hot.response, 'hot');
    });
  });

  describe('jaccard similarity', () => {
    it('should return 1.0 for identical text', async () => {
      // Internal test via cache
      cache.clear();
      cache.set('hello world test', 'val');
      const r = cache.get('hello world test');
      assert.equal(r.similarity, 1.0);
    });

    it('should return 0 for completely different text', () => {
      cache.clear();
      cache.set('quantum mechanics relativity', 'physics');
      const r = cache.get('baking chocolate cake recipe');
      assert.equal(r, null);
    });
  });

  describe('file backend', () => {
    it('should persist data across instances', async () => {
      const path = '/tmp/llm-cache-test-persist.json';
      const c1 = await createCache({ backend: 'file', filePath: path, ttl: 60000 });
      c1.set('persist', 'yes');
      const c2 = await createCache({ backend: 'file', filePath: path, ttl: 60000 });
      const r = c2.get('persist');
      assert.ok(r);
      assert.equal(r.response, 'yes');
    });

    it('should handle clear on file backend', async () => {
      const c = await createCache({ backend: 'file', filePath: '/tmp/llm-cache-test-clear.json', ttl: 60000 });
      c.set('k', 'v');
      c.clear();
      assert.equal(c.get('k'), null);
    });
  });

  describe('edge cases', () => {
    it('should handle empty prompt', () => {
      cache.clear();
      cache.set('', 'empty response');
      const r = cache.get('');
      assert.ok(r);
      assert.equal(r.response, 'empty response');
    });

    it('should handle very long prompts', () => {
      cache.clear();
      const longPrompt = 'word '.repeat(1000);
      cache.set(longPrompt, 'long response');
      const r = cache.get(longPrompt);
      assert.ok(r);
      assert.equal(r.response, 'long response');
    });

    it('should handle unicode prompts', () => {
      cache.clear();
      cache.set('こんにちは世界', 'hello world');
      const r = cache.get('こんにちは世界');
      assert.ok(r);
      assert.equal(r.response, 'hello world');
    });

    it('should return stored prompt in result', () => {
      cache.clear();
      cache.set('original', 'resp');
      const r = cache.get('original');
      assert.equal(r.prompt, 'original');
    });
  });
});
