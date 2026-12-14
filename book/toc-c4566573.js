// Populate the sidebar
//
// This is a script, and not included directly in the page, to control the total size of the book.
// The TOC contains an entry for each page, so if each page includes a copy of the TOC,
// the total size of the page becomes O(n**2).
class MDBookSidebarScrollbox extends HTMLElement {
    constructor() {
        super();
    }
    connectedCallback() {
        this.innerHTML = '<ol class="chapter"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="index.html">Introduction</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="Python_Backend_GenAI_Agentic_AI_Master_Syllabus.html">Master Syllabus Checklist</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-00-environment-foundations/index.html"><strong aria-hidden="true">1.</strong> Phase 0: Python Environment and Development Foundations</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-00-environment-foundations/ch01-introduction-to-python.html"><strong aria-hidden="true">1.1.</strong> Chapter 1: Introduction to Python</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-00-environment-foundations/ch02-interpreters-implementations-runtimes.html"><strong aria-hidden="true">1.2.</strong> Chapter 2: Interpreters, Implementations, and Runtimes</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-00-environment-foundations/ch03-installing-and-configuring-python.html"><strong aria-hidden="true">1.3.</strong> Chapter 3: Installing and Configuring Python</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-00-environment-foundations/ch04-understanding-the-python-interpreter.html"><strong aria-hidden="true">1.4.</strong> Chapter 4: Understanding the Python Interpreter</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-00-environment-foundations/ch05-terminal-fundamentals.html"><strong aria-hidden="true">1.5.</strong> Phase 0, Chapter 5: Terminal Fundamentals</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-00-environment-foundations/ch06-packages-virtual-environments-package-managers.html"><strong aria-hidden="true">1.6.</strong> Phase 0, Chapter 6: Packages, Virtual Environments, and Package Managers</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-00-environment-foundations/ch07-modern-python-project-setup.html"><strong aria-hidden="true">1.7.</strong> Chapter 7: Modern Python Project Setup</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-00-environment-foundations/capstone-project.html"><strong aria-hidden="true">1.8.</strong> Phase 0 Capstone Project: Your First Professional Python Project</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/index.html"><strong aria-hidden="true">2.</strong> Phase 1: Python Programming Fundamentals</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/ch01-variables-names-and-assignment.html"><strong aria-hidden="true">2.1.</strong> Chapter 1: Variables, Names, and Assignment</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/ch02-built-in-scalar-types-and-values.html"><strong aria-hidden="true">2.2.</strong> Chapter 2: Built-in Scalar Types and Values</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/ch03-type-conversion-and-coercion.html"><strong aria-hidden="true">2.3.</strong> Chapter 3: Type Conversion and Coercion</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/ch04-operators.html"><strong aria-hidden="true">2.4.</strong> Chapter 4: Operators</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/ch05-strings-and-text.html"><strong aria-hidden="true">2.5.</strong> Chapter 5: Strings and Text</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/ch06-control-flow.html"><strong aria-hidden="true">2.6.</strong> Chapter 6: Control Flow</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/ch07-loops-and-iteration.html"><strong aria-hidden="true">2.7.</strong> Chapter 7: Loops and Iteration</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/ch08-lists-and-tuples.html"><strong aria-hidden="true">2.8.</strong> Chapter 8: Lists and Tuples</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/ch09-dictionaries-and-sets.html"><strong aria-hidden="true">2.9.</strong> Chapter 9: Dictionaries and Sets</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/ch10-functions.html"><strong aria-hidden="true">2.10.</strong> Chapter 10: Functions</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/ch11-error-handling.html"><strong aria-hidden="true">2.11.</strong> Chapter 11: Error Handling &amp; Exceptions</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/ch12-built-in-functions-and-stdlib.html"><strong aria-hidden="true">2.12.</strong> Chapter 12: Built-in Functions &amp; the Standard Library</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/memory-model-visual-guide.html"><strong aria-hidden="true">2.13.</strong> How Memory Works in Python: A Visual Beginner’s Guide</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-01-programming-fundamentals/capstone-project.html"><strong aria-hidden="true">2.14.</strong> Phase 1 Capstone Projects: From Simple Exercises to Real CLI Apps</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-02-objects-data-model-internals/index.html"><strong aria-hidden="true">3.</strong> Phase 2: Objects, the Data Model, and CPython Internals</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-02-objects-data-model-internals/ch01-oop-fundamentals.html"><strong aria-hidden="true">3.1.</strong> Chapter 1: OOP Fundamentals</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-02-objects-data-model-internals/ch02-oop-principles-in-python.html"><strong aria-hidden="true">3.2.</strong> Chapter 2: OOP Principles in Python</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-02-objects-data-model-internals/ch03-the-python-data-model.html"><strong aria-hidden="true">3.3.</strong> Chapter 3: The Python Data Model</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-02-objects-data-model-internals/ch04-namespaces-scope-and-name-binding.html"><strong aria-hidden="true">3.4.</strong> Chapter 4: Namespaces, Scope and Name Binding</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-02-objects-data-model-internals/ch05-python-memory-management.html"><strong aria-hidden="true">3.5.</strong> Chapter 5: Python Memory Management</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-02-objects-data-model-internals/ch06-python-execution-internals.html"><strong aria-hidden="true">3.6.</strong> Chapter 6: Python Execution Internals</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-02-objects-data-model-internals/ch07-closures-decorators-and-function-objects.html"><strong aria-hidden="true">3.7.</strong> Chapter 7: Closures, Decorators, and Function Objects</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-02-objects-data-model-internals/capstone-project.html"><strong aria-hidden="true">3.8.</strong> Phase 2 Capstone Project: OOP System &amp; Python Internals Lab</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-03-advanced-python/index.html"><strong aria-hidden="true">4.</strong> Phase 3: Advanced Python Programming</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-03-advanced-python/ch01-iterables-and-iterators.html"><strong aria-hidden="true">4.1.</strong> Chapter 1: Iterables and Iterators</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-03-advanced-python/ch02-generators.html"><strong aria-hidden="true">4.2.</strong> Chapter 2: Generators</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-03-advanced-python/ch03-comprehensions-unpacking-and-idioms.html"><strong aria-hidden="true">4.3.</strong> Chapter 3: Comprehensions, Unpacking and Pythonic Idioms</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-03-advanced-python/ch04-modules-packages-and-import-system.html"><strong aria-hidden="true">4.4.</strong> Chapter 4: Modules, Packages and the Import System</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-03-advanced-python/ch05-functional-patterns-and-context-managers.html"><strong aria-hidden="true">4.5.</strong> Chapter 5: Functional Patterns and Context Managers</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-03-advanced-python/ch06-metaclasses-descriptors-and-metaprogramming.html"><strong aria-hidden="true">4.6.</strong> Chapter 6: Metaclasses, Descriptors and Metaprogramming</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-03-advanced-python/ch07-collections-data-structures-and-binary-data.html"><strong aria-hidden="true">4.7.</strong> Chapter 7: Collections, Data Structures and Binary Data</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-03-advanced-python/ch08-regular-expressions.html"><strong aria-hidden="true">4.8.</strong> Chapter 8: Regular Expressions</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-03-advanced-python/ch09-date-time-i18n-and-utilities.html"><strong aria-hidden="true">4.9.</strong> Chapter 9: Date, Time, Internationalisation and Utilities</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-03-advanced-python/capstone-project.html"><strong aria-hidden="true">4.10.</strong> Phase 3 Capstone Project: Reusable Python Utility Library</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-04-concurrency-parallelism-asyncio/index.html"><strong aria-hidden="true">5.</strong> Phase 4: Concurrency, Parallelism, and asyncio</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-04-concurrency-parallelism-asyncio/ch01-execution-models.html"><strong aria-hidden="true">5.1.</strong> Chapter 1: Execution Models</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-04-concurrency-parallelism-asyncio/ch02-threads-and-the-gil.html"><strong aria-hidden="true">5.2.</strong> Chapter 2: Threads and the Global Interpreter Lock</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-04-concurrency-parallelism-asyncio/ch03-thread-synchronisation-and-thread-safe-design.html"><strong aria-hidden="true">5.3.</strong> Chapter 3: Thread Synchronisation and Thread-Safe Design</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-04-concurrency-parallelism-asyncio/ch04-multiprocessing-and-process-pools.html"><strong aria-hidden="true">5.4.</strong> Chapter 4: Multiprocessing and Process Pools</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-04-concurrency-parallelism-asyncio/ch05-executors-and-concurrent-futures.html"><strong aria-hidden="true">5.5.</strong> Chapter 5: Executors and concurrent.futures</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-04-concurrency-parallelism-asyncio/ch06-coroutines-and-asyncio-fundamentals.html"><strong aria-hidden="true">5.6.</strong> Chapter 6: Coroutines and asyncio Fundamentals</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-04-concurrency-parallelism-asyncio/ch07-the-asyncio-event-loop-internals.html"><strong aria-hidden="true">5.7.</strong> Chapter 7: The asyncio Event Loop Internals</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-04-concurrency-parallelism-asyncio/ch08-advanced-async-patterns.html"><strong aria-hidden="true">5.8.</strong> Chapter 8: Advanced Async Patterns</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-04-concurrency-parallelism-asyncio/ch09-choosing-the-right-execution-model.html"><strong aria-hidden="true">5.9.</strong> Chapter 9: Choosing the Right Execution Model</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-04-concurrency-parallelism-asyncio/capstone-project.html"><strong aria-hidden="true">5.10.</strong> Phase 4 Capstone Project: Async HTTP Client, Crawler &amp; Benchmark Suite</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-05-type-hints-runtime-validation/index.html"><strong aria-hidden="true">6.</strong> Phase 5: Type Hints and Runtime Validation</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-05-type-hints-runtime-validation/ch01-why-type-hints.html"><strong aria-hidden="true">6.1.</strong> Chapter 1: Why Type Hints</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-05-type-hints-runtime-validation/ch02-type-system-basics.html"><strong aria-hidden="true">6.2.</strong> Chapter 2: Type System Basics</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-05-type-hints-runtime-validation/ch03-functions-type-narrowing-and-protocols.html"><strong aria-hidden="true">6.3.</strong> Chapter 3: Functions, Type Narrowing and Protocols</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-05-type-hints-runtime-validation/ch04-generics.html"><strong aria-hidden="true">6.4.</strong> Chapter 4: Generics</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-05-type-hints-runtime-validation/ch05-advanced-typing.html"><strong aria-hidden="true">6.5.</strong> Chapter 5: Advanced Typing</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-05-type-hints-runtime-validation/ch06-classes-dataclasses-and-typed-oop.html"><strong aria-hidden="true">6.6.</strong> Chapter 6: Classes, Dataclasses and Typed OOP</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-05-type-hints-runtime-validation/ch07-runtime-validation-with-pydantic.html"><strong aria-hidden="true">6.7.</strong> Chapter 7: Runtime Validation with Pydantic</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-05-type-hints-runtime-validation/ch08-typing-tooling-and-configuration.html"><strong aria-hidden="true">6.8.</strong> Chapter 8: Typing Tooling and Configuration</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-05-type-hints-runtime-validation/capstone-project.html"><strong aria-hidden="true">6.9.</strong> Phase 5 Capstone Project: Hardening the Phase 3 Utility Library with Types &amp; Pydantic</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-06-professional-software-engineering/index.html"><strong aria-hidden="true">7.</strong> Phase 6: Professional Python Software Engineering</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-06-professional-software-engineering/ch01-project-architecture.html"><strong aria-hidden="true">7.1.</strong> Chapter 1: Project Architecture</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-06-professional-software-engineering/ch02-dependency-management-and-packaging.html"><strong aria-hidden="true">7.2.</strong> Chapter 2: Dependency Management and Packaging</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-06-professional-software-engineering/ch03-configuration-and-environment-variables.html"><strong aria-hidden="true">7.3.</strong> Chapter 3: Configuration and Environment Variables</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-06-professional-software-engineering/ch04-logging-and-debugging.html"><strong aria-hidden="true">7.4.</strong> Chapter 4: Logging and Debugging</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-06-professional-software-engineering/ch05-testing.html"><strong aria-hidden="true">7.5.</strong> Chapter 5: Testing</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-06-professional-software-engineering/ch06-code-quality.html"><strong aria-hidden="true">7.6.</strong> Chapter 6: Code Quality</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-06-professional-software-engineering/ch07-git-and-github.html"><strong aria-hidden="true">7.7.</strong> Chapter 7: Git and GitHub</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-06-professional-software-engineering/ch08-design-patterns-in-python.html"><strong aria-hidden="true">7.8.</strong> Chapter 8: Design Patterns in Python</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-06-professional-software-engineering/capstone-project.html"><strong aria-hidden="true">7.9.</strong> Phase 6 Capstone Project: Production-Structured Python Application</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-07-networking-web-fundamentals/index.html"><strong aria-hidden="true">8.</strong> Phase 7: Computer Networking and Web Fundamentals</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-07-networking-web-fundamentals/ch01-computer-networking-foundations.html"><strong aria-hidden="true">8.1.</strong> Chapter 1: Computer Networking Foundations</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-07-networking-web-fundamentals/ch02-dns.html"><strong aria-hidden="true">8.2.</strong> Chapter 2: DNS (Domain Name System)</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-07-networking-web-fundamentals/ch03-tcp-and-udp.html"><strong aria-hidden="true">8.3.</strong> Chapter 3: TCP and UDP</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-07-networking-web-fundamentals/ch04-http-protocol.html"><strong aria-hidden="true">8.4.</strong> Chapter 4: HTTP Protocol</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-07-networking-web-fundamentals/ch05-https-and-tls.html"><strong aria-hidden="true">8.5.</strong> Chapter 5: HTTPS and TLS</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-07-networking-web-fundamentals/ch06-rest-api-design.html"><strong aria-hidden="true">8.6.</strong> Chapter 6: REST API Design</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-07-networking-web-fundamentals/ch07-authentication-and-authorization.html"><strong aria-hidden="true">8.7.</strong> Chapter 7: Authentication and Authorization</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-07-networking-web-fundamentals/ch08-build-a-simple-http-server.html"><strong aria-hidden="true">8.8.</strong> Chapter 8: Build a Simple HTTP Server</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-07-networking-web-fundamentals/capstone-project.html"><strong aria-hidden="true">8.9.</strong> Phase 7 Capstone Project: Framework-Free HTTP Server, Client &amp; REST API</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-08-runtime-stdlib-internals/index.html"><strong aria-hidden="true">9.</strong> Phase 8: Python Runtime and Standard Library Internals</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-08-runtime-stdlib-internals/ch01-python-runtime-architecture.html"><strong aria-hidden="true">9.1.</strong> Chapter 1: Python Runtime Architecture</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-08-runtime-stdlib-internals/ch02-file-system-and-paths.html"><strong aria-hidden="true">9.2.</strong> Chapter 2: File System and Paths</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-08-runtime-stdlib-internals/ch03-bytes-encodings-and-binary-data.html"><strong aria-hidden="true">9.3.</strong> Chapter 3: Bytes, Encodings and Binary Data</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-08-runtime-stdlib-internals/ch04-streams-io-and-streaming-pipelines.html"><strong aria-hidden="true">9.4.</strong> Chapter 4: Streams, I/O and Streaming Pipelines</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-08-runtime-stdlib-internals/ch05-signals-events-and-hooks.html"><strong aria-hidden="true">9.5.</strong> Chapter 5: Signals, Events and Hooks</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-08-runtime-stdlib-internals/ch06-networking-in-python.html"><strong aria-hidden="true">9.6.</strong> Chapter 6: Networking in Python</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-08-runtime-stdlib-internals/ch07-process-and-os-interaction.html"><strong aria-hidden="true">9.7.</strong> Chapter 7: Process and OS Interaction</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-08-runtime-stdlib-internals/ch08-cpython-internals-deep-dive.html"><strong aria-hidden="true">9.8.</strong> Chapter 8: CPython Internals Deep Dive</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-08-runtime-stdlib-internals/ch09-performance-and-profiling-in-python.html"><strong aria-hidden="true">9.9.</strong> Chapter 9: Performance and Profiling in Python</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-08-runtime-stdlib-internals/capstone-project.html"><strong aria-hidden="true">9.10.</strong> Phase 8 Capstone Project: Framework-Free Runtime &amp; Streaming Systems</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-09-sql-database-engineering/index.html"><strong aria-hidden="true">10.</strong> Phase 9: SQL and Database Engineering (with FastAPI Integration)</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-09-sql-database-engineering/ch01-database-fundamentals.html"><strong aria-hidden="true">10.1.</strong> Chapter 1: Database Fundamentals</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-09-sql-database-engineering/ch02-sql-fundamentals.html"><strong aria-hidden="true">10.2.</strong> Chapter 2: SQL Fundamentals</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-09-sql-database-engineering/ch03-joins.html"><strong aria-hidden="true">10.3.</strong> Chapter 3: Joins</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-09-sql-database-engineering/ch04-advanced-sql.html"><strong aria-hidden="true">10.4.</strong> Chapter 4: Advanced SQL</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-09-sql-database-engineering/ch05-database-design.html"><strong aria-hidden="true">10.5.</strong> Chapter 5: Database Design</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-09-sql-database-engineering/ch06-postgresql-internals.html"><strong aria-hidden="true">10.6.</strong> Chapter 6: PostgreSQL Internals</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-09-sql-database-engineering/ch07-indexing-and-query-execution.html"><strong aria-hidden="true">10.7.</strong> Chapter 7: Indexing and Query Execution</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-09-sql-database-engineering/ch08-transactions-and-concurrency.html"><strong aria-hidden="true">10.8.</strong> Chapter 8: Transactions and Concurrency</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-09-sql-database-engineering/ch09-python-and-postgresql.html"><strong aria-hidden="true">10.9.</strong> Chapter 9: Python and PostgreSQL (with FastAPI)</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-09-sql-database-engineering/ch10-mongodb.html"><strong aria-hidden="true">10.10.</strong> Chapter 10: MongoDB (with FastAPI)</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-09-sql-database-engineering/ch11-redis-fundamentals.html"><strong aria-hidden="true">10.11.</strong> Chapter 11: Redis Fundamentals (with FastAPI)</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-09-sql-database-engineering/capstone-project.html"><strong aria-hidden="true">10.12.</strong> Phase 9 Capstone Project: Task Management Backend Database &amp; Redis Layer</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/index.html"><strong aria-hidden="true">11.</strong> Phase 10: FastAPI Mastery &amp; Production Backend Engineering</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/ch01-fastapi-and-asgi-introduction.html"><strong aria-hidden="true">11.1.</strong> Chapter 1: FastAPI &amp; ASGI Introduction</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/ch02-fastapi-routing-and-requests.html"><strong aria-hidden="true">11.2.</strong> Chapter 2: FastAPI Routing and Requests</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/ch03-dependency-injection-middleware-and-lifecycle.html"><strong aria-hidden="true">11.3.</strong> Chapter 3: Dependency Injection, Middleware and Lifecycle</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/ch04-validation-and-serialization.html"><strong aria-hidden="true">11.4.</strong> Chapter 4: Validation and Serialization</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/ch05-request-and-response-handling.html"><strong aria-hidden="true">11.5.</strong> Chapter 5: Request and Response Handling</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/ch06-authentication-and-security.html"><strong aria-hidden="true">11.6.</strong> Chapter 6: Authentication and Security</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/ch07-fastapi-websockets-and-streaming.html"><strong aria-hidden="true">11.7.</strong> Chapter 7: FastAPI WebSockets, SSE &amp; Real-Time Streaming</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/ch08-fastapi-background-tasks-and-patterns.html"><strong aria-hidden="true">11.8.</strong> Chapter 8: FastAPI Background Tasks &amp; Production Patterns</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/ch09-fastapi-database-integration.html"><strong aria-hidden="true">11.9.</strong> Chapter 9: FastAPI Database Integration</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/ch10-fastapi-and-starlette-internals.html"><strong aria-hidden="true">11.10.</strong> Chapter 10: FastAPI &amp; Starlette Internals</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/ch11-testing-fastapi-apis.html"><strong aria-hidden="true">11.11.</strong> Chapter 11: Testing FastAPI APIs</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/ch12-professional-fastapi-architecture.html"><strong aria-hidden="true">11.12.</strong> Chapter 12: Professional FastAPI Architecture</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-10-backend-frameworks/capstone-project.html"><strong aria-hidden="true">11.13.</strong> Phase 10 Capstone Project: Production-Style FastAPI Project Management API</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-11-advanced-backend-production/index.html"><strong aria-hidden="true">12.</strong> Phase 11: Advanced Backend and Production Engineering (FastAPI Stack)</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-11-advanced-backend-production/ch01-backend-architecture.html"><strong aria-hidden="true">12.1.</strong> Chapter 1: Backend Architecture</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-11-advanced-backend-production/ch02-caching-engineering.html"><strong aria-hidden="true">12.2.</strong> Chapter 2: Caching Engineering</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-11-advanced-backend-production/ch03-background-jobs-with-celery-and-friends.html"><strong aria-hidden="true">12.3.</strong> Chapter 3: Background Jobs with Celery and Friends</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-11-advanced-backend-production/ch04-real-time-systems.html"><strong aria-hidden="true">12.4.</strong> Chapter 4: Real-Time Systems (FastAPI)</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-11-advanced-backend-production/ch05-messaging-systems.html"><strong aria-hidden="true">12.5.</strong> Chapter 5: Messaging Systems</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-11-advanced-backend-production/ch06-distributed-systems-fundamentals.html"><strong aria-hidden="true">12.6.</strong> Chapter 6: Distributed Systems Fundamentals</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-11-advanced-backend-production/ch07-docker-and-containers.html"><strong aria-hidden="true">12.7.</strong> Chapter 7: Docker and Containers</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-11-advanced-backend-production/ch08-deployment-and-infrastructure.html"><strong aria-hidden="true">12.8.</strong> Chapter 8: Deployment and Infrastructure</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-11-advanced-backend-production/ch09-observability-and-reliability.html"><strong aria-hidden="true">12.9.</strong> Chapter 9: Observability and Reliability</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-11-advanced-backend-production/ch10-performance-and-scaling.html"><strong aria-hidden="true">12.10.</strong> Chapter 10: Performance and Scaling</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-11-advanced-backend-production/capstone-project.html"><strong aria-hidden="true">12.11.</strong> Phase 11 Capstone Project: Containerized Production FastAPI Platform</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-12-ai-foundations-llm-architecture/index.html"><strong aria-hidden="true">13.</strong> Phase 12: AI Foundations and LLM Architecture</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-12-ai-foundations-llm-architecture/ch01-ai-landscape.html"><strong aria-hidden="true">13.1.</strong> Chapter 1: The AI Landscape</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-12-ai-foundations-llm-architecture/ch02-essential-ml-concepts.html"><strong aria-hidden="true">13.2.</strong> Chapter 2: Essential ML Concepts</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-12-ai-foundations-llm-architecture/ch03-numpy-neural-networks-and-math-for-llms.html"><strong aria-hidden="true">13.3.</strong> Chapter 3: NumPy, Neural Networks, and Math for LLMs</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-12-ai-foundations-llm-architecture/ch04-nlp-foundations-and-tokenization.html"><strong aria-hidden="true">13.4.</strong> Chapter 4: NLP Foundations and Tokenization</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-12-ai-foundations-llm-architecture/ch05-embeddings.html"><strong aria-hidden="true">13.5.</strong> Chapter 5: Embeddings</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-12-ai-foundations-llm-architecture/ch06-attention-mechanism.html"><strong aria-hidden="true">13.6.</strong> Chapter 6: Attention Mechanism</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-12-ai-foundations-llm-architecture/ch07-transformer-architecture.html"><strong aria-hidden="true">13.7.</strong> Chapter 7: Transformer Architecture</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-12-ai-foundations-llm-architecture/ch08-llm-inference-and-sampling.html"><strong aria-hidden="true">13.8.</strong> Chapter 8: LLM Inference and Sampling</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-12-ai-foundations-llm-architecture/ch09-performance-internals-and-model-ecosystem.html"><strong aria-hidden="true">13.9.</strong> Chapter 9: Performance Internals and Model Ecosystem</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-12-ai-foundations-llm-architecture/ch10-llm-limitations.html"><strong aria-hidden="true">13.10.</strong> Chapter 10: LLM Limitations</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-12-ai-foundations-llm-architecture/capstone-project.html"><strong aria-hidden="true">13.11.</strong> Phase 12 Capstone Project: Observable LLM Internals Experiment Suite</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-13-llm-application-engineering/index.html"><strong aria-hidden="true">14.</strong> Phase 13: LLM Application Engineering</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-13-llm-application-engineering/ch01-llm-api-fundamentals.html"><strong aria-hidden="true">14.1.</strong> Chapter 1: LLM API Fundamentals</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-13-llm-application-engineering/ch02-provider-integration.html"><strong aria-hidden="true">14.2.</strong> Chapter 2: Provider Integration</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-13-llm-application-engineering/ch03-prompt-engineering.html"><strong aria-hidden="true">14.3.</strong> Chapter 3: Prompt Engineering</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-13-llm-application-engineering/ch04-structured-outputs.html"><strong aria-hidden="true">14.4.</strong> Chapter 4: Structured Outputs</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-13-llm-application-engineering/ch05-function-and-tool-calling.html"><strong aria-hidden="true">14.5.</strong> Chapter 5: Function and Tool Calling</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-13-llm-application-engineering/ch06-streaming.html"><strong aria-hidden="true">14.6.</strong> Chapter 6: Streaming</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-13-llm-application-engineering/ch07-conversation-management.html"><strong aria-hidden="true">14.7.</strong> Chapter 7: Conversation Management</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-13-llm-application-engineering/ch08-reliability-and-cost.html"><strong aria-hidden="true">14.8.</strong> Chapter 8: Reliability and Cost</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-13-llm-application-engineering/ch09-backend-integration.html"><strong aria-hidden="true">14.9.</strong> Chapter 9: Backend Integration</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-13-llm-application-engineering/capstone-project.html"><strong aria-hidden="true">14.10.</strong> Phase 13 Capstone: Production-Style FastAPI AI Assistant</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-14-rag-knowledge-systems/index.html"><strong aria-hidden="true">15.</strong> Phase 14: RAG and Knowledge Systems</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-14-rag-knowledge-systems/ch01-rag-fundamentals.html"><strong aria-hidden="true">15.1.</strong> Chapter 1: RAG Fundamentals</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-14-rag-knowledge-systems/ch02-embedding-models.html"><strong aria-hidden="true">15.2.</strong> Chapter 2: Embedding Models</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-14-rag-knowledge-systems/ch03-document-ingestion.html"><strong aria-hidden="true">15.3.</strong> Chapter 3: Document Ingestion</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-14-rag-knowledge-systems/ch04-vector-databases.html"><strong aria-hidden="true">15.4.</strong> Chapter 4: Vector Databases</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-14-rag-knowledge-systems/ch05-retrieval-engineering.html"><strong aria-hidden="true">15.5.</strong> Chapter 5: Retrieval Engineering</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-14-rag-knowledge-systems/ch06-rag-pipeline.html"><strong aria-hidden="true">15.6.</strong> Chapter 6: RAG Pipeline</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-14-rag-knowledge-systems/ch07-advanced-rag.html"><strong aria-hidden="true">15.7.</strong> Chapter 7: Advanced RAG</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-14-rag-knowledge-systems/ch08-rag-evaluation.html"><strong aria-hidden="true">15.8.</strong> Chapter 8: RAG Evaluation</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-14-rag-knowledge-systems/ch09-production-rag.html"><strong aria-hidden="true">15.9.</strong> Chapter 9: Production RAG</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-14-rag-knowledge-systems/capstone-project.html"><strong aria-hidden="true">15.10.</strong> Phase 14 Capstone: Document Intelligence System</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/index.html"><strong aria-hidden="true">16.</strong> Phase 15: Agentic AI Engineering</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/ch01-agent-fundamentals.html"><strong aria-hidden="true">16.1.</strong> Chapter 1: Agent Fundamentals</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/ch02-agent-execution-loop.html"><strong aria-hidden="true">16.2.</strong> Chapter 2: Agent Execution Loop</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/ch03-tool-engineering.html"><strong aria-hidden="true">16.3.</strong> Chapter 3: Tool Engineering</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/ch04-agent-planning.html"><strong aria-hidden="true">16.4.</strong> Chapter 4: Agent Planning</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/ch05-agent-state-and-memory.html"><strong aria-hidden="true">16.5.</strong> Chapter 5: Agent State and Memory</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/ch06-agent-orchestration.html"><strong aria-hidden="true">16.6.</strong> Chapter 6: Agent Orchestration</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/ch07-langgraph.html"><strong aria-hidden="true">16.7.</strong> Chapter 7: LangGraph</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/ch08-agent-framework-ecosystem.html"><strong aria-hidden="true">16.8.</strong> Chapter 8: Agent Framework Ecosystem</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/ch09-multi-agent-systems.html"><strong aria-hidden="true">16.9.</strong> Chapter 9: Multi-Agent Systems</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/ch10-model-context-protocol-mcp.html"><strong aria-hidden="true">16.10.</strong> Chapter 10: Model Context Protocol (MCP)</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/ch11-agent-security.html"><strong aria-hidden="true">16.11.</strong> Chapter 11: Agent Security</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/ch12-agent-evaluation.html"><strong aria-hidden="true">16.12.</strong> Chapter 12: Agent Evaluation</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-15-agentic-ai-engineering/capstone-project.html"><strong aria-hidden="true">16.13.</strong> Phase 15 Capstone: Research and Execution Agent</a></span></li></ol><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-16-production-ai-systems/index.html"><strong aria-hidden="true">17.</strong> Phase 16: Production AI Systems and AI Backend Architecture</a></span><ol class="section"><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-16-production-ai-systems/ch01-production-ai-architecture.html"><strong aria-hidden="true">17.1.</strong> Chapter 1: Production AI Architecture</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-16-production-ai-systems/ch02-ai-workload-management.html"><strong aria-hidden="true">17.2.</strong> Chapter 2: AI Workload Management</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-16-production-ai-systems/ch03-ai-observability.html"><strong aria-hidden="true">17.3.</strong> Chapter 3: AI Observability</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-16-production-ai-systems/ch04-ai-evaluation-infrastructure.html"><strong aria-hidden="true">17.4.</strong> Chapter 4: AI Evaluation Infrastructure</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-16-production-ai-systems/ch05-security-and-governance.html"><strong aria-hidden="true">17.5.</strong> Chapter 5: Security and Governance</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-16-production-ai-systems/ch06-ai-performance-optimization.html"><strong aria-hidden="true">17.6.</strong> Chapter 6: AI Performance Optimization</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-16-production-ai-systems/ch07-deployment-and-scaling.html"><strong aria-hidden="true">17.7.</strong> Chapter 7: Deployment and Scaling</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-16-production-ai-systems/ch08-advanced-ai-system-design.html"><strong aria-hidden="true">17.8.</strong> Chapter 8: Advanced AI System Design</a></span></li><li class="chapter-item expanded "><span class="chapter-link-wrapper"><a href="phase-16-production-ai-systems/capstone-project.html"><strong aria-hidden="true">17.9.</strong> Phase 16 Final Capstone: Production AI Platform</a></span></li></ol></li></ol>';
        // Set the current, active page, and reveal it if it's hidden
        let current_page = document.location.href.toString().split('#')[0].split('?')[0];
        if (current_page.endsWith('/')) {
            current_page += 'index.html';
        }
        const links = Array.prototype.slice.call(this.querySelectorAll('a'));
        const l = links.length;
        for (let i = 0; i < l; ++i) {
            const link = links[i];
            const href = link.getAttribute('href');
            if (href && !href.startsWith('#') && !/^(?:[a-z+]+:)?\/\//.test(href)) {
                link.href = path_to_root + href;
            }
            // The 'index' page is supposed to alias the first chapter in the book.
            // Check both with and without the '.html' suffix to be robust against pretty URLs
            if (link.href.replace(/\.html$/, '') === current_page.replace(/\.html$/, '')
                || i === 0
                && path_to_root === ''
                && current_page.endsWith('/index.html')) {
                link.classList.add('active');
                let parent = link.parentElement;
                while (parent) {
                    if (parent.tagName === 'LI' && parent.classList.contains('chapter-item')) {
                        parent.classList.add('expanded');
                    }
                    parent = parent.parentElement;
                }
            }
        }
        // Track and set sidebar scroll position
        this.addEventListener('click', e => {
            if (e.target.tagName === 'A') {
                const clientRect = e.target.getBoundingClientRect();
                const sidebarRect = this.getBoundingClientRect();
                sessionStorage.setItem('sidebar-scroll-offset', clientRect.top - sidebarRect.top);
            }
        }, { passive: true });
        const sidebarScrollOffset = sessionStorage.getItem('sidebar-scroll-offset');
        sessionStorage.removeItem('sidebar-scroll-offset');
        if (sidebarScrollOffset !== null) {
            // preserve sidebar scroll position when navigating via links within sidebar
            const activeSection = this.querySelector('.active');
            if (activeSection) {
                const clientRect = activeSection.getBoundingClientRect();
                const sidebarRect = this.getBoundingClientRect();
                const currentOffset = clientRect.top - sidebarRect.top;
                this.scrollTop += currentOffset - parseFloat(sidebarScrollOffset);
            }
        } else {
            // scroll sidebar to current active section when navigating via
            // 'next/previous chapter' buttons
            const activeSection = document.querySelector('#mdbook-sidebar .active');
            if (activeSection) {
                activeSection.scrollIntoView({ block: 'center' });
            }
        }
        // Toggle buttons
        const sidebarAnchorToggles = document.querySelectorAll('.chapter-fold-toggle');
        function toggleSection(ev) {
            ev.currentTarget.parentElement.parentElement.classList.toggle('expanded');
        }
        Array.from(sidebarAnchorToggles).forEach(el => {
            el.addEventListener('click', toggleSection);
        });
    }
}
window.customElements.define('mdbook-sidebar-scrollbox', MDBookSidebarScrollbox);


