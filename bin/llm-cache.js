#!/usr/bin/env node
import { createCache } from '../index.js';

const args = process.argv.slice(2);
const cmd = args[0];

async function main() {
  const cache = await createCache({ backend: 'file', filePath: '.llm-cache-cli.json' });

  if (!cmd || cmd === 'help' || cmd === '--help') {
    console.log(`llm-cache — Cache LLM responses

Usage:
  llm-cache get <prompt>              Get cached response
  llm-cache set <prompt> <response>   Store response
  llm-cache stats                     Show hit/miss stats
  llm-cache clear                     Clear all caches
  llm-cache help                      Show this help`);
    return;
  }

  switch (cmd) {
    case 'get': {
      const prompt = args[1];
      if (!prompt) { console.error('Usage: llm-cache get <prompt>'); process.exit(1); }
      const result = cache.get(prompt);
      if (result) {
        console.log(JSON.stringify({ found: true, match: result.match, similarity: result.similarity, response: result.response }, null, 2));
      } else {
        console.log(JSON.stringify({ found: false }));
      }
      break;
    }
    case 'set': {
      const prompt = args[1];
      const response = args[2];
      if (!prompt || !response) { console.error('Usage: llm-cache set <prompt> <response>'); process.exit(1); }
      cache.set(prompt, response);
      console.log(JSON.stringify({ stored: true }));
      break;
    }
    case 'stats': {
      const s = cache.stats();
      console.log(JSON.stringify(s, null, 2));
      break;
    }
    case 'clear': {
      cache.clear();
      console.log('Cache cleared.');
      break;
    }
    default:
      console.error(`Unknown command: ${cmd}. Run 'llm-cache help' for usage.`);
      process.exit(1);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
