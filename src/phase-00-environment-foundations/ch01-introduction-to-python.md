# Chapter 1: Introduction to Python

## 1. Introduction

Welcome to the start of your programming journey! If you have never written a single line of code before, you are in the exact right place. Every software engineer—from the people building Instagram and Spotify to the researchers training modern AI models—started right where you are now: wondering what code actually is and why everyone talks about **Python**.

In this chapter, we will strip away the jargon and build a crystal-clear mental model of what programming is, why Python exists, how it is designed and governed, and how it compares to other major programming languages. By the end of this chapter, you will not just know *how* to run your first Python snippet—you will understand *why* Python looks and behaves the way it does.

---

## 2. Prerequisites

- **Prior programming experience:** None required! This chapter starts from absolute zero.
- **Tools needed:** Just your curiosity. (In [Chapter 3](./ch03-installing-and-configuring-python.md), you will install Python on your own machine; for now, reading and thinking through the examples is enough, though you can also try them in any online Python **REPL**—an interactive playground where you type code and see results immediately.)

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is Programming?

**Everyday Analogy:**
Imagine you are teaching a very literal-minded friend how to make a peanut butter sandwich over the phone. You cannot just say, *"Make a sandwich."* You have to give exact, step-by-step instructions:
1. Open the bread bag.
2. Take out two slices of bread and place them flat on a plate.
3. Unscrew the peanut butter jar lid.
4. Pick up a butter knife, dip it into the jar, and spread peanut butter on one slice.
5. Put the second slice on top.

If you skip a step (like unscrewing the lid), your friend gets stuck. **Programming** is the exact same thing, except the "friend" is a computer. Computers are extraordinarily fast, tireless, and accurate—but they have zero common sense. They do *exactly* what you tell them to do, in the exact order you tell them.

**Technical Definition:**
**Programming** (or coding) is the process of designing, writing, testing, and maintaining a sequence of unambiguous instructions—called a **program**—that a computer can execute to solve a problem or perform a task.

---

### 3.2 What Is a Programming Language?

**Everyday Analogy:**
At its lowest level, a computer processor only understands electrical pulses representing **1s and 0s** (binary machine code), like `10110000 01100001`. Writing an entire web server in 1s and 0s would be like trying to write a novel by tapping Morse code on a table—humanly exhausting and error-prone.

A **programming language** is a bridge between human thought and machine instructions. Just as English or Spanish lets humans express ideas to one another using agreed-upon vocabulary and grammar, a programming language lets humans express instructions to a computer using readable words and symbols, which are then translated into 1s and 0s.

**Technical Definition:**
A **programming language** is a formal system of notation—consisting of **syntax** (the rules for valid structure/grammar) and **semantics** (the meaning of those structures)—used to write computer programs that can be translated into machine-executable instructions.

---

### 3.3 What Is Python?

**Everyday Analogy:**
If C++ is a Formula 1 race car (blisteringly fast, full of manual controls, easy to crash if you are careless) and Java is a commercial cargo truck (structured, heavy-duty, built for large crews), **Python** is a versatile, comfortable SUV with automatic transmission, GPS, and a massive trunk full of tools. Almost anyone can learn to drive it safely in an afternoon, yet it is powerful enough to cross continents.

**Technical Definition:**
According to the official Python documentation, **Python** is an **interpreted, high-level, general-purpose, object-oriented programming language** with **dynamic semantics**.
- **High-level:** It handles low-level details like memory management automatically so you can focus on solving problems.
- **General-purpose:** It is not tied to one niche; you can build web backends, data pipelines, AI systems, automation scripts, and desktop tools with it.
- **Object-oriented:** Everything in Python (numbers, text, functions) is treated as an "object" that bundles data and actions together, making it easy to organize large programs.
- **Dynamic semantics:** You don't have to lock down what kind of data a variable holds ahead of time—Python figures it out flexibly while the program runs.

---

### 3.4 Why Was Python Created (Guido van Rossum, 1991)?

**Everyday Analogy:**
In the late 1980s, programmers working on complex systems often had to choose between two frustrating extremes:
1. **System languages (like C):** Fast and powerful, but required hundreds of lines of tedious **boilerplate** (repetitive setup code) just to read a file or manage text.
2. **Shell scripts:** Quick to write for tiny tasks, but messy and painful to maintain once a program grew past a few dozen lines.

Guido van Rossum wanted a "sweet spot" language—something as clean and approachable as a teaching language, yet powerful enough to talk directly to the operating system.

