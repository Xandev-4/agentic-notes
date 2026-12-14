# Chapter 1: Computer Networking Foundations

> **Navigation:** [← Phase 6 Capstone](../phase-06-professional-software-engineering/capstone-project.md) | [Phase 7 Home](./README.md) | [Chapter 2: DNS →](./ch02-dns.md)

---

## 1. Introduction

Every backend application you will ever build—whether it is a FastAPI REST service, a PostgreSQL database query, a Redis cache lookup, or an AI agent calling an LLM API—depends on one thing: **sending bytes from one computer to another reliably**.

When your Python program calls `httpx.get("https://api.example.com/users")`, it feels like a single line of magic. Underneath that single line, however, your operating system, network card, home/office router, ISP switches, firewalls, and distant data-center servers are cooperating in a carefully layered choreography.

If you do not understand what happens beneath your Python code, networking bugs feel impossible to debug:
- Why does `127.0.0.1:8000` work on your laptop, while a Docker container or coworker cannot reach it?
- What is the difference between a **MAC address**, an **IP address**, and a **port**?
- Why did a firewall block port `5432`, and how do routers and switches move your packets across the globe?

By the end of this chapter, you will clearly understand:
- **What a network is** and how **client-server architecture** powers the modern web.
- **IP addresses** (**IPv4** and **IPv6**), **MAC addresses**, and **ports** (building address vs. hardware serial vs. apartment number).
- **Switches**, **routers**, and **firewalls**, and how they work together across **LANs** and **WANs**.
- **The OSI model** (7 layers) and **the TCP/IP model** (4 layers), including how data is wrapped in headers (**encapsulation**).
- **Inspecting the network from Python** using `socket`, `ipaddress`, and `psutil`.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Basic Python syntax, functions, and dictionaries** (Phase 1).
- **Context managers (`with` statements) and exception handling** (Phase 1 & Phase 2).
- **Terminal / shell basics** (Phase 0) — running Python scripts in a virtual environment.
- Optional third-party package for hardware/interface inspection: `psutil` (`pip install psutil`). Standard library modules `socket` and `ipaddress` require no installation.

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is a Network?

**Everyday Analogy: A Postal & Road System**
If two friends live in different houses and want to exchange letters, they need roads connecting their houses, envelopes, addresses, and rules for how mail is picked up and delivered. Without roads and addressing rules, a letter sits on a desk forever.

**Exact Definition:**
A **computer network** is two or more computing devices (laptops, servers, phones, routers, IoT sensors) connected via physical cables (Ethernet, fiber optics) or wireless signals (Wi-Fi, cellular) so they can exchange digital data according to shared rules called **protocols**.

---

### 3.2 Client-Server Architecture

**Everyday Analogy: Ordering at a Restaurant**
When you walk into a restaurant, **you** are the customer who asks for food ("I would like a margherita pizza"). The **kitchen** waits for orders, prepares the food, and sends it back to your table. You do not walk into the kitchen and cook it yourself, and the kitchen does not randomly throw pizzas at people walking down the street—it responds to requests.

**Exact Definition:**
**Client-server architecture** is a communication model with two distinct roles:
- **Client:** The program that **initiates** a connection and sends a **request** (for example, your web browser, a mobile app, or a Python script using `httpx`).
- **Server:** The program that **waits (listens)** for incoming requests, processes them, and sends back a **response** (for example, an Nginx web server, a FastAPI/Uvicorn backend, or a PostgreSQL database).

```mermaid
sequenceDiagram
    participant C as "Client (Browser / Python Script)"
    participant S as "Server (FastAPI / PostgreSQL)"
    Note over S: "Listening on IP + Port (e.g. 0.0.0.0:8000)"
    C->>S: "1. Opens connection & sends Request"
    S->>S: "2. Processes request / queries data"
    S-->>C: "3. Sends Response back to Client"
```

---

### 3.3 IP Addresses (IPv4 and IPv6)

**Everyday Analogy: The Street Address of an Apartment Building**
If you mail a package to a friend, the postal carrier needs the **street address of their apartment building** (for example, `742 Evergreen Terrace`) to get the package to the right building in the right city.

**Exact Definition:**
An **IP (Internet Protocol) address** is a numerical label assigned to a device (or network interface) on an IP network so packets know **where to go** and **where they came from**.

