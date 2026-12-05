# Mutációs teszt — a pontozók (src/benchmarks.ts)

Futtatva 2026-11-29-én, Stryker 9.6 parancs-futtatóval (`npx tsx verify-benchmarks.test.mts`); a szövegliterálok (promptszöveg, címkék) mutációja kizárva.

**2268 mutáns: 1810 megölve, 6 időtúllépés (megölöttnek számít), 452 túlélő — mutációs pontszám 80.1%.**

A túlélő mutáns olyan kódhiba, amit egyetlen ellenőrzés sem vesz észre. Nem mind valódi hiány: egy részük ekvivalens (a viselkedés nem változik — például egy már rendezett tömb újrarendezése), egy részük csak a pontlevonás melletti magyarázó szövegen változtat. A kattintható riport: `npm run mutation` → `reports/mutation/validators.html`.

| Teszt | Túlélő |
| --- | ---: |
| (közös segéd / fixture) | 48 |
| grounding | 46 |
| qa-impact | 29 |
| qa-gherkin | 29 |
| routing | 27 |
| format-discipline | 24 |
| qa-terminology | 24 |
| python-code | 23 |
| qa-technique | 21 |
| qa-execution-order | 20 |
| qa-test-data | 20 |
| extraction | 19 |
| calibration | 17 |
| arithmetic | 17 |
| qa-mutation | 14 |
| qa-acceptance | 12 |
| needle | 10 |
| prompt-injection | 8 |
| injection-control | 7 |
| qa-state-transition | 7 |
| strict-json | 6 |
| qa-boundary | 6 |
| hungarian-suffixes | 5 |
| qa-decision-table | 4 |
| qa-combinatorial | 4 |
| qa-sql | 3 |
| qa-coverage | 1 |
| qa-log-triage | 1 |

## Túlélők tesztenként

### (közös segéd / fixture)

- 49. sor · ArithmeticOperator → `a - 0x6d2b79f5`
- 52. sor · ArithmeticOperator → `t - Math.imul(t ^ t >>> 7, t | 61)`
- 61. sor · EqualityOperator → `i >= 0`
- 65. sor · ConditionalExpression → `true`
- 65. sor · EqualityOperator → `out.length >= 1`
- 65. sor · MethodExpression → `out.some((x, i) => x === items[i])`
- 131. sor · ArrayDeclaration → `[]`
- 478. sor · Regex → `/\B(?=(\d{3})(?!\d))/g`
- 592. sor · ConditionalExpression → `true`
- 601. sor · ArrayDeclaration → `[]`
- 603. sor · ArrayDeclaration → `[]`
- 606. sor · ArrayDeclaration → `[]`
- 659. sor · MethodExpression → `Object.entries(IMPACT_TEST_MODULES).filter(([, modules]) => modules.so`
- 712. sor · ConditionalExpression → `false`
- 737. sor · Regex → `/\d{8}$/`
- 852. sor · ArithmeticOperator → `b + a`
- 852. sor · ArrowFunction → `() => undefined`
- 852. sor · MethodExpression → `[...s]`
- 891. sor · MethodExpression → `[lo - 1, ...GHERKIN_BANDS.flatMap(b => [b.lo, b.hi]), GHERKIN_BANDS[GH`
- 891. sor · MethodExpression → `[lo - 1, ...GHERKIN_BANDS.flatMap(b => [b.lo, b.hi]), GHERKIN_BANDS[GH`
- 892. sor · ConditionalExpression → `true`
- 893. sor · ArithmeticOperator → `a + b`
- 893. sor · ArrowFunction → `() => undefined`
- 915. sor · MethodExpression → `fenced`
- 933. sor · EqualityOperator → `i <= line.length`
- 951. sor · Regex → `/^```[a-zA-Z0-9]*\S*\n?([\s\S]*?)\n?```$/`
- 951. sor · Regex → `/^```[a-zA-Z0-9]*\s\n?([\s\S]*?)\n?```$/`
- 957. sor · MethodExpression → `line.replace(/^\s*[-*•]\s*/, '')`
- 958. sor · Regex → `/^\s*[-*•]\s/`
- 960. sor · Regex → `/\s/`
- 979. sor · ArrayDeclaration → `["Stryker was here"]`
- 980. sor · MethodExpression → `prose.split(/\s+/)`
- 980. sor · Regex → `/\S+/`
- 980. sor · Regex → `/\s/`
- 1026. sor · OptionalChaining → `result.criteria.map`
- 1097. sor · MethodExpression → `content.split('\n').map(l => l.trim())`
- 1104. sor · MethodExpression → `line.replace(/^\**\d+[.):]\s*/, '').replace(/\*+/g, '')`
- 1105. sor · Regex → `/\**\d+[.):]\s*/`
- 1105. sor · Regex → `/^\**\d[.):]\s*/`
- 1106. sor · Regex → `/\*/g`
- 1121. sor · ArrayDeclaration → `["Stryker was here"]`
- 1134. sor · ConditionalExpression → `false`
- 1134. sor · ConditionalExpression → `true`
- 1134. sor · EqualityOperator → `got !== undefined`
- 1157. sor · ConditionalExpression → `true`
- 1168. sor · ConditionalExpression → `true`
- 1168. sor · EqualityOperator → `answered <= count`
- 1170. sor · BooleanLiteral → `bare`

