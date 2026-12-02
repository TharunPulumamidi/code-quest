import { LevelConfig } from '../../types/game';

export const OUTPUT_MASTER_LEVELS: LevelConfig[] = [
  // BEGINNER (1-5)
  {
    id: 'om-1',
    gameId: 'output-master',
    levelNumber: 1,
    title: 'Operator Precedence',
    topic: 'Arithmetic Evaluation',
    difficulty: 'Beginner',
    xpReward: 100,
    outputMaster: {
      prompt: 'Trace the arithmetic expression and enter the exact integer printed to stdout.',
      code: `#include <stdio.h>

int main(void) {
    int a = 4, b = 3;
    int res = a + b * 2 - 1;
    printf("%d", res);
    return 0;
}`,
      expectedOutput: '9',
      quickChoices: ['9', '13', '10', '7'],
      traceSteps: [
        'Start with a = 4 and b = 3.',
        'Evaluate multiplication (*) before addition (+) and subtraction (-): compute b * 2 first.',
        'Substitute that product back into a + (...) - 1 and evaluate left to right.',
      ],
      explanation:
        'Multiplication (*) has higher precedence than + and -. So b * 2 evaluates to 6 first, then 4 + 6 - 1 equals 9.',
    },
  },
  {
    id: 'om-2',
    gameId: 'output-master',
    levelNumber: 2,
    title: 'Quotient and Remainder',
    topic: 'Division & Modulo',
    difficulty: 'Beginner',
    xpReward: 110,
    outputMaster: {
      prompt: 'Predict the two space-separated integers printed by integer division and modulo.',
      code: `#include <stdio.h>

int main(void) {
    int total = 17;
    printf("%d %d", total / 5, total % 5);
    return 0;
}`,
      expectedOutput: '3 2',
      quickChoices: ['3 2', '3 4', '2 3', '3.4 2'],
      traceSteps: [
        'total is an int, so total / 5 performs truncating integer division (drops the decimal part).',
        'total % 5 returns what is left over after dividing 17 into whole groups of 5.',
      ],
      explanation:
        'Integer division discards the fractional part (17 / 5 = 3), while % returns the remainder (17 % 5 = 2).',
    },
  },
  {
    id: 'om-3',
    gameId: 'output-master',
    levelNumber: 3,
    title: 'Post-Increment Trace',
    topic: 'Unary Operators',
    difficulty: 'Beginner',
    xpReward: 120,
    outputMaster: {
      prompt: 'Enter the exact two integers printed by printf (separated by a space).',
      code: `#include <stdio.h>

int main(void) {
    int x = 5;
    int y = x++;
    printf("%d %d", x, y);
    return 0;
}`,
      expectedOutput: '6 5',
      quickChoices: ['6 5', '5 5', '6 6', '5 6'],
      traceSteps: [
        'x starts at 5 before line 5 executes.',
        'Post-increment (x++) hands the original value of x to y, and increments x immediately afterward.',
        'Pay attention to argument order in printf: x is printed first, then y.',
      ],
      explanation:
        'Post-increment (x++) returns the original value of x for the assignment to y (5), and then increments x to 6.',
    },
  },
  {
    id: 'om-4',
    gameId: 'output-master',
    levelNumber: 4,
    title: 'Counting Loop Format',
    topic: 'Basic for Loops',
    difficulty: 'Beginner',
    xpReward: 125,
    outputMaster: {
      prompt: 'Trace this beginner for-loop carefully—notice there is no space inside "%d".',
      code: `#include <stdio.h>

int main(void) {
    for (int i = 1; i <= 4; i++) {
        printf("%d", i);
    }
    return 0;
}`,
      expectedOutput: '1234',
      quickChoices: ['1234', '123', '0123', '1 2 3 4'],
      traceSteps: [
        'i starts at 1 and stops after i <= 4 fails (so i visits 1, 2, 3, and 4).',
        'printf("%d", i) prints only the digits with no spaces or newlines between iterations.',
      ],
      explanation:
        'The loop runs for i = 1, 2, 3, 4. Since "%d" contains no whitespace, consecutive printf calls join into "1234".',
    },
  },
  {
    id: 'om-5',
    gameId: 'output-master',
    levelNumber: 5,
    title: 'Grade Ladder',
    topic: 'If-Else Chains',
    difficulty: 'Beginner',
    xpReward: 130,
    outputMaster: {
      prompt: 'Determine which single character grade is printed for score = 74.',
      code: `#include <stdio.h>

int main(void) {
    int score = 74;
    if (score >= 85) printf("A");
    else if (score >= 70) printf("B");
    else if (score >= 55) printf("C");
    else printf("D");
    return 0;
}`,
      expectedOutput: 'B',
      quickChoices: ['B', 'BC', 'A', 'C'],
      traceSteps: [
        'Test the top condition first: is score (74) >= 85?',
        'In an if / else-if ladder, once one branch is true, all later else-if branches are skipped.',
      ],
      explanation:
        'In an else-if chain, only the first matching branch (score >= 70 -> "B") executes and all remaining branches are skipped.',
    },
  },

  // EASY (6-10)
  {
    id: 'om-6',
    gameId: 'output-master',
    levelNumber: 6,
    title: 'Switch Fallthrough Trace',
    topic: 'Switch Control Flow',
    difficulty: 'Easy',
    xpReward: 140,
    outputMaster: {
      prompt: 'Trace the switch statement carefully—notice which cases include break.',
      code: `#include <stdio.h>

int main(void) {
    int k = 2;
    switch (k) {
        case 1: printf("A"); break;
        case 2: printf("B");
        case 3: printf("C"); break;
        default: printf("D");
    }
    return 0;
}`,
      expectedOutput: 'BC',
      quickChoices: ['BC', 'B', 'BCD', 'C'],
      traceSteps: [
        'k = 2 enters directly at case 2.',
        'Check whether case 2 ends with a break statement before case 3.',
        'Execution stops only once it reaches break after case 3.',
      ],
      explanation:
        'Because case 2 lacks a break statement, control falls straight into case 3, printing "BC" before breaking.',
    },
  },
  {
    id: 'om-7',
    gameId: 'output-master',
    levelNumber: 7,
    title: 'Filtered Accumulator',
    topic: 'Loops & Modulo',
    difficulty: 'Easy',
    xpReward: 150,
    outputMaster: {
      prompt: 'Trace the for-loop and conditional accumulator to find the final printed sum.',
      code: `#include <stdio.h>

int main(void) {
    int sum = 0;
    for (int i = 1; i <= 6; i++) {
        if (i % 2 == 0) {
            sum += i;
        }
    }
    printf("%d", sum);
    return 0;
}`,
      expectedOutput: '12',
      quickChoices: ['12', '21', '9', '6'],
      traceSteps: [
        'i iterates through integers 1, 2, 3, 4, 5, 6.',
        'Only values satisfying i % 2 == 0 (even numbers) are added into sum.',
        'Add those matching even values together starting from 0.',
      ],
      explanation:
        'The condition i % 2 == 0 selects only even integers from 1 to 6 (2, 4, 6), whose sum is 12.',
    },
  },
  {
    id: 'om-8',
    gameId: 'output-master',
    levelNumber: 8,
    title: 'Halving Loop Counter',
    topic: 'While Iteration',
    difficulty: 'Easy',
    xpReward: 155,
    outputMaster: {
      prompt: 'How many times does the while-loop halve n before stopping?',
      code: `#include <stdio.h>

int main(void) {
    int n = 10, count = 0;
    while (n > 1) {
        n /= 2;
        count++;
    }
    printf("%d", count);
    return 0;
}`,
      expectedOutput: '3',
      quickChoices: ['3', '4', '2', '5'],
      traceSteps: [
        'Start: n = 10, count = 0. Condition n > 1 is true.',
        'After iteration 1: integer division 10 / 2 updates n to 5, count to 1.',
        'Keep halving with integer division until n <= 1 and track how many times count increments.',
      ],
      explanation:
        'Integer division halves 10 -> 5 -> 2 -> 1 across 3 iterations before n > 1 becomes false.',
    },
  },
  {
    id: 'om-9',
    gameId: 'output-master',
    levelNumber: 9,
    title: 'Ternary Evaluation',
    topic: 'Conditional Operator',
    difficulty: 'Easy',
    xpReward: 160,
    outputMaster: {
      prompt: 'Evaluate the ternary expression ?: and enter the printed integer.',
      code: `#include <stdio.h>

int main(void) {
    int a = 8, b = 12;
    int m = (a > b) ? a * 2 : b + 3;
    printf("%d", m);
    return 0;
}`,
      expectedOutput: '15',
      quickChoices: ['15', '16', '12', '20'],
      traceSteps: [
        'Evaluate the condition (a > b) using a = 8 and b = 12.',
        'When false, the ternary expression evaluates only the expression after the colon (:).',
      ],
      explanation:
        'Since 8 > 12 is false, the ternary operator selects the third operand (b + 3), yielding 15.',
    },
  },
  {
    id: 'om-10',
    gameId: 'output-master',
    levelNumber: 10,
    title: 'ASCII Character Math',
    topic: 'Character Arithmetic',
    difficulty: 'Easy',
    xpReward: 165,
    outputMaster: {
      prompt: 'Characters are stored as ASCII integers in C. Predict the printed character and integer.',
      code: `#include <stdio.h>

int main(void) {
    char c = 'A';
    printf("%c %d", c + 2, c - 'A');
    return 0;
}`,
      expectedOutput: 'C 0',
      quickChoices: ['C 0', 'B 1', 'C 2', 'A 2'],
      traceSteps: [
        'Uppercase ASCII letters are consecutive: adding 2 to \'A\' shifts two letters forward in the alphabet.',
        'Subtracting \'A\' from c measures the offset of c relative to \'A\'.',
      ],
      explanation:
        "Uppercase letters are contiguous in ASCII: 'A' + 2 equals 'C', and subtracting 'A' from itself produces 0.",
    },
  },

  // INTERMEDIATE (11-15)
  {
    id: 'om-11',
    gameId: 'output-master',
    levelNumber: 11,
    title: 'Skip with Continue',
    topic: 'Loop Flow Control',
    difficulty: 'Intermediate',
    xpReward: 180,
    outputMaster: {
      prompt: 'Trace the sum when continue skips multiples of 3 between 1 and 7.',
      code: `#include <stdio.h>

int main(void) {
    int sum = 0;
    for (int i = 1; i <= 7; i++) {
        if (i % 3 == 0) continue;
        sum += i;
    }
    printf("%d", sum);
    return 0;
}`,
      expectedOutput: '19',
      quickChoices: ['19', '28', '9', '12'],
      traceSteps: [
        'Whenever i is divisible by 3 (such as 3 or 6), continue jumps straight to i++ and skips sum += i.',
        'Sum all integers from 1 to 7 except multiples of 3.',
      ],
      explanation:
        'continue skips multiples of 3 (3 and 6) out of 1..7, leaving 1 + 2 + 4 + 5 + 7 = 19.',
    },
  },
  {
    id: 'om-12',
    gameId: 'output-master',
    levelNumber: 12,
    title: '2D Matrix Lookup',
    topic: 'Multidimensional Arrays',
    difficulty: 'Intermediate',
    xpReward: 190,
    outputMaster: {
      prompt: 'Index into the 2x3 matrix carefully and sum the two selected elements.',
      code: `#include <stdio.h>

int main(void) {
    int m[2][3] = {
        {1, 2, 3},
        {4, 5, 6}
    };
    printf("%d", m[1][0] + m[0][2]);
    return 0;
}`,
      expectedOutput: '7',
      quickChoices: ['7', '5', '8', '6'],
      traceSteps: [
        'C arrays are 0-indexed: row 0 is {1, 2, 3} and row 1 is {4, 5, 6}.',
        'Locate m[1][0] (row 1, col 0) and m[0][2] (row 0, col 2), then add them.',
      ],
      explanation:
        'Rows and columns are 0-indexed: m[1][0] is 4 and m[0][2] is 3, giving 4 + 3 = 7.',
    },
  },
  {
    id: 'om-13',
    gameId: 'output-master',
    levelNumber: 13,
    title: 'Pointer Aliasing',
    topic: 'Pointers & Memory',
    difficulty: 'Intermediate',
    xpReward: 200,
    outputMaster: {
      prompt: 'Both p and q point to val. Predict the final value printed for val.',
      code: `#include <stdio.h>

int main(void) {
    int val = 10;
    int *p = &val;
    int *q = p;
    *p += 5;
    *q *= 2;
    printf("%d", val);
    return 0;
}`,
      expectedOutput: '30',
      quickChoices: ['30', '25', '15', '20'],
      traceSteps: [
        'p holds &val, and q copies that exact same address from p.',
        '*p += 5 updates val first, and *q *= 2 then doubles the updated value at that shared address.',
      ],
      explanation:
        'Both pointers alias the same variable val in memory. Adding 5 makes it 15, then multiplying by 2 produces 30.',
    },
  },
  {
    id: 'om-14',
    gameId: 'output-master',
    levelNumber: 14,
    title: 'Static Variable Persistence',
    topic: 'Storage Classes',
    difficulty: 'Intermediate',
    xpReward: 210,
    outputMaster: {
      prompt: 'Predict the three space-separated values returned by consecutive calls to tick().',
      code: `#include <stdio.h>

int tick(void) {
    static int c = 0;
    c += 2;
    return c;
}

int main(void) {
    int a = tick();
    int b = tick();
    int c = tick();
    printf("%d %d %d", a, b, c);
    return 0;
}`,
      expectedOutput: '2 4 6',
      quickChoices: ['2 4 6', '2 2 2', '0 2 4', '6 4 2'],
      traceSteps: [
        'static int c = 0 runs only once when the program starts, NOT every time tick() is called.',
        'Each call adds 2 to the preserved value of c and returns the new value in sequence.',
      ],
      explanation:
        'A static local variable preserves its state between function calls instead of resetting on each invocation.',
    },
  },
  {
    id: 'om-15',
    gameId: 'output-master',
    levelNumber: 15,
    title: 'String Pointer Offset',
    topic: 'Pointer Arithmetic & Strings',
    difficulty: 'Intermediate',
    xpReward: 220,
    outputMaster: {
      prompt: 'Adding 4 to a char array pointer shifts the starting character printed by %s.',
      code: `#include <stdio.h>

int main(void) {
    char s[] = "CODEQUEST";
    printf("%s", s + 4);
    return 0;
}`,
      expectedOutput: 'QUEST',
      quickChoices: ['QUEST', 'CODE', 'EQUEST', 'T'],
      traceSteps: [
        'Count 0-based indices of "CODEQUEST": index 0 is \'C\', 1 is \'O\', 2 is \'D\', 3 is \'E\'.',
        's + 4 evaluates to the address of s[4], so %s prints from index 4 to the null terminator.',
      ],
      explanation:
        's + 4 computes the address of s[4], so printf("%s", s + 4) prints from "Q" to the end: "QUEST".',
    },
  },

  // ADVANCED (16-20)
  {
    id: 'om-16',
    gameId: 'output-master',
    levelNumber: 16,
    title: 'Recursive Unwind',
    topic: 'Recursion & Call Stack',
    difficulty: 'Advanced',
    xpReward: 235,
    outputMaster: {
      prompt: 'Unwind the recursive call stack for f(6) and enter the returned result.',
      code: `#include <stdio.h>

int f(int n) {
    if (n <= 1) return 1;
    return n + f(n - 2);
}

int main(void) {
    printf("%d", f(6));
    return 0;
}`,
      expectedOutput: '13',
      quickChoices: ['13', '12', '21', '11'],
      traceSteps: [
        'Expand recursive calls down by steps of 2: f(6) -> f(4) -> f(2) -> f(0).',
        'Check the base case carefully: when n = 0, does n <= 1 return 0 or 1?',
        'Add the unwinding terms back up from f(0) to f(6).',
      ],
      explanation:
        'Because f(0) satisfies n <= 1 and returns 1, f(6) evaluates to 6 + 4 + 2 + 1 = 13.',
    },
  },
  {
    id: 'om-17',
    gameId: 'output-master',
    levelNumber: 17,
    title: 'Bitwise Masking',
    topic: 'Bitwise Operators',
    difficulty: 'Advanced',
    xpReward: 245,
    outputMaster: {
      prompt: 'Evaluate the left shift and bitwise OR operations to predict the unsigned output.',
      code: `#include <stdio.h>

int main(void) {
    unsigned int m = 5;
    m = (m << 2) | 3;
    printf("%u", m);
    return 0;
}`,
      expectedOutput: '23',
      quickChoices: ['23', '20', '19', '13'],
      traceSteps: [
        'Convert m = 5 into binary (0101).',
        'Left-shifting by 2 bits (m << 2) multiplies by 2^2 (adding two 0 bits on the right).',
        'Bitwise OR with 3 (binary 0011) sets the lowest two bits to 1.',
      ],
      explanation:
        'Shifting 5 left by 2 bits multiplies by 4 (5 << 2 = 20). Bitwise OR with 3 (binary 11) sets the lowest two bits: 20 + 3 = 23.',
    },
  },
  {
    id: 'om-18',
    gameId: 'output-master',
    levelNumber: 18,
    title: 'Pointer Stepping Over Array',
    topic: 'Pointer Arithmetic',
    difficulty: 'Advanced',
    xpReward: 255,
    outputMaster: {
      prompt: 'Track where pointer p lands inside the integer array and predict the two printed numbers.',
      code: `#include <stdio.h>

int main(void) {
    int a[] = {10, 20, 30, 40};
    int *p = a + 1;
    printf("%d %d", *p, *(p + 2));
    return 0;
}`,
      expectedOutput: '20 40',
      quickChoices: ['20 40', '10 30', '20 30', '11 13'],
      traceSteps: [
        'a decays to &a[0], so p = a + 1 advances 1 int element to &a[1].',
        'From p (&a[1]), stepping p + 2 moves 2 more int elements forward in array a.',
      ],
      explanation:
        'Pointer arithmetic scales automatically by sizeof(int): p = a + 1 points to index 1 (20), and p + 2 points to index 3 (40).',
    },
  },
  {
    id: 'om-19',
    gameId: 'output-master',
    levelNumber: 19,
    title: 'Bitwise XOR Swap',
    topic: 'Bitwise XOR Identities',
    difficulty: 'Advanced',
    xpReward: 270,
    outputMaster: {
      prompt: 'Trace the three bitwise XOR assignments and predict the final values of x and y.',
      code: `#include <stdio.h>

int main(void) {
    int x = 6, y = 11;
    x ^= y;
    y ^= x;
    x ^= y;
    printf("%d %d", x, y);
    return 0;
}`,
      expectedOutput: '11 6',
      quickChoices: ['11 6', '6 11', '0 11', '13 6'],
      traceSteps: [
        'Recall the XOR self-inverse identity: A ^ B ^ B = A and A ^ A = 0.',
        'Line 1 sets x = 6 ^ 11. Substituting into line 2 gives y = 11 ^ (6 ^ 11).',
        'Evaluate line 3 using the new y to see how the two values end up.',
      ],
      explanation:
        'Because XOR is self-inverse (A ^ B ^ B = A), three sequential XOR steps swap two distinct integers without a temporary variable.',
    },
  },
  {
    id: 'om-20',
    gameId: 'output-master',
    levelNumber: 20,
    title: 'Struct Pointer Mutation',
    topic: 'Structs & Pointers',
    difficulty: 'Advanced',
    xpReward: 290,
    outputMaster: {
      prompt: 'Compute the final total returned after mutating the struct through pointer ptr.',
      code: `#include <stdio.h>

struct Item {
    int qty;
    int price;
};

int main(void) {
    struct Item it = {3, 10};
    struct Item *ptr = &it;
    ptr->price += 5;
    printf("%d", it.qty * it.price);
    return 0;
}`,
      expectedOutput: '45',
      quickChoices: ['45', '30', '35', '18'],
      traceSteps: [
        'it initializes with qty = 3 and price = 10.',
        'ptr holds &it, so mutating ptr->price modifies it.price directly in memory.',
        'Multiply the unchanged it.qty by the updated it.price.',
      ],
      explanation:
        'ptr points to struct it, so ptr->price += 5 updates it.price to 15. Multiplying 3 * 15 outputs 45.',
    },
  },
];
