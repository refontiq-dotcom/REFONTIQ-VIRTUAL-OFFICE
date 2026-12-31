# Accès mobile et architecture web

## Objectif produit

REFONTIQ Virtual Office est une application web responsive. Elle doit pouvoir être ouverte depuis un navigateur de bureau et un navigateur mobile, sans installer une application Android native.

## Ce qui est déjà préparé dans l'interface

- Mise en page adaptée aux petits écrans.
- Panneau des départements masqué sur téléphone pour laisser la place à la scène 3D.
- Fiche agent affichée sous forme de panneau compact.
- Barre de commandes tactile avec vue globale et vue libre.
- Contrôles Orbit utilisables au toucher pour tourner, déplacer et zoomer dans la scène.

## Architecture de connexion

Le frontend React peut être hébergé sur une URL HTTPS publique. En revanche, le backend Rust commande Claude Code et accède aux fichiers du PC : il doit rester un service local de confiance.

Le backend actuel écoute volontairement sur 127.0.0.1 et n'autorise que les origines de développement locales. Il ne faut pas le rendre publiquement accessible ni le faire écouter sur 0.0.0.0 sans authentification, contrôle d'origine et protection contre les requêtes inter-sites.

### Mode local (première cible)

1. Le frontend et le backend tournent sur le PC Windows.
2. Le téléphone ouvre l'interface depuis le réseau Wi-Fi local.
3. Un relais local sécurisé, authentifié et limité aux appareils autorisés transmet les requêtes vers le backend.
4. Les missions et commandes sensibles restent exécutées par le backend sur le PC.

### Mode distant (objectif suivant)

1. Le frontend est servi en HTTPS.
2. Un tunnel sortant authentifié relie le PC au service relais.
3. Le téléphone se connecte au relais avec une session sécurisée.
4. Le relais ne reçoit jamais de commande shell arbitraire ; il expose uniquement les opérations applicatives autorisées.
5. Le PC peut révoquer les appareils et sessions à tout moment.

## Variables frontend

Le client accepte déjà `VITE_API_BASE`. En développement, sa valeur par défaut reste `http://127.0.0.1:8787/api`. Pour le mode mobile, cette URL devra pointer vers le relais sécurisé, pas directement vers un backend non protégé.

## Sécurité obligatoire avant ouverture réseau

- Authentification explicite de l'utilisateur et des appareils.
- HTTPS pour tout accès hors de la boucle locale.
- Jetons courts, révocables et jamais intégrés au bundle frontend.
- Liste d'origines autorisées, protection CSRF et limites de débit.
- Autorisations distinctes lecture / lancement / arrêt de mission.
- Approbation requise pour les actions sensibles.
- Aucun accès direct du navigateur aux chemins de fichiers ou au shell.
- Journal d'audit et bouton de révocation / arrêt de la passerelle.

## État de livraison

L'interface responsive est préparée dans la branche de refonte. Le mode mobile connecté au backend n'est pas encore livré : il manque le relais authentifié et son protocole d'appairage. Le déploiement public n'est donc pas activé.
