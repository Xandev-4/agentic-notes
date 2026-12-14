# Chapter 5: HTTPS and TLS

> **Navigation:** [← Chapter 4: HTTP Protocol](./ch04-http-protocol.md) | [Phase 7 Home](./README.md) | [Chapter 6: REST API Design →](./ch06-rest-api-design.md)

---

## 1. Introduction

In Chapter 4, you saw how HTTP sends requests and responses as plain text over a TCP pipe. On a local test server (`localhost`), that is harmless. On the real internet—where your packets hop through coffee-shop Wi-Fi routers, ISP switches, and public cell towers—plain HTTP is like **mailing a postcard**: anyone who touches the card along the way can read your password, steal your session cookie, or even cross out a dollar amount and write a different one.

**HTTPS** (**HTTP Secure**) puts that HTTP traffic inside an armored, tamper-proof envelope provided by **TLS** (**Transport Layer Security**).

Think of HTTPS using two everyday objects:
- **Encryption** is like writing your message in a secret code so eavesdroppers only see scrambled nonsense.
- **Digital Certificates & Certificate Authorities (CAs)** are like a **government-issued passport**: before you hand over your credit card, the server shows a signed passport proving it really is `bank.com` and not an imposter sitting at the coffee-shop router.

By the end of this chapter, you will understand why HTTPS exists, how symmetric and asymmetric cryptography team up, how the **TLS 1.3 handshake** works, how certificate validation stops imposters, and how to use Python's `ssl`, `certifi`, and `cryptography` libraries safely.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- TCP connections and sockets from [Chapter 3](./ch03-tcp-and-udp.md).
- HTTP requests, responses, headers, and status codes from [Chapter 4](./ch04-http-protocol.md).
- Basic Python `socket`, `pathlib`, and `datetime` usage.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Why HTTPS Exists

- **Plain-English Idea:** Plain HTTP has three huge problems on an untrusted network: anyone on the path can **read** your data (no privacy), **change** your data in flight (no integrity), or **pretend** to be the website you wanted (no identity proof).
- **Technical Definition:** **HTTPS** is HTTP layered over **TLS** (RFC 8446 for TLS 1.3), typically on TCP port `443`. TLS provides three security guarantees:
  1. **Confidentiality:** Data is encrypted so passive eavesdroppers only see ciphertext.
  2. **Integrity:** Every record includes an authentication tag (AEAD) so any bit-flipping or tampering is immediately detected and rejected.
  3. **Authentication:** The server proves its identity using an X.509 digital certificate signed by a trusted Certificate Authority (CA).

### 3.2 Encryption (Plaintext, Ciphertext, Ciphers, and AEAD)

- **Plain-English Idea:** Encryption scrambles readable text (**plaintext**) using a mathematical recipe (**cipher**) and a secret (**key**) into unreadable gibberish (**ciphertext**). Only someone with the right key can unscramble it back.
- **Technical Definition:** Modern TLS 1.3 exclusively uses **AEAD** (**Authenticated Encryption with Associated Data**) ciphers—specifically `AES-128-GCM`, `AES-256-GCM`, and `ChaCha20-Poly1305`. AEAD encrypts the payload *and* produces an integrity tag in one pass, preventing attackers from silently modifying encrypted bytes.

### 3.3 Symmetric vs. Asymmetric Cryptography

Cryptography comes in two flavors, and HTTPS needs **both**:

| Feature | Symmetric Cryptography | Asymmetric (Public-Key) Cryptography |
| :--- | :--- | :--- |
| **Everyday Analogy** | **A locked safe with one shared key:** both Alice and Bob hold identical copies of the same physical key. | **A snap-shut padlock and its unique key:** anyone can snap your open padlock shut (**public key**), but only you hold the **private key** that opens it. |
| **Keys Used** | **One shared secret key** for both encryption and decryption. | **A matched pair:** a **public key** (shared openly) and a **private key** (kept strictly secret). |
| **Speed** | **Extremely fast** (gigabytes per second using hardware AES instructions). | **100x–1,000x slower** (heavy math on large numbers or elliptic curves). |
| **Key Distribution Problem** | Hard! How do you safely send the shared key to a stranger over the internet? | Solved! You can broadcast your public key to the whole world without risk. |
| **Role in TLS** | Encrypts all actual HTTP requests and responses after the handshake. | Used *only* during the TLS handshake to verify identity and agree on a shared symmetric session key. |

### 3.4 Public and Private Keys

