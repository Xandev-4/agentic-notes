# Phase 0, Chapter 5: Terminal Fundamentals

## 1. Introduction

If you have never programmed before, the black-and-white window filled with blinking text—called the **terminal**—can look intimidating, like something out of a 1990s hacker movie. In reality, it is simply a **text-based remote control** for your computer.

Instead of clicking folders with a mouse, you type short instructions like "show me what is in this folder" or "run my Python file." Every backend developer, data engineer, and DevOps engineer lives in the terminal because it is faster, repeatable, and works identically on remote servers that do not even have a mouse or monitor attached.

By the end of this chapter, you will be able to navigate your computer's file system, manage files, run Python scripts, understand how programs talk to each other using streams and exit codes, and know exactly which version of a command is actually running.

---

## 2. Prerequisites

Before starting this chapter, you should have:
- Completed Chapters 1–4 of Phase 0 (understanding how computers store files, basic Python installation, and how text files work).
- Access to a terminal application:
  - **macOS**: The built-in **Terminal** app (or iTerm2).
  - **Linux**: Your distribution's Terminal (e.g., GNOME Terminal, Konsole).
  - **Windows**: **Windows Terminal** with PowerShell or **WSL (Windows Subsystem for Linux)** (covered at the end of this chapter).

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is a Shell?

