# OneDrive backup

Central, public backup playbook and **single Windows OneDrive sign-in helper** for all existing and future applications. This repository contains procedures and reference code only. Never commit actual backup files, drive IDs, folder share links, account tokens, recovery passwords, server addresses, private data or encryption keys.

## Standard policy

| Deployment | Backup trigger | Upload | Recovery |
| --- | --- | --- | --- |
| OpenAI-hosted ChatGPT Site | Immediately on **every successful persistent data change**, one full encrypted file per saved revision | Server-side Microsoft Graph (rclone-compatible OAuth); no VPS | Site-specific encrypted JSON, original recovery password |
| VPS, including websites hosted on a VPS | Automatic systemd schedule at **00:00 Europe/London daily** (DST-aware), plus manual backup | Actual rclone on the existing VPS | Application-specific encrypted archive, original recovery password |

Same Microsoft personal-account sign-in, same shared PowerShell helper, same separation of destinations, encryption before OneDrive upload, verification, retention and recoverability principles. The VPS archive formats and hosted JSON formats are intentionally not interchangeable; keep existing recovery compatibility. A site on a VPS is classified by its **hosting**, not by whether it has a website.

## Inventory (28 December 2026)

| Application | Hosting | OneDrive destination / namespace | Trigger | Recovery implementation |
| --- | --- | --- | --- | --- |
| Key Vault | OpenAI-hosted Site | Documents / Backups / Key Vault | Each successful vault revision, including add, edit, delete, restore/create and master password change | Browser-encrypted vault envelope |
| Monthly Budget | OpenAI-hosted Site | Documents / Backups / Monthly Budget | Each successful budget revision, including any saved income, adjustment, payment field, add/edit/delete, or restore | Encrypted budget JSON, separate recovery password |
| [n8n](https://github.com/waqaarhussain/n8n) | Ubuntu VPS | Selected folder / n8n-stack-v1 | Daily 00:00 UK time, manual | rclone crypt |
| [Little Learners](https://github.com/waqaarhussain/little-sounds-kids) | Ubuntu VPS | Selected folder / little-learners-v1 | Daily 00:00 UK time, manual | rclone crypt |
| [Media Server](https://github.com/waqaarhussain/media-server-vps) | Ubuntu VPS | Selected folder / media-server-daily-v1 | Daily 00:00 UK time, manual | GPG-encrypted archive uploaded with rclone |

| [AmberSight Mobile](https://github.com/waqaarhussain/AmberSight/tree/master/mobile) | OpenAI-hosted Site | Documents / Backups / CCTV | **Connection and original Clear source preflight only; scheduled backup pending** | Original NVR MP4 (no re-encoding or recovery-password wrapper planned) |

The first five setups were reported configured by the owner. AmberSight is not yet an active backup. This is an inventory, not a live health monitor: verify each application's own last completed upload and actual file in OneDrive. Add every future app/server to this table; record hosting type, trigger, backup destination (path only), recovery format and source/runbook, never secrets.

## One Windows command for all apps

For hosted sites use the pinned compatible rclone release:

```powershell
& ([scriptblock]::Create((irm 'https://raw.githubusercontent.com/waqaarhussain/onedrive-backup/main/scripts/onedrive-connect.ps1'))) -RcloneVersion '1.76.1'
```

For a VPS run its backup setup command first; it prints the same URL with the rclone version installed on that VPS. Run the printed command in Windows PowerShell, not over SSH. [The canonical helper](scripts/onedrive-connect.ps1) downloads the official portable rclone binary, checks the published SHA-256 checksum, launches personal Microsoft account authentication/MFA, and copies the token to the clipboard without printing it. Paste into the specific app's masked settings field or hidden VPS prompt. Use a fresh separate sign-in for each application, and clear the clipboard after connecting.

The original n8n, Little Learners and Media Server helper paths remain backward-compatible copies; new setup commands use this repository. Existing working connections do not need reauthentication just because the helper URL changes. If an existing installed VPS still displays its old command, take its normal safe application update to get the new one; the old command still works.

## Implementation and recovery

- [Hosted site setup, real-time backup and restore](docs/hosted-sites.md)
- [AmberSight original CCTV archive setup and preflight](docs/ambersight.md)
- [VPS setup, schedule and restore commands](docs/vps-rclone.md)
- [Hosted worker reference](reference/monthly-budget-backup.mjs) and [D1 schema](reference/0001_onedrive_backup.sql) (adapt to each application's data model and authentication).
- [Official rclone OneDrive documentation](https://rclone.org/onedrive/) and [remote authorization](https://rclone.org/remote_setup/).

For the hosted app-data snapshot backups (Key Vault and Monthly Budget), every successful **saved** data change must atomically record a separate encrypted snapshot and attempt upload on that save. Unsaved typing, filtering and navigation are not data changes. When OneDrive is unavailable, keep each encrypted revision queued and retry on later saves, while the site is open, or manually; never claim success before Microsoft acknowledges it. A disconnected site cannot upload until reconnected. No dedicated VPS is required for hosted sites. Do not add event-driven backups to the VPS systems: their scheduled archives are independent and remain daily.

Verify encrypted backups exist in the exact dedicated destination and restore-test against synthetic or isolated data. The Microsoft shared rclone OAuth client may change, or tokens may expire/revoke; reconnect when necessary.
