# OneDrive backup playbook

Private reference for how the backup connections are implemented across the hosted ChatGPT Sites and the VPS applications. No backup contents, account tokens, share links, encryption keys, recovery passwords, app secrets or live configuration belong in this repository.

## Choose the correct method

| Hosting | Authentication | Backup trigger | Recovery format |
| --- | --- | --- | --- |
| ChatGPT Sites (OpenAI hosted) | Windows PowerShell rclone sign-in helper; paste the returned token into the site's masked Settings field | Every successful server-side record change | Separate encrypted JSON recovery file per revision |
| Linux VPS | Same sign-in helper; paste the returned token into the hidden VPS prompt; actual rclone runs on the VPS | Application-specific systemd schedule (normally midnight Europe/London) and manual backup | Application-specific encrypted archive |

The sign-in experience is the same. The hosted sites are **not running the rclone executable on a VPS**. Their server-side Workers implement the compatible Microsoft OAuth renewal and Graph file upload; n8n and the other VPS applications run the actual rclone binary themselves.

## Current implementations

| Application | OneDrive destination | Details |
| --- | --- | --- |
| Key Vault | Documents / Backups / Key Vault | [Hosted Sites](docs/hosted-sites.md); encrypted with the vault's master password |
| Monthly Budget | Documents / Backups / Monthly Budget | [Hosted Sites](docs/hosted-sites.md); separate recovery password |
| n8n | User-selected folder / n8n-stack-v1 | [VPS procedure](docs/vps-rclone.md) |
| Little Learners | User-selected folder / little-learners-v1 | [VPS procedure](docs/vps-rclone.md) |
| Media Server | User-selected folder / media-server-daily-v1 | [VPS procedure](docs/vps-rclone.md) |

### Windows sign-in command

Run on the Windows PC, not in the SSH session. This is the existing verified helper from the public n8n repository:

```powershell
& ([scriptblock]::Create((irm 'https://raw.githubusercontent.com/waqaarhussain/n8n/main/scripts/onedrive-connect.ps1'))) -RcloneVersion '1.76.1'
```

The script downloads the official portable rclone release, verifies the published SHA-256 checksum, launches personal Microsoft account authentication/MFA, and copies the authorization token to the clipboard without printing it. Do not paste tokens in chat or GitHub. Use a fresh sign-in for each app to avoid sharing refresh-token state.

A generic local copy is in [scripts/onedrive-connect.ps1](scripts/onedrive-connect.ps1). Since this repository is private, its raw GitHub URLs require authenticated access; the existing public helper above works directly.

## Reference material

- [Hosted site architecture, configuration, backup and restore](docs/hosted-sites.md)
- [VPS setup, schedules, and restore commands](docs/vps-rclone.md)
- [Hosted worker reference](reference/monthly-budget-backup.mjs) and [D1 schema](reference/0001_onedrive_backup.sql) (adapt to the target application's authoritative data model, authentication and recovery flow)
- [Official rclone OneDrive documentation](https://rclone.org/onedrive/) and [remote authorization](https://rclone.org/remote_setup/)

Never treat a queued or accepted upload as a completed backup. Verify the exact destination, successful provider acknowledgement, and restoration before relying on it. The Microsoft connection can expire/revoke or the shared rclone OAuth client can change; reconnect when needed.