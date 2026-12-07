import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const packageRoot = new URL('../node_modules/react-2048/', import.meta.url);
const metadata = JSON.parse(await readFile(new URL('package.json', packageRoot), 'utf8'));
if (metadata.version !== '1.1.0') {
  throw new Error('Review the UBAS fixes before changing react-2048@1.1.0.');
}

const animationMarker = '// UBAS: keep input locked until tile cleanup has committed.';
const tileIdMarker = '// UBAS: tile keys must also work on plain HTTP.';
const updates = [];
for (const filename of ['dist/index.js', 'dist/index.cjs']) {
  const file = new URL(filename, packageRoot);
  let source = await readFile(file, 'utf8');
  const replacements = [];
  if (!source.includes(tileIdMarker)) {
    replacements.push(
      [
        'function gameReducer(state = initialState, action) {',
        `${tileIdMarker}\nlet nextTileId = 0;\nfunction gameReducer(state = initialState, action) {`,
      ],
      [
        '      const tileId = crypto.randomUUID();',
        '      const tileId = `tile-${nextTileId}`;\n      nextTileId += 1;',
      ],
    );
  }
  if (!source.includes(animationMarker)) {
    const prefix = filename.endsWith('.cjs') ? 'react.' : '';
    replacements.push(
      [
        `  const lastCall = ${prefix}useRef(0);`,
        `  ${animationMarker}\n  const movePending = ${prefix}useRef(false);\n  const lastCall = ${prefix}useRef(0);`,
      ],
      [
        '      if (gameState.status !== "ongoing") return;',
        '      if (gameState.status !== "ongoing" || movePending.current) return;',
      ],
      [
        '        lastCall.current = now;\n        dispatch({ type });',
        '        lastCall.current = now;\n        movePending.current = true;\n        dispatch({ type });',
      ],
      [
        '  const startGame = () => {',
        `  ${prefix}useEffect(() => {\n    if (!gameState.hasChanged) movePending.current = false;\n  }, [gameState.hasChanged, gameState.moves]);\n  const startGame = () => {`,
      ],
    );
  }
  if (replacements.length === 0) continue;
  for (const [before, after] of replacements) {
    if (source.split(before).length !== 2) {
      throw new Error(`Unexpected react-2048 code in ${filename}; UBAS fixes were not applied.`);
    }
    source = source.replace(before, after);
  }
  updates.push({ file, source });
}
for (const { file, source } of updates) {
  await writeFile(file, source, 'utf8');
  console.log(`Applied UBAS 2048 fixes: ${fileURLToPath(file)}`);
}
