# Stile immagini delle scene

Le illustrazioni in `public/images/scenes/<slug>/` seguono tutte lo stesso stile. Le nuove immagini devono restare coerenti.

## Stile

Fumetto cartoon a "linea chiara" (*ligne claire*):

- contorni neri marcati, effetto inchiostrato a mano
- colori piatti con cel shading leggero (un solo tono d'ombra, niente gradienti realistici)
- personaggi semi-realistici: proporzioni normali, volti riconoscibili ma semplificati, non caricaturali
- palette pastello smorzata
- sfondi dettagliati ma puliti, leggero tratteggio a mano su capelli e ombre
- formato 16:9, 1920×1080

Ambientazione tipica: studio medico con pareti giallo crema, armadietti metallici azzurri, poster anatomici e del cervello, finestra con albero, sedie d'attesa verdi, lampada a sospensione.

**Riferimento di stile:** `public/images/scenes/maestri/paziente-bene.jpg`

## Prompt base

```
comic book cartoon illustration, bold black ink outlines, flat colors, soft cel shading,
semi-realistic proportions, muted pastel palette, clean detailed background, 16:9 landscape
```

Per inserire una persona reale (es. il medico del caso), allega la sua foto e descrivila: capelli, occhiali, tratti del viso. Chiedi di disegnarla nello stesso stile e di non copiare lo sfondo della foto.

## Generazione con Codex CLI

Il prompt va passato via stdin: `-i` accetta più valori e altrimenti tratta il prompt come un'altra immagine.

```bash
echo "Genera UNA immagine e salvala come scena.png. Immagine 1 = riferimento di stile (...). \
Immagine 2 = persona da inserire come medico (...). Usa il tool di generazione immagini." \
| codex exec --skip-git-repo-check -s workspace-write -C <cartella> \
    -i public/images/scenes/maestri/paziente-bene.jpg -i foto_persona.png
```

Codex genera circa 1672×941 e poi ridimensiona a 1920×1080.
