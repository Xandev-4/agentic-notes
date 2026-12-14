# Chapter 2: DNS (Domain Name System)

> **Navigation:** [← Chapter 1: Computer Networking Foundations](./ch01-computer-networking-foundations.md) | [Phase 7 Home](./README.md) | [Chapter 3: TCP and UDP →](./ch03-tcp-and-udp.md)

---

## 1. Introduction

In Chapter 1, you learned that computers on the internet communicate using numerical **IP addresses** like `142.250.190.78` or `2606:4700:4700::1111`. Imagine if every time you wanted to visit a website, check your email, or call a payment API, you had to memorize strings of numbers like `142.250.190.78` instead of `google.com` or `api.stripe.com`. Worse, if a server moved to a new IP address, everyone's bookmarks and apps would break overnight.

The **Domain Name System (DNS)** solves this problem by acting as the **phone book / contacts app of the internet**. It translates human-friendly domain names (like `api.github.com`) into machine-friendly IP addresses (like `140.82.113.6`), and it does so at global scale in milliseconds.

By the end of this chapter, you will clearly understand:
- **What DNS is** and how **domain names** are structured hierarchically.
- **DNS resolution** from start to finish, including **recursive resolvers** and **authoritative DNS servers**.
- Essential **DNS record types**: `A`, `AAAA`, `CNAME`, `MX`, and `TXT`.
- **DNS caching** and **TTL (Time to Live)**, and why DNS changes are not always instant.
- **Resolving names in Python** using `socket.getaddrinfo()` and `dnspython`.
- Why **standard DNS calls block `asyncio` event loops** and how `loop.getaddrinfo()` solves it.
- **What happens after you enter a URL in a browser** (end-to-end overview).

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **IP addresses (IPv4 & IPv6) and ports** (Phase 7, Chapter 1).
- **Client-server architecture** (Phase 7, Chapter 1).
- **`asyncio` basics and event loops** (Phase 4, Chapter 5) — why blocking I/O freezes concurrent coroutines.
- Optional third-party package for querying specific DNS record types: `dnspython` (`pip install dnspython`).

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is DNS?

**Everyday Analogy: Your Phone's Contacts App**
You do not dial your friend's 10-digit phone number from memory; you tap **"Alex"** in your Contacts app, and your phone looks up `555-0194` behind the scenes. If Alex gets a new phone number, you update their contact entry once, and tapping "Alex" still works.

**Exact Definition:**
The **Domain Name System (DNS)** is a hierarchical, distributed naming database for computers and services connected to the internet. Its primary job is translating human-readable **domain names** into **IP addresses** (and other metadata such as mail servers or domain verification tokens).

---

### 3.2 Domain Names

**Everyday Analogy: Reading a Mailing Address Backwards**
A domain name is structured like an address written from most specific to most general: `api.payments.stripe.com.` (notice the invisible trailing dot `.` at the very right!).

Reading from **right to left**:
1. **`.` (Root):** The top of the entire DNS tree (usually omitted when typing).
2. **`com` (TLD — Top-Level Domain):** Controlled by registries (other TLDs include `.org`, `.io`, `.dev`, `.uk`).
3. **`stripe` (Second-Level Domain / Apex):** The registered domain name owned by an organization.
4. **`payments` & `api` (Subdomains):** Custom subdivisions managed by the domain owner to route traffic to specific services.

