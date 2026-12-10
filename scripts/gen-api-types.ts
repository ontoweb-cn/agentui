import openapiTS, { ast } from 'openapi-typescript';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';

// The spec comes from the Python face (apispec + marshmallow). E5 retires that
// face (kb-app docs/python-face-retirement-plan-2026-12-10.md, W7/spec ④ —
// 2026-12-10 approved), so the DEFAULT source is now the dumped artefact:
// capture it once from a live Python backend with `python -m api.openapi.dump`
// (kb-app commit 4fa552e) into ./build/openapi.json, then run
// `npm run gen:api-types` with no server up. A live URL still works via
// OPENAPI_SPEC_URL=http://…:9380/api/v1/openapi.json while the Python face
// exists (pre-cutover).
const SPEC_URL =
  process.env.OPENAPI_SPEC_URL || './build/openapi.json';
const OUTPUT_PATH = './src/interfaces/generated/api-types.ts';

async function main() {
  console.log(`[gen-api-types] Fetching OpenAPI spec from ${SPEC_URL}...`);

  try {
    const spec = SPEC_URL.startsWith('http')
      ? new URL(SPEC_URL)
      : JSON.parse(readFileSync(SPEC_URL, 'utf8'));
    const astNodes = await openapiTS(spec as never);
    const code = [
      '// AUTO-GENERATED. DO NOT EDIT.',
      '// Run: npm run gen:api-types',
      '// Source: ' + SPEC_URL,
      '',
      ast.stringify(astNodes),
      '',
    ].join('\n');

    mkdirSync('./src/interfaces/generated', { recursive: true });
    writeFileSync(OUTPUT_PATH, code);
    console.log(`[gen-api-types] ✓ Types generated to ${OUTPUT_PATH}`);
  } catch (err) {
    const error = err as Error;
    console.error(`[gen-api-types] ✗ Failed: ${error.message}`);
    console.error('');
    console.error('Default source ./build/openapi.json not found — capture the');
    console.error('spec first: python -m api.openapi.dump (kb-app repo, against a');
    console.error('live Python face) and place it at ./build/openapi.json.');
    console.error('Or set OPENAPI_SPEC_URL to a reachable spec URL (pre-cutover:');
    console.error('http://localhost:9380/api/v1/openapi.json).');
    process.exit(1);
  }
}

main();