// ---------------------------------------------------------------------------
// Support for dynamically adding headers to the sidebar.

(function() {
    // This is used to detect which direction the page has scrolled since the
    // last scroll event.
    let lastKnownScrollPosition = 0;
    // This is the threshold in px from the top of the screen where it will
    // consider a header the "current" header when scrolling down.
    const defaultDownThreshold = 150;
    // Same as defaultDownThreshold, except when scrolling up.
    const defaultUpThreshold = 300;
    // The threshold is a virtual horizontal line on the screen where it
    // considers the "current" header to be above the line. The threshold is
    // modified dynamically to handle headers that are near the bottom of the
    // screen, and to slightly offset the behavior when scrolling up vs down.
    let threshold = defaultDownThreshold;
    // This is used to disable updates while scrolling. This is needed when
    // clicking the header in the sidebar, which triggers a scroll event. It
    // is somewhat finicky to detect when the scroll has finished, so this
    // uses a relatively dumb system of disabling scroll updates for a short
    // time after the click.
    let disableScroll = false;
    // Array of header elements on the page.
    let headers;
    // Array of li elements that are initially collapsed headers in the sidebar.
    // I'm not sure why eslint seems to have a false positive here.
    // eslint-disable-next-line prefer-const
    let headerToggles = [];
    // This is a debugging tool for the threshold which you can enable in the console.
    let thresholdDebug = false;

    // Updates the threshold based on the scroll position.
    function updateThreshold() {
        const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
        const windowHeight = window.innerHeight;
        const documentHeight = document.documentElement.scrollHeight;

        // The number of pixels below the viewport, at most documentHeight.
        // This is used to push the threshold down to the bottom of the page
        // as the user scrolls towards the bottom.
        const pixelsBelow = Math.max(0, documentHeight - (scrollTop + windowHeight));
        // The number of pixels above the viewport, at least defaultDownThreshold.
        // Similar to pixelsBelow, this is used to push the threshold back towards
        // the top when reaching the top of the page.
        const pixelsAbove = Math.max(0, defaultDownThreshold - scrollTop);
        // How much the threshold should be offset once it gets close to the
        // bottom of the page.
        const bottomAdd = Math.max(0, windowHeight - pixelsBelow - defaultDownThreshold);
        let adjustedBottomAdd = bottomAdd;

        // Adjusts bottomAdd for a small document. The calculation above
        // assumes the document is at least twice the windowheight in size. If
        // it is less than that, then bottomAdd needs to be shrunk
        // proportional to the difference in size.
        if (documentHeight < windowHeight * 2) {
            const maxPixelsBelow = documentHeight - windowHeight;
            const t = 1 - pixelsBelow / Math.max(1, maxPixelsBelow);
            const clamp = Math.max(0, Math.min(1, t));
            adjustedBottomAdd *= clamp;
        }

        let scrollingDown = true;
        if (scrollTop < lastKnownScrollPosition) {
            scrollingDown = false;
        }

        if (scrollingDown) {
            // When scrolling down, move the threshold up towards the default
            // downwards threshold position. If near the bottom of the page,
            // adjustedBottomAdd will offset the threshold towards the bottom
            // of the page.
            const amountScrolledDown = scrollTop - lastKnownScrollPosition;
            const adjustedDefault = defaultDownThreshold + adjustedBottomAdd;
            threshold = Math.max(adjustedDefault, threshold - amountScrolledDown);
        } else {
            // When scrolling up, move the threshold down towards the default
            // upwards threshold position. If near the bottom of the page,
            // quickly transition the threshold back up where it normally
            // belongs.
            const amountScrolledUp = lastKnownScrollPosition - scrollTop;
            const adjustedDefault = defaultUpThreshold - pixelsAbove
                + Math.max(0, adjustedBottomAdd - defaultDownThreshold);
            threshold = Math.min(adjustedDefault, threshold + amountScrolledUp);
        }

        if (documentHeight <= windowHeight) {
            threshold = 0;
        }

        if (thresholdDebug) {
            const id = 'mdbook-threshold-debug-data';
            let data = document.getElementById(id);
            if (data === null) {
                data = document.createElement('div');
                data.id = id;
                data.style.cssText = `
                    position: fixed;
                    top: 50px;
                    right: 10px;
                    background-color: 0xeeeeee;
                    z-index: 9999;
                    pointer-events: none;
                `;
                document.body.appendChild(data);
            }
            data.innerHTML = `
                <table>
                  <tr><td>documentHeight</td><td>${documentHeight.toFixed(1)}</td></tr>
                  <tr><td>windowHeight</td><td>${windowHeight.toFixed(1)}</td></tr>
                  <tr><td>scrollTop</td><td>${scrollTop.toFixed(1)}</td></tr>
                  <tr><td>pixelsAbove</td><td>${pixelsAbove.toFixed(1)}</td></tr>
                  <tr><td>pixelsBelow</td><td>${pixelsBelow.toFixed(1)}</td></tr>
                  <tr><td>bottomAdd</td><td>${bottomAdd.toFixed(1)}</td></tr>
                  <tr><td>adjustedBottomAdd</td><td>${adjustedBottomAdd.toFixed(1)}</td></tr>
                  <tr><td>scrollingDown</td><td>${scrollingDown}</td></tr>
                  <tr><td>threshold</td><td>${threshold.toFixed(1)}</td></tr>
                </table>
            `;
            drawDebugLine();
        }

        lastKnownScrollPosition = scrollTop;
    }

    function drawDebugLine() {
        if (!document.body) {
            return;
        }
        const id = 'mdbook-threshold-debug-line';
        const existingLine = document.getElementById(id);
        if (existingLine) {
            existingLine.remove();
        }
        const line = document.createElement('div');
        line.id = id;
        line.style.cssText = `
            position: fixed;
            top: ${threshold}px;
            left: 0;
            width: 100vw;
            height: 2px;
            background-color: red;
            z-index: 9999;
            pointer-events: none;
        `;
        document.body.appendChild(line);
    }

    function mdbookEnableThresholdDebug() {
        thresholdDebug = true;
        updateThreshold();
        drawDebugLine();
    }

    window.mdbookEnableThresholdDebug = mdbookEnableThresholdDebug;

    // Updates which headers in the sidebar should be expanded. If the current
    // header is inside a collapsed group, then it, and all its parents should
    // be expanded.
    function updateHeaderExpanded(currentA) {
        // Add expanded to all header-item li ancestors.
        let current = currentA.parentElement;
        while (current) {
            if (current.tagName === 'LI' && current.classList.contains('header-item')) {
                current.classList.add('expanded');
            }
            current = current.parentElement;
        }
    }

    // Updates which header is marked as the "current" header in the sidebar.
    // This is done with a virtual Y threshold, where headers at or below
    // that line will be considered the current one.
    function updateCurrentHeader() {
        if (!headers || !headers.length) {
            return;
        }

        // Reset the classes, which will be rebuilt below.
        const els = document.getElementsByClassName('current-header');
        for (const el of els) {
            el.classList.remove('current-header');
        }
        for (const toggle of headerToggles) {
            toggle.classList.remove('expanded');
        }

        // Find the last header that is above the threshold.
        let lastHeader = null;
        for (const header of headers) {
            const rect = header.getBoundingClientRect();
            if (rect.top <= threshold) {
                lastHeader = header;
            } else {
                break;
            }
        }
        if (lastHeader === null) {
            lastHeader = headers[0];
            const rect = lastHeader.getBoundingClientRect();
            const windowHeight = window.innerHeight;
            if (rect.top >= windowHeight) {
                return;
            }
        }

        // Get the anchor in the summary.
        const href = '#' + lastHeader.id;
        const a = [...document.querySelectorAll('.header-in-summary')]
            .find(element => element.getAttribute('href') === href);
        if (!a) {
            return;
        }

        a.classList.add('current-header');

        updateHeaderExpanded(a);
    }

    // Updates which header is "current" based on the threshold line.
    function reloadCurrentHeader() {
        if (disableScroll) {
            return;
        }
        updateThreshold();
        updateCurrentHeader();
    }


    // When clicking on a header in the sidebar, this adjusts the threshold so
    // that it is located next to the header. This is so that header becomes
    // "current".
    function headerThresholdClick(event) {
        // See disableScroll description why this is done.
        disableScroll = true;
        setTimeout(() => {
            disableScroll = false;
        }, 100);
        // requestAnimationFrame is used to delay the update of the "current"
        // header until after the scroll is done, and the header is in the new
        // position.
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                // Closest is needed because if it has child elements like <code>.
                const a = event.target.closest('a');
                const href = a.getAttribute('href');
                const targetId = href.substring(1);
                const targetElement = document.getElementById(targetId);
                if (targetElement) {
                    threshold = targetElement.getBoundingClientRect().bottom;
                    updateCurrentHeader();
                }
            });
        });
    }

    // Takes the nodes from the given head and copies them over to the
    // destination, along with some filtering.
    function filterHeader(source, dest) {
        const clone = source.cloneNode(true);
        clone.querySelectorAll('mark').forEach(mark => {
            mark.replaceWith(...mark.childNodes);
        });
        dest.append(...clone.childNodes);
    }

    // Scans page for headers and adds them to the sidebar.
    document.addEventListener('DOMContentLoaded', function() {
        const activeSection = document.querySelector('#mdbook-sidebar .active');
        if (activeSection === null) {
            return;
        }

        const main = document.getElementsByTagName('main')[0];
        headers = Array.from(main.querySelectorAll('h2, h3, h4, h5, h6'))
            .filter(h => h.id !== '' && h.children.length && h.children[0].tagName === 'A');

        if (headers.length === 0) {
            return;
        }

        // Build a tree of headers in the sidebar.

        const stack = [];

        const firstLevel = parseInt(headers[0].tagName.charAt(1));
        for (let i = 1; i < firstLevel; i++) {
            const ol = document.createElement('ol');
            ol.classList.add('section');
            if (stack.length > 0) {
                stack[stack.length - 1].ol.appendChild(ol);
            }
            stack.push({level: i + 1, ol: ol});
        }

        // The level where it will start folding deeply nested headers.
        const foldLevel = 3;

        for (let i = 0; i < headers.length; i++) {
            const header = headers[i];
            const level = parseInt(header.tagName.charAt(1));

            const currentLevel = stack[stack.length - 1].level;
            if (level > currentLevel) {
                // Begin nesting to this level.
                for (let nextLevel = currentLevel + 1; nextLevel <= level; nextLevel++) {
                    const ol = document.createElement('ol');
                    ol.classList.add('section');
                    const last = stack[stack.length - 1];
                    const lastChild = last.ol.lastChild;
                    // Handle the case where jumping more than one nesting
                    // level, which doesn't have a list item to place this new
                    // list inside of.
                    if (lastChild) {
                        lastChild.appendChild(ol);
                    } else {
                        last.ol.appendChild(ol);
                    }
                    stack.push({level: nextLevel, ol: ol});
                }
            } else if (level < currentLevel) {
                while (stack.length > 1 && stack[stack.length - 1].level > level) {
                    stack.pop();
                }
            }

            const li = document.createElement('li');
            li.classList.add('header-item');
            li.classList.add('expanded');
            if (level < foldLevel) {
                li.classList.add('expanded');
            }
            const span = document.createElement('span');
            span.classList.add('chapter-link-wrapper');
            const a = document.createElement('a');
            span.appendChild(a);
            a.href = '#' + header.id;
            a.classList.add('header-in-summary');
            filterHeader(header.children[0], a);
            a.addEventListener('click', headerThresholdClick);
            const nextHeader = headers[i + 1];
            if (nextHeader !== undefined) {
                const nextLevel = parseInt(nextHeader.tagName.charAt(1));
                if (nextLevel > level && level >= foldLevel) {
                    const toggle = document.createElement('a');
                    toggle.classList.add('chapter-fold-toggle');
                    toggle.classList.add('header-toggle');
                    toggle.addEventListener('click', () => {
                        li.classList.toggle('expanded');
                    });
                    const toggleDiv = document.createElement('div');
                    toggleDiv.textContent = '❱';
                    toggle.appendChild(toggleDiv);
                    span.appendChild(toggle);
                    headerToggles.push(li);
                }
            }
            li.appendChild(span);

            const currentParent = stack[stack.length - 1];
            currentParent.ol.appendChild(li);
        }

        const onThisPage = document.createElement('div');
        onThisPage.classList.add('on-this-page');
        onThisPage.append(stack[0].ol);
        const activeItemSpan = activeSection.parentElement;
        activeItemSpan.after(onThisPage);
    });

    document.addEventListener('DOMContentLoaded', reloadCurrentHeader);
    document.addEventListener('scroll', reloadCurrentHeader, { passive: true });
})();