There are two versions in use today:

1. **IPv4 (Internet Protocol version 4):**
   - Uses **32 bits** (4 bytes), written as four decimal numbers (`0–255`) separated by dots: e.g., `192.168.1.42` or `142.250.190.78`.
   - Total possible addresses: $2^{32} \approx 4.3\text{ billion}$ (which ran out globally because of phones, laptops, cloud VMs, and smart devices).
   - **Special IPv4 addresses you will see constantly in backend work:**
     - `127.0.0.1` (**Loopback / localhost**): Always means "this exact machine itself." Traffic never leaves your network card.
     - `0.0.0.0` (**Unspecified / all interfaces**): When a server binds to `0.0.0.0`, it means "accept connections arriving on *any* network interface on this machine" (localhost, Wi-Fi, Ethernet, Docker bridge).
     - **Private IPv4 ranges (`RFC 1918`, the internet standard reserving private IPs)** used inside homes, offices, and **VPCs** (*cloud private networks* — not routable on the public internet):
       - `10.0.0.0/8` (`10.0.0.0` – `10.255.255.255`)
       - `172.16.0.0/12` (`172.16.0.0` – `172.31.255.255`)
       - `192.168.0.0/16` (`192.168.0.0` – `192.168.255.255`)
     - **NAT (Network Address Translation):** Because private IPs cannot be routed on the public internet, your router acts like an **office switchboard**—swapping your device's private IP (e.g., `192.168.1.42`) for the router's single public IP on the way out, and mapping replies back to the right device on the way in.

2. **IPv6 (Internet Protocol version 6):**
   - Uses **128 bits** (16 bytes), written as eight groups of 4 hexadecimal digits separated by colons: e.g., `2001:0db8:85a3:0000:0000:8a2e:0370:7334`.
   - Consecutive groups of all zeros can be compressed once with `::` (e.g., `2001:db8:85a3::8a2e:370:7334`).
   - Total possible addresses: $2^{128} \approx 3.4 \times 10^{38}$ — practically inexhaustible.
   - **Special IPv6 addresses:**
     - `::1`: Loopback (equivalent to IPv4 `127.0.0.1`).
     - `::`: Unspecified / all interfaces (equivalent to IPv4 `0.0.0.0`).

> **Deep Dive (Optional / Skim for Now): CIDR Notation & Subnets**
> You will often see IP ranges written with a slash, like `192.168.1.0/24`. This is **CIDR (Classless Inter-Domain Routing)** notation. The `/24` means the first 24 bits identify the **network** (`192.168.1`), leaving the remaining $32 - 24 = 8$ bits (`0–255`) for individual **hosts** on that network. Cloud providers (AWS, GCP, Azure) use CIDR blocks to carve up Virtual Private Clouds (VPCs).

---

### 3.4 MAC Addresses

**Everyday Analogy: A Person's Passport Number or Hardware Serial Number**
Even if you move to a new apartment (getting a new IP address), your passport number stays tied to *you*. Similarly, if you take your laptop from your home Wi-Fi to a coffee shop Wi-Fi, your laptop gets a **different IP address**, but its **hardware identity** stays the same.

**Exact Definition:**
A **MAC (Media Access Control) address** is a globally unique **48-bit** (6-byte) hardware identifier burned into a physical Network Interface Card (NIC) by its manufacturer. It is usually written as six pairs of hex digits separated by colons or hyphens: e.g., `3c:22:fb:a1:90:14`.

- **IP address vs. MAC address:**
  - **IP address** = logical, changeable location address used to route across the internet (Layer 3).
  - **MAC address** = physical, permanent hardware address used to deliver frames on the *immediate local wire/Wi-Fi segment* (Layer 2).

---

### 3.5 Ports

**Everyday Analogy: The Apartment Number Inside the Building**
Suppose your package arrives at `742 Evergreen Terrace` (the **IP address**). There are 50 apartments inside that building! Without an **apartment number** (say, `Apt 8000`), the courier does not know which tenant should receive the package.

**Exact Definition:**
A **port** is a **16-bit unsigned integer** (`0` to `65535`) used by the operating system to multiplex network traffic and route incoming packets to the **specific running process/application** on a machine.

