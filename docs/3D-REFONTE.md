# Refonte 3D — première livraison

## Objectif

Remplacer les silhouettes rudimentaires par des personnages 3D articulés et améliorer la lisibilité des quatre étages et des huit départements.

## Changements

- Personnages procéduraux composés de tête, torse, bras et jambes séparés.
- Animation continue des membres : marche, balancement des bras, respiration légère, mouvement de tête et frappe simulée au clavier.
- Déplacement progressif vers le poste de travail lors de la réception initiale d'une mission.
- Déplacement vers un point de réunion du département lorsque l'état de collaboration est reçu.
- Couleur d'état, nom, statut et dernier outil affichés au-dessus du personnage.
- Sélection d'un personnage au clic pour ouvrir le panneau de détails existant.
- Positionnement calculé à partir du département et de l'étage, au lieu de placer tous les agents au niveau du sol.
- Postes de travail enrichis : plateau, pieds, écran, clavier, souris et chaise.
- Ajout de détails architecturaux, éclairages, plantes et zones colorées par département.

## Limites connues de cette livraison

- Les avatars sont des modèles procéduraux articulés construits dans Three.js. Ils ne sont pas encore des modèles humanoïdes GLB avec rig et animations capturées.
- Les mouvements de collaboration utilisent l'état `collaborating`. Le backend doit effectivement publier cet état pour déclencher le déplacement vers la zone de réunion.
- La frappe au clavier est une animation visuelle liée à l'état actif ; elle ne prétend pas représenter le contenu interne ou les pensées de Claude.
- Les collisions complexes, la navigation inter-étages et le pathfinding multi-agents ne sont pas encore implémentés.
- La compilation et le rendu doivent encore être vérifiés dans l'environnement Windows local. Les changements de cette branche ne doivent pas être considérés comme validés en production.

## Vérifications à effectuer

1. `cd frontend && npm run build`
2. `cd frontend && npm run lint`
3. Lancer le backend et le frontend localement.
4. Vérifier les quatre étages, les huit départements et l'affectation des agents.
5. Tester les états `mission_received`, `active`, `tool_using`, `collaborating`, `waiting` et `error`.
6. Cliquer sur un personnage et vérifier l'ouverture du panneau de détails.
7. Vérifier que les déplacements ne traversent pas les murs ni les bureaux.

## Suite recommandée

1. Ajouter des modèles GLB humanoïdes licenciés avec rig et clips d'animation.
2. Construire un vrai graphe de navigation et un système d'évitement des obstacles.
3. Relier les missions lancées à un identifiant d'agent stable afin que les événements d'outils actualisent le bon personnage.
4. Ajouter des tests de scène et une capture de démonstration.
