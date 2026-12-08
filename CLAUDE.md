@AGENTS.md

## Claude-specific notes

- The NAS is reached over Tailscale at `https://ds220plus.taild1d1f7.ts.net`; on the LAN,
  `http://192.168.0.20/` serves the `web` share. Deploy the receiver with `scripts/deploy-nas.sh`
  once the owner has mounted `web` (Finder → Connect to Server → `smb://192.168.0.20`).
- Never print or paste the receiver token; the owner copies it from `web/nava/nava-config.php`.