> **Deep Dive (Optional / Skim for Now): FQDN (Fully Qualified Domain Name)**
> A **Fully Qualified Domain Name (FQDN)** includes every label all the way up to the root dot, e.g., `api.example.com.`. Most tools accept `api.example.com` without the trailing dot, though inside DNS **zone files** (*plain-text files on an authoritative server listing a domain's DNS records*) the trailing dot distinguishes an absolute domain from a relative one.

---

### 3.3 DNS Resolution: Recursive vs. Authoritative DNS Servers

**Everyday Analogy: Asking a Librarian Who Checks the Catalog**
Suppose you walk into a library and ask the **reference librarian** (the **Recursive Resolver**) for a rare book's shelf number:
1. If the librarian already remembers the answer (**Cache hit**), they tell you immediately.
2. Otherwise, the librarian does the legwork for you:
   - First, they ask the **Master Directory** (**Root Server**): *"Who handles `.com`?"*
   - Next, they ask the **`.com` Desk** (**TLD Server**): *"Who owns `example.com`?"*
   - Finally, they ask the **Publisher's Official Desk** (**Authoritative Name Server**): *"What is the exact IP of `api.example.com`?"*
3. The librarian hands you the IP address and jots it down on a sticky note for the next visitor.

**Exact Definitions:**
- **Recursive DNS Resolver:** A server (usually run by your ISP, your office router, or public resolvers like Cloudflare `1.1.1.1` / Google `8.8.8.8`) that accepts a query from your device and performs the entire multi-step lookup on your behalf until it gets a final answer.
- **Root Name Server:** The top-level directory (`13` logical root server clusters worldwide, `a.root-servers.net` through `m.root-servers.net`) that points resolvers to the right **TLD server**.
- **TLD (Top-Level Domain) Name Server:** Manages a specific TLD (like `.com` or `.org`) and points resolvers to the domain's **authoritative name server**.
- **Authoritative DNS Server:** The final source of truth for a domain (e.g., Cloudflare DNS, AWS Route 53, Google Cloud DNS). It holds the actual DNS records configured by the domain owner.

```mermaid
sequenceDiagram
    participant B as "Browser / Python App"
    participant LC as "Local OS & Browser Cache"
    participant RR as "Recursive Resolver (e.g. 1.1.1.1)"
    participant Root as "Root DNS Server (.)"
    participant TLD as "TLD Server (.com)"
    participant Auth as "Authoritative Server (example.com)"

    B->>LC: "1. Resolve api.example.com"
    alt "Cache Hit (TTL not expired)"
        LC-->>B: "Return cached IP immediately"
    else "Cache Miss"
        LC->>RR: "2. Ask Recursive Resolver"
        RR->>Root: "3. Where is .com?"
        Root-->>RR: "4. Ask TLD Server for .com"
        RR->>TLD: "5. Where is example.com?"
        TLD-->>RR: "6. Ask Authoritative Server ns1.example.com"
        RR->>Auth: "7. What is IP of api.example.com?"
        Auth-->>RR: "8. Return A record (93.184.216.34, TTL=300s)"
        RR-->>LC: "9. Cache & return IP"
        LC-->>B: "10. Connect to 93.184.216.34"
    end
```

---

### 3.4 DNS Records (`A`, `AAAA`, `CNAME`, `MX`, `TXT`)

A domain does not just store one IP address; it stores a table of typed **DNS records**:

| Record Type | Full Name | What It Stores | Example |
| :--- | :--- | :--- | :--- |
| **`A`** | Address (IPv4) | Maps a domain name to an **IPv4** address | `example.com` $\rightarrow$ `93.184.216.34` |
| **`AAAA`** | Quad-A (IPv6) | Maps a domain name to an **IPv6** address | `example.com` $\rightarrow$ `2606:2800:220:1::...` |
| **`CNAME`** | Canonical Name | Alias pointing one domain name to **another domain name** | `www.example.com` $\rightarrow$ `example.com` |
| **`MX`** | Mail Exchange | Specifies the **email servers** (with priority) for the domain | `example.com` $\rightarrow$ `10 mail.example.com` |
| **`NS`** | Name Server | Delegates a domain to its **authoritative DNS servers** | `example.com` $\rightarrow$ `ns1.example.com` |
| **`TXT`** | Text Record | Arbitrary human/machine text (domain verification, `SPF`/`DKIM`/`DMARC` *email anti-spoofing rules*) | `example.com` $\rightarrow$ `"v=spf1 include:_spf.google.com ~all"` |

> **Rule of Thumb:** A `CNAME` cannot be placed on the root/apex domain (like `example.com`) alongside other required records like `NS` or `MX` in standard DNS. Cloud providers offer proprietary workarounds (`ALIAS` / `ANAME` / CNAME flattening) for apex domains.

---

### 3.5 DNS Caching and TTL (Time to Live)

**Everyday Analogy: Writing a Phone Number on a Sticky Note With an Expiration Date**
If you called the recursive resolver from scratch for every single image, CSS file, and API request on a web page, the internet would crawl. Instead, every layer—your **browser**, your **operating system**, and the **recursive resolver**—caches the answer.

**Exact Definitions:**
- **DNS Caching:** Storing previously resolved DNS answers locally or at intermediate resolvers to avoid repeated network round-trips.
- **TTL (Time to Live):** A number (in **seconds**) attached to every DNS record by the authoritative server that tells caches **how long they are allowed to keep the record** before discarding it and asking again.
  - Common TTLs: `60` seconds (fast updates during migrations), `300` seconds (5 minutes, standard default), `3600`–`86400` seconds (1–24 hours for stable records).

**Why DNS changes take time ("DNS propagation"):**
If your old `A` record had a TTL of `3600` (1 hour) and you change your server IP, resolvers that cached the old record 5 minutes ago will legally keep serving the old IP for another 55 minutes. Before a planned server migration, engineers lower the TTL to `60` seconds a day in advance!

---

### 3.6 What Happens After You Enter a URL in a Browser?

When you type `https://api.example.com/v1/users` and press **Enter**, here is the big-picture sequence (we will dive deep into TCP, HTTP, and TLS in Chapters 3–5):

1. **URL Parsing:** The browser splits the URL into scheme (`https`), host (`api.example.com`), implicit port (`443`), and path (`/v1/users`).
2. **DNS Resolution:** The browser checks its own cache $\rightarrow$ OS cache (`/etc/hosts` + OS **stub resolver**, *the OS's tiny built-in DNS client*) $\rightarrow$ Recursive DNS Resolver to turn `api.example.com` into an IP address (e.g., `93.184.216.34`).
3. **TCP Connection (Chapter 3):** The browser opens a TCP connection to `93.184.216.34:443` using a 3-way handshake (`SYN`, `SYN-ACK`, `ACK`).
4. **TLS Handshake (Chapter 5):** Because the scheme is `https`, the browser and server verify certificates and negotiate encryption keys.
5. **HTTP Request & Response (Chapter 4):** The browser sends `GET /v1/users HTTP/1.1` (or HTTP/2/3) inside the encrypted tunnel, and the server replies with `200 OK` and JSON/HTML bytes.
6. **Rendering / Processing:** The browser parses the HTML/CSS/JS (or your Python client parses the JSON body).

---

## 4. How It Works Under the Hood

### How `socket.getaddrinfo()` Works in CPython

In Python, `socket.getaddrinfo(host, port)` is the modern, dual-stack (IPv4 + IPv6) function for DNS resolution. It wraps the OS C library function `getaddrinfo(3)`:
1. First, the OS checks `/etc/hosts` (or `C:\Windows\System32\drivers\etc\hosts` on Windows) for static overrides.
2. Next, it checks local DNS caches (e.g., `systemd-resolved` on Linux, `mDNSResponder` on macOS).
3. If not cached, it sends a **UDP packet to port 53** of your configured recursive resolver.

### Why Standard DNS Blocks `asyncio` (and How `loop.getaddrinfo()` Fixes It)

Notice a subtle trap! Even though DNS uses fast UDP packets, the OS C function `getaddrinfo(3)` is **synchronous and blocking**. If a DNS server is slow or unreachable (taking 2–5 seconds to time out), calling `socket.getaddrinfo()` directly inside an `async def` coroutine **freezes the entire `asyncio` event loop**—no other coroutines or HTTP requests can run during that time!

How does `asyncio` solve this?
`await loop.getaddrinfo(host, port)` offloads the blocking `socket.getaddrinfo()` call to Python's default **thread pool executor** (`ThreadPoolExecutor`), frees the event loop to run other tasks concurrently, and resumes your coroutine as soon as the thread finishes resolving the name.

---

## 5. Step-by-Step Code Examples

### 5.1 Resolving Hostnames with `socket.getaddrinfo()` (Standard Library)

`socket.getaddrinfo()` returns a list of 5-tuples: `(family, type, proto, canonname, sockaddr)`. It automatically returns both IPv4 (`AF_INET`) and IPv6 (`AF_INET6`) addresses when available.

```python
import socket


def resolve_host(host: str, port: int = 443) -> None:
    print(f"Resolving {host}:{port} via socket.getaddrinfo()...")
    try:
        results = socket.getaddrinfo(
            host,
            port,
            family=socket.AF_UNSPEC,  # Allow both IPv4 and IPv6
            type=socket.SOCK_STREAM,  # TCP
        )
    except socket.gaierror as exc:
        print(f"  DNS resolution failed: {exc}")
        return

    for family, _socktype, _proto, _canonname, sockaddr in results:
        version = "IPv6" if family == socket.AF_INET6 else "IPv4"
        ip = sockaddr[0]
        resolved_port = sockaddr[1]
        print(f"  [{version}] {ip}:{resolved_port}")


if __name__ == "__main__":
    resolve_host("localhost", 8000)
    resolve_host("example.com", 443)
```

### 5.2 Querying `A`, `AAAA`, `CNAME`, `MX`, and `TXT` Records with `dnspython`

`socket.getaddrinfo()` only gives you IP addresses (`A`/`AAAA`). To inspect `MX`, `TXT`, `CNAME`, and exact **TTL** values, backend engineers use `dnspython` (`pip install dnspython`).

```python
try:
    import dns.resolver
except ImportError:
    dns = None  # type: ignore[assignment]


def query_dns_records(domain: str, record_type: str) -> None:
    if dns is None:
        print("dnspython is not installed. Run: pip install dnspython")
        return

    print(f"\nQuerying {record_type} records for {domain}:")
    try:
        answers = dns.resolver.resolve(domain, record_type)
        ttl = answers.rrset.ttl if answers.rrset else "unknown"
        print(f"  TTL: {ttl} seconds")
        for rdata in answers:
            print(f"  -> {rdata.to_text()}")
    except dns.resolver.NoAnswer:
        print(f"  No {record_type} record found.")
    except dns.resolver.NXDOMAIN:
        print(f"  Domain {domain} does not exist (NXDOMAIN).")
    except Exception as exc:
        print(f"  DNS query error: {exc}")


if __name__ == "__main__":
    for rtype in ("A", "AAAA", "MX", "TXT"):
        query_dns_records("example.com", rtype)
    query_dns_records("www.github.com", "CNAME")
```

### 5.3 Non-Blocking Async DNS Resolution with `asyncio` (`loop.getaddrinfo`)

Here is how `asyncio` resolves multiple hostnames concurrently without blocking the event loop:

```python
import asyncio
import socket


async def async_resolve(host: str, port: int = 443) -> list[str]:
    loop = asyncio.get_running_loop()
    try:
        # Offloads blocking getaddrinfo() to the loop's thread pool
        infos = await loop.getaddrinfo(
            host,
            port,
            family=socket.AF_UNSPEC,
            type=socket.SOCK_STREAM,
        )
    except socket.gaierror as exc:
        print(f"{host}: failed ({exc})")
        return []

    ips = sorted({info[4][0] for info in infos})
    print(f"{host} -> {ips}")
    return ips


async def main() -> None:
    hosts = ["example.com", "python.org", "github.com"]
    await asyncio.gather(*(async_resolve(h) for h in hosts))


if __name__ == "__main__":
    asyncio.run(main())
```

---

## 6. Common Beginner Mistakes

1. **Using `socket.gethostbyname()` instead of `socket.getaddrinfo()`:**
   - **Symptom:** Your app only supports IPv4 and fails on IPv6-only networks or containers.
   - **Fix:** Always prefer `socket.getaddrinfo()`, which is dual-stack (IPv4 + IPv6) and returns ready-to-use socket address tuples.

2. **Calling `socket.getaddrinfo()` inside `async def` code:**
   - **Symptom:** Your FastAPI or `asyncio` worker experiences sudden latency spikes affecting *all* users whenever an external hostname is slow to resolve.
   - **Fix:** Use `await asyncio.get_running_loop().getaddrinfo(...)` or an async HTTP/DNS client (like `httpx` or `aiodns`) that already handles non-blocking resolution.

3. **Forgetting to lower TTL before a server migration:**
   - **Symptom:** You update your `A` record to a new server IP, and half your users still hit the old server for hours.
   - **Fix:** Lower the DNS record's TTL (e.g., from `3600` to `60` seconds) at least 24 hours *before* switching the IP.

4. **Confusing `NXDOMAIN` with `NoAnswer`:**
   - **Symptom:** Treating every DNS error as "domain does not exist."
   - **Fix:** `NXDOMAIN` means the domain itself does not exist; `NoAnswer` means the domain exists, but it has no record of the requested type (for example, no `AAAA` record on an IPv4-only domain).

---

## 7. Real-World Usage

- **Zero-Downtime Deployments & Load Balancing:** DNS `A`/`AAAA` and `CNAME` records route traffic to cloud load balancers (AWS ALB, Cloudflare) and allow switching regions during outages.
- **Email Deliverability & Anti-Spoofing:** Backend systems sending transactional emails (password resets, receipts) rely on `MX` records to find recipient mail servers and `TXT` records (`SPF`, `DKIM`, `DMARC` — *email anti-spoofing rules*) to prove emails are not spam.
- **Service Discovery in Containers:** Inside Docker Compose or Kubernetes (`my-db.default.svc.cluster.local`), an internal DNS server automatically maps service names to dynamic container IPs so your app code never hardcodes IP addresses.

---

## 8. Quick Cheat Sheet

| Term / Tool | Meaning |
| :--- | :--- |
| **DNS** | Translates domain names (`api.example.com`) into IP addresses |
| **Recursive Resolver** | Does the multi-step lookup for your device and caches results |
| **Authoritative Server** | Official source of truth holding a domain's DNS records |
| **`A` / `AAAA`** | Maps domain $\rightarrow$ IPv4 (`A`) or IPv6 (`AAAA`) |
| **`CNAME`** | Alias pointing one domain name to another domain name |
| **`MX` / `TXT`** | Mail server routing (`MX`) and verification/security text (`TXT`) |
| **TTL** | Cache lifetime in seconds before a resolver must re-query |
| **`socket.getaddrinfo()`** | Standard library dual-stack DNS lookup (blocking) |
| **`loop.getaddrinfo()`** | `asyncio`-safe non-blocking DNS lookup via thread pool |

---

## 9. Practice Exercises

1. **Dual-Stack Resolver:** Write a Python script using `socket.getaddrinfo()` that takes a domain name and prints its IPv4 and IPv6 addresses in two separate lists.
2. **Email & Verification Inspector:** Using `dnspython`, query the `MX` and `TXT` records of a well-known domain (such as `python.org` or `github.com`) and print their TTLs.
3. **Concurrent Async Lookup:** Extend the `asyncio` example in Section 5.3 to measure how long resolving 5 domains takes concurrently with `asyncio.gather()` compared to resolving them one by one in a loop.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 3, make sure you can answer **yes** to every item:

- [ ] Can I explain **what DNS is** using the contacts app / phone book analogy?
- [ ] Can I read a **domain name** from right to left (Root $\rightarrow$ TLD $\rightarrow$ Domain $\rightarrow$ Subdomain)?
- [ ] Can I trace a **DNS resolution** across Browser Cache, Recursive Resolver, Root, TLD, and Authoritative servers?
- [ ] Do I know what **`A`**, **`AAAA`**, **`CNAME`**, **`MX`**, and **`TXT`** records are used for?
- [ ] Can I explain **DNS caching** and **TTL**, and why engineers lower TTL before migrations?
- [ ] Can I resolve names in Python using **`socket.getaddrinfo()`** and **`dnspython`**?
- [ ] Do I know why standard DNS blocks `asyncio` and how **`loop.getaddrinfo()`** avoids blocking?
- [ ] Can I summarize **what happens after entering a URL in a browser**?

---

> **Next:** [Chapter 3: TCP and UDP →](./ch03-tcp-and-udp.md)
