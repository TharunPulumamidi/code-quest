import {
  DailyChallengeConfig,
  DailyChallengeDifficulty,
  Difficulty,
  LevelConfig,
} from '../types/game';

export const DAILY_CHALLENGE_XP_BY_DIFFICULTY: Record<DailyChallengeDifficulty, number> = {
  Easy: 75,
  Medium: 125,
  Hard: 200,
};

const LEVEL_DIFFICULTY_MAP: Record<DailyChallengeDifficulty, Difficulty> = {
  Easy: 'Easy',
  Medium: 'Intermediate',
  Hard: 'Advanced',
};

export const DAILY_CHALLENGES: DailyChallengeConfig[] = [
  {
    id: 'dc-1',
    challengeNumber: 1,
    title: 'Assignment vs Comparison Guard',
    topic: 'Conditionals & Equality',
    difficulty: 'Easy',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Easy,
    gameId: 'bug-hunter',
    bugHunter: {
      prompt:
        'A status checker should print "Retry" when code is 404 instead of 200, but it always prints "OK". Locate and patch the buggy line.',
      lines: [
        '#include <stdio.h>',
        'int main(void) {',
        '    int code = 404;',
        '    if (code = 200) {',
        '        printf("OK\\n");',
        '    } else {',
        '        printf("Retry\\n");',
        '    }',
        '    return 0;',
        '}',
      ],
      bugLineIndex: 3,
      bugLineHint:
        'Check the operator inside the if condition—single "=" assigns a non-zero value rather than comparing.',
      fixOptions: [
        {
          id: 'dc-1-a',
          code: '    if (code == 200) {',
          isCorrect: true,
          feedback: 'Using == compares code against 200 without overwriting code.',
        },
        {
          id: 'dc-1-b',
          code: '    if (code = 200) {',
          isCorrect: false,
          feedback: 'This still assigns 200 to code, which evaluates as true and prints OK.',
        },
        {
          id: 'dc-1-c',
          code: '    if (code > 200) {',
          isCorrect: false,
          feedback: '404 > 200 is true, so this prints OK instead of Retry.',
        },
      ],
      brokenOutput: 'OK',
      expectedOutput: 'Retry',
      explanation:
        'In C, "=" is assignment and evaluates to the assigned value (200, truthy). Using "==" compares code to 200, which is false for 404 and takes the else branch.',
    },
  },
  {
    id: 'dc-2',
    challengeNumber: 2,
    title: 'Pointer Offset Difference',
    topic: 'Pointers & Arrays',
    difficulty: 'Medium',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Medium,
    gameId: 'output-master',
    outputMaster: {
      prompt: 'Trace the pointer offset arithmetic and predict the exact stdout integer.',
      code: `#include <stdio.h>
int main(void) {
    int arr[] = {4, 8, 15, 16};
    int *p = arr + 1;
    printf("%d", *(p + 2) - *p);
    return 0;
}`,
      expectedOutput: '8',
      quickChoices: ['8', '12', '7', '11'],
      traceSteps: [
        'arr decays to &arr[0], so arr + 1 points to arr[1] (value 8).',
        'p + 2 advances two int elements past arr[1] to arr[3] (value 16).',
        'Compute *(p + 2) - *p = 16 - 8.',
      ],
      explanation:
        'Pointer p points to arr[1] (8), and p + 2 points to arr[3] (16). Subtracting *p from *(p + 2) yields 16 - 8 = 8.',
    },
  },
  {
    id: 'dc-3',
    challengeNumber: 3,
    title: 'In-Place Array Reversal',
    topic: 'Two-Pointer Algorithms',
    difficulty: 'Hard',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Hard,
    gameId: 'missing-code',
    missingCode: {
      prompt: 'Complete the two-pointer loop so the array {1, 2, 3, 4} reverses in place to 4 3 2 1.',
      codeLines: [
        ['int arr[] = {1, 2, 3, 4};'],
        ['int left = 0, right = 3;'],
        ['while (', { blankId: 'b1' }, ') {'],
        ['    int tmp = arr[left];'],
        ['    arr[left] = ', { blankId: 'b2' }, ';'],
        ['    arr[right] = tmp;'],
        ['    left++;'],
        ['    ', { blankId: 'b3' }, ';'],
        ['}'],
      ],
      blanks: [
        { id: 'b1', correctToken: 'left < right', label: 'loop condition' },
        { id: 'b2', correctToken: 'arr[right]', label: 'right element' },
        { id: 'b3', correctToken: 'right--', label: 'decrement right' },
      ],
      tokenBank: [
        'left < right',
        'left <= right',
        'arr[right]',
        'arr[left]',
        'right--',
        'right++',
      ],
      hint: 'Stop swapping once the two indices meet or cross, and move right inward each iteration.',
      testCaseDescription: 'Swaps ends inward until left meets right.',
      expectedOutput: '4 3 2 1',
      explanation:
        'Swapping arr[left] with arr[right] while left < right, then incrementing left and decrementing right, reverses the array in O(n) time and O(1) space.',
    },
  },
  {
    id: 'dc-4',
    challengeNumber: 4,
    title: 'Quotient & Modulo Pair',
    topic: 'Arithmetic Operators',
    difficulty: 'Easy',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Easy,
    gameId: 'output-master',
    outputMaster: {
      prompt: 'Predict the exact integer quotient and remainder printed to stdout.',
      code: `#include <stdio.h>
int main(void) {
    int a = 17, b = 5;
    printf("%d %d", a / b, a % b);
    return 0;
}`,
      expectedOutput: '3 2',
      quickChoices: ['3 2', '3 4', '2 3', '3.4 2'],
      traceSteps: [
        'Integer division 17 / 5 truncates the fractional part to 3.',
        'Modulo 17 % 5 produces the remainder after 5 * 3 = 15, which is 2.',
      ],
      explanation:
        'In C, dividing two ints truncates toward zero (17 / 5 == 3), and % returns the integer remainder (17 % 5 == 2).',
    },
  },
  {
    id: 'dc-5',
    challengeNumber: 5,
    title: 'Zero-Index Array Sum',
    topic: 'Loops & Arrays',
    difficulty: 'Medium',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Medium,
    gameId: 'bug-hunter',
    bugHunter: {
      prompt:
        'This loop should sum all four elements of nums to print 20, but it prints 18. Find and fix the off-by-one bug.',
      lines: [
        '#include <stdio.h>',
        'int main(void) {',
        '    int nums[4] = {2, 4, 6, 8};',
        '    int sum = 0;',
        '    for (int i = 1; i < 4; i++) {',
        '        sum += nums[i];',
        '    }',
        '    printf("%d\\n", sum);',
        '    return 0;',
        '}',
      ],
      bugLineIndex: 4,
      bugLineHint: 'C array indices start at 0, not 1.',
      fixOptions: [
        {
          id: 'dc-5-a',
          code: '    for (int i = 0; i < 4; i++) {',
          isCorrect: true,
          feedback: 'Starting i at 0 includes nums[0] (2), giving 2 + 4 + 6 + 8 = 20.',
        },
        {
          id: 'dc-5-b',
          code: '    for (int i = 1; i < 4; i++) {',
          isCorrect: false,
          feedback: 'Skipping index 0 omits nums[0] and outputs 18.',
        },
        {
          id: 'dc-5-c',
          code: '    for (int i = 2; i < 4; i++) {',
          isCorrect: false,
          feedback: 'Starting at index 2 only sums 6 + 8 = 14.',
        },
      ],
      brokenOutput: '18',
      expectedOutput: '20',
      explanation:
        'C arrays are zero-indexed (valid indices 0..3). Starting the loop at i = 1 skipped nums[0] (2), reducing the sum from 20 to 18.',
    },
  },
  {
    id: 'dc-6',
    challengeNumber: 6,
    title: 'Euclid Recursive GCD',
    topic: 'Recursion',
    difficulty: 'Hard',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Hard,
    gameId: 'code-jumble',
    codeJumble: {
      prompt:
        'Arrange the lines to form a valid recursive greatest common divisor (Euclid) function in C.',
      correctLines: [
        'int gcd(int a, int b) {',
        '    if (b == 0) {',
        '        return a;',
        '    }',
        '    return gcd(b, a % b);',
        '}',
      ],
      hintFirstLine: 'Begin with the function signature int gcd(int a, int b) {.',
      simulatedOutput: 'gcd(48, 18) -> 6',
      explanation:
        'Euclid’s algorithm returns a when b reaches 0; otherwise it recurses with (b, a % b).',
    },
  },
  {
    id: 'dc-7',
    challengeNumber: 7,
    title: 'Iterative Factorial Builder',
    topic: 'Accumulator Loops',
    difficulty: 'Easy',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Easy,
    gameId: 'missing-code',
    missingCode: {
      prompt: 'Fill the blanks to compute 5! (120) with a for loop.',
      codeLines: [
        ['int fact = ', { blankId: 'b1' }, ';'],
        ['for (int i = 1; i <= 5; ', { blankId: 'b2' }, ') {'],
        ['    fact ', { blankId: 'b3' }, ' i;'],
        ['}'],
        ['printf("%d", fact);'],
      ],
      blanks: [
        { id: 'b1', correctToken: '1', label: 'initial accumulator' },
        { id: 'b2', correctToken: 'i++', label: 'loop step' },
        { id: 'b3', correctToken: '*=', label: 'multiply operator' },
      ],
      tokenBank: ['1', '0', 'i++', 'i--', '*=', '+='],
      hint: 'Multiplicative identity is 1, not 0.',
      testCaseDescription: 'Computes 1 * 2 * 3 * 4 * 5 = 120.',
      expectedOutput: '120',
      explanation:
        'Initializing fact to 1 and multiplying by i on each step from 1 to 5 computes 5! = 120.',
    },
  },
  {
    id: 'dc-8',
    challengeNumber: 8,
    title: 'Pointer Swap Routine',
    topic: 'Pass by Reference',
    difficulty: 'Medium',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Medium,
    gameId: 'code-jumble',
    codeJumble: {
      prompt: 'Order these lines so swap() exchanges the two integers pointed to by a and b.',
      correctLines: [
        'void swap(int *a, int *b) {',
        '    int temp = *a;',
        '    *a = *b;',
        '    *b = temp;',
        '}',
      ],
      hintFirstLine: 'Start with void swap(int *a, int *b) { and save *a before overwriting it.',
      simulatedOutput: 'x=3, y=9 -> x=9, y=3',
      explanation:
        'Saving *a in temp prevents overwriting its value before copying it into *b.',
    },
  },
  {
    id: 'dc-9',
    challengeNumber: 9,
    title: 'Shift & Bitmask Extraction',
    topic: 'Bitwise Operations',
    difficulty: 'Hard',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Hard,
    gameId: 'output-master',
    outputMaster: {
      prompt: 'Evaluate the right shift followed by the 3-bit mask and predict stdout.',
      code: `#include <stdio.h>
int main(void) {
    unsigned int x = 0x1A;
    unsigned int res = (x >> 1) & 0x07;
    printf("%u", res);
    return 0;
}`,
      expectedOutput: '5',
      quickChoices: ['5', '13', '2', '7'],
      traceSteps: [
        '0x1A in binary is 0001 1010 (decimal 26).',
        'x >> 1 shifts right by 1 bit -> 0000 1101 (decimal 13).',
        '13 & 0x07 keeps the lowest 3 bits: 1101 & 0111 = 0101 (decimal 5).',
      ],
      explanation:
        '0x1A (26) shifted right by 1 is 13 (binary 1101). Masking with 0x07 (0111) yields binary 0101, which is 5.',
    },
  },
  {
    id: 'dc-10',
    challengeNumber: 10,
    title: 'Even Counter Loop',
    topic: 'Control Flow',
    difficulty: 'Easy',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Easy,
    gameId: 'code-jumble',
    codeJumble: {
      prompt: 'Assemble the lines to accumulate the sum of even numbers from 2 through 6.',
      correctLines: [
        'int sum = 0;',
        'for (int i = 2; i <= 6; i += 2) {',
        '    sum += i;',
        '}',
        'printf("%d", sum);',
      ],
      hintFirstLine: 'Initialize int sum = 0; before starting the for loop.',
      simulatedOutput: '12',
      explanation:
        'Stepping by 2 from i = 2 through i = 6 adds 2 + 4 + 6 = 12.',
    },
  },
  {
    id: 'dc-11',
    challengeNumber: 11,
    title: 'Custom String Length',
    topic: 'C Strings & Null Terminator',
    difficulty: 'Medium',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Medium,
    gameId: 'missing-code',
    missingCode: {
      prompt: 'Complete strlen_custom so it counts characters up to the null terminator.',
      codeLines: [
        ['int strlen_custom(const char *s) {'],
        ['    int len = ', { blankId: 'b1' }, ';'],
        ['    while (s[len] != ', { blankId: 'b2' }, ') {'],
        ['        len++;'],
        ['    }'],
        ['    return ', { blankId: 'b3' }, ';'],
        ['}'],
      ],
      blanks: [
        { id: 'b1', correctToken: '0', label: 'initial count' },
        { id: 'b2', correctToken: "'\\0'", label: 'null terminator' },
        { id: 'b3', correctToken: 'len', label: 'return value' },
      ],
      tokenBank: ['0', '1', "'\\0'", "' '", 'len', 's'],
      hint: 'C strings end at the character literal \'\\0\'.',
      testCaseDescription: 'strlen_custom("code") returns 4.',
      expectedOutput: '4',
      explanation:
        'Starting len at 0 and advancing until s[len] equals \'\\0\' yields the exact length of a C string.',
    },
  },
  {
    id: 'dc-12',
    challengeNumber: 12,
    title: 'Dereference Precedence Trap',
    topic: 'Operator Precedence & Pointers',
    difficulty: 'Hard',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Hard,
    gameId: 'bug-hunter',
    bugHunter: {
      prompt:
        'The pointer p should increment val from 10 to 11, but it prints 10 because *p++ advances the pointer instead. Fix the buggy line.',
      lines: [
        '#include <stdio.h>',
        'int main(void) {',
        '    int val = 10;',
        '    int *p = &val;',
        '    *p++;',
        '    printf("%d\\n", val);',
        '    return 0;',
        '}',
      ],
      bugLineIndex: 4,
      bugLineHint:
        'Postfix ++ has higher precedence than unary *, so *p++ parses as *(p++). Use parentheses.',
      fixOptions: [
        {
          id: 'dc-12-a',
          code: '    (*p)++;',
          isCorrect: true,
          feedback: 'Parentheses force dereferencing first, incrementing val from 10 to 11.',
        },
        {
          id: 'dc-12-b',
          code: '    *p++;',
          isCorrect: false,
          feedback: 'Postfix ++ binds tighter than *, moving p past val and leaving val at 10.',
        },
        {
          id: 'dc-12-c',
          code: '    p++;',
          isCorrect: false,
          feedback: 'This only advances the pointer address without modifying val (still 10).',
        },
      ],
      brokenOutput: '10',
      expectedOutput: '11',
      explanation:
        'In C, postfix ++ has higher precedence than *. Writing *p++ increments p, whereas (*p)++ increments the integer pointed to by p.',
    },
  },
  {
    id: 'dc-13',
    challengeNumber: 13,
    title: 'Stray Loop Semicolon',
    topic: 'Loop Syntax',
    difficulty: 'Easy',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Easy,
    gameId: 'bug-hunter',
    bugHunter: {
      prompt:
        'This loop should print "0 1 2 ", but it only prints "3 " once because of an empty loop body. Fix the defective line.',
      lines: [
        '#include <stdio.h>',
        'int main(void) {',
        '    int i;',
        '    for (i = 0; i < 3; i++);',
        '    {',
        '        printf("%d ", i);',
        '    }',
        '    return 0;',
        '}',
      ],
      bugLineIndex: 3,
      bugLineHint: 'Look closely at the end of the for(...) header.',
      fixOptions: [
        {
          id: 'dc-13-a',
          code: '    for (i = 0; i < 3; i++)',
          isCorrect: true,
          feedback: 'Removing the trailing semicolon attaches the block to the loop and prints 0 1 2.',
        },
        {
          id: 'dc-13-b',
          code: '    for (i = 0; i < 3; i++);',
          isCorrect: false,
          feedback: 'The trailing semicolon terminates the loop early and prints 3 once.',
        },
        {
          id: 'dc-13-c',
          code: '    for (i = 3; i < 3; i++)',
          isCorrect: false,
          feedback: 'Starting at i = 3 means the loop never executes (no output).',
        },
      ],
      brokenOutput: '3 ',
      expectedOutput: '0 1 2 ',
      explanation:
        'A semicolon right after for(...) creates an empty loop body, so i reaches 3 before the printf block runs once.',
    },
  },
  {
    id: 'dc-14',
    challengeNumber: 14,
    title: 'Static Counter Retention',
    topic: 'Storage Classes',
    difficulty: 'Medium',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Medium,
    gameId: 'output-master',
    outputMaster: {
      prompt: 'Trace the three calls to tick() with a static local variable and predict stdout.',
      code: `#include <stdio.h>
int tick(void) {
    static int count = 0;
    count++;
    return count;
}
int main(void) {
    printf("%d %d %d", tick(), tick(), tick());
    return 0;
}`,
      expectedOutput: '1 2 3',
      quickChoices: ['1 2 3', '1 1 1', '0 1 2', '3 2 1'],
      traceSteps: [
        'count is static, so it is initialized to 0 once and persists across calls.',
        'Each call increments count and returns the updated value: 1, then 2, then 3.',
      ],
      explanation:
        'A static local variable retains its value across function invocations. Calling tick() three times returns 1, 2, and 3.',
    },
  },
  {
    id: 'dc-15',
    challengeNumber: 15,
    title: 'Binary Search Bounds',
    topic: 'Divide & Conquer',
    difficulty: 'Hard',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Hard,
    gameId: 'missing-code',
    missingCode: {
      prompt: 'Fill the missing pieces of binary_search on a sorted ascending array.',
      codeLines: [
        ['int binary_search(const int a[], int n, int target) {'],
        ['    int low = 0, high = n - 1;'],
        ['    while (', { blankId: 'b1' }, ') {'],
        ['        int mid = low + (high - low) / 2;'],
        ['        if (a[mid] == target) return mid;'],
        ['        if (a[mid] < target) low = ', { blankId: 'b2' }, ';'],
        ['        else high = ', { blankId: 'b3' }, ';'],
        ['    }'],
        ['    return -1;'],
        ['}'],
      ],
      blanks: [
        { id: 'b1', correctToken: 'low <= high', label: 'loop condition' },
        { id: 'b2', correctToken: 'mid + 1', label: 'new lower bound' },
        { id: 'b3', correctToken: 'mid - 1', label: 'new upper bound' },
      ],
      tokenBank: ['low <= high', 'low < high', 'mid + 1', 'mid - 1', 'mid'],
      hint: 'Include low == high so a single remaining element is still checked, and exclude mid when narrowing.',
      testCaseDescription: 'Finds target index in O(log n) steps or returns -1.',
      expectedOutput: 'index or -1',
      explanation:
        'Checking low <= high ensures single-element ranges are tested, while mid + 1 and mid - 1 prevent infinite loops.',
    },
  },
  {
    id: 'dc-16',
    challengeNumber: 16,
    title: 'Ternary Maximum Selector',
    topic: 'Conditional Expressions',
    difficulty: 'Easy',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Easy,
    gameId: 'missing-code',
    missingCode: {
      prompt: 'Complete the ternary expression to pick the larger of x and y.',
      codeLines: [
        ['int x = 14, y = 27;'],
        ['int maxVal = (x > y) ', { blankId: 'b1' }, ' x ', { blankId: 'b2' }, ' y;'],
        ['printf("%d", maxVal);'],
      ],
      blanks: [
        { id: 'b1', correctToken: '?', label: 'ternary true branch' },
        { id: 'b2', correctToken: ':', label: 'ternary else separator' },
      ],
      tokenBank: ['?', ':', '&&', '||'],
      hint: 'The C conditional operator syntax is (condition) ? trueExpr : falseExpr.',
      testCaseDescription: 'maxVal evaluates to 27.',
      expectedOutput: '27',
      explanation:
        'The ternary operator condition ? expr1 : expr2 evaluates expr1 when condition is true and expr2 otherwise.',
    },
  },
  {
    id: 'dc-17',
    challengeNumber: 17,
    title: 'Switch Fallthrough Guard',
    topic: 'Switch Statements',
    difficulty: 'Medium',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Medium,
    gameId: 'bug-hunter',
    bugHunter: {
      prompt:
        'Case 1 should print "Start" only, but it falls through and prints "StartStop". Locate and patch the defective line.',
      lines: [
        '#include <stdio.h>',
        'int main(void) {',
        '    int cmd = 1;',
        '    switch (cmd) {',
        '        case 1:',
        '            printf("Start");',
        '            cmd = 1;',
        '        case 2:',
        '            printf("Stop");',
        '            break;',
        '    }',
        '    return 0;',
        '}',
      ],
      bugLineIndex: 6,
      bugLineHint: 'Without an exit statement at the end of case 1, execution falls straight through into case 2.',
      fixOptions: [
        {
          id: 'dc-17-a',
          code: '            break;',
          isCorrect: true,
          feedback: 'break exits the switch block immediately after printing "Start".',
        },
        {
          id: 'dc-17-b',
          code: '            /* fallthrough */',
          isCorrect: false,
          feedback: 'Without break, execution still falls through to case 2 and prints "StartStop".',
        },
        {
          id: 'dc-17-c',
          code: '            printf("Idle");',
          isCorrect: false,
          feedback: 'This prints "StartIdleStop" instead of stopping after "Start".',
        },
      ],
      brokenOutput: 'StartStop',
      expectedOutput: 'Start',
      explanation:
        'A switch case requires break (or return) to prevent execution from falling through into subsequent cases.',
    },
  },
  {
    id: 'dc-18',
    challengeNumber: 18,
    title: 'Double-Pointer Redirection',
    topic: 'Multi-Level Pointers',
    difficulty: 'Hard',
    xpReward: DAILY_CHALLENGE_XP_BY_DIFFICULTY.Hard,
    gameId: 'output-master',
    outputMaster: {
      prompt: 'Trace how pp redirects p before mutating **pp, then predict stdout.',
      code: `#include <stdio.h>
int main(void) {
    int x = 5, y = 12;
    int *p = &x;
    int **pp = &p;
    *pp = &y;
    **pp += 3;
    printf("%d %d", x, y);
    return 0;
}`,
      expectedOutput: '5 15',
      quickChoices: ['5 15', '8 12', '8 15', '5 12'],
      traceSteps: [
        'Initially p points to x (5) and pp points to p.',
        '*pp = &y changes p itself so p now points to y (12); x stays 5.',
        '**pp += 3 modifies *p (which is y), updating y from 12 to 15.',
      ],
      explanation:
        'Assigning *pp = &y retargets pointer p to y. Then **pp += 3 adds 3 to y (15), leaving x untouched at 5.',
    },
  },
];

export function getUtcDayIndex(dateKey: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return 0;
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcMidnightMs = Date.UTC(y, m - 1, d);
  return Math.max(0, Math.floor(utcMidnightMs / 86_400_000));
}

export function getDailyChallengeForDate(dateKey: string): DailyChallengeConfig {
  const dayIndex = getUtcDayIndex(dateKey);
  return DAILY_CHALLENGES[dayIndex % DAILY_CHALLENGES.length];
}

export function getDailyChallengeById(id: string): DailyChallengeConfig | undefined {
  return DAILY_CHALLENGES.find((c) => c.id === id);
}

export function toPlayableLevelConfig(challenge: DailyChallengeConfig): LevelConfig {
  return {
    id: challenge.id,
    gameId: challenge.gameId,
    levelNumber: challenge.challengeNumber,
    title: challenge.title,
    topic: challenge.topic,
    difficulty: LEVEL_DIFFICULTY_MAP[challenge.difficulty],
    xpReward: challenge.xpReward,
    bugHunter: challenge.bugHunter,
    outputMaster: challenge.outputMaster,
    codeJumble: challenge.codeJumble,
    missingCode: challenge.missingCode,
  };
}
