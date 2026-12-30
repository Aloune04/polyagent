# Your phone from anywhere, with Tailscale

**English** · [Français](../telephone-tailscale.md)

Polyagent runs on your PC. With Tailscale, your phone reaches it from anywhere, on 4G as on
Wi-Fi, through an HTTPS address that only exists for your devices: Polyagent is never open to the
Internet. HTTPS also lets you install the app on the home screen and use voice on the phone
([ADR-0053](../adr/0053-mobile-pwa-tailscale-notifications.md), in French).

To do only once. The interface is in English or French: labels are quoted in English, those in
« French quotes » are not translated yet.

## 1. Tailscale on the PC (Windows)

1. Download Tailscale from https://tailscale.com/download and install it.
2. Open it (icon next to the clock) and sign in: a Google, Microsoft or GitHub account is enough.
   Tailscale is free for personal use.
3. In Tailscale's admin console (https://login.tailscale.com/admin/dns), turn on **MagicDNS** and
   **HTTPS Certificates** if not already done.

## 2. Tailscale on the phone

1. Install the Tailscale app from the Play Store or the App Store.
2. Sign in with **the same account** as on the PC, and turn the connection on.

## 3. Publish Polyagent in your Tailscale network

1. Start Polyagent as usual (`pnpm demarrer`).
2. On the PC, open “Settings”, **“Phone”** tab. The “From anywhere, over HTTPS”
   section must show the PC's name in Tailscale (`…ts.net`).
3. Click **“Publish Polyagent in Tailscale”**. Polyagent runs
   `tailscale serve --bg http://127.0.0.1:4000`: to do again only if you change the port. To stop
   publishing it: `tailscale serve reset`.

## 4. Pair the phone

1. In the same tab, **“Add a phone”**: a QR code shows up, pointing to
   `https://…ts.net/appairer`.
2. Scan it with the phone's camera (Tailscale connected), name the device, **« Appairer »**
   (pair).
3. Only paired devices get in, even through Tailscale. A lost phone is removed from the same list,
   on the PC.

## 5. Install the app

- **Android (Chrome)**: ⋮ menu, **Install app** (or “Add to home screen”).
- **iPhone (Safari)**: Share button, **Add to Home Screen**.

Polyagent then opens full screen, like an app. If the PC is off or the phone disconnected from
Tailscale, it shows « Polyagent est injoignable » (Polyagent cannot be reached).

## 6. Notifications

In the installed app, tap the **bell** at the top, then accept notifications. When an agent waits
for an answer, the phone shows « Polyagent : <agent> vous attend » (is waiting for you). The
question itself stays on your PC: tap the notification to read it. Tap the bell again to turn
notifications off on this device.

## Troubleshooting

| What is shown                                                | What to do                                                   |
| ------------------------------------------------------------ | ------------------------------------------------------------ |
| “Tailscale is installed but not connected”                   | Open Tailscale on the PC and sign in.                        |
| The `…ts.net` name does not appear                           | Turn on MagicDNS in Tailscale's console.                     |
| “tailscale serve failed”                                     | Turn on “HTTPS Certificates” in the console, then try again. |
| « Cet appareil n'est pas appairé » (not paired) on the phone | Do step 4 again.                                             |