- **Plain-English Idea:** Your **public key** is like your mailing address plus an open padlock—you can print it on a business card. Your **private key** is the master key kept in your vault—if anyone steals it, they can impersonate you.
- **Technical Definition:** In asymmetric cryptography (such as **RSA**, **ECDSA**, **Ed25519**, or **X25519** — *standard algorithm names; you don't need to implement their math*), the public and private keys are mathematically linked:
  - **Key Exchange (e.g., ECDHE / X25519):** Two parties combine their own ephemeral private key with the other's ephemeral public key to compute the **exact same shared secret** without ever sending that secret over the wire.
  - **Digital Signatures (e.g., ECDSA / RSA-PSS):** The owner signs a **message hash** (a fixed-size cryptographic fingerprint of the data, covered in Ch 7) with their **private key**. Anyone with the **public key** can verify the signature came from that private key and that the message was not altered.

> **Deep Dive (Optional / Skim for Now): Forward Secrecy (PFS)**
> In older TLS versions, if a server used static RSA encryption and an attacker recorded all encrypted traffic today, then stole the server's private key 3 years later, the attacker could decrypt all 3 years of past traffic.
> **TLS 1.3** forbids static RSA key transport and requires **ephemeral** key exchange (**ECDHE** — Elliptic Curve Diffie-Hellman Ephemeral). Fresh temporary keys are generated for every single connection and thrown away afterward. Even if the server's long-term private key is compromised in the future, past recorded traffic remains unreadable.

### 3.5 Digital Certificates (X.509)

- **Plain-English Idea:** Knowing a public key is not enough. If an attacker intercepts your connection and hands you *their* public key claiming "Hey, I'm `bank.com`!", how would you know they are lying? A **digital certificate** is like a **passport**: it binds a **name** (`bank.com`), a **public key**, and an **expiration date**, all **stamped and signed** by a trusted authority.
- **Technical Definition:** TLS uses **X.509 v3** certificates (defined in RFC 5280), which contain:
  - **Subject & SAN (Subject Alternative Name):** The exact domain names or IPs the certificate is valid for (e.g., `api.example.com`, `*.example.com`).
  - **Subject Public Key Info:** The server's public key and algorithm.
  - **Validity Period:** `notBefore` and `notAfter` timestamps.
  - **Issuer:** The Certificate Authority (CA) that verified and signed this certificate.
  - **Digital Signature:** The CA's cryptographic signature over all the fields above.

### 3.6 Certificate Authorities (CAs) and the Chain of Trust

- **Plain-English Idea:** You trust a passport because you trust the government that issued it. Similarly, your laptop and browser come pre-loaded with a list of trusted **Certificate Authorities (CAs)** (like DigiCert, Let's Encrypt, Sectigo, and GlobalSign).
- **Technical Definition:** CAs form a **Chain of Trust**:
  1. **Root CA:** Kept offline in ultra-secure vaults. Its self-signed root certificate is pre-installed in your OS, browser, or Python's `certifi` bundle (**trust store**).
  2. **Intermediate CA:** Signed by the Root CA; handles day-to-day certificate signing so the Root key stays offline.
  3. **Leaf (Server) Certificate:** Issued to `example.com` and signed by the Intermediate CA.
- **Let's Encrypt & ACME:** Historically, certificates cost money and required manual renewal. **Let's Encrypt** (using the automated **ACME** protocol) made free, automated 90-day HTTPS certificates the standard across the web.

### 3.7 The TLS 1.3 Handshake

- **Plain-English Idea:** Before sending a single HTTP byte, client and server do a quick **1-round-trip** introduction: they agree on the encryption recipe, exchange temporary key pieces to build a shared secret, and the server flashes its signed passport (certificate) plus a fresh signature proving it actually holds the matching private key.
- **Technical Definition (RFC 8446):** TLS 1.3 streamlined the older 2-RTT TLS 1.2 handshake down to **1-RTT** (one round trip after TCP connects):
  1. **ClientHello:** Client sends supported TLS versions, cipher suites, **SNI** (Server Name Indication—the hostname it wants, since one IP may host many sites), and its **key share** (an ephemeral X25519/ECDHE public key).
  2. **ServerHello + Encrypted Handshake:** Server picks a cipher suite, sends its own **key share** (now *both* sides can compute the shared symmetric key!), and immediately encrypts the rest of the handshake: `EncryptedExtensions`, `Certificate` (leaf + intermediate chain), `CertificateVerify` (signature over the handshake transcript using the server's private key), and `Finished` (**HMAC** — a keyed cryptographic checksum verifying integrity, covered in Ch 7).
  3. **Client Verification & Finished:** Client validates the certificate chain, hostname, and `CertificateVerify` signature, sends its own `Finished` message, and **immediately sends the encrypted HTTP request** in the same flight!

```mermaid
sequenceDiagram
    participant Client
    participant Server

    Note over Client,Server: "1. TCP Connection (from Chapter 3)"
    Client->>Server: "TCP SYN"
    Server-->>Client: "TCP SYN-ACK"
    Client->>Server: "TCP ACK"

    Note over Client,Server: "2. TLS 1.3 Handshake (1 RTT)"
    Client->>Server: "ClientHello (SNI: api.example.com, CipherSuites, key_share)"
    Server-->>Client: "ServerHello (chosen cipher, key_share)"
    Server-->>Client: "{EncryptedExtensions, Certificate, CertificateVerify, Finished}"

    Note over Client: "Validate CA chain, expiry, SAN hostname, & signature"
    Client->>Server: "{Finished} + {Encrypted HTTP Request: GET /users}"
    Server-->>Client: "{Encrypted HTTP Response: 200 OK}"
```

> **Deep Dive (Optional / Skim for Now): TLS 1.3 Key Schedule & 0-RTT**
> Under the hood, TLS 1.3 feeds the ECDHE shared secret into **HKDF** (HMAC-based Key Derivation Function) to derive separate symmetric keys for handshake messages vs. application data, and separate keys for client-to-server vs. server-to-client traffic. TLS 1.3 also supports **0-RTT (Zero Round-Trip Time)** session resumption using a Pre-Shared Key (PSK) from a previous visit—letting clients send early HTTP data on the very first packet, though 0-RTT data is vulnerable to replay attacks so it should only be used for idempotent `GET` requests.

### 3.8 Certificate Validation

Receiving a certificate is useless unless the client **validates** it. Every TLS client (browsers, `curl`, `httpx`, Python's `ssl`) must check four things:
1. **Trusted Chain:** Does the signature chain lead back to a Root CA in our local trust store? (Stops self-signed attacker certs.)
2. **Validity Dates:** Is today between `notBefore` and `notAfter`? (Stops expired certs.)
3. **Hostname Match:** Does the requested domain match a **SAN** entry in the certificate (e.g., `api.example.com` or `*.example.com`)? (Stops an attacker from using their own valid cert for `evil.com` while impersonating `bank.com`.)
4. **Revocation (Awareness):** Has the cert been revoked early via **CRL** (Certificate Revocation List) or **OCSP Stapling** (where the server attaches a fresh timestamped "still valid" receipt from the CA)?

### 3.9 Python's `ssl` Module and `certifi`

- **`ssl` (Python Standard Library):** Wraps TCP sockets with TLS using OpenSSL. Always start with `ssl.create_default_context()`, which enables certificate verification, hostname checking, and strong TLS defaults (`PROTOCOL_TLS_CLIENT`).
- **`certifi` (`pip install certifi`):** Different operating systems store Root CAs in different places (and minimal Docker images or macOS Python installers sometimes lack an up-to-date OS CA bundle). `certifi` packages **Mozilla's curated CA certificate bundle** (`cacert.pem`) as a Python library. Libraries like `requests` and `httpx` use `certifi.where()` automatically so HTTPS works consistently everywhere.

### 3.10 The `cryptography` Library (Awareness)

- **Plain-English Idea:** `ssl` handles *TLS network connections*. If you ever need to encrypt a database field, sign a token, or generate a self-signed certificate for local testing in Python, you use the **`cryptography`** library (`pip install cryptography`).
- **Technical Definition:** PyCA `cryptography` is Python's standard, actively audited cryptographic library (backed by Rust/OpenSSL). It provides:
  - **High-level "recipes":** `Fernet` (symmetric authenticated encryption with safe defaults).
  - **Low-level primitives ("hazmat"):** `AESGCM`, `ChaCha20Poly1305`, `X25519`, `Ed25519`, `RSA`, and `cryptography.x509` for parsing or generating X.509 certificates.
  - **Golden Rule:** Never invent your own encryption math—use `Fernet` or `AESGCM` from `cryptography`.

---

## 4. How It Works Under the Hood

When you run `httpx.get("https://api.github.com/users/octocat")`:

1. **DNS + TCP:** Python resolves `api.github.com` to an IP address and opens a TCP connection to port `443`.
2. **SSLContext Setup:** `httpx` creates an `ssl.SSLContext` configured with `certifi.where()` as its trusted Root CA bundle and `check_hostname = True`.
3. **TLS 1.3 Handshake:** `ssl` wraps the TCP socket, sends `ClientHello` with SNI `api.github.com` and an ephemeral `X25519` key share, receives the server's `key_share` + certificate chain, and derives the `AES-256-GCM` (or `ChaCha20-Poly1305`) session keys.
4. **Validation:** OpenSSL verifies the CA chain against `certifi`, checks expiry dates, checks `api.github.com` against the certificate's SANs, and verifies `CertificateVerify`.
5. **Encrypted HTTP:** Only after validation succeeds does `httpx` write `GET /users/octocat HTTP/1.1...` into the TLS socket, which encrypts it into binary TLS records before calling `sock.sendall()`.

---

## 5. Step-by-Step Code Examples

### Example 1: Making a Verified HTTPS Connection & Inspecting the Certificate (`ssl` + `socket`)

This pure-stdlib script connects to a real HTTPS server over TLS, prints the negotiated TLS version and cipher, and inspects the server's validated certificate.

```python
import socket
import ssl


def inspect_tls_connection(hostname: str, port: int = 443) -> None:
    # create_default_context() enforces cert validation + hostname checking
    context = ssl.create_default_context()

    with socket.create_connection((hostname, port), timeout=5.0) as raw_sock:
        with context.wrap_socket(raw_sock, server_hostname=hostname) as tls_sock:
            print("Negotiated protocol:", tls_sock.version())
            print("Negotiated cipher:  ", tls_sock.cipher())

            cert = tls_sock.getpeercert()
            if cert:
                print("Subject:", cert.get("subject"))
                print("Issuer: ", cert.get("issuer"))
                print("Expires:", cert.get("notAfter"))
                print("SANs:   ", cert.get("subjectAltName"))


if __name__ == "__main__":
    inspect_tls_connection("example.com")
```

### Example 2: Using `certifi` Explicitly with `ssl` and `urllib`

On minimal Linux containers or macOS setups where system certificates are missing, pass `certifi.where()` to `cafile=`.

```python
import ssl
import urllib.request
import certifi


def fetch_with_certifi(url: str) -> int:
    # Point Python's SSLContext to certifi's curated Mozilla CA bundle
    ca_bundle_path = certifi.where()
    context = ssl.create_default_context(cafile=ca_bundle_path)

    req = urllib.request.Request(url, headers={"User-Agent": "PythonStudy/1.0"})
    with urllib.request.urlopen(req, context=context, timeout=5.0) as resp:
        return resp.status


if __name__ == "__main__":
    print("CA bundle path:", certifi.where())
```

### Example 3: Symmetric Encryption with `cryptography` (`Fernet` and `AESGCM`)

Never roll your own crypto! Here is how `cryptography` handles symmetric encryption safely.

```python
import os
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def demo_fernet() -> None:
    # Fernet uses AES-128-CBC (Cipher Block Chaining) + HMAC-SHA256 with safe defaults
    key = Fernet.generate_key()
    cipher = Fernet(key)

    token = cipher.encrypt(b"secret API token")
    plaintext = cipher.decrypt(token)
    print("Fernet decrypted:", plaintext.decode("utf-8"))


def demo_aes_gcm() -> None:
    # AES-256-GCM (an AEAD cipher like the ones used in TLS 1.3)
    key = AESGCM.generate_key(bit_length=256)
    aesgcm = AESGCM(key)
    nonce = os.urandom(12)  # 96-bit unique nonce per encryption!
    associated_data = b"user_id=42"

    ciphertext = aesgcm.encrypt(nonce, b"hello TLS world", associated_data)
    plaintext = aesgcm.decrypt(nonce, ciphertext, associated_data)
    print("AES-GCM decrypted:", plaintext.decode("utf-8"))


if __name__ == "__main__":
    demo_fernet()
    demo_aes_gcm()
```

> **Deep Dive (Optional / Skim for Now): Generating a Self-Signed Dev Certificate with `cryptography`**
> For local HTTPS testing (`https://localhost:8443`), you can generate an Ed25519/ECDSA key and X.509 certificate in Python using `cryptography.x509.CertificateBuilder` with `SubjectAlternativeName([x509.DNSName("localhost")])`. Never use self-signed certs in production—use Let's Encrypt or your cloud provider's managed ACM/TLS certificates instead.

---

## 6. Common Beginner Mistakes

1. **Disabling verification with `verify=False` or `ssl._create_unverified_context()`:**
   - *Mistake:* Silencing an `SSLCertVerificationError` by turning off certificate checking (`requests.get(url, verify=False)`). This completely defeats HTTPS authentication and leaves you wide open to Man-in-the-Middle attacks!
   - *Fix:* Fix the root cause—install `certifi`, pass `cafile=certifi.where()`, or add your company's internal Root CA to the `verify=` path.
2. **Omitting `server_hostname` in `context.wrap_socket()`:**
   - *Mistake:* Calling `context.wrap_socket(sock)` without `server_hostname=hostname`. Without it, SNI isn't sent (many CDNs/servers return the wrong cert or drop the connection) and hostname verification cannot run.
   - *Fix:* Always pass `server_hostname=hostname`.
3. **Reusing the same nonce in `AESGCM`:**
   - *Mistake:* Hardcoding `nonce = b"0" * 12` when encrypting multiple messages with the same `AESGCM` key. Reusing a nonce with AES-GCM catastrophically breaks confidentiality and integrity.
   - *Fix:* Generate a fresh `os.urandom(12)` for every encryption, or use `Fernet` which handles nonces/**IVs** (*Initialization Vector* — a random starting value) automatically.
4. **Confusing TLS encryption with end-to-end encryption or password hashing:**
   - *Mistake:* Thinking "we use HTTPS, so we can store plaintext passwords in our database." HTTPS only protects data **in transit** between client and server—not **at rest** in your database.
   - *Fix:* Always hash passwords with `argon2` or `bcrypt` (covered in Chapter 7).

---

## 7. Real-World Usage

- **TLS Termination at Reverse Proxies:** In production, **Nginx**, **Caddy**, **Cloudflare**, or an **AWS ALB** usually terminates HTTPS at the edge (handling Let's Encrypt / ACM certificates and TLS 1.3), then forwards plain HTTP (or internal mTLS) to your Python Uvicorn/Gunicorn workers.
- **Mutual TLS (mTLS):** In zero-trust microservice architectures or banking APIs, *both* the server and the client present X.509 certificates so the server also verifies the caller's identity at the TLS layer.
- **Strict Transport Security (HSTS):** Servers send `Strict-Transport-Security: max-age=31536000; includeSubDomains` so browsers refuse to ever downgrade to plain `http://`.

---

## 8. Quick Cheat Sheet

| Concept | Key Takeaway |
| :--- | :--- |
| **HTTPS** | HTTP over TLS (port `443`); guarantees **Confidentiality**, **Integrity**, **Authentication** |
| **Symmetric Crypto** | 1 shared key (`AES-GCM`, `ChaCha20-Poly1305`); super fast; encrypts bulk traffic |
| **Asymmetric Crypto** | Public + Private key pair (`X25519`, `ECDSA`, `RSA`); slow; used in handshake only |
| **Forward Secrecy** | Ephemeral keys (`ECDHE`) per session; stolen server key cannot decrypt past traffic |
| **X.509 Certificate** | Digital passport binding `domain (SAN)` + `public key` + `dates`, signed by a CA |
| **Certificate Authority** | Trusted issuer (Root CA → Intermediate CA → Leaf Cert); Root CAs live in trust store |
| **TLS 1.3 Handshake** | **1 RTT**: `ClientHello` (`key_share`, SNI) → `ServerHello` + encrypted cert/verify → HTTP |
| **Cert Validation** | Checks: 1) Trusted CA chain, 2) Not expired, 3) Hostname matches SAN, 4) Not revoked |
| **`ssl` & `certifi`** | `ssl.create_default_context(cafile=certifi.where())` for verified Python TLS |
| **`cryptography`** | PyCA library for `Fernet`, `AESGCM`, keys, and X.509 certificates |

---

## 9. Practice Exercises

1. **Live TLS Inspector:** Modify Example 1 (`inspect_tls_connection`) to accept a list of domains (e.g., `["python.org", "github.com", "pypi.org"]`) and print each domain's negotiated TLS version, cipher, and certificate expiration date.
2. **Hostname Mismatch Test:** Connect to an IP address directly (e.g., `1.1.1.1` on port `443`) while passing `server_hostname="wrong.example.com"` to `wrap_socket()`, and catch `ssl.SSLCertVerificationError` to observe certificate validation in action.
3. **Tamper Detection with `AESGCM`:** In Example 3 (`demo_aes_gcm`), flip 1 byte in `ciphertext` (or change `associated_data`) before calling `aesgcm.decrypt(...)`, and observe `cryptography.exceptions.InvalidTag` being raised.

---

## 10. Mastery Checkpoint

Check yourself without looking back:
- [ ] What are the three security guarantees HTTPS provides over plain HTTP?
- [ ] Why does TLS use **both** asymmetric and symmetric cryptography instead of just one?
- [ ] What are the four checks a client performs during **certificate validation**?
- [ ] How does **TLS 1.3** achieve a **1-RTT** handshake and **Forward Secrecy**?
- [ ] When should you use Python's `ssl` + `certifi` vs. the `cryptography` library, and why should you never set `verify=False` in production?

> **Next:** [Chapter 6: REST API Design →](./ch06-rest-api-design.md)