- **Well-Known Ports (`0–1023`):** Reserved for standard system services:
  - `22`: SSH
  - `53`: DNS
  - `80`: HTTP
  - `443`: HTTPS
- **Registered Ports (`1024–49151`):** Commonly used by databases and backend apps:
  - `5432`: PostgreSQL
  - `6379`: Redis
  - `8000` / `8080`: Common local HTTP/FastAPI dev servers
- **Ephemeral / Dynamic Ports (`49152–65535`):** Temporarily assigned by your OS to the **client** side of an outgoing connection so the server knows which client tab/script to reply to.

Together, an **IP address + Port** form a **socket address** (e.g., `127.0.0.1:8000`).

---

### 3.6 Switches, Routers, and Firewalls

**Everyday Analogy: Apartment Mailroom, Highway Interchanges, and Building Security**
- **Switch (Local Mailroom):** Hands mail directly to apartments *inside the same building* using their local IDs (MAC addresses).
- **Router (Highway Interchange / Post Office):** Looks at the city and street address (IP address) on a package and decides which highway (next network hop) moves it closer to its destination.
- **Firewall (Security Guard at the Door):** Checks a rulebook ("Is visitor allowed on Apartment 443? Yes. Apartment 5432 from the outside street? Blocked!").

**Exact Definitions:**
- **Switch:** A Layer 2 networking device that connects multiple devices **within the same local network (LAN)**. It learns which **MAC address** lives on which physical Ethernet port and forwards frames only to the intended device.
- **Router:** A Layer 3 networking device that connects **different networks together** (for example, your home LAN to your ISP's network, or two cloud subnets). It reads the destination **IP address** in each packet and forwards it toward the next hop using a routing table.
- **Firewall:** A network security system (hardware appliance, cloud security group, or OS-level software like `ufw`/`iptables`) that inspects incoming and outgoing traffic and **allows or blocks** packets based on rules (IP addresses, ports, protocols).

---

### 3.7 LAN and WAN

**Everyday Analogy: Your Office Building vs. The Global Shipping Network**
Inside your home or office, walking from your desk to the printer is fast, private, and directly under your control (**LAN**). Shipping a box from New York to Tokyo crosses oceans, highways, and third-party carriers (**WAN**).

**Exact Definitions:**
- **LAN (Local Area Network):** A network covering a small physical area—such as a home, office floor, or single data center rack—where devices communicate directly via switches and Wi-Fi access points with very low latency (often $<1\text{ ms}$).
- **WAN (Wide Area Network):** A network spanning large geographical distances (cities, countries, continents) by connecting multiple LANs together through routers and ISP/telecom backbones. The **Internet** is the largest WAN in the world.

---

### 3.8 The OSI Model vs. The TCP/IP Model

**Everyday Analogy: Mailing a Physical Package in Nested Envelopes**
When you send a confidential contract overseas:
1. You write the letter (**Application data**).
2. You put it in a signed envelope with a tracking number (**Transport header**).
3. You put that inside a shipping box with the street address (**Network / IP header**).
4. You put a local courier barcode on the box for the truck driver (**Link / MAC frame**).
5. The truck drives over physical asphalt and cables (**Physical signals**).

At the destination, the receiver peels off each layer in reverse order until only the letter remains!

**Exact Definitions:**
- **OSI (Open Systems Interconnection) Model:** A **7-layer conceptual reference model** created by ISO to standardize how network functions are described.
- **TCP/IP Model (Internet Protocol Suite):** A **4-layer practical model** that the real internet is actually built on.

| OSI Layer | Name | What It Does | Real-World Examples | TCP/IP Layer |
| :---: | :--- | :--- | :--- | :--- |
| **7** | **Application** | User-facing protocols & message formats | HTTP, HTTPS, DNS, SSH, SMTP | **Application** |
| **6** | **Presentation** | Data encoding, compression, encryption | UTF-8, JSON, TLS/SSL | **Application** |
| **5** | **Session** | Managing dialogue/session state | Session tokens, RPC state | **Application** |
| **4** | **Transport** | Process-to-process delivery via **ports** | TCP, UDP | **Transport** |
| **3** | **Network** | Logical addressing (**IP**) & routing across networks | IPv4, IPv6, ICMP, Routers | **Internet** |
| **2** | **Data Link** | Local wire delivery via **MAC** addresses | Ethernet, Wi-Fi (802.11), Switches | **Link (Network Access)** |
| **1** | **Physical** | Raw bits (`0`/`1`) as electrical, light, or radio waves | Copper cables, fiber optics, radio | **Link (Network Access)** |

```mermaid
flowchart LR
    subgraph App["1. Sender Encapsulation (Top to Bottom)"]
        A1["Application Data (HTTP / JSON)"] --> A2["Transport Header + Data (TCP Segment: Port 443)"]
        A2 --> A3["Network Header + Segment (IP Packet: Src/Dst IP)"]
        A3 --> A4["Link Header + Packet + Trailer (Ethernet Frame: MAC)"]
        A4 --> A5["Physical Bits (0s and 1s on Cable/Wi-Fi)"]
    end
    A5 -->|"Crosses Switches and Routers"| B5
    subgraph Recv["2. Receiver Decapsulation (Bottom to Top)"]
        B5["Physical Bits Received"] --> B4["Strip Link Frame (Verify MAC)"]
        B4 --> B3["Strip IP Header (Verify IP)"]
        B3 --> B2["Strip TCP Header (Route to Port 443)"]
        B2 --> B1["Deliver Application Data to Server"]
    end
```

> **Deep Dive (Optional / Skim for Now): PDU Names Across Layers**
> Engineers use specific names for a chunk of data at each layer (**Protocol Data Units / PDUs**):
> - Layer 7 (Application): **Data / Message**
> - Layer 4 (Transport): **Segment** (TCP) or **Datagram** (UDP)
> - Layer 3 (Network / Internet): **Packet**
> - Layer 2 (Data Link): **Frame**
> - Layer 1 (Physical): **Bits**

---

## 4. How It Works Under the Hood

When a Python backend sends an HTTP request to `142.250.190.78:443`:

1. **OS Kernel Socket Creation:** Python's `socket` module asks the OS kernel for a **file descriptor** representing a network endpoint.
2. **Ephemeral Port Allocation:** The OS picks a free local port (e.g., `52314`) and pairs it with your machine's local IP (e.g., `192.168.1.42`).
3. **Encapsulation:** The kernel wraps your payload in a **TCP header** (source port `52314`, destination port `443`), an **IP header** (source IP `192.168.1.42`, destination IP `142.250.190.78`), and an **Ethernet/Wi-Fi frame** (destination MAC = your **default gateway router's MAC**, *not* the final server's MAC! Your OS discovers the router's MAC from its IP using **ARP — Address Resolution Protocol**, which broadcasts *"Who has this IP? Send me your MAC!"* on the local network).
4. **Hop-by-Hop Routing:** Your **switch** sends the frame to your **router**. Your router strips the Ethernet frame, reads the destination IP, checks its routing table, puts a *new* Link frame on the packet for the next ISP router, and repeats until the packet reaches the destination server's LAN.
5. **Firewall & Port Delivery:** The destination server's firewall checks whether port `443` is allowed. If allowed, the OS kernel reads destination port `443` and delivers the bytes to the waiting server process.

---

## 5. Step-by-Step Code Examples

Let's inspect real networking details directly from Python using:
1. `socket` (standard library) — hostnames, local IPs, service ports.
2. `ipaddress` (standard library) — parsing IPv4/IPv6 addresses, checking private/loopback/subnet membership.
3. `psutil` (third-party library) — inspecting active network interfaces, MAC addresses, and open connections/ports.

### 5.1 Inspecting Hostname, IP, and Port Mappings with `socket`

```python
import socket


def inspect_basic_socket_info() -> None:
    # 1. Local machine hostname
    hostname = socket.gethostname()
    print(f"Local hostname: {hostname}")

    # 2. Well-known service port lookup (uses OS /etc/services)
    for service in ("http", "https", "postgresql", "ssh"):
        try:
            port = socket.getservbyname(service, "tcp")
            print(f"Service '{service}' -> TCP port {port}")
        except OSError:
            print(f"Service '{service}' not found in local service database")

    # 3. Reverse lookup: port -> service name
    print(f"Port 443 -> {socket.getservbyport(443, 'tcp')}")


if __name__ == "__main__":
    inspect_basic_socket_info()
```

### 5.2 Validating IPs, Subnets, and IPv4 vs. IPv6 with `ipaddress`

Python's built-in `ipaddress` module (Python 3.3+, fully typed in 3.13/3.14) is the cleanest way to validate IP inputs, check if an IP is private/loopback, and test whether an IP belongs to a CIDR subnet (for example, in rate-limiting or firewall allowlist logic).

```python
import ipaddress


def analyze_ip(raw_ip: str) -> None:
    # ip_address() automatically detects IPv4 vs IPv6
    addr = ipaddress.ip_address(raw_ip)
    print(f"\nAddress: {addr}")
    print(f"  Version:   IPv{addr.version}")
    print(f"  Private:   {addr.is_private}")
    print(f"  Loopback:  {addr.is_loopback}")
    print(f"  Global:    {addr.is_global}")


def check_subnet_membership(raw_ip: str, raw_cidr: str) -> bool:
    addr = ipaddress.ip_address(raw_ip)
    network = ipaddress.ip_network(raw_cidr, strict=False)
    # Only compare matching IP versions
    if addr.version != network.version:
        return False
    return addr in network


if __name__ == "__main__":
    for sample in ("127.0.0.1", "192.168.1.42", "8.8.8.8", "::1", "2001:4860:4860::8888"):
        analyze_ip(sample)

    office_lan = "10.20.0.0/16"
    print("\nSubnet checks against", office_lan)
    print("  10.20.5.99 in LAN?", check_subnet_membership("10.20.5.99", office_lan))
    print("  172.16.0.1 in LAN?", check_subnet_membership("172.16.0.1", office_lan))
```

### 5.3 Inspecting Interfaces, MAC Addresses, and Listening Ports with `psutil`

If `psutil` is installed (`pip install psutil`), you can inspect every network interface on your machine—including its IPv4, IPv6, and MAC (`AF_LINK`) addresses—as well as which ports are currently listening.

```python
import socket

try:
    import psutil
except ImportError:
    psutil = None  # type: ignore[assignment]


def list_network_interfaces() -> None:
    if psutil is None:
        print("psutil is not installed. Run: pip install psutil")
        return

    addrs = psutil.net_if_addrs()
    stats = psutil.net_if_stats()

    for iface_name, iface_addrs in addrs.items():
        is_up = stats[iface_name].isup if iface_name in stats else False
        print(f"\nInterface: {iface_name} (up={is_up})")
        for entry in iface_addrs:
            if entry.family == socket.AF_INET:
                print(f"  IPv4: {entry.address} (netmask={entry.netmask})")
            elif entry.family == socket.AF_INET6:
                print(f"  IPv6: {entry.address}")
            elif entry.family == getattr(psutil, "AF_LINK", -1):
                print(f"  MAC:  {entry.address}")


def list_listening_tcp_ports(limit: int = 10) -> None:
    if psutil is None:
        return

    print("\nSample listening TCP sockets:")
    shown = 0
    try:
        connections = psutil.net_connections(kind="tcp")
    except psutil.AccessDenied:
        print("  Permission denied reading all system sockets (try inspecting own process).")
        return

    for conn in connections:
        if conn.status == psutil.CONN_LISTEN and conn.laddr:
            print(f"  {conn.laddr.ip}:{conn.laddr.port} (pid={conn.pid})")
            shown += 1
            if shown >= limit:
                break


if __name__ == "__main__":
    list_network_interfaces()
    list_listening_tcp_ports()
```

---

## 6. Common Beginner Mistakes

1. **Binding a dev server to `127.0.0.1` inside Docker or on a remote VM:**
   - **Symptom:** Your server says `Running on http://127.0.0.1:8000`, and `curl localhost:8000` works *inside* the container, but your browser on the host gets `Connection refused`.
   - **Fix:** `127.0.0.1` only accepts traffic from inside the same host/container. Bind to `0.0.0.0:8000` when the server must accept connections from other interfaces or Docker port-forwarding.

2. **Confusing `ipaddress.ip_address()` with hostnames or ports:**
   - **Symptom:** Passing `"localhost"` or `"127.0.0.1:8000"` to `ipaddress.ip_address(...)` raises `ValueError`.
   - **Fix:** `ipaddress` parses pure IP strings only (no hostnames, no `:port` suffix). Strip ports or resolve hostnames first.

3. **Thinking a firewall error is a code bug:**
   - **Symptom:** A request hangs until timeout (`TimeoutError`) instead of failing fast with `ConnectionRefusedError`.
   - **Fix:** `ConnectionRefusedError` usually means the packet reached the host, but no process is listening on that port. A silent **timeout** often means a **firewall** dropped the packet without replying.

4. **Comparing IPv4 and IPv6 strings directly:**
   - **Symptom:** `"2001:0db8::1" == "2001:db8::1"` is `False` as strings, even though they are the exact same IPv6 address.
   - **Fix:** Always normalize with `ipaddress.ip_address(...)` before comparing.

---

## 7. Real-World Usage

- **Cloud & Kubernetes:** Every pod in Kubernetes gets its own cluster-internal IP address, communicates over virtual switches/routers, and exposes specific container ports.
- **Security & Allowlisting:** API gateways (Nginx, Cloudflare, AWS ALB) inspect client IP addresses with CIDR logic (`ipaddress.ip_network`) to enforce rate limits, block abuse, or restrict admin endpoints to corporate VPN ranges.
- **Observability & Health Checks:** Monitoring agents use libraries like `psutil` to report interface throughput, packet drops, and open listening ports on production hosts.

---

## 8. Quick Cheat Sheet

| Concept | Everyday Analogy | Layer | Key Fact |
| :--- | :--- | :--- | :--- |
| **IP Address (IPv4/IPv6)** | Building street address | Network (L3) | `127.0.0.1` / `::1` = loopback; `0.0.0.0` / `::` = all interfaces |
| **MAC Address** | Hardware passport / serial | Data Link (L2) | 48-bit hex burned into NIC; used only on local LAN hop |
| **Port** | Apartment number | Transport (L4) | `0–65535`; `80` HTTP, `443` HTTPS, `5432` Postgres |
| **Switch** | Building mailroom | Data Link (L2) | Forwards frames inside a LAN by MAC address |
| **Router** | Highway interchange | Network (L3) | Routes packets between networks by IP address |
| **Firewall** | Security guard | L3 / L4 / L7 | Allows or drops traffic by IP, port, and protocol rules |
| **LAN vs. WAN** | Office vs. global shipping | Physical / Logical | LAN = fast local network; WAN = long-distance network (Internet) |
| **OSI vs. TCP/IP** | 7-step blueprint vs. 4-layer engine | All | Data is encapsulated going down, decapsulated going up |

---

## 9. Practice Exercises

1. **IP Inspector CLI:** Write a Python script that accepts an IP string from `input()`, parses it with `ipaddress.ip_address()`, and prints whether it is IPv4 or IPv6, private, loopback, or globally routable. Handle invalid inputs gracefully with `try/except ValueError`.
2. **Subnet Allowlist Checker:** Create a list of allowed CIDR strings (`["127.0.0.0/8", "10.0.0.0/8", "192.168.1.0/24"]`) and write a function `is_allowed_ip(ip_str: str) -> bool` that returns `True` if the IP matches any allowed network.
3. **Port Scanner Awareness (Localhost Only):** Using `psutil` (or `socket`), list all ports currently listening on your own machine (`127.0.0.1`) and identify which process (`pid`) owns each port.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 2, make sure you can answer **yes** to every item:

- [ ] Can I explain **client-server architecture** and distinguish a **client** from a **server**?
- [ ] Can I explain the difference between an **IP address**, a **MAC address**, and a **port** using the apartment building analogy?
- [ ] Do I know what `127.0.0.1`, `::1`, and `0.0.0.0` mean when running a backend server?
- [ ] Can I explain what a **switch**, a **router**, and a **firewall** each do?
- [ ] Can I distinguish a **LAN** from a **WAN**?
- [ ] Can I map the **7 OSI layers** to the **4 TCP/IP layers** and explain **encapsulation**?
- [ ] Can I use Python's `socket`, `ipaddress`, and `psutil` to inspect hostnames, IPv4/IPv6 addresses, subnets, and network interfaces?

---

> **Next:** [Chapter 2: DNS →](./ch02-dns.md)
