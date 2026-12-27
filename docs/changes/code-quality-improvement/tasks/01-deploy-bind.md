# 01 — deploy-bind

Estimate: ~2 changed lines

## Scope
Bind the published admin port to loopback only.

## Spec

| File | Change |
|---|---|
| deploy/docker-compose.yml | Ports mapping `"8000:8000"` → `"127.0.0.1:8000:8000"`. Caddy reaches `inqress:8000` over the Docker network; LAN/companion traffic goes through Caddy TLS. |

## Verify
- `docker compose -f deploy/docker-compose.yml config` → ports show `127.0.0.1:8000:8000`.

Ruling: deploy-only change, no dev-stack effect; verified via compose config render plus a dev-app browser smoke (login, events list). Stack based on release-0.2.3 (the spec baseline), not main.

PR: #76
