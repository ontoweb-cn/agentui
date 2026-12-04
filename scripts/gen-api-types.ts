import openapiTS, { ast } from 'openapi-typescript';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';

// The spec is generated at RUNTIME by the Python API server (apispec +
// marshmallow), on port 9380. The Go rag-server does not serve /openapi.json:
// re-deriving the 315-route document statically in Go would drift from the
// Python one, so this generator always reads the Python artefact — over HTTP
// from a running backend, or from a file written by `python -m
// api.openapi.dump` (e.g. `OPENAPI_SPEC_URL=./build/openapi.json npm run
// gen:api-types`, which needs no running server).
const SPEC_URL =
  process.env.OPENAPI_SPEC_URL || 'http://localhost:9380/api/v1/openapi.json';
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
    console.error('Make sure the PYTHON backend is running and exposes');
    console.error('  GET /api/v1/openapi.json   (port 9380, apispec-generated)');
    console.error('Or set OPENAPI_SPEC_URL to a reachable spec URL, or to a');
    console.error('local .json file exported from the Python backend.');
    process.exit(1);
  }
}

main();
