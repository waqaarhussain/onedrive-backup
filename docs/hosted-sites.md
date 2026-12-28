# ChatGPT Sites: direct automatic OneDrive backups

## What this approach does

The sites are owner-private ChatGPT Sites with durable D1 storage and a server-side Cloudflare Worker. They are not hosted on the n8n, Little Learners or media VPS. No always-on PC, Make.com, extra VPS or new Entra app registration is required. The Windows helper performs rclone remote authorization; the Worker uses the rclone shared OAuth client compatibility configuration to renew that token and call Microsoft Graph. This is a compatible implementation, not an official rclone service or Microsoft-supported independent app registration. It depends on the shared client remaining valid; Microsoft may throttle or revoke access.

AmberSight uses the same authentication helper, but copies completed NVR video files rather than encrypted JSON revisions. Its separate [CCTV preflight and planned archive policy](ambersight.md) is not an active scheduled backup.

## Connect an existing site

1. Create a separate OneDrive folder under Documents / Backups for the specific application. In OneDrive copy its folder link, then supply it to the site builder for secure configuration. Do not commit the share link to Git.
2. Open the site's Settings and its Automatic OneDrive backup option. Copy the PowerShell command (the canonical helper at `https://raw.githubusercontent.com/waqaarhussain/onedrive-backup/main/scripts/onedrive-connect.ps1`) and run it on a Windows PC.
3. Sign in to the **personal Microsoft account that owns the backup folder** and approve Microsoft consent/MFA. The helper puts a JSON authorization token on your clipboard. Paste only into the intended application's masked token field.
4. Paste the token into the masked site field. For Monthly Budget choose a separate non-empty recovery password of any length (a long unique password is strongly recommended), confirm it, and save it safely outside the site. For Key Vault the recovery password is the vault master password in use when the file was saved.
5. Connect. The site renews the token to verify ongoing access, checks the personal drive and exact folder, queues a current snapshot and attempts the upload. Token contents are not printed or returned.
6. Look for **OneDrive backup up to date** and a last confirmed revision/timestamp, and verify the actual encrypted JSON is present in OneDrive. Change a harmless test record, check that a second revision file appears, and restore-test in a safe environment. Never reveal live recovery files or the token.

Use a fresh PowerShell sign-in for each site. Clear the clipboard after connecting.

## Implementation checklist for the next hosted application

