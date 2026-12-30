# Essai Whisper + Piper/Kokoro

Étude (aucun code de Polyagent ne s'en sert) : mesurer, sur cette machine, la vitesse et la
qualité de la voix en français avec [Speaches](https://github.com/speaches-ai/speaches), un
serveur qui offre Whisper (comprendre) et Piper ou Kokoro (parler) par une API HTTP.

## Lancer

```sh
cd scripts/essai-voix
docker compose up -d        # démarre Speaches sur http://127.0.0.1:8000 (CPU)
node mesurer.mjs            # télécharge les modèles, mesure, écrit resultats.md
docker compose down         # arrête (les modèles restent dans le volume)
```

La première fois, les modèles se téléchargent (quelques centaines de Mo en tout).

## Choisir les modèles

```sh
node mesurer.mjs --stt tiny,base,small,medium
node mesurer.mjs --tts piper-fr_FR-siwis-medium,Kokoro-82M-v1.0-ONNX-int8
```

Voix françaises de Piper vues dans le registre : `siwis-low`, `siwis-medium`, `upmc-medium`,
`tom-medium`, `gilles-low`, `mls-medium`, `mls_1840-low` (préfixe `piper-fr_FR-`).

## Tes propres phrases

- `phrases.txt` : les phrases à faire dire par les voix (une par ligne).
- `enregistrements/` : dépose-y des fichiers de ta voix (`.wav`, `.mp3`, `.m4a`, `.webm`…), par
  exemple enregistrés avec l'enregistreur vocal de Windows en lisant les phrases de réponse.
  Le script indique ce que Whisper en comprend et en combien de temps.

## Écouter

Les sons produits sont dans `sorties/<voix>/NN.wav` : à écouter pour juger la voix, ce que
les chiffres ne disent pas.

## Licences à garder en tête

- Whisper (OpenAI), `faster-whisper`, Speaches : MIT.
- Piper : moteur sous GPL-3.0, utilisé ici comme service séparé. Chaque voix a sa licence
  (`fr_FR-siwis` : CC BY 4.0, attribution requise) : à vérifier avant de vendre une installation.
- Kokoro : Apache 2.0, mais sa voix française vient de SIWIS (CC BY 4.0).
