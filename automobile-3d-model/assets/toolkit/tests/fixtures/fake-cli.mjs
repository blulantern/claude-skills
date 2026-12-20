// Stand-in for tools/cli.mjs in server tests: echoes its argv in a few chunks.
const args = process.argv.slice(2);
console.log(`fake-cli ${args.join(' ')}`);
await new Promise((r) => setTimeout(r, 50));
console.error('progress 50%');
await new Promise((r) => setTimeout(r, 50));
console.log('done');
process.exit(args.includes('--fail') ? 3 : 0);
