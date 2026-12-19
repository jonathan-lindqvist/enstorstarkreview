# Shared password login

This directory owns credential verification and the login workflow used by both web and native clients.
Routes retain transport responsibilities: form/JSON parsing, cookies or bearer responses, redirects, and HTTP errors.

[Server overview](../README.md) · [API transport](../api/README.md) · [Security policy](../../../../docs/agents/security.md)

```mermaid
sequenceDiagram
    participant Route as Web form / API session<br/>route
    participant Login as login.ts
    participant Limits as Mongo-backed rate limits
    participant Credentials as credentials.ts
    participant Session as Session service
    alt API request
        Route->>Login: Admit IP before JSON parsing
        Login->>Limits: Consume IP quota
        break IP admission denied or unavailable
            Login-->>Route: Rate limit or error, body remains unread
        end
        Route->>Route: Read bounded JSON and validate schema
    else Web request
        Route->>Route: Parse form
    end
    Route->>Login: Username, password, IP, channel, optional<br/>IP admission and current session ID
    opt IP not already admitted
        Login->>Limits: Consume IP quota
    end
    break IP quota denied
        Login-->>Route: Audited rate limit, no credential work
    end
    Login->>Limits: Consume normalized username quota
    break Username quota denied
        Login-->>Route: Audited rate limit, no credential work
    end
    Login->>Credentials: Verify input and Argon2 password
    Note over Credentials: Unknown usernames still incur password<br/>hashing
    alt Credentials invalid
        Login-->>Route: Audited failure
    else Credentials valid
        Login->>Limits: Clear username quota only
        opt Current session was presented
            Login->>Session: Revoke current session
        end
        Login->>Session: Create session
        Session-->>Login: Session
        Login-->>Route: Audited success with user and session
        Route-->>Route: Web cookie + redirect, or JSON bearer<br/>token
    end
```

Each denied quota stops the sequence before credential work.
Login limits are shared across web and API: both IP and username allow eight attempts per 15-minute window/block.
Successful login does not reset the IP quota.
The server-owned API admission is IP-bound and never comes from JSON.

[login.ts](login.ts) sequences limits, verification, session creation, and audit events.
[credentials.ts](credentials.ts) handles user lookup and password checks.
[production.ts](production.ts) wires MongoDB, server-side sessions, and auditing.
The [user creation script](../../../../scripts/create-user.js) obtains the password through a hidden terminal prompt or explicit redirected standard input.
It uses the same password-length check as web and API login and checks the [provisioning requirements](../../../../README.md#creating-users-via-script) before opening a database connection.
[policy.js](policy.js) shares the 15-code-point password minimum, input limit, and Argon2 configuration between provisioning and web/API login.
The minimum implements `v5.0.0-6.2.1`.
`Bun.password` generates Argon2id hashes with 19,456 KiB of memory, two iterations, one lane and a 32-byte output (`v5.0.0-11.4.2`).
[Credential tests](credentials.test.ts) verify compatibility with existing hashes and reject changes to the submitted password (`v5.0.0-6.2.8`).
There is no public sign-up.

The API returns a session ID as a bearer token; web login sets a session cookie.
Later requests are validated in [hooks.server.ts](../../../hooks.server.ts), not by rerunning password login.
Audit events exclude passwords and tokens.
Audit storage failures do not break requests; quota storage failure must not allow credential work to proceed.

Verification: [workflow tests](login.test.ts), [credential tests](credentials.test.ts), [API session route tests](../../../routes/api/v1/sessions/server.test.ts), and [browser cookie tests](../../../../tests/session-cookies.test.ts).