**Everyday Analogy:**
Imagine walking into a restaurant where the kitchen staff only speaks a strict, literal language. You cannot just point at pictures; you have to speak to a **waiter** who takes your order, checks if it makes sense, translates it for the kitchen (the operating system's core, called the **kernel**), and brings back your food (the output). The **shell** is that waiter.

**Technical Definition:**
A **shell** is a command-line interpreter program that acts as the outer layer around the operating system's kernel. It reads the text commands you type, parses them, asks the operating system to run the requested programs, and displays the results back to you.

---

### 3.2 Shell vs Terminal

**Everyday Analogy:**
Think of a **walkie-talkie** versus the **person talking on it**. The terminal is the plastic walkie-talkie box (the window, the screen, the keyboard input, the font size, and the colors). The shell is the intelligent voice inside it that actually understands your words and does work.

**Technical Definition:**
- A **terminal** (or **terminal emulator**, such as Windows Terminal, macOS Terminal.app, GNOME Terminal, or the VS Code integrated terminal) is a graphical window program that captures your keystrokes and draws text characters on your screen.
- A **shell** (such as `bash`, `zsh`, `fish`, or `pwsh`) is the program running *inside* that terminal window that interprets your commands.

You can run different shells inside the same terminal window, just like you can open different websites inside the same web browser.

---

### 3.3 `bash`, `zsh`, `fish`, and PowerShell Overview

Just like there are different web browsers (Chrome, Firefox, Safari) that all let you browse the web with slightly different features, there are several popular shells:

| Shell | Full Name | Default Where? | Key Characteristics |
| :--- | :--- | :--- | :--- |
| **`bash`** | Bourne Again SHell | Almost all Linux distributions, Git Bash on Windows | The universal standard on Linux servers and in tutorials. Reliable, installed almost everywhere. |
| **`zsh`** | Z SHell | macOS (since Catalina) | Very similar to `bash` for basic commands, with nicer auto-completion, spelling correction, and themes (like Oh My Zsh). |
| **`fish`** | Friendly Interactive SHell | Optional install | Designed for beginners with out-of-the-box syntax highlighting and smart autosuggestions, though its scripting syntax differs from `bash`. |
| **PowerShell** (`pwsh`) | PowerShell | Windows (default) | Built by Microsoft. Instead of passing plain text between commands like `bash`/`zsh`, PowerShell passes structured **.NET objects** (data items with named fields/properties, rather than raw lines of text). |

> [!TIP]
> Most Python backend tutorials—including this course—use `bash`/`zsh` (**POSIX-style**, meaning Linux/macOS-style) commands because Linux servers run `bash` or `sh`. On Windows, using **WSL (Ubuntu)** gives you a real `bash` shell so every command matches industry servers.

---

### 3.4 Commands and Arguments

**Everyday Analogy:**
Giving a command in a shell is like giving an instruction to a dog:
- **"Sit"** is the **command** (the action).
- **"Fetch *the red ball*"** has a **command** (`Fetch`) and an **argument** (`the red ball` — *what* to act on).
- **"Fetch *slowly* the red ball"** adds an **option/flag** (`slowly` — *how* to do it).

**Technical Definition:**
A shell command line is split by spaces into tokens:
1. **Command**: The first word, naming the program or built-in action to run (e.g., `ls`, `mkdir`, `python3`).
2. **Options / Flags**: Modifiers that change how the command behaves, usually starting with a single dash `-` for short flags (e.g., `-l`, `-a`) or double dash `--` for long flags (e.g., `--all`, `--help`). Short flags can often be combined (`-la` means `-l` and `-a`).
3. **Arguments**: The targets or inputs passed to the command (e.g., a filename or folder name).

```bash
ls -la projects/
# │  │   └── Argument: which folder to list
# │  └────── Options/Flags: -l (long format) and -a (show hidden files)
# └───────── Command: list directory contents
```

> [!IMPORTANT]
> If a filename or folder name contains spaces (like `My Documents`), wrap it in quotes (`"My Documents"`), otherwise the shell thinks `My` and `Documents` are two separate arguments!

---

### 3.5 Current Working Directory

**Everyday Analogy:**
Imagine standing inside a huge office building. You are always standing in **one specific room** at any moment. If someone asks you to "open the filing cabinet," they mean the filing cabinet in *the room you are currently standing in*.

**Technical Definition:**
The **current working directory** (CWD) is the folder in the file system that your shell is currently "located" inside. Any command you run without specifying a full path looks inside your current working directory by default.

- To print where you currently are, run `pwd` (**p**rint **w**orking **d**irectory):
```bash
pwd
# Example output: /home/abhi/pythonBackend
```

---

### 3.6 Absolute vs Relative Paths

**Everyday Analogy:**
- An **absolute path** is like a full postal address: *"1600 Pennsylvania Avenue NW, Washington, DC, USA"*. It works no matter where in the world you are standing.
- A **relative path** is like directions from where you are right now: *"Go out the door, turn left, second room on the right"*. It only makes sense relative to your current room.

**Technical Definition:**
- **Absolute path**: Starts from the **root** of the file system:
  - On Linux/macOS: starts with `/` (e.g., `/home/abhi/pythonBackend/app.py`).
  - On Windows: starts with a drive letter like `C:\` (e.g., `C:\Users\abhi\app.py`).
- **Relative path**: Starts from your **current working directory** (no leading `/`). Uses special shorthand symbols:
  - `.` means **this current directory**.
  - `..` means **the parent directory** (one level up).
  - `~` means **your home directory** (e.g., `/home/abhi` on Linux or `/Users/abhi` on macOS).

```bash
# Suppose your CWD is /home/abhi/pythonBackend
python3 app.py            # Relative: looks for /home/abhi/pythonBackend/app.py
python3 ./app.py          # Relative (explicit): same thing
cd ..                     # Moves up one level to /home/abhi
cd ~/pythonBackend        # Uses ~ shortcut to jump to /home/abhi/pythonBackend
```

---

### 3.7 Creating and Navigating Directories

Directories are just folders. Here are the essential commands for moving around and building folder structures:

| Command | Meaning | Example |
| :--- | :--- | :--- |
| `pwd` | Print working directory | `pwd` |
| `ls` | List files and folders | `ls`, `ls -l` (details), `ls -la` (include hidden `.` files) |
| `cd <path>` | Change directory | `cd phase-00`, `cd ..`, `cd ~` |
| `mkdir <name>` | Make a new directory | `mkdir my_project` |
| `mkdir -p <path>` | Make nested directories at once | `mkdir -p src/api/routes` |

> [!NOTE]
> On Linux and macOS, any file or folder whose name starts with a dot (like `.env` or `.git`) is **hidden** by default. Use `ls -a` to see them.

---

### 3.8 File Operations

Just like dragging, dropping, renaming, and deleting files in a graphical file explorer, you can do all of these from the shell:

| Command | Meaning | Example |
| :--- | :--- | :--- |
| `touch <file>` | Create an empty file (or update its timestamp) | `touch notes.txt` |
| `cat <file>` | Print the entire contents of a file | `cat notes.txt` |
| `less <file>` | View a long file one screen at a time (press `q` to quit) | `less server.log` |
| `cp <src> <dst>` | Copy a file (`cp -r` to copy a whole folder) | `cp app.py app_backup.py` |
| `mv <src> <dst>` | Move or **rename** a file or folder | `mv old_name.py new_name.py` |
| `rm <file>` | **Permanently** delete a file (no Trash/Recycle Bin!) | `rm temp.txt` |
| `rm -r <dir>` | **Permanently** delete a folder and everything inside it | `rm -r old_folder` |

> [!CAUTION]
> The `rm` command does **not** send files to the Trash or Recycle Bin—they are deleted immediately and permanently. Always double-check your path before running `rm`, especially with `-r` (recursive) or `-f` (force).

---

### 3.9 Running Python Scripts from the Terminal

You can run Python in two main ways from the terminal:

1. **Interactive Mode (REPL — Read-Eval-Print Loop)**:
   Type `python3` (or `python` on Windows) and press Enter. You get a `>>>` prompt where you can type Python lines one at a time. Type `exit()` or press `Ctrl+D` (Linux/macOS) / `Ctrl+Z` + Enter (Windows) to leave.
2. **Running a Script File**:
   Save Python code in a `.py` file (e.g., `hello.py`) and pass its path as an argument to the `python3` command:
   ```bash
   python3 hello.py
   ```
   You can also pass command-line arguments to your script after the filename:
   ```bash
   python3 greet.py Alice 25
   ```
   Inside Python, `sys.argv` (a list of the words typed after `python3` on the command line) holds `['greet.py', 'Alice', '25']`.

---

### 3.10 Exit Codes (`$?` and `sys.exit`)

**Everyday Analogy:**
Imagine asking a friend to mail a letter for you. When they come back, you ask: "Did it work?" They give you a thumbs-up (`0` problems!) or a specific error number ("Error 1: post office was closed", "Error 2: no stamp").

**Technical Definition:**
Every command or program that finishes running returns an integer **exit code** (also called a **return code** or **exit status**, between `0` and `255`) to the shell:
- **`0`** means **success** (zero errors).
- **Any non-zero number (`1`–`255`)** means **failure** (something went wrong).

In `bash` and `zsh`, the special variable `$?` holds the exit code of the **most recently executed command**:
```bash
ls /folder_that_exists
echo $?   # Prints: 0

ls /folder_that_does_not_exist
echo $?   # Prints: 2 (non-zero = error)
```
In PowerShell, the equivalent variable is `$LASTEXITCODE` (for external programs) or `$?` (which is `True`/`False`).

In Python, you can set your script's exit code explicitly using `sys.exit()` from the built-in `sys` module:
```python
import sys

if something_went_wrong:
    print("Error: missing config file", file=sys.stderr)
    sys.exit(1)  # Tell the shell the script failed

sys.exit(0)      # Tell the shell the script succeeded (also the default at script end)
```
Exit codes are how automation scripts, **CI/CD pipelines** (automated test and deployment bots), and chained commands (`cmd1 && cmd2`, where `cmd2` only runs if `cmd1` exited with `0`) know whether a step succeeded.

---

### 3.11 Standard Input, Output, and Error

**Everyday Analogy:**
Think of a factory machine with three pipes attached to it:
1. A **feed chute** going in (**Standard Input**): where raw materials (keyboard typing or piped data) enter.
2. A **finished-goods chute** coming out (**Standard Output**): where normal results go.
3. A **defect/alarm chute** coming out (**Standard Error**): where error messages and warnings go so they do not mix with the finished goods.

**Technical Definition:**
When the operating system starts any program, it opens three standard **data streams** (identified by numbers called **file descriptors**):
- **`stdin` (Standard Input, fd `0`)**: Where the program reads input (by default, your keyboard). In Python: `input()`.
- **`stdout` (Standard Output, fd `1`)**: Where the program writes normal output (by default, your terminal screen). In Python: `print("Hello")`.
- **`stderr` (Standard Error, fd `2`)**: Where the program writes error messages and diagnostics (by default, also your terminal screen, *but* separate from `stdout` so you can redirect them independently). In Python: `print("Oops!", file=sys.stderr)`.

---

### 3.12 Environment Variables in the Shell

**Everyday Analogy:**
Before a chef starts cooking, someone writes sticky notes on the kitchen wall: *"OVEN_TEMP=350"*, *"HEAD_CHEF=Abhi"*. Every cook in that kitchen can glance at the wall to read those settings without you having to repeat them for every single dish.

**Technical Definition:**
**Environment variables** are named key-value pairs stored in your shell's memory and inherited by programs launched from that shell. They store configuration like where programs live (`PATH`), your username (`USER`), API keys, or database URLs.

```bash
# View all environment variables
env

# Print one specific variable (prefix with $ to read its value)
echo $HOME
echo $PATH

# Set a variable for the current shell AND any programs it starts (like Python)
export APP_ENV="development"

# Set a variable for ONE command only
PORT=8000 python3 server.py
```
> [!WARNING]
> Do not put spaces around `=` when setting variables in `bash`/`zsh`! `APP_ENV="dev"` works; `APP_ENV = "dev"` fails because the shell thinks `APP_ENV` is a command name.

In Python, you read environment variables using `os.environ` (e.g., `os.environ.get("APP_ENV")`).

---

### 3.13 Pipes and Redirection

Because programs use `stdin`, `stdout`, and `stderr`, the shell lets you rewire those streams like plumbing:

**Redirection (`>`, `>>`, `<`, `2>`):** Sends output to a file or reads input from a file instead of the screen/keyboard.
- `>` : Write `stdout` to a file (**overwrites** the file if it exists).
- `>>`: Append `stdout` to the end of a file.
- `2>`: Write `stderr` (file descriptor `2`) to a file.
- `<` : Read `stdin` from a file.

```bash
python3 report.py > output.txt        # Save normal output to output.txt
python3 report.py >> output.txt       # Append normal output to output.txt
python3 report.py 2> errors.log       # Save only error messages to errors.log
python3 report.py > all.log 2>&1      # Save BOTH stdout and stderr to all.log
```

**Pipes (`|`):** Connects the `stdout` of the command on the left directly into the `stdin` of the command on the right.
- `grep "<text>"` searches incoming lines and keeps only the ones that match `<text>`.
- `wc -l` (**w**ord **c**ount, `-l` for lines) counts how many lines were piped into it.

```bash
# List all files, then filter only lines containing ".py"
ls -la | grep ".py"

# Count how many Python files are in the current folder
ls *.py | wc -l
```
*(On **Windows PowerShell**, `Select-String` replaces `grep` and `Measure-Object -Line` counts lines: `ls | Select-String ".py"` and `ls *.py | Out-String | Measure-Object -Line`.)*
This "small tools chained together" design is known as the **Unix philosophy**.

```mermaid
flowchart LR
    In["stdin (0)"] --> Prog["Program"]
    Prog -->|"stdout (1)"| Pipe["| Next Command"]
    Prog -->|"stdout (1)"| File["> output.txt"]
    Prog -->|"stderr (2)"| Screen["Errors to Screen"]
```

---

### 3.14 `which`, `type`, and Finding What Actually Runs

**Everyday Analogy:**
Suppose you shout "Hey, Alex!" in a crowded room where three different people are named Alex. Who actually answers? The one standing closest to the front of the line.

**Technical Definition:**
When you type a command like `python3` or `pip`, the shell checks a list of folders stored in the `PATH` environment variable (from left to right) and runs the **first** matching executable it finds. Sometimes you have multiple versions of Python installed, or a command is actually a shell **alias** or **built-in** rather than a file on disk.

- **`which <cmd>`**: Shows the exact file path of the external executable that will run from `PATH`.
  ```bash
  which python3
  # Example: /usr/bin/python3  (or /home/abhi/project/.venv/bin/python3)
  ```
- **`type <cmd>`**: More thorough than `which`—tells you whether a command is a **shell built-in** (like `cd`), an **alias**, a **function**, or an **executable file** (and shows all matches with `type -a`).
  ```bash
  type cd        # cd is a shell builtin
  type python3   # python3 is /usr/bin/python3
  type -a python3
  ```
  *(On PowerShell, use `Get-Command python`.)*

---

### 3.15 Windows Terminal and WSL Basics

If you are on **Windows**, you have two key tools to know:
1. **Windows Terminal**: A modern, tabbed terminal emulator app from Microsoft. Inside it, you can open tabs for PowerShell, Command Prompt (`cmd.exe`), or Linux shells via WSL.
2. **WSL (Windows Subsystem for Linux)**: A compatibility layer built into Windows 10/11 that lets you run a real Linux environment (usually **Ubuntu**) directly inside Windows without dual-booting or heavy virtual machines.
   - Install it from an Administrator PowerShell with: `wsl --install`
   - Once installed, opening Ubuntu gives you a genuine `bash` shell, Linux file paths (`/home/yourname/...`), and native compatibility with Linux Python packages, Docker, and cloud servers.
   - Your Windows `C:\` drive is accessible inside WSL at `/mnt/c/`, though for speed you should keep your Linux/WSL coding projects inside your Linux home directory (`~`).

---

## 4. How It Works Under the Hood

When you type `python3 hello.py > out.txt` and press Enter, here is what happens step by step:

1. **Terminal captures keystrokes**: The terminal emulator sends the characters to the running shell (`bash`/`zsh`).
2. **Shell parses the line**:
   - Splits tokens: command = `python3`, argument = `hello.py`.
   - Sees `> out.txt` and prepares to redirect file descriptor `1` (`stdout`).
3. **Command lookup**:
   - Checks if `python3` is a shell built-in, function, or alias.
   - It is not, so the shell searches every directory in `$PATH` (separated by `:`), e.g., `/usr/local/bin:/usr/bin:/bin`, until it finds `/usr/bin/python3`.
4. **Process creation (`fork` + `exec`)**:
   - In plain English: the shell clones itself to make a worker process (`fork`), sets up that worker's environment and output file, and then swaps the worker's brain out for Python (`exec`).
   - Specifically, the shell asks the OS kernel to create a child process (`fork`), copies its environment variables (like `PATH`, `HOME`, `APP_ENV`) into that child, wires file descriptor `1` to `out.txt`, and replaces the child process with `/usr/bin/python3` (`exec`).
5. **Execution & Exit**:
   - Python runs `hello.py`, writes `print(...)` output to file descriptor `1` (which goes into `out.txt`), and exits with code `0`.
   - The shell receives the exit code `0`, stores it in `$?`, and prints a new prompt for your next command.

---

## 5. Step-by-Step Code Examples

### Example 1: Navigating, Creating a Project, and Running a Script

Open your terminal and run these commands one by one:

```bash
# 1. Check where you are
pwd

# 2. Go to your home directory and create a practice folder
cd ~
mkdir -p terminal-practice/src
cd terminal-practice

# 3. Verify you are inside terminal-practice
pwd
```

Now create a Python script `src/greeter.py` (you can use VS Code, `nano`, or `cat << 'EOF'`, a "here-document" that writes every line until `EOF` into the file):

```bash
cat << 'EOF' > src/greeter.py
import os
import sys

name = os.environ.get("USER_NAME", "Friend")
print(f"Hello, {name}!")

if len(sys.argv) > 1 and sys.argv[1] == "--fail":
    print("Error: forced failure requested.", file=sys.stderr)
    sys.exit(2)

sys.exit(0)
EOF
```

*(On **Windows PowerShell**, you can create the same file using a here-string with `@' ... '@ | Set-Content`:)*
```powershell
@'
import os
import sys

name = os.environ.get("USER_NAME", "Friend")
print(f"Hello, {name}!")

if len(sys.argv) > 1 and sys.argv[1] == "--fail":
    print("Error: forced failure requested.", file=sys.stderr)
    sys.exit(2)

sys.exit(0)
'@ | Set-Content src/greeter.py
```

Run it and inspect `stdout`, `stderr`, environment variables, and exit codes:

```bash
# Run normally (exit code 0)
python3 src/greeter.py
echo "Exit code: $?"

# Pass an environment variable for this run
USER_NAME="Abhi" python3 src/greeter.py

# Trigger an error and separate stdout from stderr
python3 src/greeter.py --fail > normal.txt 2> error.txt
echo "Exit code: $?"
cat normal.txt
cat error.txt
```

### Example 2: Inspecting What Actually Runs

```bash
which python3
type python3
type cd
echo "$PATH"
```

---

## 6. Common Beginner Mistakes

1. **Spaces around `=` in environment variables**:
   - *Wrong*: `MY_KEY = "123"`
   - *Right*: `MY_KEY="123"`
2. **Unquoted spaces in file paths**:
   - *Wrong*: `cd My Folder` (shell thinks `My` and `Folder` are two arguments)
   - *Right*: `cd "My Folder"` or `cd My\ Folder`
3. **Confusing relative and absolute paths**:
   - Writing `cd home/abhi` (missing leading `/`) looks for a folder named `home` *inside* your current directory instead of starting from root `/`.
4. **Assuming `rm` goes to Trash**:
   - `rm` deletes permanently. Double-check with `ls` before running `rm -r`.
5. **Running `python` instead of `python3` (or vice versa)**:
   - On some macOS/Linux systems, `python` may not exist or may point to an older version, while `python3` points to Python 3. Always verify with `which python3` and `python3 --version`.

---

## 7. Real-World Usage

In real backend engineering:
- **Connecting to cloud servers (SSH)**: Cloud servers (AWS, GCP, DigitalOcean) have no desktop GUI. You log into a `bash` shell over SSH and use `cd`, `ls`, `cat`, `grep`, and `less` to inspect logs and restart services.
- **Debugging environment issues**: When a Python library works in your editor but fails in the terminal, `which python3` and `env` immediately reveal whether you are using a different Python installation or missing an environment variable like `DATABASE_URL`.
- **Log analysis**: Combining `cat app.log | grep "ERROR" | wc -l` lets you count errors in a 500 MB log file in under a second.
- **CI/CD scripts**: Automated deployment pipelines rely on exit codes (`$? == 0`) to decide whether tests passed before deploying code to production.

---

## 8. Quick Cheat Sheet

| Category | Command / Syntax | Purpose |
| :--- | :--- | :--- |
| **Navigation** | `pwd` | Print current working directory |
| | `ls -la` | List all files (long format + hidden files) |
| | `cd <dir>` / `cd ..` / `cd ~` | Change directory / parent / home |
| **Files & Dirs** | `mkdir -p a/b/c` | Create nested directories |
| | `touch file.txt` | Create empty file |
| | `cp src dst` / `cp -r d1 d2` | Copy file / directory |
| | `mv old new` | Move or rename file/directory |
| | `rm file` / `rm -r dir` | Permanently delete file / directory |
| | `cat file` / `less file` | Print file / page through file |
| **Python & Exit** | `python3 script.py` | Run a Python script |
| | `echo $?` | Print last command's exit code (`0` = OK) |
| | `sys.exit(1)` | Exit Python script with code `1` (error) |
| **Streams & Env** | `cmd > file` / `cmd >> file` | Redirect `stdout` (overwrite / append) |
| | `cmd 2> err.txt` | Redirect `stderr` to file |
| | `cmd1 \| cmd2` | Pipe `cmd1` `stdout` to `cmd2` `stdin` |
| | `export VAR="val"` | Set environment variable for child processes |
| **Inspection** | `which <cmd>` / `type <cmd>` | Find exact executable or shell built-in |

---

## 9. Practice Exercises

1. **Directory Builder**: Using a single `mkdir -p` command, create `~/practice_lab/backend/tests` and navigate into `tests` using a relative path. Run `pwd` to confirm.
2. **Stream Separation**: Write a Python script `check.py` that prints `"Checking system..."` to `stdout`, prints `"Warning: low disk"` to `stderr`, and exits with code `1`. Run it from the shell, redirect `stdout` to `out.log` and `stderr` to `err.log`, and verify `$?` equals `1`.
3. **Pipe Challenge**: In a directory with several `.py` and `.txt` files, use `ls` piped into `grep` and `wc -l` to count only the `.py` files.
4. **Path Detective**: Run `type -a python3` and `echo $PATH` to see every directory your shell searches when you type `python3`.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 6, make sure you can honestly answer "yes" to every item:
- [ ] I can explain the difference between a **terminal** (the window) and a **shell** (`bash`, `zsh`, `fish`, PowerShell).
- [ ] I know how `pwd`, `ls -la`, `cd`, `..`, `.`, and `~` work, and can tell an **absolute path** from a **relative path**.
- [ ] I can safely create, copy, move/rename, view, and delete files and directories.
- [ ] I can run Python scripts from the terminal, pass environment variables with `export`, and check exit codes with `$?` and `sys.exit()`.
- [ ] I understand `stdin`, `stdout`, and `stderr`, and can use `>`, `>>`, `2>`, and `|` to redirect or pipe output.
- [ ] I can use `which` and `type` to verify which exact program or built-in is running.