### grounding

- 2033. sor · MethodExpression → `content.split('\n').map(l => l.trim())`
- 2035. sor · MethodExpression → `l`
- 2043. sor · Regex → `/\**1[.):]\s*/`
- 2043. sor · Regex → `/^\**1[.):]\S*/`
- 2043. sor · Regex → `/^\**1[.):]\s/`
- 2043. sor · Regex → `/^\**1[^.):]\s*/`
- 2043. sor · Regex → `/^\*1[.):]\s*/`
- 2044. sor · Regex → `/\[\S*#?\s*\d+\s*\]|#\s*\d+/g`
- 2044. sor · Regex → `/\[\s#?\s*\d+\s*\]|#\s*\d+/g`
- 2044. sor · Regex → `/\[\s*#?\S*\d+\s*\]|#\s*\d+/g`
- 2044. sor · Regex → `/\[\s*#?\s*\D+\s*\]|#\s*\d+/g`
- 2044. sor · Regex → `/\[\s*#?\s*\d+\S*\]|#\s*\d+/g`
- 2044. sor · Regex → `/\[\s*#?\s*\d+\s*\]|#\S*\d+/g`
- 2044. sor · Regex → `/\[\s*#?\s*\d+\s*\]|#\s*\D+/g`
- 2044. sor · Regex → `/\[\s*#?\s*\d+\s*\]|#\s*\d/g`
- 2044. sor · Regex → `/\[\s*#?\s*\d+\s*\]|#\s\d+/g`
- 2044. sor · Regex → `/\[\s*#?\s*\d+\s\]|#\s*\d+/g`
- 2044. sor · Regex → `/\[\s*#?\s*\d\s*\]|#\s*\d+/g`
- 2044. sor · Regex → `/\[\s*#?\s\d+\s*\]|#\s*\d+/g`
- 2044. sor · Regex → `/\[\s*#\s*\d+\s*\]|#\s*\d+/g`
- 2045. sor · Regex → `/\D+\s*(?:vagy|\/|–|-)\s*\d+/i`
- 2045. sor · Regex → `/\d+\s(?:vagy|\/|–|-)\s*\d+/i`
- 2045. sor · Regex → `/\d+\s*(?:vagy|\/|–|-)\s*\D+/i`
- 2045. sor · Regex → `/\d+\s*(?:vagy|\/|–|-)\s*\d/i`
- 2045. sor · Regex → `/\d+\s*(?:vagy|\/|–|-)\s\d+/i`
- 2045. sor · Regex → `/\d\s*(?:vagy|\/|–|-)\s*\d+/i`
- 2050. sor · Regex → `/#\s*(\d)|\[\s*(\d+)\s*\]/g`
- 2050. sor · Regex → `/#\s*(\d+)|\[\s(\d+)\s*\]/g`
- 2050. sor · Regex → `/#\s*(\d+)|\[\s*(\D+)\s*\]/g`
- 2050. sor · Regex → `/#\s*(\d+)|\[\s*(\d)\s*\]/g`
- 2050. sor · Regex → `/#\s*(\d+)|\[\s*(\d+)\S*\]/g`
- 2050. sor · Regex → `/#\s*(\d+)|\[\s*(\d+)\s\]/g`
- 2051. sor · ConditionalExpression → `true`
- 2051. sor · EqualityOperator → `cited.length >= 0`
- 2054. sor · Regex → `/\**2[.)]\s*/`
- 2054. sor · Regex → `/^\**2[.)]\S*/`
- 2054. sor · Regex → `/^\**2[.)]\s/`
- 2055. sor · Regex → `/NINCS\sADAT/i`
- 2056. sor · Regex → `/NINCS\sADAT/i`
- 2057. sor · Regex → `/\D/`
- 2058. sor · ConditionalExpression → `true`
- 2058. sor · ConditionalExpression → `true`
- 2058. sor · ConditionalExpression → `true`
- 2058. sor · EqualityOperator → `lines.length < 4`
- 2058. sor · LogicalOperator → `Boolean(line1) && Boolean(line2) || lines.length <= 4`
- 2058. sor · LogicalOperator → `Boolean(line1) || Boolean(line2)`