**Technical History:**
- **Creator:** **Guido van Rossum**, a Dutch programmer working at **CWI** (Centrum Wiskunde & Informatica) in the Netherlands.
- **Timeline:** Guido began designing and implementing Python in **December 1989** as a hobby project over the Christmas holidays, drawing inspiration from the **ABC** teaching language. He released the first public version (**Python 0.9.0**) in **February 1991**.
- **The Name:** Python is *not* named after the snake! Guido was a big fan of the British comedy troupe **Monty Python's Flying Circus** and wanted a short, unique, slightly mysterious name. (That is why official Python tutorials often use `spam` and `eggs` instead of `foo` and `bar`!)

---

### 3.5 Python's Design Philosophy (The Zen of Python, `import this`)

**Everyday Analogy:**
Every great craftsperson works by a set of guiding principles—like a chef's rule to *"taste as you go"* or a carpenter's *"measure twice, cut once."* Python has its own built-in philosophy poem, tucked right inside the language itself as an Easter egg.

**Technical Definition:**
In 1999, long-time Python contributor **Tim Peters** distilled Guido's design principles into 19 aphorisms known as **The Zen of Python** (officially documented as **PEP 20**). You can print it anytime in Python by running:

```python
import this
```

Key lines from the Zen of Python include:
- *"Beautiful is better than ugly."*
- *"Explicit is better than implicit."*
- *"Simple is better than complex."*
- *"Complex is better than complicated."*
- *"Readability counts."*
- *"Errors should never pass silently. Unless explicitly silenced."*
- *"There should be one—and preferably only one—obvious way to do it."*

---

### 3.6 Readability, "Batteries Included", and One Obvious Way to Do It

Python's philosophy boils down to three practical superpowers:

1. **Readability First:**
   Code is written once, but read dozens or hundreds of times by you and your teammates. Python uses clean English-like keywords (`and`, `or`, `not`, `in`) and **indentation** (whitespace) instead of curly braces `{}` and semicolons `;`. Reading well-written Python feels almost like reading plain English.

2. **"Batteries Included":**
   **Everyday Analogy:** Imagine buying a toy robot on your birthday, opening the box, and discovering the batteries, screwdriver, and spare parts are *already inside*. You can play immediately without making a trip to the store.
   **Technical Meaning:** Python ships with a massive **Standard Library** out of the box. Without installing anything extra, Python can already read/write **JSON** and **CSV** files (common data formats), talk to web servers, handle dates and math, compress `.zip` files, run **unit tests** (automated checks for your code), and work with operating system paths.

3. **One Obvious Way to Do It:**
   Some languages (like Perl or Ruby) celebrate *"There's more than one way to do it,"* giving you five different syntaxes for the same loop. Python intentionally prefers **one clear, idiomatic way** to solve common problems. That makes it much easier for a beginner to read someone else's code and immediately understand what it is doing.

---

### 3.7 Python vs JavaScript vs Java vs C++

Different languages are optimized for different jobs, just like a kitchen has a chef's knife, a blender, a toaster, and a microwave.

