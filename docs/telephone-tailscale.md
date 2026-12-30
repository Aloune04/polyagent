# Le téléphone de partout, avec Tailscale

[English](en/telephone-tailscale.md) · **Français**

Polyagent tourne sur votre PC. Avec Tailscale, votre téléphone le joint de partout, en 4G comme
en Wi-Fi, par une adresse HTTPS qui n'existe que pour vos appareils : Polyagent n'est jamais
ouvert à Internet. Le HTTPS permet aussi d'installer l'application sur l'écran d'accueil et
d'utiliser la voix sur le téléphone ([ADR-0053](adr/0053-mobile-pwa-tailscale-notifications.md)).

À faire une seule fois.

## 1. Tailscale sur le PC (Windows)

1. Téléchargez Tailscale sur https://tailscale.com/download et installez-le.
2. Ouvrez-le (icône près de l'horloge) et connectez-vous : un compte Google, Microsoft ou
   GitHub suffit. Tailscale est gratuit pour un usage personnel.
3. Dans la console d'administration de Tailscale (https://login.tailscale.com/admin/dns),
   activez **MagicDNS** et **HTTPS Certificates** si ce n'est pas déjà fait.

## 2. Tailscale sur le téléphone

1. Installez l'application Tailscale depuis le Play Store ou l'App Store.
2. Connectez-vous avec **le même compte** que sur le PC, et activez la connexion.

## 3. Publier Polyagent dans votre réseau Tailscale

1. Lancez Polyagent comme d'habitude (`pnpm demarrer`).
2. Sur le PC, ouvrez Réglages, onglet **Téléphone**. La section « De partout, en HTTPS » doit
   afficher le nom du PC dans Tailscale (`…ts.net`).
3. Cliquez **Publier Polyagent dans Tailscale**. Polyagent lance
   `tailscale serve --bg http://127.0.0.1:4000` : c'est à refaire seulement si vous changez de
   port. Pour arrêter de le publier : `tailscale serve reset`.

## 4. Appairer le téléphone

1. Dans le même onglet, **Ajouter un téléphone** : un QR code s'affiche, vers l'adresse
   `https://…ts.net/appairer`.
2. Scannez-le avec l'appareil photo du téléphone (Tailscale connecté), donnez un nom à
   l'appareil, **Appairer**.
3. Seuls les appareils appairés entrent, même passés par Tailscale. Un téléphone perdu se retire
   dans la même liste, sur le PC.

## 5. Installer l'application

- **Android (Chrome)** : menu ⋮, **Installer l'application** (ou « Ajouter à l'écran
  d'accueil »).
- **iPhone (Safari)** : bouton Partager, **Sur l'écran d'accueil**.

Polyagent s'ouvre alors en plein écran, comme une application. Si le PC est éteint ou le
téléphone déconnecté de Tailscale, il affiche « Polyagent est injoignable ».

## 6. Les notifications

Dans l'application installée, touchez la **cloche** en haut, puis acceptez les notifications.
Quand un agent attend une réponse, le téléphone affiche « Polyagent : <agent> vous attend ».
La question elle-même reste sur votre PC : touchez la notification pour la lire. Touchez la
cloche à nouveau pour couper les notifications sur cet appareil.

## En cas de souci

| Ce qui s'affiche                                    | Quoi faire                                                        |
| --------------------------------------------------- | ----------------------------------------------------------------- |
| « Tailscale est installé mais pas connecté »        | Ouvrez Tailscale sur le PC et connectez-vous.                     |
| Le nom `…ts.net` n'apparaît pas                     | Activez MagicDNS dans la console de Tailscale.                    |
| « tailscale serve a échoué »                        | Activez « HTTPS Certificates » dans la console, puis recommencez. |
| « Cet appareil n'est pas appairé » sur le téléphone | Refaites l'étape 4.                                               |
