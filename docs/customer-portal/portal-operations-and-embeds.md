# Customer Portal Operations, Custom Domains & Embedded Widgets

## 1. Branded Portals & Custom Domains

Workspace owners and admins configure portals under **Settings -> Customer Portals** (`/settings/customer-portals`):
- **Branding**: Customize `primaryColor`, `accentColor`, `heroBannerColor`, welcome headline/subtitle, support hours, support contact email, and quick feedback widget visibility.
- **Maintenance Mode**: Enabling `maintenanceMode` on a portal immediately blocks operational external portal requests with `HTTP 503 ServiceUnavailable` and surfaces the configured `maintenanceMessage` on `/portal/login`.
- **Custom Domain Verification**:
  1. Setting `customDomain` generates a cryptographic TXT verification token (`ff-portal-verify=<hex>`).
  2. Create a DNS TXT record at `_flowforge-verify.<customDomain>`.
  3. Trigger `POST /api/v1/customer-portals/:portalId/domain/verify` to perform a live DNS TXT lookup (`dns.promises.resolveTxt`).
  4. **Operational TLS Note**: FlowForge verifies domain ownership via live DNS TXT resolution. Production HTTPS/TLS certificates and `Host` header routing must be terminated at your ingress reverse proxy (Cloudflare, AWS ALB, Nginx, or Caddy) forwarding traffic to the FlowForge web and API origins.

## 2. Document Exchange & Legal Hold

- Files uploaded via internal admins or external customers pass MIME allowlist verification, size bounds (`10 MB`), executable/PE signature checks, and SHA-256 hashing (`CustomerPortalDocument`).
- Downloads never rely on guessable unauthenticated static URLs: clients request a 5-minute single-purpose token via `POST /download-token` before streaming bytes via `GET /download?token=...`.
- Documents flagged with `legalHold: true` cannot be deleted or revoked (`HTTP 409 Conflict`).

## 3. Origin-Restricted Embedded Widgets

Workspace admins can create `CustomerEmbedConfig` records (`WORKFLOW_REQUEST`, `EXECUTION_STATUS`, `FEEDBACK_FORM`, `SURVEY`, `ACTIVITY_SUMMARY`) with explicit `allowedOrigins`:
- Issue short-lived signed/hashed tokens scoped to a single `customerAccountId` and optional resource.
- Requests validate the `Origin` / `Referer` header against `allowedOrigins` and emit strict `Content-Security-Policy: frame-ancestors ...` response headers.
- Revoking an embed token (`POST /embed-tokens/:tokenId/revoke`) immediately invalidates access (`HTTP 401`).