| Feature | Python | JavaScript | Java | C++ |
| :--- | :--- | :--- | :--- | :--- |
| **Primary Niche** | Backend, AI/ML, Data, Scripting, DevOps | Web browsers (frontend) & Node.js backends | Enterprise backends, Android apps | Game engines, OS kernels, embedded, HFT |
| **Learning Curve** | Very gentle; clean, readable syntax | Moderate; quirky type rules & async patterns | Moderate-steep; verbose, strict boilerplate | Steep; manual memory & complex features |
| **Execution Model** | Bytecode-compiled (compact intermediate code) + interpreted (VM) | JIT-compiled (e.g., V8 — Chrome's fast JS engine) | Bytecode-compiled + JIT (JVM) | Ahead-of-time compiled to native machine code (direct CPU instructions) |
| **Typing** | Dynamic & Strong | Dynamic & Weak | Static & Strong | Static & Strong (with some unsafe casts) |
| **Raw Speed** | Slower for pure CPU loops (fast C libs compensate) | Fast (modern JIT engines) | Very fast (JVM JIT) | Blazingly fast (closest to hardware) |
| **Memory Management** | Automatic (reference counting + GC) | Automatic (garbage collection) | Automatic (garbage collection) | Manual / RAII (automatic cleanup tied to variable lifetimes) |

**Key Takeaway:** You do not choose Python because it has the fastest raw `for`-loop in the world. You choose Python because it maximizes **developer speed, clarity, and ecosystem power**—and when you *do* need C-level speed (like in AI or data science), Python libraries like NumPy and PyTorch run C/C++/CUDA (special graphics-card math) under the hood!

---

### 3.8 Python Enhancement Proposals and the PEP Process (PEP 1, PEP 8, PEP 20)

**Everyday Analogy:**
How do you update the rules of a sport like soccer or basketball without causing chaos? You do not let random players shout new rules mid-game. Instead, someone writes a formal proposal, referees and players debate it, and a governing committee votes on whether to adopt it.

**Technical Definition:**
A **PEP** (**Python Enhancement Proposal**) is a formal design document providing information to the Python community, or describing a new feature, process, or environment change for Python.

Every major feature in Python started as a PEP. Three foundational PEPs every Python developer should know:
- **PEP 1 — PEP Purpose and Guidelines:** The "meta-PEP" that explains how PEPs are written, reviewed, and categorized (**Standards Track** for language features, **Informational** for guidelines, **Process** for governance/procedures).
- **PEP 8 — Style Guide for Python Code:** The official rulebook for formatting Python code so everyone's code looks consistent (e.g., 4 spaces per indentation level, `snake_case` like `my_score` for functions/variables, `PascalCase` like `MyScore` for classes, blank lines around functions).
- **PEP 20 — The Zen of Python:** The 19 guiding design aphorisms we saw in Section 3.5.

---

### 3.9 Governance: The Python Software Foundation and the Steering Council

**Everyday Analogy:**
Think of Python like a major public library system:
- One organization owns the building, pays the electricity bill, runs community events, and raises funds (**the PSF**).
- A small board of senior librarians decides which new books belong in the core collection and how the catalog system evolves (**the Steering Council**).

**Technical Definition:**
- **Python Software Foundation (PSF):** A **501(c)(3) non-profit organization** founded in **2001**. The PSF holds the intellectual property rights to Python, manages the Python trademark, runs the **PyPI** package repository infrastructure, organizes **PyCon**, and funds community grants and core developer sprints.
- **Python Steering Council:** For nearly 30 years, Guido van Rossum served as Python's **BDFL** (*Benevolent Dictator For Life*), holding final say on language decisions. When Guido stepped down from that role in **2018**, the core developers adopted **PEP 13**, creating a **5-member elected Steering Council**. Elected after each major Python release, the Steering Council makes final decisions on PEPs, language direction, and core team governance.

---

### 3.10 The Python 2 to Python 3 Transition and Why It Mattered

**Everyday Analogy:**
Imagine a city built in 1900 whose main bridge was designed for horse-drawn carriages. By 2000, cars and trucks are getting stuck every day. You can keep patching potholes forever, or you can build a modern bridge next to it. For a while, drivers have to switch from the old bridge to the new one—annoying in the short term, essential for the next 50 years.

**Technical History:**
By the mid-2000s, **Python 2** had accumulated fundamental design flaws that could not be fixed without breaking old code:
1. **Text vs. Binary Data:** Python 2 mixed up human text and raw bytes (`str` vs `unicode`), causing notorious `UnicodeDecodeError` crashes whenever apps handled non-English characters or emojis.
2. **`print` was a statement, not a function:** `print "hello"` instead of `print("hello")`.
3. **Integer division:** In Python 2, `5 / 2` evaluated to `2` (silently chopping off `.5`), which surprised beginners and caused subtle math bugs.

**Python 3.0** was released in **December 2008** as a clean, deliberately **backwards-incompatible** upgrade:
- `str` became Unicode text by default; `bytes` became a separate type for raw binary data.
- `print()` became a normal function.
- `5 / 2` became `2.5` (true division), while `5 // 2` became explicit floor division (`2`).

Because millions of lines of Python 2 code existed in companies, Python 2.7 was supported alongside Python 3 for over a decade before reaching **End-of-Life (EOL) on January 1, 2020**. Today, **Python 3 is the only supported Python**—never use Python 2 for new projects.

---

### 3.11 The Annual Release Cycle and Support Windows

**Everyday Analogy:**
Just as smartphone makers release a new major OS version every autumn and promise security updates for 5 years, Python follows a predictable calendar so companies can plan upgrades calmly.

**Technical Definition:**
Under **PEP 602** (adopted starting with Python 3.9 in October 2020):
- **Annual Cadence:** A new major feature release (e.g., `3.11`, `3.12`, `3.13`, `3.14`) arrives **every October**.
- **Support Window (5 Years Total):**
  - **Full Bugfix Support:** The first **2 years** (for Python 3.13+, extended from 1.5 years in 3.9–3.12) receive regular bugfix releases (`3.13.1`, `3.13.2`, etc.).
  - **Security-Only Fixes:** The remaining **3 years** receive source-only security patches for critical vulnerabilities.
  - **End-of-Life (EOL):** After 5 years, that version receives no more updates and should be retired.

---

### 3.12 Interpreted vs Compiled vs Bytecode-Compiled Languages

**Everyday Analogy:**
Suppose you have a cookbook written in French, and you only speak English:
1. **Compiled Language (like C / C++):** A translator translates the *entire* French cookbook into an English cookbook ahead of time. Once translated, you can read and cook from the English book at full speed without needing the translator around anymore.
2. **Purely Interpreted Language:** A translator stands next to you in the kitchen, reads one French sentence at a time, translates it aloud, and waits for you to do it before reading the next line. Easy to start, slower to finish.
3. **Bytecode-Compiled Language (like Python / Java):** A translator quickly converts the French cookbook into concise, standardized **kitchen shorthand** (diagrams and symbols). Then a fast kitchen assistant (the **Virtual Machine**) reads that shorthand and executes it.

**Technical Definition:**
- **Compiled:** Source code is translated ahead-of-time (AOT) by a compiler into **native machine code** specific to a CPU architecture (e.g., x86_64 or ARM64).
- **Interpreted:** Source code is executed directly by an interpreter program without producing a standalone native binary.
- **Bytecode-Compiled (Python's Reality):** Python is **both compiled and interpreted**! When you run a `.py` file, the Python interpreter *first* compiles your source code into platform-independent **bytecode** (often cached in `__pycache__/*.pyc` files). Then the **Python Virtual Machine (PVM)** interprets and executes that bytecode instruction by instruction. (We will inspect real Python bytecode in [Chapter 4](./ch04-understanding-the-python-interpreter.md)!)

```mermaid
flowchart LR
    A["your_code.py"] --> B["Compiler"]
    B --> C["Bytecode (.pyc)"]
    C --> D["CPython VM"]
    D --> E["CPU"]
```

---

### 3.13 Dynamically Typed vs Statically Typed Languages

**Everyday Analogy:**
Imagine moving boxes:
- **Statically Typed (Java, C++):** You must write `"BOOKS ONLY"` on a box in permanent marker *before* putting anything inside. If you later try to put a toaster in that box, the warehouse supervisor stops you at the door before moving day even begins.
- **Dynamically Typed (Python, JavaScript):** Boxes are just unlabeled sticky notes attached to items. You can stick the label `item` onto a book, and five minutes later peel that sticky note off and stick it onto a toaster. Nobody checks what `item` points to until you actually try to use it.

**Technical Definition:**
- **Statically Typed:** Variable types are declared (or inferred) and checked at **compile time**, before the program runs.
- **Dynamically Typed:** **Variables do not have fixed types—values (objects) have types.** A variable name is simply a reference (a label) bound to an object in memory, and type checks happen at **runtime** when operations are performed.

---

### 3.14 Strong vs Weak Typing (Why Python Is Strongly and Dynamically Typed)

Beginners often confuse **dynamic** with **weak** typing. They are two completely separate axes!

**Everyday Analogy:**
- **Weak Typing (JavaScript, PHP):** Imagine asking a clerk to add *"the word '5'"* and *the number 2*. A weakly typed clerk guesses what you meant and hands you `"52"` (text)—or if you ask to subtract, guesses `3` (a number)! Helpful sometimes, horrifyingly buggy other times.
- **Strong Typing (Python):** A strongly typed clerk refuses to guess when two things do not belong together. If you ask Python to add the text `"5"` and the number `2`, Python stops immediately and says: *"TypeError: I cannot add text and a number unless you explicitly convert one of them."*

**Technical Definition:**
- **Weak Typing:** The language performs implicit, automatic type coercion across unrelated types.
- **Strong Typing:** Every object has a well-defined type, and the language forbids operations between incompatible types unless you explicitly convert them (e.g., `int("5") + 2` or `"5" + str(2)`).

**Why Python is Both:**
Python is **dynamically typed** (you don't declare `int x = 5;`—you just write `x = 5`, and `x` can later point to `"hello"`) **AND strongly typed** (`"5" + 2` raises a `TypeError` rather than silently producing `"52"`).

---

### 3.15 Python Use Cases

Python's "batteries included" standard library and massive third-party ecosystem make it a powerhouse across almost every modern tech field:

1. **Backend Web Development:** Powering APIs, web apps, and microservices with **FastAPI**, **Django**, and **Flask** (used by Instagram, Spotify, Dropbox, Reddit).
2. **Data Science & Analytics:** Cleaning, analyzing, and visualizing massive datasets with **pandas**, **Polars**, **NumPy**, and **Matplotlib**.
3. **AI, Machine Learning & GenAI:** The undisputed #1 language for AI—**PyTorch**, **TensorFlow**, **scikit-learn**, **Hugging Face**, **LangChain**, and LLM APIs.
4. **Automation & Scripting:** Renaming 10,000 files, scraping web pages, automating Excel reports, and replacing fragile shell scripts.
5. **DevOps & Cloud Infrastructure:** Writing CI/CD tooling, cloud automation SDKs (**boto3** for AWS), **Ansible**, and server monitoring scripts.
6. **Education:** Used by top universities (MIT, Stanford, UC Berkeley) as the #1 introductory programming language because students learn logic instead of fighting syntax.

---

## 4. How It Works Under the Hood

When you run a simple Python file like `hello.py`, Python performs a mini two-stage pipeline behind the scenes:

```
+---------------+      Compile       +------------------+     Execute      +---------------------+
|  hello.py     | -----------------> |  Bytecode (.pyc) | ---------------> | Python Virtual      |
| (Human text)  |   (Syntax check)   | (Compact ops)    |  (Runtime loop)  | Machine (CPython)   |
+---------------+                    +------------------+                  +---------------------+
```

1. **Source Code (`hello.py`):** You write readable instructions like `print(2 + 3)`.
2. **Compilation to Bytecode:** Python checks your grammar (syntax). If valid, it compiles your code into low-level **bytecode** instructions (such as `LOAD_CONST`, `BINARY_OP`, `CALL`). Notice this happens automatically—you do not run a separate compiler command.
3. **Execution on the Virtual Machine:** The **Python Virtual Machine (PVM)** reads each bytecode instruction and asks the computer's CPU/OS to carry it out. Because types are checked *during* this step (dynamic typing), if you try `"5" + 2`, the PVM catches the mismatch at runtime and raises a `TypeError`.

---

## 5. Step-by-Step Code Examples

Let's see these concepts in action with real Python code.

### Your First 10 Seconds of Python
If you want to try these right now, open any online Python **REPL** (interactive playground) or—once you install Python in [Chapter 3](./ch03-installing-and-configuring-python.md)—type `python` in your terminal and press Enter, or save the code in a `.py` file:

```python
print("Hello, world!")  # Output: Hello, world!
```
`print(...)` is a built-in Python function that displays whatever you put inside the parentheses on the screen.

### Example 1: Readability & The Zen of Python
```python
# Comments start with '#' — Python ignores them, humans read them.
import this  # Prints Tim Peters's "Zen of Python" (PEP 20)
```

### Example 2: Dynamic Typing (Variables are Labels)
```python
# Step 1: Bind the label 'score' to the integer object 100
score = 100
print(type(score))  # Output: <class 'int'>

# Step 2: Rebind the same label 'score' to a text string object
score = "Perfect!"
print(type(score))  # Output: <class 'str'>
```
Notice we never wrote `int score` or `str score`. The type belongs to the object (`100` or `"Perfect!"`), not the variable name `score`.

### Example 3: Strong Typing (No Silent Guesswork)
```python
price_text = "50"
tax = 5

# This would FAIL in Python with:
# TypeError: can only concatenate str (not "int") to str
# total = price_text + tax

# Instead, Python requires explicit conversion:
total = int(price_text) + tax
print(total)  # Output: 55
```

### Example 4: "Batteries Included" (Standard Library Power)
Without installing *any* third-party packages, Python can work with JSON, dates, and math right out of the box:
```python
import datetime
import json

today = datetime.date.today()
user = {"name": "Ada", "joined": str(today)}

# Convert Python dictionary to a JSON string
json_text = json.dumps(user)
print(json_text)
# Output (example): {"name": "Ada", "joined": "2026-12-11"}
```

---

## 6. Common Beginner Mistakes

1. **Confusing "Dynamic Typing" with "No Types":**
   - *Mistake:* Thinking Python does not care about types because you don't write `int` or `str` before variables.
   - *Reality:* Every single value in Python has a strict type (`int`, `str`, `float`, `list`), and Python enforces type rules strictly at runtime.
2. **Mixing up Python 2 and Python 3 syntax from old tutorials:**
   - *Mistake:* Writing `print "Hello"` without parentheses because of a 2012 blog post.
   - *Reality:* In Python 3, `print()` is a function and *must* have parentheses: `print("Hello")`.
3. **Ignoring Indentation:**
   - *Mistake:* Mixing tabs and spaces, or randomly indenting lines.
   - *Reality:* In Python, indentation defines code blocks! Use **4 spaces per indentation level** (PEP 8) consistently.
4. **Assuming Python is "just a slow scripting language":**
   - *Mistake:* Dismissing Python for serious backend or AI work.
   - *Reality:* Python is the orchestration layer for the world's fastest C/C++/CUDA libraries, and developer productivity is often far more valuable than raw CPU cycles.

---

## 7. Real-World Usage

- **Backend Engineering:** Companies like **Instagram** and **Spotify** use Python backends to serve hundreds of millions of users, relying on PEP 8 style guidelines and automated linters so hundreds of engineers can read each other's code effortlessly.
- **AI & GenAI Systems:** Modern LLM backends and agentic workflows (like FastAPI services calling PyTorch or OpenAI/Gemini SDKs) are overwhelmingly written in Python because of its readability and unmatched AI library ecosystem.
- **Enterprise Upgrades:** Engineering teams track Python's **5-year annual release cycle** (e.g., migrating from Python 3.9 to 3.12 or 3.13) using automated tools so they stay within active security support windows.

---

## 8. Quick Cheat Sheet

| Concept | Key Idea / Analogy | Python Fact |
| :--- | :--- | :--- |
| **Programming** | Step-by-step recipe for a literal computer | Unambiguous instructions |
| **Python Origin** | Guido van Rossum (CWI, 1989–1991) | Named after *Monty Python's Flying Circus* |
| **Zen of Python** | Design philosophy poem | **PEP 20** (`import this`) |
| **Style Guide** | Formatting & naming rules | **PEP 8** (4 spaces, `snake_case`) |
| **PEP Process** | Formal rules for evolving Python | Defined in **PEP 1** |
| **Governance** | Non-profit owner + technical board | **PSF** (non-profit) + **5-member Steering Council** |
| **Python 2 → 3** | Fixed Unicode, `print()`, division | Python 2.7 EOL: **Jan 1, 2020** |
| **Release Cycle** | Predictable annual updates | New release every **October**; **5-year** support (PEP 602) |
| **Execution Model** | Shorthand + kitchen assistant | **Bytecode-compiled** + **interpreted** by VM |
| **Typing System** | Unlabeled sticky notes + strict clerk | **Dynamic** (runtime) + **Strong** (no silent coercion) |

---

## 9. Practice Exercises

1. **Analogy Check:** Explain in 2–3 sentences to a non-technical friend the difference between *dynamic typing* and *weak typing*, using an everyday example.
2. **PEP Detective:** What do **PEP 1**, **PEP 8**, and **PEP 20** each cover? Write one sentence for each without looking back at the cheat sheet.
3. **Predict the Output:** Look at the two snippets below and predict what happens when Python runs them:
   - Snippet A:
     ```python
     x = 10
     x = "ten"
     print(x)
     ```
   - Snippet B:
     ```python
     a = "10"
     b = 5
     print(a + b)
     ```
4. **Python 2 vs 3:** Spot the two Python 2 bugs in this legacy snippet and rewrite it for Python 3:
   ```python
   print "Half of 5 is:"
   print 5 / 2  # Expected 2.5
   ```

*(Answers: 3A prints `ten`; 3B raises `TypeError`; 4: `print("Half of 5 is:")` and `print(5 / 2)` works natively in Python 3!)*

---

## 10. Mastery Checkpoint

Before moving on to [Chapter 2: Interpreters, Implementations and Runtimes](./ch02-interpreters-implementations-runtimes.md), verify that you can confidently answer **yes** to every item below:

- [ ] I can explain what programming and a programming language are to someone who has never coded.
- [ ] I know who created Python, when it was released, and what "batteries included" means.
- [ ] I know what PEPs are and can distinguish **PEP 1**, **PEP 8**, and **PEP 20**.
- [ ] I understand the roles of the **PSF** and the **Steering Council**.
- [ ] I know why Python 3 replaced Python 2 and how Python's annual 5-year release cycle works.
- [ ] I can explain why Python is **bytecode-compiled**, **dynamically typed**, and **strongly typed**.