- Preserve the original Site project ID, audience, existing database bindings, and authentication. Each request must use the trusted authenticated user ID; do not expose an unauthenticated upload or arbitrary Graph proxy.
- Keep a separate encrypted credential row and durable encrypted snapshot queue keyed to that user. For a one-JSON-row application, see the included reference D1 schema and worker module. For multiple tables, snapshot a transactionally consistent full application state instead.
- Configure the exact intended folder link and, if needed, a verified personal drive identifier as server-only environment configuration. Require a personal drive and compare its ID with the folder's parent drive; resolve the supplied OneDrive share link and exact relative path. Fail closed on a mismatched folder; never create or write to unrelated folders.
- Use the public shared rclone OAuth client ID from the verified official release used by the PowerShell helper, and the corresponding shared key only as a runtime secret; do not publish it in the site source or bundle. The official rclone source intentionally contains shared defaults. Treat this as an rclone-compatible integration and verify renewal with a real user-authorized token before claiming it works. It is not a substitute for a dedicated supported OAuth registration if policy or availability changes.
- Server-only values: a freshly generated 32-byte AES-GCM sealing key (stored as a secret; different for each site), the shared OAuth key from the verified rclone release, the user-authorized folder link. Keep all actual values out of source, logs, browser bundles and GitHub. Never reuse a token from another site's DB.
- Token endpoint: Microsoft identity platform `https://login.microsoftonline.com/common/oauth2/v2.0/token`. Grant type `refresh_token`, client ID and matching shared client key, user-authorized refresh token, narrow Graph scope `Files.ReadWrite offline_access`. Use HTTPS, reject redirects and store rotated tokens encrypted. Do not return provider error bodies containing tokens.
- Graph folder verification: `GET /me/drive`, `GET /shares/u!{base64url(folderLink)}/driveItem` and `GET /me/drive/root:/{encodedFolderPath}`. Require the exact owned folder. Upload to `PUT /me/drive/items/{folderId}:/{uniqueFilename}:/content`. Treat the upload as successful only if the provider returns an actual item ID.
- Hook **all successful persistent changes** at the authoritative server save route, not just a client button. Include creates, edits, deletes, imports, restores and adjustments, and changes to any stored field. Unsaved input, filters, navigation and viewing are not persistent data changes. Enforce optimistic revision checks and enqueue the exact encrypted snapshot atomically with the database change. An unsuccessful or stale save must not produce a recovery revision.
- Use a database-backed lease to serialise delivery and refresh-token rotation. Write unique stable per-revision filenames so retrying is idempotent. Delete queued snapshots only after a confirmed successful upload; retain failed snapshots and show errors, last confirmed revision, pending count, retry and disconnect actions. A save must never pretend backup succeeded on a network failure.
- Key Vault uploads the existing PBKDF2/AES-GCM encrypted envelope generated in the browser. Never decrypt it on the server.
- A plaintext-at-rest application such as Monthly Budget must separately encrypt its **recovery files** before upload. The budget does not become end-to-end encrypted simply because the backup files are. In the reference, the browser derives a 256-bit backup key using PBKDF2-SHA256 with a random 16-byte salt and 600,000 iterations. The server receives only the derived key, seals it with its own AES-GCM runtime key, and encrypts each full state snapshot with a fresh random 12-byte IV and AES-256-GCM. The Microsoft refresh token is encrypted separately using purpose-specific authenticated data. The recovery password stays in the browser. A different user or purpose cannot unseal the same stored ciphertext.
- Include an actual restore method. Validate format and size, derive from the original recovery password and stored salt, decrypt and validate the full state, then explicitly confirm before overwriting. Save a new revision through the normal save API. Losing the password means the old backup cannot be recovered.
- Keep manual export available. Warn if the manual file is plaintext.
- Keep site access owner-private. Use native Sites deployment and secret tools; apply additive D1 migrations only; validate with synthetic rows and mocked Graph calls, then test real sign-in and upload using the user account. Never test with invented production data or inspect the user's secrets.

## Recovery format by site

| Site | Format and recovery |
| --- | --- |
| Key Vault | `key-vault-r{revision}-{timestamp}-{id}.json`; existing vault envelope, version 1, 600,000 PBKDF2-SHA256 iterations, salt, IV, AES-GCM ciphertext. Restore through Create/Restore encrypted vault on an empty vault with the master password in use at export. Old recovery files require the original password. |
| Monthly Budget | `monthly-budget-r{revision}-{timestamp}-{id}.json`; `format: monthly-budget-encrypted-v1`, `version: 1`, `iterations: 600000`, salt, IV and ciphertext. AES-GCM additional authenticated data is the UTF-8 literal `Monthly Budget backup v1`. Ciphertext holds JSON containing `revision`, `created`, and `state`. Restore in Settings > Backup > Restore encrypted backup, then confirm replacement. |

## Operational caveats

Hosted site backups happen on each successful persistent change, including all fields and settings that form part of the application data, not at midnight. If OneDrive fails the snapshot remains queued; a later save, open-site polling or Retry pending retries delivery. There is no claimed unattended retry after closing the site during a failure. Hosted site files are retained individually without automatic pruning; monitor usage. Disconnect removes the active Microsoft authorization, retains remote files and pending encrypted snapshots, and stops creating new scheduled uploads. Reconnect using a fresh token and, where applicable, the original recovery password. Test restore separately before retiring any existing backup. A site rebuild or data loss requires the recovery file and its original password, not the stored token.

## References

- [rclone remote setup](https://rclone.org/remote_setup/)
- [rclone OneDrive backend and shared default client caveat](https://rclone.org/onedrive/)
- [Microsoft Graph upload](https://learn.microsoft.com/graph/api/driveitem-put-content)
- [Microsoft OAuth authorization and refresh](https://learn.microsoft.com/entra/identity-platform/v2-oauth2-auth-code-flow)