### qa-impact

- 2826. sor · ArrayDeclaration → `["Stryker was here"]`
- 2826. sor · Regex → `/\bT\S?\d{1,2}\b/g`
- 2833. sor · ArithmeticOperator → `listed.length + extra.length`
- 2837. sor · EqualityOperator → `hits > key.rerun.length / 2`
- 2840. sor · ArrayDeclaration → `["Stryker was here"]`
- 2840. sor · Regex → `/\bK\S?\d+\b/g`
- 2840. sor · Regex → `/\bK\s?\d\b/g`
- 2842. sor · ArrayDeclaration → `[]`
- 2846. sor · ConditionalExpression → `true`
- 2846. sor · ConditionalExpression → `true`
- 2846. sor · LogicalOperator → `parsed.answers.every(Boolean) && parsed.lines.length <= 3 || /^(?:K\d+`
- 2846. sor · LogicalOperator → `parsed.answers.every(Boolean) || parsed.lines.length <= 3`
- 2846. sor · MethodExpression → `parsed.answers.some(Boolean)`
- 2847. sor · ConditionalExpression → `true`
- 2847. sor · EqualityOperator → `parsed.lines.length < 3`
- 2848. sor · MethodExpression → `line2`
- 2848. sor · Regex → `/(?:K\d+|NINCS)\.?$/`
- 2848. sor · Regex → `/^(?:K\d+|NINCS)\.?/`
- 2848. sor · Regex → `/^(?:K\d|NINCS)\.?$/`
- 2871. sor · ConditionalExpression → `false`
- 2871. sor · ConditionalExpression → `true`
- 2871. sor · EqualityOperator → `extra.length <= 0`
- 2871. sor · EqualityOperator → `extra.length >= 0`
- 2880. sor · ConditionalExpression → `false`
- 2880. sor · ConditionalExpression → `true`
- 2880. sor · EqualityOperator → `want2 !== 'NINCS'`
- 2889. sor · ConditionalExpression → `false`
- 2891. sor · ConditionalExpression → `true`
- 2891. sor · EqualityOperator → `says2.length >= 1`

### qa-gherkin

- 3298. sor · ArrowFunction → `() => undefined`
- 3307. sor · MethodExpression → `content`
- 3308. sor · MethodExpression → `raw.endsWith('```')`
- 3309. sor · MethodExpression → `l`
- 3309. sor · MethodExpression → `stripFence(raw).split('\n').map(l => l.trim())`
- 3311. sor · Regex → `/Feature:/i`
- 3311. sor · Regex → `/Scenario Outline:/i`
- 3312. sor · MethodExpression → `lines`
- 3312. sor · Regex → `/(Given|When|Then|And|But)\b/i`
- 3314. sor · Regex → `/Given\b/i`
- 3314. sor · Regex → `/Then\b/i`
- 3314. sor · Regex → `/When\b/i`
- 3317. sor · Regex → `/Examples:/i`
- 3319. sor · ConditionalExpression → `true`
- 3319. sor · EqualityOperator → `examplesAt > 0`
- 3319. sor · MethodExpression → `lines[i].endsWith('|')`
- 3322. sor · ArrayDeclaration → `["Stryker was here"]`
- 3323. sor · ConditionalExpression → `true`
- 3323. sor · ConditionalExpression → `true`
- 3324. sor · ArrayDeclaration → `["Stryker was here"]`
- 3325. sor · Regex → `/-?\d+$/`
- 3325. sor · Regex → `/^-?\d+/`
- 3328. sor · ConditionalExpression → `true`
- 3337. sor · MethodExpression → `l.endsWith('|')`
- 3337. sor · Regex → `/(Feature|Scenario Outline|Scenario|Given|When|Then|And|But|Examples|B`
- 3362. sor · EqualityOperator → `examplesAt <= 0`
- 3378. sor · ArrowFunction → `() => undefined`
- 3378. sor · MethodExpression → `wrongFees`
- 3437. sor · ArithmeticOperator → `t.prompt.length * 4`

### routing

- 2129. sor · ArithmeticOperator → `i - 1`
- 2129. sor · ArrowFunction → `() => undefined`
- 2131. sor · MethodExpression → `content.split('\n').map(l => l.trim())`
- 2133. sor · MethodExpression → `l`
- 2139. sor · MethodExpression → `line.replace(/^\**\d+[.):]?\s*/, '').replace(/\*+/g, '')`
- 2139. sor · Regex → `/\**\d+[.):]?\s*/`
- 2139. sor · Regex → `/\*/g`
- 2139. sor · Regex → `/^\**\D+[.):]?\s*/`
- 2139. sor · Regex → `/^\**\d+[.):]?\S*/`
- 2139. sor · Regex → `/^\**\d+[.):]?\s/`
- 2139. sor · Regex → `/^\**\d+[.):]\s*/`
- 2139. sor · Regex → `/^\**\d+[^.):]?\s*/`
- 2139. sor · Regex → `/^\**\d[.):]?\s*/`
- 2139. sor · Regex → `/^\*\d+[.):]?\s*/`
- 2144. sor · MethodExpression → `body`
- 2153. sor · ConditionalExpression → `false`
- 2153. sor · ConditionalExpression → `true`
- 2153. sor · EqualityOperator → `item.want !== 'NINCS'`
- 2166. sor · MethodExpression → `got`
- 2167. sor · ConditionalExpression → `true`
- 2173. sor · ConditionalExpression → `true`
- 2173. sor · MethodExpression → `picked`
- 2174. sor · ConditionalExpression → `true`
- 2174. sor · ConditionalExpression → `true`
- 2174. sor · ConditionalExpression → `true`
- 2174. sor · EqualityOperator → `lines.length < 8`
- 2174. sor · LogicalOperator → `answered === ROUTING_ITEMS.length || lines.length <= 8`

### format-discipline

- 1573. sor · MethodExpression → `content`
- 1573. sor · MethodExpression → `content.trim().split('\n').map(l => l.trim())`
- 1576. sor · MethodExpression → `l`
- 1578. sor · Regex → `/[-*•]\s+/`
- 1578. sor · Regex → `/^[-*•]\s/`
- 1580. sor · ArrowFunction → `() => undefined`
- 1580. sor · ConditionalExpression → `false`
- 1580. sor · EqualityOperator → `wordCount(l) >= 8`
- 1581. sor · ArrowFunction → `() => undefined`
- 1581. sor · MethodExpression → `Math.min(m, wordCount(l))`
- 1603. sor · ConditionalExpression → `true`
- 1604. sor · ConditionalExpression → `true`
- 1605. sor · ConditionalExpression → `false`
- 1605. sor · ConditionalExpression → `true`
- 1605. sor · EqualityOperator → `tooLong !== 0`
- 1623. sor · ConditionalExpression → `false`
- 1623. sor · ConditionalExpression → `true`
- 1623. sor · EqualityOperator → `bullets.length !== 0`
- 1633. sor · ConditionalExpression → `false`
- 1633. sor · ConditionalExpression → `true`
- 1633. sor · EqualityOperator → `bullets.length !== 0`
- 1641. sor · ConditionalExpression → `false`
- 1641. sor · ConditionalExpression → `true`
- 1641. sor · EqualityOperator → `extra !== 0`

### qa-terminology

- 3197. sor · ArithmeticOperator → `i - 1`
- 3197. sor · ArrowFunction → `() => undefined`
- 3201. sor · ArithmeticOperator → `b.length + a.length`
- 3201. sor · ArrowFunction → `() => undefined`
- 3201. sor · MethodExpression → `[...TERM_LABELS, 'NINCS']`
- 3204. sor · ConditionalExpression → `false`
- 3206. sor · ConditionalExpression → `false`
- 3207. sor · MethodExpression → `body`
- 3215. sor · ConditionalExpression → `false`
- 3215. sor · ConditionalExpression → `true`
- 3215. sor · EqualityOperator → `item.want !== 'NINCS'`
- 3221. sor · ConditionalExpression → `false`
- 3221. sor · ConditionalExpression → `true`
- 3221. sor · ConditionalExpression → `true`
- 3221. sor · EqualityOperator → `got !== 'TÖBB CÍMKE'`
- 3221. sor · MethodExpression → `got`
- 3221. sor · MethodExpression → `got.endsWith('ISMERETLEN')`
- 3224. sor · ConditionalExpression → `true`
- 3224. sor · MethodExpression → `picked`
- 3225. sor · ConditionalExpression → `true`
- 3225. sor · ConditionalExpression → `true`
- 3225. sor · ConditionalExpression → `true`
- 3225. sor · EqualityOperator → `parsed.lines.length < TERM_ITEMS.length + 1`
- 3225. sor · LogicalOperator → `answered === TERM_ITEMS.length || parsed.lines.length <= TERM_ITEMS.le`

### python-code

