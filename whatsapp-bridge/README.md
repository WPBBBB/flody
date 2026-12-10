# Flody WhatsApp bridge

This persistent Node service links one WhatsApp account as a companion device, exposes the QR/status/send endpoints used by Flody's admin API routes, and stores the linked-device credentials in the Docker volume `whatsapp-auth`.

## Deploy on a persistent VPS

1. Install Docker Engine and the Docker Compose plugin on a VPS. Keep this service on a host with persistent disk; Vercel functions cannot keep the linked-device WebSocket alive.
2. Copy this directory to the VPS and create `.env` with a random secret of at least 32 characters:

   ```env
   WHATSAPP_BRIDGE_SECRET=replace-with-a-long-random-secret
   ```

3. Start it with `docker compose up -d --build`. It listens on `127.0.0.1:8080`; put it behind a TLS reverse proxy on a dedicated hostname. Do not expose port 8080 directly to the internet.
4. Set `WHATSAPP_BRIDGE_URL=https://your-bridge-hostname` and the same `WHATSAPP_BRIDGE_SECRET` in Vercel's server-side environment variables, then redeploy Flody.
5. Open **Settings → WhatsApp Settings** as a system administrator and select **Pair WhatsApp number**. Scan the displayed QR from WhatsApp → Linked Devices → Link a Device.

The bridge secret must only be configured on the bridge and in server-side Vercel environment variables. Never use a `NEXT_PUBLIC_` prefix. Back up and protect the `whatsapp-auth` Docker volume; it contains the linked WhatsApp session. Disconnect from Flody to revoke and delete that local session.

When `WHATSAPP_BRIDGE_URL` and `WHATSAPP_BRIDGE_SECRET` are set, Flody sends password-reset and citizen OTP messages through the paired number. Until then, the existing WPSenderX integration remains the fallback.

## Operational notes

This QR option uses an independent WhatsApp Web companion-device library, not Meta's official WhatsApp Business Cloud API. It may stop working after WhatsApp changes its protocol, and WhatsApp may restrict accounts using unofficial automation. Use a number you control and keep the bridge patched. The paired device can access the linked WhatsApp account; do not share the QR or the persistent volume.
