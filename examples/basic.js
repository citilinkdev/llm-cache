// examples/basic.js — Working demo of llm-cache
import { createCache } from '../index.js';

async function main() {
  // Create an in-memory cache with 1-hour TTL
  const cache = await createCache({ backend: 'memory', ttl: 60 * 60 * 1000 });

  console.log('=== llm-cache basic demo ===\n');

  // Store some LLM responses
  cache.set('What is the capital of France?', 'Paris is the capital of France.', {
    model: 'gpt-4',
    temperature: 0.7,
  });

  cache.set('Explain quantum computing', 'Quantum computing uses qubits that can exist in superposition...', {
    model: 'gpt-4',
    temperature: 0.5,
  });

  console.log('Stored 2 responses.\n');

  // Exact cache hit
  const exact = cache.get('What is the capital of France?');
  console.log('Exact match:', exact ? `${exact.match} (similarity: ${exact.similarity})` : 'miss');
  console.log('Response:', exact?.response, '\n');

  // Semantic (fuzzy) match — slightly different wording
  const semantic = cache.get('What is the capital of France');
  console.log('Semantic match:', semantic ? `${semantic.match} (similarity: ${semantic.similarity.toFixed(2)})` : 'miss');
  console.log('Response:', semantic?.response, '\n');

  // Cache miss
  const miss = cache.get('What is the meaning of life?');
  console.log('Different topic:', miss ? 'hit' : 'miss (expected)\n');

  // Stats
  const stats = cache.stats();
  console.log('Stats:', JSON.stringify(stats, null, 2));

  // Simulate duplicate-heavy workload
  console.log('\n=== Cost savings simulation ===');
  const simCache = await createCache({ backend: 'memory', ttl: 86400000 });
  const prompts = [
    'Summarize this document',
    'What are the key points?',
    'Translate to Spanish',
    'Summarize this document', // dup
    'What are the key points?', // dup
    'Summarize this document', // dup
    'Translate to Spanish', // dup
    'Write a haiku about AI',
    'Summarize this document', // dup
  ];

  let apiCalls = 0;
  for (const prompt of prompts) {
    const cached = simCache.get(prompt);
    if (!cached) {
      simCache.set(prompt, `Response to: ${prompt}`);
      apiCalls++;
    }
  }
  const simStats = simCache.stats();
  console.log(`Prompts: ${prompts.length}`);
  console.log(`API calls made: ${apiCalls}`);
  console.log(`Cache hits: ${simStats.hits}`);
  console.log(`Saved: ${((simStats.hits / prompts.length) * 100).toFixed(0)}% of calls`);
  console.log(`Estimated savings: $${((simStats.hits / prompts.length) * 150).toFixed(0)}/day (at $150/day baseline)`);
}

main().catch(console.error);
