const { execFileSync } = require('node:child_process');
const { rmSync } = require('node:fs');
const path = require('node:path');
require('dotenv').config({ quiet: true });

async function main() {
  let temp;
  const filename = 'qa-' + require('node:crypto').randomUUID() + '.db';
  temp = path.resolve('prisma', filename);
  process.env.DATABASE_URL = 'file:./' + filename;
  process.env.NODE_ENV = 'test';
  process.env.COOKIE_SECURE = 'false';
  const options = { stdio: 'inherit', env: process.env };
  const prismaCli = path.join(path.dirname(require.resolve('prisma/package.json')), 'build', 'index.js');
  try {
    execFileSync(process.execPath, ['scripts/migrate.js'], { stdio: 'inherit' });
    execFileSync(process.execPath, [path.join(__dirname, '../node_modules/jest/bin/jest.js'), '--runInBand', '--testMatch', '**/__tests__/**/*.test.js'], options);
  } finally {
    if (temp) rmSync(temp, { force: true });
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });

