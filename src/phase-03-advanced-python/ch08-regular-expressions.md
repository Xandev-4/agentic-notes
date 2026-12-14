# Chapter 8: Regular Expressions

> **Navigation:** [← Chapter 7: Collections, Data Structures and Binary Data](./ch07-collections-data-structures-and-binary-data.md) | [Phase 3 Home](./README.md) | [Chapter 9: Date, Time, Internationalisation and Utilities →](./ch09-date-time-i18n-and-utilities.md)

---

## Learning Objectives

By the end of this chapter, you will be able to:
- Explain what regular expressions (regex) do and why you should always write them with raw strings (`r"..."`).
- Use the core `re` module functions (`match`, `search`, `fullmatch`, `findall`, `finditer`, `sub`, `split`, `compile`) and inspect `Match` objects.
- Build accurate patterns with character classes, greedy vs lazy quantifiers, capturing/named groups, backreferences, lookarounds, and flags.
- Transform text dynamically using `re.sub` with a callable replacement, and handle Unicode text properly.
- Recognize **catastrophic backtracking (ReDoS)** and prevent it using Python 3.11+ **possessive quantifiers** (`*+`, `++`, `?+`) and **atomic groups** (`(?>...)`), plus know when the third-party `regex` module or a real parser (`json`, `html.parser`) is the right tool.

---

## 1. Pattern Matching & Raw Strings

**Analogy:** Think of `str.find("cat")` as searching for **one exact photograph** of a word. A **regular expression** is like giving a detective a **sketch description**: *"Find anything that starts with 3 digits, followed by a dash, followed by 4 digits"* (`\d{3}-\d{4}`).

### Always Use Raw Strings (`r"..."`)

