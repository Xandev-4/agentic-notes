# Chapter 3: Installing and Configuring Python

> **Phase 0 — Python Environment and Development Foundations**
> **Goal:** Install Python safely without breaking your operating system, understand how your computer finds and runs Python, master the different ways to execute Python code, and choose a comfortable code editor.
>
> **New to the terminal?** Jump to [Chapter 5: Terminal Fundamentals](./ch05-terminal-fundamentals.md) first so commands like `echo $PATH` and `cd` make total sense!

---

## 1. Introduction

Imagine buying a brand-new power drill. Before you can build a bookshelf, you need to know which drill bits fit, how to plug it in safely without tripping the house circuit breaker, and which switch makes it spin forward versus backward.

Installing and configuring Python is that exact step for software development. Beginners often get stuck before writing a single line of code—not because Python is hard, but because they accidentally install two different versions, type `python` when their computer only knows `python3`, or install packages into the wrong place and break an operating system tool.

By the end of this chapter, you will know how Python versions are released and retired, which installation method to pick, why you should never build projects on your OS's built-in Python, how your terminal finds the `python` program, and how to run Python interactively, as scripts, and with helpful diagnostic flags.

---

## 2. Prerequisites

Before starting this chapter, you should have:
- Completed [Chapter 1: Introduction to Python](./ch01-introduction-to-python.md) (knowing what Python is and Python 2 vs Python 3).
- Completed [Chapter 2: Interpreters, Implementations and Runtimes](./ch02-interpreters-implementations-runtimes.md) (understanding that CPython is the standard reference interpreter).
- Access to a terminal (Terminal on macOS/Linux, or PowerShell / Windows Terminal on Windows). Don't worry if you aren't a terminal expert yet—we cover terminal fundamentals in depth in [Chapter 5](./ch05-terminal-fundamentals.md).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Python Release Lines (Feature, Bugfix, Security-Only, End-of-Life)

**Everyday Analogy:**
Think of Python like a car model—say, the "Python Sedan." Every year, the manufacturer releases a new model year (3.11, 3.12, 3.13, 3.14). While a model is brand new, they might add new features during development. Once it's sold to the public, they only fix defects ("bugfixes") for a while, then later only recall dangerous safety issues ("security-only"), and eventually stop supporting that model year altogether ("end-of-life").

**Technical Definition:**
Python follows an annual release cadence (defined in PEP 602 (updated) / PEP 719 for 3.13, with PEP 745 for 3.14 and PEP 790 for 3.15) with `MAJOR.MINOR.MICRO` version numbers (e.g., `3.13.2`). Each minor release (`3.11`, `3.12`, `3.13`, etc.) is a **release line** (or branch) that moves through four lifecycle stages:

| Lifecycle Stage | Duration (Typical) | What Changes Are Allowed? | Should You Use It? |
| :--- | :--- | :--- | :--- |
| **Feature (Pre-release / Main)** | ~1 year before `.0` | New language features, syntax, and standard library modules (alpha, beta, release candidate). | Only for testing upcoming features; never for production. |
| **Bugfix** | ~1.5 to 2 years | No new features. Only bug fixes and security patches, released as micro updates (`.1`, `.2`, `.3`). | **Yes!** Ideal for new projects and active development. |
| **Security-Only** | ~3 to 3.5 years | Source-only releases fixing critical security vulnerabilities. No general bugfixes or official binary installers. | Existing production apps that haven't upgraded yet. |
| **End-of-Life (EOL)** | Permanent | **Nothing.** Zero patches, even for severe security holes. | **Never** for new projects. Upgrade away immediately. |

