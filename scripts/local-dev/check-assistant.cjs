'use strict';

const fs = require('node:fs');
const dotenv = require('dotenv');

// Match the API's environment precedence. Only return fixed labels to PowerShell.
const flags = ['V2_STORE_STUDIO_ENABLED', 'VITE_STORE_STUDIO_ENABLED', 'VITE_STORE_ASSISTANT_ENABLED'];
const credentials = ['AI_INTERNAL_TOKEN', 'GEMINI_API_KEY'];

try {
  const env = { ...dotenv.parse(fs.readFileSync(process.argv[2], 'utf8')), ...process.env };
  if (env.STORE_ASSISTANT_ENABLED !== 'true') {
    console.log('disabled');
  } else {
    const missing = [
      ...flags.filter(name => env[name] !== 'true'),
      ...credentials.filter(name => !env[name]?.trim()),
    ];
    console.log(missing.length ? missing.join(', ') : 'enabled');
  }
} catch {
  process.exitCode = 1;
}
