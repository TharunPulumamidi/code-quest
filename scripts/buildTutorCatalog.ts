import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES_DATA } from '../src/data/gamesData';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'server');
const outFile = path.join(outDir, 'tutorCatalog.json');

fs.mkdirSync(outDir, { recursive: true });

const catalog = GAMES_DATA.map((game) => ({
  id: game.id,
  title: game.title,
  subtitle: game.subtitle,
  category: game.category,
  description: game.description,
  howToPlay: game.howToPlay,
  levels: game.levels,
}));

fs.writeFileSync(outFile, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
console.log(
  `Generated ${outFile} (${catalog.length} games, ${catalog.reduce((sum, g) => sum + g.levels.length, 0)} levels)`
);