In normal Python strings, backslashes (`\`) are escape sequences: `"\n"` is a newline, `"\t"` is a tab, and `"\b"` is a backspace character. Regex **also** uses backslashes heavily (`\d`, `\w`, `\b`).

If you write `"\bword\b"` without `r`, Python turns `\b` into a backspace character before the regex engine ever sees it! Writing `r"\bword\b"` tells Python: *"Treat backslashes literally—pass them straight to `re`."*

```python
import re

print("\b" == r"\b")  # False! '\b' is ASCII 8 (backspace); r'\b' is two chars: '\' and 'b'
```

---

## 2. The `re` Module Essentials

| Function | What It Does | Returns |
| :--- | :--- | :--- |
| `re.match(pat, s)` | Checks **only at the start** of `s` | `Match` or `None` |
| `re.search(pat, s)` | Finds the **first** match anywhere in `s` | `Match` or `None` |
| `re.fullmatch(pat, s)` | Requires the **entire** string `s` to match | `Match` or `None` |
| `re.findall(pat, s)` | Finds all non-overlapping matches | `list[str]` (or `list[tuple]` if groups exist) |
| `re.finditer(pat, s)` | Lazy iterator of all matches | Iterator of `Match` objects |
| `re.sub(pat, repl, s)` | Replaces matches with `repl` | New `str` |
| `re.split(pat, s)` | Splits `s` wherever `pat` matches | `list[str]` |
| `re.compile(pat)` | Pre-compiles a pattern into a `Pattern` object | `re.Pattern` |

```python
import re

text = "Order #1042 shipped on 2026-12-11; Order #1043 pending."

# search vs match vs fullmatch
print(re.search(r"#\d+", text))       # <re.Match object; span=(6, 11), match='#1042'>
print(re.match(r"#\d+", text))        # None (string starts with 'Order', not '#')
print(re.fullmatch(r"\d+", "1042"))   # Match! (entire string is digits)

# findall vs finditer
print(re.findall(r"#(\d+)", text))    # ['1042', '1043']
for m in re.finditer(r"#(\d+)", text):
    print(f"Found {m.group(1)} at {m.span()}")

# compile for reuse in loops
order_re = re.compile(r"#(\d+)")
print(order_re.findall(text))
```

### Match Objects

When `search`, `match`, `fullmatch`, or `finditer` succeeds, it returns a `Match` object:
- `m.group(0)` (or `m.group()`): the entire matched text.
- `m.group(1)`, `m.group(2)`: text captured by parentheses `(...)`.
- `m.groups()`: tuple of all captured groups.
- `m.groupdict()`: dict of named groups (`(?P<name>...)`).
- `m.start()`, `m.end()`, `m.span()`: character indices `(start, end)` of the match.

---

## 3. Character Classes and Anchors

Character classes let you match **any one character** from a set:

| Token | Meaning | Negated (`^` or uppercase) |
| :--- | :--- | :--- |
| `.` | Any character except `\n` (unless `re.S`) | — |
| `\d` | Digit (`0-9` and Unicode digits) | `\D` (non-digit) |
| `\w` | Word char (letters, digits, `_`) | `\W` (non-word) |
| `\s` | Whitespace (space, `\t`, `\n`, `\r`) | `\S` (non-whitespace) |
| `[aeiou]` | Custom set: any vowel | `[^aeiou]` (anything except a vowel) |
| `[a-z0-9]` | Ranges inside brackets | `[^0-9]` |

**Anchors** match **positions**, not characters:
- `^` / `$`: Start / end of string (or line, with `re.M`).
- `\A` / `\Z`: Always start / end of the entire string (even with `re.M`).
- `\b` / `\B`: Word boundary / non-word boundary (e.g. `r"\bcat\b"` matches `"cat"` in `"the cat sat"`, but not in `"catalog"`).

---

## 4. Quantifiers: Greedy vs Lazy

Quantifiers control **how many times** the preceding token repeats:

- `*`: 0 or more
- `+`: 1 or more
- `?`: 0 or 1 (optional)
- `{n}`, `{n,}`, `{n,m}`: exact, at least `n`, or between `n` and `m`

### Greedy vs Lazy

**Analogy:** A **greedy** eater grabs the biggest slice of cake possible, then only gives back crumbs if forced to. A **lazy** (`*?`, `+?`, `??`) eater takes the smallest bite possible first.

```python
import re

html = "<b>first</b> and <b>second</b>"

# Greedy: .* eats all the way to the LAST </b>
print(re.findall(r"<b>.*</b>", html))   # ['<b>first</b> and <b>second</b>']

# Lazy: .*? stops at the FIRST </b>
print(re.findall(r"<b>.*?</b>", html))  # ['<b>first</b>', '<b>second</b>']
```

---

## 5. Groups, Named Groups, and Backreferences

- **Capturing group `(...)`**: Groups tokens together **and** saves the matched text.
- **Non-capturing group `(?:...)`**: Groups tokens (for `*`, `+`, `|`) **without** saving or numbering a capture.
- **Named group `(?P<name>...)`**: Gives the capture a readable name for `m.group("name")` or `m.groupdict()`.
- **Backreference `\1`, `(?P=name)`**: Matches the **exact same text** that an earlier group just captured!

```python
import re

# Named groups for log parsing
log_re = re.compile(r"(?P<date>\d{4}-\d{2}-\d{2}) \[(?P<level>\w+)\] (?P<msg>.+)")
m = log_re.match("2026-12-11 [ERROR] Disk full")
if m:
    print(m.groupdict())
    # {'date': '2026-12-11', 'level': 'ERROR', 'msg': 'Disk full'}

# Backreference: detect repeated consecutive words ("the the")
dup_re = re.compile(r"\b(\w+)\s+\1\b", re.IGNORECASE)
print(dup_re.search("This is the the bug").group(0))  # 'the the'
```

---

## 6. Lookahead and Lookbehind (Lookarounds)

**Analogy:** **Checking your rear-view mirror** before changing lanes — you verify what is ahead or behind without actually driving into that space. Lookarounds are **zero-width assertions**: they check a condition without consuming characters.

| Syntax | Name | Meaning |
| :--- | :--- | :--- |
| `(?=...)` | Positive lookahead | Followed by `...` |
| `(?!...)` | Negative lookahead | **Not** followed by `...` |
| `(?<=...)` | Positive lookbehind | Preceded by `...` |
| `(?<!...)` | Negative lookbehind | **Not** preceded by `...` |

```python
import re

# Match prices in dollars, returning only the number (preceded by $)
prices = "Items: $19, €25, $104"
print(re.findall(r"(?<=\$)\d+", prices))  # ['19', '104']

# Password check: at least 8 chars, contains a digit and an uppercase letter
pw_re = re.compile(r"^(?=.*\d)(?=.*[A-Z]).{8,}$")
print(bool(pw_re.match("Secret99")))  # True
print(bool(pw_re.match("secret99")))  # False
```

**Trace on `"Secret99"`:** After `^` anchors at position `0`, `(?=.*\d)` scans forward to find `'9'` and **rewinds** the cursor back to position `0` without consuming characters. Then `(?=.*[A-Z])` also starts independently from position `0` to verify `'S'`, rewinds to `0`, and finally `.{8,}$` consumes all 8 characters.

> **Note:** In Python's `re`, lookbehinds (`(?<=...)`, `(?<!...)`) must be **fixed-width** (e.g., `(?<=\$)` is width 1, `(?<=ab|cd)` is width 2, whereas `(?<=\d+)` raises `re.error`).

---

## 7. Flags (`re.I`, `re.M`, `re.S`, `re.X`, `re.A`)

| Flag | Long Name | Effect |
| :--- | :--- | :--- |
| `re.I` | `re.IGNORECASE` | Case-insensitive matching (`"a"` matches `"A"`). |
| `re.M` | `re.MULTILINE` | `^` and `$` match start/end of **each line**, not just the whole string. |
| `re.S` | `re.DOTALL` | Makes `.` match **newline `\n`** too. |
| `re.X` | `re.VERBOSE` | Lets you write multi-line regex with whitespace and `# comments`! |
| `re.A` | `re.ASCII` | Restricts `\w`, `\d`, `\s`, `\b` to ASCII characters only. |

```python
import re

phone_re = re.compile(r"""
    ^               # start of string
    (\d{3})         # area code
    [-.\s]?         # optional separator
    (\d{3}-\d{4})   # local number
    $               # end of string
""", re.VERBOSE)

print(phone_re.match("415-555-1234").groups())  # ('415', '555-1234')
```

Combine flags with bitwise OR: `re.I | re.M`.

---

## 8. `re.sub` with a Callable Replacement

Instead of a static replacement string, `re.sub` can take a **function** that receives each `Match` object and computes the replacement dynamically.

```python
import re

def censor_or_double(match: re.Match) -> str:
    num = int(match.group(0))
    return str(num * 2)

result = re.sub(r"\d+", censor_or_double, "Score: 10, Bonus: 25")
print(result)  # 'Score: 20, Bonus: 50'
```

---

## 9. Unicode and Regex

By default in Python 3, `re` is **Unicode-aware**. That means `\w` matches accented letters (`é`), Greek (`Ω`), and Cyrillic (`Д`), and `\d` matches Unicode digits like Arabic-Indic `٥` (`\u0665`).

```python
import re

print(re.findall(r"\w+", "Café naïve Ωmega"))  # ['Café', 'naïve', 'Ωmega']
print(re.findall(r"\d+", "123 ٥٦", re.A))      # ['123'] — re.A restricts to ASCII 0-9
```

Note that Python's built-in `re` does **not** support Unicode property escapes like `\p{Letter}` or `\p{Emoji}`—for that, use the third-party `regex` package.

---

## 10. Catastrophic Backtracking (ReDoS), Possessive Quantifiers, and Atomic Groups

> **Deep Dive (Optional / Skim for Now): How ReDoS Freezes a Server**
> **Everyday Analogy:** Imagine trying every possible key combination in a maze that dead-ends—each extra room forces you to backtrack and re-try every previous split, making the search explode.
> Most Python `re` engines use **backtracking** (NFA, *Nondeterministic Finite Automaton*). When a pattern has nested quantifiers like `r"(a+)+b"` and the input is `"aaaaaaaaaaaaaaaaaaaa!"` (no `"b"` at the end), the engine tries every possible way to split those `a`'s across the inner and outer `+` before finally admitting failure. Each extra `a` **doubles** the work ($O(2^n)$)! An attacker sending a 35-character string can hang a web server CPU for minutes—this is called **ReDoS** (Regular Expression Denial of Service).

```mermaid
flowchart TD
    S["Input: 'aaaa!' against (a+)+b"]
    T1["Try all 4 a's in 1st group -> no 'b'"]
    T2["Backtrack: split (3, 1) -> no 'b'"]
    T3["Backtrack: split (2, 2), (2, 1, 1), (1, 3)..."]
    FAIL["Exponential 2^n paths before failing!"]
    S --> T1 --> T2 --> T3 --> FAIL
```

### Python 3.11+ Solution: Possessive Quantifiers & Atomic Groups

Starting in **Python 3.11** (and standard in 3.13/3.14), `re` natively supports two zero-backtracking features:

1. **Possessive quantifiers (`*+`, `++`, `?+`, `{m,n}+`):** Grab as much as possible and **never give characters back** on backtrack.
2. **Atomic groups (`(?>...)`):** Once the subpattern inside `(?>...)` matches, **lock it in**—the engine will not backtrack into it.

```python
import re

# Safe in Python 3.11+: possessive quantifier 'a++' never backtracks
safe_re = re.compile(r"(a++)+b")
print(safe_re.match("a" * 30 + "!"))  # Instant None!

# Equivalent with an atomic group:
atomic_re = re.compile(r"(?>a+)+b")
print(atomic_re.match("a" * 30 + "!"))  # Instant None!
```

---

## 11. The Third-Party `regex` Module Awareness

If you hit limits in built-in `re`, install the third-party **`regex`** package (`pip install regex`). It is API-compatible with `re` and adds:
- Unicode properties (`\p{L}`, `\p{Emoji}`).
- Variable-width lookbehinds (`(?<=\d+)`).
- Fuzzy / approximate matching (allowing up to $N$ typos).
- Built-in `timeout=` parameter on matching calls to guard against slow patterns.

---

## 12. Practical Validation Examples & When NOT to Use Regex

### Practical Validation Examples

```python
import re

# 1. ISO Date (YYYY-MM-DD) — structural format check (use datetime.date.fromisoformat for calendar validity!)
iso_date_re = re.compile(r"^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")

# 2. URL slug (lowercase letters, numbers, single hyphens)
slug_re = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")

# 3. Practical email sanity check (not full RFC 5322)
email_re = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
```

### When NOT to Use Regex

Regex is for **regular** text patterns—it cannot reliably parse nested, recursive structures.

- **JSON:** Use `json.loads()` — regex breaks on escaped quotes and nested objects.
- **HTML / XML:** Use `html.parser`, `xml.etree.ElementTree`, or BeautifulSoup — nested tags cannot be parsed reliably with standard regex.
- **CSV / URLs / Dates:** Use `csv`, `urllib.parse`, and `datetime.fromisoformat()` instead of reinventing fragile regexes.

---

## Common Pitfalls

1. **Forgetting `r"..."` raw strings:** Leads to silent bugs with `\b`, `\d`, or `\1`.
2. **Using `re.match` when you meant `re.search`:** `re.match` only checks index `0` of the string; use `re.search` to find anywhere, or `re.fullmatch` to validate the whole string.
3. **Writing `^...$` with `re.M` for validation:** With `re.M`, `^` and `$` match *any line*, so `"valid\n<script>"` could slip past! Always use `\A` and `\Z` (or `fullmatch`) for strict input validation.
4. **Nested quantifiers (`(a+)+`, `(.*)*`):** Cause exponential ReDoS backtracking on non-matching input. Simplify the pattern or use possessive quantifiers (`++`) / atomic groups (`(?>...)`).

---

## Practice Exercises

1. **Log Extractor:** Write a compiled verbose regex (`re.X`) with named groups to extract `timestamp`, `method`, `path`, and `status` from lines like `2026-12-11T08:30:00Z GET /api/users 200`.
2. **CamelCase to snake_case:** Use `re.sub` with a callable (or group backreference) to convert `"userFirstName"` to `"user_first_name"`.
3. **ReDoS Fix:** Take `r"^(\w+\s?)*$"` and rewrite it safely using possessive quantifiers or an atomic group so `"word " * 25 + "!"` fails instantaneously.

---

## Key Takeaways

- Always write regex patterns as raw strings (`r"..."`) and compile (`re.compile`) patterns used repeatedly.
- Prefer `re.fullmatch` for validation, `re.search` for finding, and `re.finditer` for memory-efficient iteration.
- Use named groups (`(?P<name>...)`), lookarounds (`(?=...)`, `(?<=...)`), and `re.X` comments to keep complex patterns readable.
- Guard against ReDoS by avoiding nested quantifiers or using Python 3.11+ possessive quantifiers (`*+`, `++`) and atomic groups (`(?>...)`).
- Never use regex to parse JSON, HTML, XML, or nested code—use dedicated parsers.

---

## Quick Cheat Sheet

| Pattern / Function | Purpose |
| :--- | :--- |
| `r"\d+"` | Raw string so backslashes reach `re` intact |
| `re.search()` / `re.fullmatch()` | Find anywhere vs validate entire string |
| `re.finditer()` | Memory-efficient iteration over `Match` objects |
| `*?`, `+?` | Lazy quantifiers (match as little as possible) |
| `(?P<name>...)` | Named capturing group (`m.group("name")`) |
| `(?=...)` / `(?<=...)` | Zero-width positive lookahead / lookbehind |
| `re.I \| re.M \| re.X` | Ignore case, multiline `^`/`$`, verbose comments |
| `++`, `*+`, `(?>...)` | Possessive quantifiers & atomic groups (prevent ReDoS) |

---

## Mastery Checkpoint

Before moving on to Chapter 9, make sure you can answer **yes** to every item:

- [ ] Do I always use raw strings (`r"..."`) and know the difference between `re.match`, `re.search`, and `re.fullmatch`?
- [ ] Can I extract structured fields using named groups (`(?P<name>...)`) and `re.finditer`?
- [ ] Do I understand how lookarounds (`(?=...)`, `(?<=...)`) assert conditions without consuming characters?
- [ ] Can I spot catastrophic backtracking (ReDoS) in nested quantifiers and fix it with `++`, `*+`, or `(?>...)`?
- [ ] Do I know when to stop using regex and reach for `json`, `csv`, `html.parser`, or `datetime`?

---

> **Next:** [Chapter 9: Date, Time, Internationalisation and Utilities →](./ch09-date-time-i18n-and-utilities.md)
