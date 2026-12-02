import { GameMeta } from '../types/game';
import { BUG_HUNTER_LEVELS } from './levels/bugHunterLevels';
import { OUTPUT_MASTER_LEVELS } from './levels/outputMasterLevels';
import { CODE_JUMBLE_LEVELS } from './levels/codeJumbleLevels';
import { MISSING_CODE_LEVELS } from './levels/missingCodeLevels';
import { ALGORITHM_ESCAPE_LEVELS } from './levels/algorithmEscapeLevels';

export const GAMES_DATA: GameMeta[] = [
  {
    id: 'bug-hunter',
    title: 'Bug Hunter',
    subtitle: 'Isolate & Patch Broken C Programs',
    category: 'Debugging',
    description:
      'Inspect failing C source files line by line, pinpoint the exact defect causing wrong output or undefined memory access, and deploy the clean patch.',
    howToPlay:
      'Click the faulty line in the code editor, then select the patch that fixes the program without breaking other lines.',
    imagePath: '/src/assets/images/game_bug_hunter_1795157761361.jpg',
    accentGradient: 'from-blue-500 to-indigo-600',
    levels: BUG_HUNTER_LEVELS,
  },
  {
    id: 'output-master',
    title: 'Output Master',
    subtitle: 'Predict Exact C Stdout Execution',
    category: 'Tracing',
    description:
      'Trace variables, pointer aliases, recursion frames, and bitwise shifts mentally—then predict the exact terminal output before compiling.',
    howToPlay:
      'Read the C program carefully, type the exact stdout output (or select a candidate), and use step-by-step traces if you get stuck.',
    imagePath: '/src/assets/images/game_output_master_1795157761683.jpg',
    accentGradient: 'from-indigo-500 to-purple-600',
    levels: OUTPUT_MASTER_LEVELS,
  },
  {
    id: 'code-jumble',
    title: 'Code Jumble',
    subtitle: 'Reconstruct Scrambled C Functions',
    category: 'Syntax & Logic',
    description:
      'Every statement of a working C algorithm has been shuffled out of order. Reassemble the execution sequence so variables initialize and compute properly.',
    howToPlay:
      'Add scrambled lines into the program editor in exact execution order, or reorder them with the Up/Down controls, then Verify Order.',
    imagePath: '/src/assets/images/game_code_jumble_1795157763005.jpg',
    accentGradient: 'from-violet-500 to-blue-500',
    levels: CODE_JUMBLE_LEVELS,
  },
  {
    id: 'missing-code',
    title: 'Missing Code',
    subtitle: 'Complete Crucial C Syntax Keystones',
    category: 'Syntax & Logic',
    description:
      'Fill in missing operators, format specifiers, pointer tokens, and memory keywords inside partial C implementations to pass unit assertions.',
    howToPlay:
      'Select an empty slot in the code block and click the matching token from the bank (or click filled slots to clear them), then Compile & Run.',
    imagePath: '/src/assets/images/game_missing_code_1795157761888.jpg',
    accentGradient: 'from-sky-500 to-indigo-600',
    levels: MISSING_CODE_LEVELS,
  },
  {
    id: 'algorithm-escape',
    title: 'Algorithm Escape',
    subtitle: 'Program the Beacon Out of the Grid',
    category: 'Algorithms',
    description:
      'Write compact C-style control programs using loops, turns, and wall sensors to guide your autonomous beacon across data keys and into the exit portal.',
    howToPlay:
      'Add instructions to your program queue. Click a Repeat block to append inner steps inside it, then press Run Program to watch step-by-step execution.',
    imagePath: '/src/assets/images/game_algorithm_escape_1795157762316.jpg',
    accentGradient: 'from-purple-500 to-blue-600',
    levels: ALGORITHM_ESCAPE_LEVELS,
  },
];

export function getAllLevelsCount(): number {
  return GAMES_DATA.reduce((sum, g) => sum + g.levels.length, 0);
}