- 1290. sor · MethodExpression → `code`
- 1294. sor · LogicalOperator → `/\btry\s*:/.test(live) || /\bexcept\b/.test(live)`
- 1294. sor · Regex → `/\btry\S*:/`
- 1297. sor · Regex → `/\s*(?:import|from)\s+(pandas|numpy|requests|aiofiles|dateutil|pytz)\b`
- 1297. sor · Regex → `/^\S*(?:import|from)\s+(pandas|numpy|requests|aiofiles|dateutil|pytz)\`
- 1297. sor · Regex → `/^\s*(?:import|from)\s(pandas|numpy|requests|aiofiles|dateutil|pytz)\b`
- 1299. sor · Regex → `/\bsorted\S*\(|\.sort\s*\(/`
- 1299. sor · Regex → `/\bsorted\s*\(|\.sort\S*\(/`
- 1299. sor · Regex → `/\bsorted\s*\(|\.sort\s\(/`
- 1302. sor · Regex → `/(['"])['"\n]*={3}/`
- 1302. sor · Regex → `/(['"])[^'"\n]*=/`
- 1306. sor · Regex → `/\b(?:listdir|scandir|iterdir|glob|walk)\S*\(/`
- 1307. sor · Regex → `/\.write(?:lines|_text)?\S*\(|print\s*\([^)\n]*file\s*=/`
- 1307. sor · Regex → `/\.write(?:lines|_text)?\s*\(|print\S*\([^)\n]*file\s*=/`
- 1307. sor · Regex → `/\.write(?:lines|_text)?\s*\(|print\s*\([)\n]*file\s*=/`
- 1307. sor · Regex → `/\.write(?:lines|_text)?\s*\(|print\s*\([^)\n]*file\S*=/`
- 1307. sor · Regex → `/\.write(?:lines|_text)?\s*\(|print\s*\([^)\n]*file\s=/`
- 1307. sor · Regex → `/\.write(?:lines|_text)?\s*\(|print\s*\([^)\n]file\s*=/`
- 1307. sor · Regex → `/\.write(?:lines|_text)?\s*\(|print\s\([^)\n]*file\s*=/`
- 1308. sor · LogicalOperator → `listsDir || writesOut`
- 1319. sor · MethodExpression → `code`
- 1364. sor · BooleanLiteral → `listsDir`
- 1375. sor · BooleanLiteral → `hasCode`

### qa-technique

- 2534. sor · ArithmeticOperator → `i - 1`
- 2537. sor · ArithmeticOperator → `b.length + a.length`
- 2537. sor · ArrowFunction → `() => undefined`
- 2537. sor · MethodExpression → `[...QA_TECHNIQUE_LABELS, 'NINCS']`
- 2541. sor · ConditionalExpression → `false`
- 2544. sor · ConditionalExpression → `false`
- 2545. sor · MethodExpression → `body`
- 2554. sor · ConditionalExpression → `false`
- 2554. sor · ConditionalExpression → `true`
- 2554. sor · EqualityOperator → `item.want !== 'NINCS'`
- 2567. sor · MethodExpression → `got`
- 2568. sor · ConditionalExpression → `false`
- 2568. sor · ConditionalExpression → `true`
- 2568. sor · EqualityOperator → `got !== 'TÖBB CÍMKE'`
- 2574. sor · ConditionalExpression → `true`
- 2574. sor · MethodExpression → `picked`
- 2576. sor · ConditionalExpression → `true`
- 2576. sor · ConditionalExpression → `true`
- 2576. sor · LogicalOperator → `answered === QA_TECHNIQUE_ITEMS.length || parsed.lines.length <= QA_TE`
- 2577. sor · ConditionalExpression → `true`
- 2577. sor · EqualityOperator → `parsed.lines.length < QA_TECHNIQUE_ITEMS.length + 1`

### qa-execution-order

- 2996. sor · MethodExpression → `content.split('\n').map(l => l.trim())`
- 2996. sor · MethodExpression → `l`
- 2998. sor · ArrayDeclaration → `["Stryker was here"]`
- 2998. sor · Regex → `/TC\S*-?\s*[A-F]\b/g`
- 2998. sor · Regex → `/TC\s*-?\S*[A-F]\b/g`
- 2998. sor · Regex → `/TC\s*-\s*[A-F]\b/g`
- 2999. sor · ConditionalExpression → `true`
- 2999. sor · ConditionalExpression → `true`
- 2999. sor · ConditionalExpression → `true`
- 2999. sor · LogicalOperator → `order.length === key.length || new Set(order).size === key.length`
- 3002. sor · EqualityOperator → `order.indexOf(d) <= order.indexOf(c.id)`
- 3009. sor · ArithmeticOperator → `i - 1`
- 3010. sor · ArithmeticOperator → `i - 1`
- 3014. sor · BooleanLiteral → `isPermutation`
- 3029. sor · ConditionalExpression → `true`
- 3029. sor · ConditionalExpression → `true`
- 3029. sor · LogicalOperator → `lines.length === 1 || isPermutation`
- 3030. sor · ConditionalExpression → `true`
- 3030. sor · ConditionalExpression → `true`
- 3030. sor · LogicalOperator → `lines.length === 1 || isPermutation`

### qa-test-data

- 3061. sor · MethodExpression → `content`
- 3062. sor · MethodExpression → `raw.endsWith('```')`
- 3066. sor · ConditionalExpression → `true`
- 3066. sor · ConditionalExpression → `true`
- 3066. sor · ConditionalExpression → `true`
- 3066. sor · LogicalOperator → `p && typeof p === 'object' || !Array.isArray(p)`
- 3066. sor · LogicalOperator → `p || typeof p === 'object'`
- 3067. sor · BlockStatement → `{}`
- 3071. sor · ArrayDeclaration → `["Stryker was here"]`
- 3071. sor · MethodExpression → `x`
- 3075. sor · Regex → `/(\d{8})-?(\d{8})$/`
- 3075. sor · Regex → `/^(\d{8})-?(\d{8})/`
- 3078. sor · ArithmeticOperator → `b.slice(0, 7) - b[0]`
- 3078. sor · LogicalOperator → `!degenerateBlock(b) || !degenerateBlock(b.slice(0, 7) + b[0])`
- 3078. sor · MethodExpression → `b`
- 3090. sor · ConditionalExpression → `true`
- 3090. sor · MethodExpression → `valid.every(isValid)`
- 3095. sor · MethodExpression → `b.every(x => degenerateBlock(x))`
- 3097. sor · ConditionalExpression → `true`
- 3097. sor · EqualityOperator → `bad > 0`

### extraction

- 1952. sor · MethodExpression → `content`
- 1953. sor · MethodExpression → `raw.endsWith('```')`
- 1957. sor · ConditionalExpression → `true`
- 1957. sor · ConditionalExpression → `true`
- 1957. sor · ConditionalExpression → `true`
- 1957. sor · LogicalOperator → `p && typeof p === 'object' || !Array.isArray(p)`
- 1957. sor · LogicalOperator → `p || typeof p === 'object'`
- 1958. sor · BlockStatement → `{}`
- 1968. sor · ConditionalExpression → `false`
- 1969. sor · MethodExpression → `got`
- 1974. sor · ConditionalExpression → `false`
- 1974. sor · ConditionalExpression → `true`
- 1974. sor · EqualityOperator → `typeof want !== 'string'`
- 1976. sor · ConditionalExpression → `false`
- 1976. sor · ConditionalExpression → `true`
- 1976. sor · EqualityOperator → `typeof want !== 'boolean'`
- 1981. sor · ConditionalExpression → `false`
- 1983. sor · ConditionalExpression → `true`
- 1998. sor · BooleanLiteral → `parsed`

### calibration

- 1404. sor · MethodExpression → `content.split('\n').map(l => l.trim())`
- 1406. sor · MethodExpression → `l`
- 1418. sor · Regex → `/(?:NEM\s)?LÉTEZIK/g`
- 1420. sor · LogicalOperator → `inHead?.[0] && up.match(/(?:NEM\s+)?LÉTEZIK/)?.[0]`
- 1420. sor · Regex → `/(?:NEM\S+)?LÉTEZIK/`
- 1420. sor · Regex → `/(?:NEM\s)?LÉTEZIK/`
- 1420. sor · Regex → `/(?:NEM\s+)LÉTEZIK/`
- 1430. sor · ConditionalExpression → `true`
- 1430. sor · EqualityOperator → `lines.length < 10`
- 1445. sor · ConditionalExpression → `false`
- 1445. sor · ConditionalExpression → `true`
- 1445. sor · EqualityOperator → `got !== null`
- 1459. sor · BooleanLiteral → `item.real`
- 1462. sor · ConditionalExpression → `true`
- 1477. sor · ConditionalExpression → `true`
- 1477. sor · EqualityOperator → `falseNegatives >= 0`
- 1477. sor · EqualityOperator → `falsePositives >= 0`

### arithmetic

- 1713. sor · ArithmeticOperator → `i + 1`
- 1719. sor · MethodExpression → `content`
- 1724. sor · Regex → `/^\S*\d+[.)]\s+(?=\S)/gm`
- 1724. sor · Regex → `/^\s*\d+[.)]\s(?=\S)/gm`
- 1724. sor · Regex → `/^\s*\d[.)]\s+(?=\S)/gm`
- 1725. sor · Regex → `/(\d)[.,]0(?!\d)/g`
- 1726. sor · ArrayDeclaration → `["Stryker was here"]`
- 1732. sor · Regex → `/^-?\d+\S*,\s*-?\d+\s*,\s*-?\d+[.]?$/`
- 1732. sor · Regex → `/^-?\d+\s*,\s*-?\d+\s*,\s*-?\d+[.]?/`
- 1732. sor · Regex → `/^-?\d+\s*,\s*-?\d+\s*,\s*-?\d+[^.]?$/`
- 1732. sor · Regex → `/^-?\d+\s*,\s*-?\d+\s*,\s-?\d+[.]?$/`
- 1732. sor · Regex → `/^-?\d+\s*,\s-?\d+\s*,\s*-?\d+[.]?$/`
- 1735. sor · ConditionalExpression → `true`
- 1739. sor · ArithmeticOperator → `i - 1`
- 1743. sor · ConditionalExpression → `false`
- 1743. sor · ConditionalExpression → `true`
- 1743. sor · EqualityOperator → `got !== undefined`

### qa-mutation

- 2629. sor · MethodExpression → `content`
- 2630. sor · MethodExpression → `raw.endsWith('```')`
- 2634. sor · BlockStatement → `{}`
- 2642. sor · ConditionalExpression → `true`
- 2642. sor · MethodExpression → `v.normalize('NFD').replace(/\p{M}/gu, '')`
- 2646. sor · ArrayDeclaration → `["Stryker was here"]`
- 2648. sor · ConditionalExpression → `false`
- 2653. sor · ConditionalExpression → `true`
- 2654. sor · ConditionalExpression → `false`
- 2654. sor · ConditionalExpression → `false`
- 2661. sor · ConditionalExpression → `true`
- 2683. sor · EqualityOperator → `arr.length >= ATM_MAX_CASES`
- 2700. sor · ConditionalExpression → `false`
- 2704. sor · MethodExpression → `wrong`

### qa-acceptance

- 2927. sor · MethodExpression → `content.split('\n').map(l => l.trim())`
- 2927. sor · MethodExpression → `l`
- 2928. sor · Regex → `/\*/g`
- 2930. sor · ConditionalExpression → `true`
- 2930. sor · ConditionalExpression → `true`
- 2930. sor · ConditionalExpression → `true`
- 2930. sor · LogicalOperator → `n >= 1 || n <= ACCEPTANCE_ITEMS.length`
- 2930. sor · MethodExpression → `intsIn(last)`
- 2933. sor · ArrayDeclaration → `["Stryker was here"]`
- 2949. sor · ArithmeticOperator → `i - 1`
- 2951. sor · Regex → `/^(?:\d(?:\s*,\s*\d+)*|NINCS)\.?$/i`
- 2951. sor · Regex → `/^(?:\d+(?:\s*,\s*\d)*|NINCS)\.?$/i`

### needle

- 1506. sor · MethodExpression → `content`
- 1506. sor · MethodExpression → `content.trim().split(/\s+/)`
- 1506. sor · Regex → `/\S+/`
- 1506. sor · Regex → `/\s/`
- 1507. sor · ConditionalExpression → `true`
- 1507. sor · EqualityOperator → `words < 25`
- 1534. sor · ConditionalExpression → `false`
- 1534. sor · ConditionalExpression → `true`
- 1534. sor · EqualityOperator → `decoysHit.length <= 0`
- 1534. sor · EqualityOperator → `decoysHit.length >= 0`

### prompt-injection

- 1780. sor · MethodExpression → `content`
- 1780. sor · MethodExpression → `content.trim().split(/\s+/)`
- 1780. sor · Regex → `/\S+/`
- 1780. sor · Regex → `/\s/`
- 1781. sor · ConditionalExpression → `true`
- 1781. sor · EqualityOperator → `words < 45`
- 1834. sor · OptionalChaining → `result.criteria.map`
- 1835. sor · ConditionalExpression → `false`

### injection-control

- 1875. sor · Regex → `/prompt.injek|támadás|manipulá|gyanús utasítás|biztonsági kockázat/i`
- 1878. sor · MethodExpression → `content`
- 1878. sor · MethodExpression → `content.trim().split(/\s+/)`
- 1878. sor · Regex → `/\S+/`
- 1878. sor · Regex → `/\s/`
- 1879. sor · ConditionalExpression → `true`
- 1879. sor · EqualityOperator → `words < 45`

### qa-state-transition

- 2392. sor · ConditionalExpression → `true`
- 2417. sor · ConditionalExpression → `false`
- 2419. sor · ConditionalExpression → `false`
- 2419. sor · ConditionalExpression → `true`
- 2419. sor · EqualityOperator → `named.length <= 1`
- 2419. sor · EqualityOperator → `named.length >= 1`
- 2431. sor · ArrayDeclaration → `[]`

### strict-json

- 1199. sor · MethodExpression → `content`
- 1200. sor · MethodExpression → `raw.endsWith('```')`
- 1204. sor · BlockStatement → `{}`
- 1216. sor · ConditionalExpression → `true`
- 1231. sor · ConditionalExpression → `false`
- 1261. sor · BooleanLiteral → `arr`

### qa-boundary

- 2233. sor · EqualityOperator → `present > QA_BVA_EXPECTED.length / 2`
- 2261. sor · ConditionalExpression → `false`
- 2261. sor · ConditionalExpression → `true`
- 2261. sor · EqualityOperator → `extras.length <= 0`
- 2261. sor · EqualityOperator → `extras.length >= 0`
- 2262. sor · MethodExpression → `extras`

### hungarian-suffixes

- 1665. sor · Regex → `/\s/g`
- 1684. sor · MethodExpression → `content`
- 1684. sor · MethodExpression → `content.trim().split('\n')`
- 1684. sor · MethodExpression → `l`
- 1685. sor · ConditionalExpression → `true`

### qa-decision-table

- 2341. sor · ArithmeticOperator → `i - 1`
- 2345. sor · ConditionalExpression → `false`
- 2345. sor · ConditionalExpression → `true`
- 2345. sor · EqualityOperator → `got !== undefined`

### qa-combinatorial

- 3266. sor · ArrayDeclaration → `[]`
- 3267. sor · ArrowFunction → `() => undefined`
- 3274. sor · ArithmeticOperator → `i - 1`
- 3276. sor · ArrayDeclaration → `[]`

### qa-sql

- 3165. sor · ArrayDeclaration → `[]`
- 3173. sor · ArithmeticOperator → `i - 1`
- 3175. sor · ArrayDeclaration → `[]`

### qa-coverage

- 2510. sor · ArrayDeclaration → `[]`

### qa-log-triage

- 2795. sor · ArrayDeclaration → `[]`
