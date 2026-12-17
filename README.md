# La Crypte

Jeu mobile dark fantasy en 3D, au format portrait, jouable dans le navigateur
(pensé pour iPhone). Descends dans un donjon aléatoire de 3 étages, meurs,
reviens plus fort.

**Jouer :** https://valouleharicot.github.io/app-test-Iphone/
(sur iPhone : Safari → Partager → « Sur l’écran d’accueil » pour le plein écran)

## La boucle

1. **Le camp** : forge (améliorer l’équipement avec l’or), équipement, chroniques.
2. **La descente** : Les Cryptes, Les Prisons, puis la Salle du Trône et son roi.
   Chaque étage est une carte de salles reliées ; tu choisis ta porte au fond de
   chaque salle (combat, élite, coffre, autel, escalier).
3. **Le combat** : au tour par tour. Tu choisis une action (frapper, coup lourd,
   garde, compétences), puis tu suis les gestes affichés (toucher ou glisser) au
   bon moment : raté, bien ou parfait. En défense, le bon geste au bon moment pare.
4. **Les compétences** : après chaque victoire, une au choix parmi trois. Elles
   sont perdues à la mort.
5. **La mort** : l’or et l’équipement sont gardés. Après la victoire sur le roi,
   le donjon recommence, plus dur (cycle suivant).

## Développement

```bash
npm install
npm run dev        # serveur local
npm test           # tests des règles (vitest)
npm run build
npm run e2e        # un robot joue une partie complète dans Chromium
```

- `src/game/` : règles pures et testées (donjon, objets, compétences, sauvegarde,
  partie) et logique de combat et d’exploration.
- `src/world/` : personnages (modèles Meshy), cape en tissu simulé, armes,
  salles, camp.
- `src/render/` : moteur (bloom, étalonnage), textures procédurales, effets.
- `src/ui/` : interface et panneaux.
- `public/assets/` : modèles 3D et textures.

Chaque envoi sur `main` lance les tests puis met le jeu en ligne sur GitHub Pages.
Ajouter `?fps` à l’adresse affiche les images par seconde.
