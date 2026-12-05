# TV Box

Interface TV façon Apple TV pour PC : YouTube (mode TV), Netflix, Prime Video, Anime-Sama, PopFlix, Disney+, Twitch, Crunchyroll, Spotify…
Tout se pilote **à la manette** (PlayStation, Xbox…), **au clavier / télécommande**, ou **avec ton téléphone**.

## Installer sur un PC

Il faut **Microsoft Edge**, **Opera**, **Google Chrome** ou **Brave** sur le PC (TV Box choisit tout seul).

**Avec git (conseillé, pour les mises à jour faciles)**

```powershell
git clone https://github.com/lyam92383-hue/tv-box.git "$env:USERPROFILE\TV Box"
```

Puis double-clique sur **`Installer TV Box.cmd`** dans ce dossier.

**Sans git** : sur la page GitHub du projet → bouton vert **Code** → **Download ZIP**. Décompresse le dossier où tu veux le garder (par ex. `Documents\TV Box`), puis double-clique sur **`Installer TV Box.cmd`**.

L'installation crée l'icône **TV Box** sur le Bureau et dans le menu Démarrer.

> Au premier lancement, Windows peut afficher « Windows a protégé votre ordinateur » (l'app n'est pas signée) : clique sur **Informations complémentaires → Exécuter quand même**.
> Il peut aussi demander d'autoriser TV Box sur le réseau : clique **Autoriser** (c'est pour la télécommande téléphone).

## Mettre à jour

- Installé avec git : double-clique sur **`Mettre a jour TV Box.cmd`**.
- Installé avec le ZIP : retélécharge le ZIP, remplace le dossier, relance **`Installer TV Box.cmd`**.

## Commandes

| Manette | Action |
|---|---|
| Croix / stick gauche | Se déplacer, sur les sites : curseur |
| ✕ / A | Ouvrir, cliquer |
| ○ / B | Retour (maintenir = accueil) |
| □ / X | Lecture / pause (sur l'accueil : déplacer une tuile) |
| △ / Y | Clavier (sur l'accueil : télécommande téléphone) |
| L1 / R1 | −10 s / +10 s |
| L2 / R2 | Volume |
| Options / Menu | Menu rapide |
| PS / Xbox | Accueil |

**Téléphone** : sur l'accueil, appuie sur △ / Y et scanne le QR code (même Wi-Fi que le PC).
**Éteindre le PC** : bouton ⏻ en haut à droite de l'accueil (maintenant ou minuterie 15 min → 2 h).

## Dossiers

- `extension/` — l'interface (accueil, pilotage des sites, bloqueur de pubs)
- `remote/` — la page télécommande du téléphone
- `tools/` — installation et code source de `TV Box.exe` (`launcher.cs`, `remote-server.cs`)

Recompiler `TV Box.exe` (inutile en temps normal) :

```powershell
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /optimize+ /win32icon:tools\tvbox.ico "/out:TV Box.exe" /reference:System.Windows.Forms.dll /reference:System.Management.dll tools\launcher.cs tools\remote-server.cs
```

Crédits des effets visuels : voir [CREDITS.md](CREDITS.md).
