# Ubuntu VPS: actual rclone and scheduled encrypted backups

The VPS method differs from the hosted Sites Worker. rclone is installed on the Ubuntu VPS and maintains its own root-private configuration. The Windows helper authenticates the same personal Microsoft account using a browser and MFA; the VPS consumes the resulting connection token. There is no separate Entra app registration.

## Existing application commands

Run the setup inside the appropriate server's SSH shell. The installer/helper displays the shared canonical PowerShell command from `https://raw.githubusercontent.com/waqaarhussain/onedrive-backup/main/scripts/onedrive-connect.ps1`, pinned to the rclone version installed on that VPS. Existing installations receive this change with their normal application update; old commands remain compatible. Run that command in a **separate local Windows PowerShell window** (not in SSH), finish sign-in, and paste the token into the hidden VPS prompt, never into chat or GitHub. Then choose the intended app-specific folder link/path and recovery password. Keep the password somewhere safe apart from the VPS; reconnect to an existing backup with the **original** password.

### n8n

Source: [waqaarhussain/n8n](https://github.com/waqaarhussain/n8n), [backup implementation](https://github.com/waqaarhussain/n8n/blob/main/scripts/onedrive_backup.py), [central PowerShell helper](https://github.com/waqaarhussain/onedrive-backup/blob/main/scripts/onedrive-connect.ps1).

```bash
sudo n8n-live update </dev/null
sudo n8n-live cloud-backup setup
sudo n8n-live cloud-backup now
sudo n8n-live cloud-backup status
sudo n8n-live cloud-backup disable
sudo n8n-live cloud-backup enable
sudo n8n-live cloud-backup reset
```

Reset disconnects locally; remote files remain. The daily timer runs at 00:00 Europe/London and retries failures. It waits for running executions and obtains a consistent backup, briefly stopping relevant services. The archive includes the full matching database, n8n/HTTPS volumes, private config/data, encryption credentials, Telegram state, VPS SSH keys/host pins and a source bundle. It does **not** back up remote VPSs or the OS. The backup uses an rclone crypt remote scoped below the selected folder at `n8n-stack-v1`.

**Fresh Ubuntu VPS restore:**

```bash
curl -fsSL https://raw.githubusercontent.com/waqaarhussain/n8n/main/bootstrap.sh -o /tmp/n8n-restore.sh && sudo bash /tmp/n8n-restore.sh --restore-onedrive
```

Use the same OneDrive folder and original recovery password; the installer finds the latest completed backup and reconnects the schedule after restoring. Stop the old instance before enabling the replacement to avoid double processing. See the source repository's restore guide.

### Little Learners

Source: [waqaarhussain/little-sounds-kids](https://github.com/waqaarhussain/little-sounds-kids), [backup implementation](https://github.com/waqaarhussain/little-sounds-kids/blob/main/onedrive_backup.py), [central PowerShell helper](https://github.com/waqaarhussain/onedrive-backup/blob/main/scripts/onedrive-connect.ps1).

```bash
cloud-backup setup
cloud-backup now
cloud-backup status
cloud-backup disable
cloud-backup enable
cloud-backup reset
```

The helper uses the `little-learners-v1` namespace within the selected folder, waits for relevant generation activity, uses SQLite's online backup API and normally keeps the site online. The full encrypted cloud snapshot includes child/parent profiles, progress, private stickers, PIN, generated books, narration, cached phonics and private application configuration (including saved OpenAI key if present). It is distinct from the older parent content-export archive. The rclone crypt remote encrypts the snapshot. The daily schedule is 00:00 Europe/London.

**Fresh VPS restore:**

```bash
curl -fsSL https://raw.githubusercontent.com/waqaarhussain/little-sounds-kids/main/bootstrap.sh -o /root/little-learners-bootstrap.sh && bash /root/little-learners-bootstrap.sh --restore-onedrive
```

Reauthenticate, select the same folder and password, allow verification before installing. Validate books, stickers and progress before decommissioning the old server.

### Media Server VPS

Source: [waqaarhussain/media-server-vps](https://github.com/waqaarhussain/media-server-vps), [backup implementation](https://github.com/waqaarhussain/media-server-vps/blob/main/scripts/onedrive_backup.py), [central PowerShell helper](https://github.com/waqaarhussain/onedrive-backup/blob/main/scripts/onedrive-connect.ps1).

```bash
sudo media-vps cloud-backup setup
sudo media-vps cloud-backup now
sudo media-vps cloud-backup status
sudo media-vps cloud-backup disable
sudo media-vps cloud-backup enable
```

Here the archive is already encrypted as `.tar.gz.gpg` before actual rclone uploads it. The daily namespace is `media-server-daily-v1`. The backup covers server/application settings, including Radarr/Prowlarr/bot and qBittorrent configuration as supported by the source helper. Movie/media payloads and old torrent history are not backed up/restored as part of the settings-only migration. Use the original backup passphrase. The schedule is 00:00 Europe/London.

**Fresh VPS restore:**

```bash
curl -fsSL https://raw.githubusercontent.com/waqaarhussain/media-server-vps/main/bootstrap.sh -o /tmp/media-vps-bootstrap.sh && sudo bash /tmp/media-vps-bootstrap.sh --restore-onedrive
```

The installer verifies and decrypts before prompting to configure hardware/storage. Review storage formatting and bot cutover steps carefully; never restore blindly onto a running server.

## Reusable new VPS implementation

1. Use the authoritative application backup path and snapshot all relevant data consistently (database-native dump, SQLite online backup, temporary service pause where necessary, config and matching encryption keys). Do not simply copy a live database without ensuring consistency.
2. Install rclone from the trusted OS package or verified official release. Print the canonical Windows sign-in helper command from the onedrive-backup repository with the installed rclone version. Do not introduce a new per-project PowerShell helper. The hidden token prompt must validate JSON access and refresh tokens and verify the personal drive owns the intended folder. For a folder link, resolve it through Microsoft Graph; for a relative path, restrict traversal.
3. Make a dedicated root-owned private backup directory (0700) with private config/token files (0600). Write them atomically. rclone obfuscation is not at-rest security: rely on root-only permissions and encrypted/private storage. Keep tokens and recovery passwords out of command arguments, process output, Git and chat.
4. Use an app-specific OneDrive namespace. Encrypt the data before it leaves the server: rclone crypt as in n8n/Little Learners, or a standalone encrypted archive as in Media Server. Never mix their recovery formats or passwords. Keep source archives private.
5. Use a unique snapshot name, upload, download and verify the archive/hash, then publish a completion marker. Failed/incomplete copies should not count as backups and must never remove the previous complete snapshot. Lock concurrent backup jobs; make retries safe and idempotent.
6. For the existing VPSs the automatic schedule is a systemd timer using `OnCalendar=*-*-* 00:00:00 Europe/London`, `Persistent=true`, with a oneshot service, appropriate service ordering, timeout and retry semantics. Preserve the UK time zone through DST. Check systemd timer state and manual status; do not add the same timer twice.
7. Existing VPS helper policies retain 30 verified completed automatic cloud snapshots and two automatic local snapshots. Keep manual backups and unrelated files untouched. Only prune own completed backups after a newer snapshot is verified. Adapt retention to each new app and its storage constraints.
8. Restore to a fresh test server, use the original recovery password to decrypt, verify filenames/hash and application-specific manifest before restoring, and test credentials, database records and application behaviour. Keep production storage and existing backup files untouched. Once tested, reconnect the timer and retire old services cautiously.

## Verification

Use the application-specific status command after initial setup. Confirm today's completed archive/marker in OneDrive, check the most recent successful timestamp, and test restore. Reauthenticate if Microsoft revokes the connection or the shared rclone OAuth configuration changes. This repo documents the actual mechanisms; source application repos remain the authoritative installers.
