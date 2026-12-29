# AmberSight Mobile: original CCTV archive preflight

Version 0.4.20 switched AmberSight to the existing rclone-compatible sign-in used by Key Vault and Monthly Budget, using the same canonical PowerShell helper and pinned rclone version. No separate Azure app registration or paid Azure service is required for this connection.

## Connect

1. In the private AmberSight Site open Playback Cloud, Automatic backup setup.
2. Run the unchanged canonical PowerShell helper on Windows:

```powershell
& ([scriptblock]::Create((irm 'https://raw.githubusercontent.com/waqaarhussain/onedrive-backup/main/scripts/onedrive-connect.ps1'))) -RcloneVersion '1.76.1'
```

3. Choose the personal Microsoft account that owns Documents / Backups / CCTV. Approve sign-in and MFA.
4. Paste the resulting JSON token **only into the masked token field in AmberSight**, then connect and clear the clipboard. Never paste tokens in chat, GitHub or another site. Use a separate sign-in for AmberSight.
5. Check for the verified OneDrive connection. Select the intended cameras (none are selected automatically) and test a completed recording date, normally yesterday. The read-only preflight searches the main stream and checks a small byte range; no footage is uploaded or deleted.

## Manual real-video upload test (0.4.22)

After OneDrive connects, choose one camera, recorded date and start time in Playback Cloud and press **Upload one test clip**. The worker asks the NVR for a 30-second Clear/main-stream recording, with a 40 MiB limit and a maximum verified video-track duration of 40 seconds. If the fragment API is unavailable, try an already-short native file. If there is only an hour pack covering the time, request its recorded Clear playback stream at the selected offset. The fallback captures a short FLV beginning at a keyframe, validates coded width/height from the AVC/HEVC SPS, copies complete encoded video/audio payloads without re-encoding, normalizes timestamps, and omits stale script metadata. It uploads a unique TEST FLV rather than pretending it is an original MP4. Playback firmware may not honor the exact requested seek. No full-hour file is downloaded by this small test. It validates the actual MP4 container metadata, uploads the unmodified received bytes to the verified CCTV folder as a unique TEST MP4 or FLV, and reports success only if Graph confirms file ID, name, size and parent. No footage is recorded live, no camera or automatic schedule is enabled, and nothing is deleted. If an upload result is ambiguous, check the destination before retrying. The test clip is a short NVR export, not proof that the hosted system can sustain full-hour unattended transfers.

## Server safeguards

The existing private site identity controls every request. The worker renews the token with the shared rclone client from the pinned release, verifies a personal drive and the configured folder share link against the exact Documents / Backups / CCTV path, then stores only the rotated refresh token and pinned folder IDs sealed with a separate owner-bound AES-GCM key. Access tokens are not persisted. Shared client key, folder link and sealing key are server-only runtime configuration. If the share resolver fails, the server must have an explicitly verified expected personal drive ID before the path-only fallback is permitted. No secret values belong in Git.

Disconnect clears AmberSight's stored connection without deleting footage. This shared client is not an independent app registration, and its access can be throttled or revoked. A real sign-in is necessary to confirm the connection.

## Archive target (not running yet)

- Select only intended cameras. Start at the next UK midnight following activation.
- Copy completed original Clear/main-stream NVR files in 60-minute recording packs, preserving first-generation encodings and original bytes: 8MP TrackMix recordings at native resolution, indoor recordings at native resolution. Retain actual parts when the NVR creates fragmented recordings.
- Use per-camera subfolders under CCTV, resumable Graph upload sessions, durable progress, confirmed file metadata, deduplication and bounded retries. Do not change NVR settings or delete original NVR recordings.
- Retain a rolling 72 hours of confirmed backup-managed recordings. Never prune other OneDrive files or erase an older file while a replacement upload remains unverified.
- Browse archived files from the Site and extract a chosen time range without altering the original source. HEVC browser playback is a separate compatibility issue. No transcoding of backed-up source footage or wrapping the source in a JSON encryption format.
- Unattended scheduling, real NVR range/throughput validation, full-hour transfers, catalogue and retention, and OneDrive clip extraction still require implementation and validation. The authentication preflight must not claim any automatic recording or uploads.

Source: [AmberSight Mobile](https://github.com/waqaarhussain/AmberSight/tree/master/mobile).