*Note:* Starting with Python 3.13 (PEP 602 (updated) / PEP 719), the Python core team extended the bugfix phase to 2 years and security-only phase to 3 years (5 years total support per release line). You can always check the exact dates at [devguide.python.org/versions](https://devguide.python.org/versions/).

---

### 3.2 Installing Python: `python.org`, `uv`, `pyenv`, System Packages, or `conda`

**Everyday Analogy:**
There are many ways to get water into your house: a city pipe, a bottled water delivery, a well, or a filtration pitcher. All give you water, but some are easier to maintain or better suited for specific needs.

**Technical Overview of Installation Methods:**

1. **`uv python install` (Modern Recommended Workflow):**
   - `uv` is an ultra-fast Python package and project manager written in Rust by Astral.
   - Running `uv python install 3.13` downloads standalone, pre-built CPython binaries (managed via `python-build-standalone`) in seconds—no C compiler needed.
   - It automatically manages multiple Python versions cleanly without touching your operating system's files.
2. **Official `python.org` Installers:**
   - Graphical `.pkg` (macOS) or `.exe` (Windows) installers from [python.org/downloads](https://www.python.org/downloads/).
   - Great for complete beginners on Windows or macOS who want a single, official, point-and-click installation.
   - *Tip for Windows users:* Always check the **"Add python.exe to PATH"** checkbox during installation, and use the `py` launcher.
3. **`pyenv` (macOS / Linux Version Manager):**
   - A classic tool for switching between multiple Python versions per project or globally.
   - Unlike `uv`, `pyenv` usually **compiles Python from C source code** (building the Python program from its raw C-language blueprints) on your machine, which takes several minutes and requires system build dependencies (like `gcc`—the standard C compiler that turns C code into a runnable program—plus `openssl` and `zlib` headers).
4. **OS System Packages (`apt`, `dnf`, `pacman`, Homebrew):**
   - Linux distributions (`sudo apt install python3`) and macOS Homebrew (`brew install python`) provide Python through the OS package manager.
   - **Caution:** OS packages are primarily designed to support OS utilities (especially on Linux), and Homebrew upgrades Python automatically when other tools depend on it—which can silently break your virtual environments!
5. **`conda` / `mamba` / Miniforge:**
   - Popular in data science and scientific computing because it manages both Python *and* non-Python C/C++/Fortran libraries (like CUDA, HDF5, or BLAS) in isolated environments.
   - For general backend web development and CLI tools, `uv` is lighter, faster, and aligns directly with Python standards (`pyproject.toml`, PyPI).

---

### 3.3 Why You Must Not Build Projects on the OS System Python

**Everyday Analogy:**
Imagine your car's engine computer has a USB port for the mechanic to update braking software. You wouldn't plug your phone charger, a mini-fridge, and a disco ball into that same diagnostic circuit—if you overload or alter it, your brakes stop working!

**Technical Explanation:**
On Linux (Ubuntu, Debian, Fedora, RHEL) and macOS, the operating system itself relies on a built-in **system Python** (often `/usr/bin/python3`) to run critical OS tasks—package managers (`apt`, `dnf`), system scripts, and desktop tools.

If you install third-party libraries directly into the system Python (especially with `sudo pip install ...`):
- **Dependency Conflicts:** Your web app might need `requests==2.32.0`, while an OS utility breaks unless `requests==2.25.1` is installed.
- **Permission & OS Corruption:** Overwriting system-managed packages can break your package manager or prevent OS updates.
- **PEP 668 Protection:** Modern Linux distros (Ubuntu 23.04+, Debian 12+, Fedora 38+) enforce **PEP 668** (`EXTERNALLY-MANAGED` marker file). If you try `pip install` into the system Python, Python intentionally blocks you with `error: externally-managed-environment` to protect your OS!

**The Golden Rule:** Leave the system Python alone. Always use a dedicated user-installed Python (via `uv` or `python.org`) combined with a **virtual environment** (covered in Chapter 6) for every project.

---

### 3.4 `python` vs `python3` vs the `py` Launcher on Windows

**Everyday Analogy:**
In a family where both the grandfather and the grandson are named "John," people say "Old John" or "Young John" to avoid confusion. Similarly, because Python 2 and Python 3 existed side-by-side for over a decade, systems needed clear names to tell them apart.

**Technical Breakdown:**
- **`python`:** Historically pointed to Python 2 on Linux/macOS. On modern systems without Python 2, `python` might either not exist (`command not found`) or point to Python 3 (inside a virtual environment, `python` *always* works and points to that environment's Python!).
- **`python3`:** Explicitly asks for Python 3 (PEP 394). This is the standard command on macOS and Linux outside of virtual environments.
- **`py` (Windows Python Launcher — PEP 397):**
  - Windows doesn't rely on `python3` symlinks (symbolic links, which act like file shortcuts) the same way Unix does. Instead, the `python.org` Windows installer installs `py.exe` into `C:\Windows\`, which is always on your `PATH`.
  - Running `py` launches the latest installed Python 3.
  - Running `py -3.12` launches Python 3.12 specifically!
  - Running `py -0` (or `py --list`) lists every Python version installed on your Windows machine.

---

### 3.5 Understanding the `python` Executable and `sys.executable`

**Everyday Analogy:**
If you ask a chef "Which kitchen are you cooking in right now?", they can point to the exact address of the building. Inside Python, `sys.executable` is Python pointing to the exact file on your hard drive that is currently running your code.

**Technical Explanation:**
When you type `python3` in your terminal, you aren't invoking magic—you are running a concrete binary executable file on disk (for example, `/usr/local/bin/python3` on macOS/Linux, or `C:\Users\Alice\AppData\Local\Programs\Python\Python313\python.exe` on Windows).

Inside any Python session, the standard library `sys` module exposes `sys.executable`:
- It returns a string containing the **absolute path** to the Python interpreter binary currently executing the code.
- Why does this matter? When you have multiple Python versions or virtual environments installed, `sys.executable` is the ultimate source of truth for answering: *"Wait, which Python am I actually running right now?"*

---

### 3.6 `PATH` and Environment Variables

**Everyday Analogy:**
Imagine you tell a friend, "Call Mom!" How do they know which number to dial? They look up "Mom" in their phone's Contacts list, checking entries from top to bottom. Your operating system's `PATH` is that Contacts list for terminal commands.

**Technical Explanation:**
- **Environment Variables** are key-value pairs stored by your operating system shell that configure how programs behave (e.g., `HOME`, `USER`, `LANG`, `PYTHONPATH`).
- **`PATH`** is a special environment variable containing an ordered list of directory paths (separated by `:` on macOS/Linux, and `;` on Windows).
- When you type `python3` and press Enter, the shell searches each directory in `PATH` **from left to right** until it finds an executable file named `python3`. The **first match wins**!
- You can print your full `PATH` with `echo $PATH` (macOS/Linux) or `$env:PATH` (Windows PowerShell), and inspect which executable wins using:
  - macOS / Linux: `which python3` (or `type -a python3` to see all matches)
  - Windows PowerShell: `Get-Command python` (or `where.exe python` in CMD)

```mermaid
flowchart LR
    Cmd["Type: python"] --> Dir1["1. .venv/bin"]
    Dir1 -->|"Not found"| Dir2["2. /opt/homebrew/bin"]
    Dir2 -->|"Found! First match wins"| Exec["Run /opt/homebrew/bin/python"]
    Dir2 -.->|"Skipped"| Dir3["3. /usr/bin"]
```

---

### 3.7 Checking Versions (`python --version`, `sys.version_info`)

**Everyday Analogy:**
Checking the software version on your phone in Settings tells you whether you can run the latest apps. Checking Python's version tells you which syntax and features are available.

**Technical Explanation:**
1. **From the Terminal:**
   - `python3 --version` (or `py --version` on Windows, or `-V`) prints a human-readable string like `Python 3.13.2`.
   - `python3 -VV` (or `py -VV` on Windows; two capital Vs) prints even more detail: the exact build date, compiler, and architecture.
2. **From Inside Python Code:**
   - `sys.version` gives the detailed version string.
   - `sys.version_info` gives a structured **named tuple** (an ordered group of values where each item also has a readable name like `major` or `minor`): `(major=3, minor=13, micro=2, releaselevel='final', serial=0)`.
   - Because `sys.version_info` is a tuple, you can safely compare it in code:
     ```python
     import sys
     if sys.version_info < (3, 11):
         raise RuntimeError("This project requires Python 3.11 or newer!")
     ```
     *(Here, `raise RuntimeError(...)` intentionally stops the program with a clear error message if the Python version is too old.)*
   *(Never compare version strings like `"3.10" > "3.9"`—alphabetically, `"3.10"` is actually LESS than `"3.9"` because `'1' < '9'`!)*

---

### 3.8 Running Code with `python file.py`, `python -m module`, and `python -c`

**Everyday Analogy:**
There are three ways to play music on a stereo: insert a CD (`file.py`), tune into a built-in radio station (`-m module`), or hum a quick 5-second tune into a microphone (`-c`).

**Technical Breakdown:**
1. **`python file.py` (Run a Script File):**
   - Reads and executes the Python file at that path from top to bottom.
   - Adds the directory containing `file.py` to `sys.path` (where Python searches for imports).
2. **`python -m module` (Run a Module as a Script):**
   - Tells Python: *"Search `sys.path` for a module or package named `module` and run it as the main program."*
   - **Why is this huge?**
     - Running `python -m pip install requests` guarantees you are running `pip` inside *that exact Python interpreter*, avoiding the classic mistake where `pip` installs into Python A while `python` runs Python B!
     - Useful built-in modules you can run with `-m`: `python -m http.server`, `python -m venv .venv`, `python -m unittest`, `python -m json.tool`.
3. **`python -c "code"` (Execute a Command String):**
   - Runs a short snippet of Python code directly from the command line without creating a file.
   - Great for quick one-liners, shell scripts, or inspecting an environment (e.g., `python -c "import sys; print(sys.executable)"`).

---

### 3.9 The REPL and the Modern Interactive REPL

**Everyday Analogy:**
Writing a script file is like writing a full letter and mailing it. Using the **REPL** is like having a live text-message conversation with Python—you type one line, and Python answers immediately.

**Technical Explanation:**
**REPL** stands for **Read-Eval-Print Loop**:
1. **Read** the line of Python code you typed.
2. **Eval**uate (execute) it.
3. **Print** the result to the screen (and store the last non-`None` result in the special variable `_`).
4. **Loop** back and wait for your next line.

You start the REPL by typing `python3` (or `py` on Windows) with no arguments. You see the `>>>` primary prompt (and `...` continuation prompt for indented blocks). You exit with `exit()`, `quit()`, or `Ctrl+D` (macOS/Linux) / `Ctrl+Z` then `Enter` (Windows).

**The Modern Interactive REPL (Python 3.13+):**
Historically, Python's built-in REPL was bare-bones. Starting in **Python 3.13** (PEP 762 / PyREPL), CPython shipped a brand-new, pure-Python interactive shell by default with:
- **Colorized output** and syntax-aware tracebacks.
- **True multi-line editing** (press Up/Down arrows to edit an entire `for` loop or function instead of one line at a time).
- **Direct commands** without parentheses: type `exit`, `help`, or `clear` directly!
- **Paste mode (`F3`)** so pasting indented code doesn't break formatting, and **history browser (`F2`)**.

---

### 3.10 IPython and Jupyter, and When Not to Use Notebooks

**Everyday Analogy:**
If the standard REPL is a pocket calculator, **IPython** is a graphing calculator, and **Jupyter Notebook** is a lab binder where you mix math formulas, graphs, and handwritten notes on the same page.

**Technical Explanation:**
- **IPython:** An enhanced third-party interactive shell (`pip install ipython`) with rich syntax highlighting, tab completion, `%magic` commands (like `%timeit`), and easy inspection (`obj?`).
- **Jupyter Notebooks (`.ipynb`):** A browser-based interactive document made of **cells** (code cells + Markdown text cells + inline charts/tables). It runs an IPython kernel behind the scenes.

**When to Use Notebooks:**
- Exploratory data analysis (EDA), data visualization, machine learning experiments, and interactive teaching/tutorials.

**When NOT to Use Notebooks:**
- **Production backend services, APIs, CLI tools, or reusable libraries.**
- *Why?* Notebooks allow **out-of-order execution** (you can run cell 5, edit cell 2, run cell 8—leaving hidden state that is impossible to reproduce), store output/JSON metadata that creates messy `git diff`s (comparisons showing what changed in your code between saves), and encourage monolithic scripts instead of clean, testable `.py` modules.

---

### 3.11 Interactive vs Script Execution and `if __name__ == "__main__"`

**Everyday Analogy:**
Think of a Swiss Army Knife. When you hold it in your hand, you can open the main blade and use it directly. When it's packed inside a toolkit alongside other gear, you don't want the blade to snap open automatically just because someone opened the box!

**Technical Explanation:**
Every Python file (module) has a built-in special variable called `__name__`. Python sets its value automatically depending on **how** the file is used:
- **If you run the file directly** (`python my_tool.py` or `python -m my_tool`): Python sets `__name__` to `"__main__"`.
- **If another file imports it** (`import my_tool`): Python sets `__name__` to `"my_tool"` (the module's name).

By putting your startup/CLI code inside:
```python
def greet(name: str) -> str:
    return f"Hello, {name}!"

if __name__ == "__main__":
    print(greet("World"))
```
You get the best of both worlds:
1. Running `python my_tool.py` executes `print(greet("World"))`.
2. Importing `my_tool` in another script or test file gives access to `greet()` **without** unexpectedly running the script's main program!

---

### 3.12 Useful Interpreter Flags (`-i`, `-u`, `-O`, `-X dev`, `-W error`, `-X importtime`)

**Everyday Analogy:**
Flags are like special modes on a camera: "night mode," "sports mode," or "grid overlay." You still take a photo with the same camera, but the flags change how it behaves.

**Technical Reference:**

| Flag | Full Meaning | What It Does | When to Use It |
| :--- | :--- | :--- | :--- |
| `-i` | Interactive after script | Runs `script.py`, then drops you straight into the REPL with all variables still alive. | Debugging a script by inspecting its variables after it finishes or crashes. |
| `-u` | Unbuffered stdout/stderr | Forces `print()` and error output to appear immediately instead of waiting in a memory buffer. | Viewing live logs in Docker containers, CI pipelines, or redirected files. |
| `-O` | Optimize (basic) | Strips `assert` statements and sets `__debug__ = False` (writes `.opt-1.pyc` bytecode). | Rarely needed in dev; never rely on `assert` for real security/validation! |
| `-X dev` | Python Development Mode | Enables extra runtime checks: resource warnings, debug hooks, faulthandler, and default warnings. | Catching subtle bugs (unclosed files, deprecated APIs) during development. |
| `-W error` | Warnings as Errors | Turns Python `Warning` messages (like `DeprecationWarning`) into hard exceptions. | Testing in CI to ensure your code stays clean and future-proof. |
| `-X importtime` | Import Timing | Prints a tree showing how many microseconds every `import` statement took. | Diagnosing why a CLI tool or server starts up slowly. |

---

### 3.13 Choosing an Editor (VS Code, PyCharm, Neovim Awareness)

**Everyday Analogy:**
You *can* write a novel in Windows Notepad, just like you *can* write Python in a plain text editor. But a real code editor is like a word processor with spell-check, grammar hints, and an outline sidebar—it catches typos before you even run the code.

**Top Choices for Python:**
1. **VS Code (with the official Microsoft Python extension):**
   - Free, lightweight, and the most popular choice across the industry.
   - Gives you syntax highlighting, intelligent autocomplete (Pylance), integrated terminal, visual debugger, and automatic virtual environment selection.
2. **PyCharm (Community / Professional):**
   - A full-featured Python IDE (Integrated Development Environment) by JetBrains.
   - Understands deep project structure out of the box—amazing refactoring tools, test runner, and debugger with minimal setup.
3. **Neovim (Terminal-based Editor):**
   - Ultra-fast, keyboard-driven editor that runs right inside your terminal (great over SSH on remote servers).
   - Has a steep learning curve for beginners, so it's fine to start with VS Code or PyCharm and explore Neovim later once you're comfortable.

---

## 4. How It Works Under the Hood

Let's trace what actually happens in the 50 milliseconds after you type `python3 app.py` and hit **Enter**:

```
  You type: python3 app.py
         │
         ▼
  1. Shell scans $PATH left-to-right
         │  (/usr/local/bin/python3? Found!)
         ▼
  2. OS launches the CPython binary
         │  (sets sys.executable = "/usr/local/bin/python3")
         ▼
  3. Interpreter parses flags (-u, -O, -X dev, -W error)
         │
         ▼
  4. Interpreter initializes sys.path & site packages
         │  (adds script's directory to sys.path[0])
         ▼
  5. Sets __name__ = "__main__" and runs app.py
```

Key insight: Notice that **nothing is magic**. Your shell simply finds an executable file using `PATH`, passes your flags and filename as command-line arguments, and CPython takes over from there.

---

## 5. Step-by-Step Code Examples

### Example 1: Inspecting Your Exact Python Environment

Run this one-liner with `-c` to see which Python executable you are using and its structured version (on Windows PowerShell, use `py` instead of `python3`):

```bash
python3 -c "import sys; print('Executable:', sys.executable); print('Version:', sys.version_info)"
```

Expected output (paths vary by OS):
```text
Executable: /usr/local/bin/python3
Version: sys.version_info(major=3, minor=13, micro=2, releaselevel='final', serial=0)
```

### Example 2: Comparing `python file.py` vs `import` with `__name__ == "__main__"`

Create a file called `calculator.py`:

```python
# calculator.py

def add(a: int, b: int) -> int:
    """Return the sum of two integers."""
    return a + b

print(f"[Top-level] calculator.py loaded with __name__ = {__name__!r}")

if __name__ == "__main__":
    print("[Main block] Running directly! 2 + 3 =", add(2, 3))
```

1. **Run it directly:**
   ```bash
   python3 calculator.py
   ```
   Output:
   ```text
   [Top-level] calculator.py loaded with __name__ = '__main__'
   [Main block] Running directly! 2 + 3 = 5
   ```

2. **Import it from `-c`:**
   ```bash
   python3 -c "import calculator; print('Imported add(10, 5):', calculator.add(10, 5))"
   ```
   Output:
   ```text
   [Top-level] calculator.py loaded with __name__ = 'calculator'
   Imported add(10, 5): 15
   ```
   Notice that `[Main block]` did **not** run when imported!

### Example 3: Using Interpreter Flags (`-i`, `-X importtime`, `-W error`)

1. **Measure import time of `json`:**
   ```bash
   python3 -X importtime -c "import json"
   ```
   You'll see a table of `self [us] | cumulative | imported package` showing exact microseconds spent importing `json` and its sub-modules.

2. **Turn a deprecation warning into an error:**
   ```bash
   python3 -W error -c "import warnings; warnings.warn('Old API', DeprecationWarning)"
   ```
   Instead of just printing a warning and continuing, Python raises `DeprecationWarning` and exits with an error code!

3. **Drop into interactive mode after running a script (`-i`):**
   ```bash
   python3 -i calculator.py
   ```
   Python runs `calculator.py` and then leaves you at `>>>` where you can immediately call `add(100, 200)`.

---

## 6. Common Beginner Mistakes

1. **Installing packages into the OS system Python (`sudo pip install ...`):**
   - *Problem:* Breaks OS tools or triggers PEP 668 `externally-managed-environment` errors.
   - *Fix:* Install Python via `uv` or `python.org`, and always create a virtual environment per project.
2. **Forgetting "Add python.exe to PATH" on Windows (or mixing up `python` and `python3`):**
   - *Problem:* Terminal says `'python' is not recognized as an internal or external command`.
   - *Fix:* Use the `py` launcher on Windows (`py --version`), or re-run the installer and check "Add python.exe to PATH".
3. **Having `pip` point to a different Python than `python`:**
   - *Problem:* You run `pip install rich`, it succeeds, then `python3 -c "import rich"` says `ModuleNotFoundError`!
   - *Fix:* Always run `python3 -m pip install rich` so `pip` uses the *exact* same interpreter.
4. **Using Jupyter Notebooks for backend applications:**
   - *Problem:* Hidden cell execution order causes "works on my machine" bugs and unreadable Git diffs.
   - *Fix:* Use notebooks for data exploration, then move reusable logic into clean `.py` modules.
5. **Forgetting `if __name__ == "__main__":`:**
   - *Problem:* Importing a helper function from another file accidentally launches the whole script or starts a web server.
   - *Fix:* Always guard script entry-point code inside `if __name__ == "__main__":`.

---

## 7. Real-World Usage

In professional Python backend engineering:
- **Local Development:** Engineers use `uv python install 3.13` (or `pyenv`) to match the exact Python version running in production, and open the project in VS Code or PyCharm with the virtual environment selected.
- **Docker & CI/CD Pipelines:** Containers run `python -u -m myapp` so logs stream immediately (`-u`) without buffering, and test suites run with `python -W error -m pytest` so deprecation warnings are caught months before a Python upgrade breaks production.
- **Performance Profiling:** When a CLI tool feels sluggish, engineers run `python -X importtime -m mycli` to spot heavy third-party libraries slowing down startup.

---

## 8. Quick Cheat Sheet

| Task | Command / Code | Notes |
| :--- | :--- | :--- |
| Check Python version (CLI) | `python3 --version` / `py -V` (Windows) | Use `-VV` for full build details |
| Check Python version (Code) | `sys.version_info` | Compare as tuple: `sys.version_info >= (3, 12)` |
| Inspect `PATH` variable | `echo $PATH` / `$env:PATH` (PowerShell) | Ordered list of command search folders |
| Find which executable runs | `which python3` / `Get-Command python` | Shows first match in `PATH` |
| Verify exact running binary | `python3 -c "import sys; print(sys.executable)"` | Use `py` on Windows |
| Install Python cleanly | `uv python install 3.13` | Fast, isolated, no compiler needed |
| Run a script file | `python3 app.py` / `py app.py` | Sets `__name__ == "__main__"` |
| Run a module as script | `python3 -m http.server` / `py -m http.server` | Guaranteed to use this Python's `sys.path` |
| Run a quick one-liner | `python3 -c "print(2 ** 10)"` / `py -c ...` | No file needed |
| Start interactive REPL | `python3` / `py` | Exit with `exit` (3.13+) or `Ctrl+D` / `Ctrl+Z` |
| Debug script interactively | `python3 -i app.py` / `py -i app.py` | Drops into REPL after script finishes |
| Stream unbuffered logs | `python3 -u app.py` / `py -u app.py` | Essential in Docker / CI |
| Catch hidden issues in dev | `python3 -X dev app.py` / `py -X dev app.py` | Enables extra warnings & debug hooks |
| Guard script entry point | `if __name__ == "__main__":` | Prevents execution on `import` |

---

## 9. Practice Exercises

1. **Locate Your Interpreter:**
   Open your terminal and run `python3 --version` (or `py --version` on Windows) and `python3 -c "import sys; print(sys.executable)"`. Write down whether it is a system Python (`/usr/bin/python3`) or a user-installed Python.
2. **Explore `PATH`:**
   Print your `PATH` variable (`echo $PATH` on macOS/Linux, `$env:PATH` in Windows PowerShell). Count how many directories are listed before your Python directory.
3. **Test the Modern REPL:**
   Launch `python3` with no arguments. Write a 3-line `for` loop (`for i in range(3): print(i)`), then use the Up arrow key to recall and edit it. Exit the REPL cleanly.
4. **Module Guard Experiment:**
   Create `greeter.py` with a function `hello(name)` and an `if __name__ == "__main__":` block. Run it once with `python3 greeter.py`, and once via `python3 -c "import greeter; print(greeter.hello('Python'))"`. Observe the difference.
5. **Flag Detective:**
   Run `python3 -X importtime -c "import pathlib"` and identify which sub-module took the most cumulative microseconds to import.

---

## 10. Mastery Checkpoint

Before moving on to [Chapter 4: Understanding the Python Interpreter](./ch04-understanding-the-python-interpreter.md), make sure you can confidently answer **yes** to every question below:

- [ ] Can I explain the difference between **feature**, **bugfix**, **security-only**, and **end-of-life** Python release lines?
- [ ] Do I know why I should **never** build projects or `sudo pip install` into the OS system Python?
- [ ] Can I explain what `PATH` does and how `sys.executable` tells me which Python is running?
- [ ] Do I know when to use `python file.py`, `python -m module`, and `python -c "code"`?
- [ ] Can I explain what `if __name__ == "__main__":` does and why almost every Python script uses it?
- [ ] Do I know at least three useful interpreter flags (`-i`, `-u`, `-X dev`, `-W error`, `-X importtime`) and when to use them?
