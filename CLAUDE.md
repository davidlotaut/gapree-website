> **Archivé le 21/11/2026 à la demande de David : gapree.com reste en ligne et la mairie publie seule.**

# gapree-website : site officiel de la commune de Gâprée

Site Jekyll de Gâprée (Orne, ~140 habitants), en ligne sur **https://gapree.com**. Suivi : fiche `memory_project_gapree-website`. Revue adversariale du 05-06/10/2026 : registre `~/Desktop/ClaudeCode/projects/revues-adversariales/2026-10-05-gapree-website-site-et-administration/` (80 défauts, 54 corrigés et contre-vérifiés).

## Commandes
- Tests : `node tests/index.js` depuis la racine (Node 24, aucune dépendance) ; `node --test tests/` échoue sous Node 24. Les tests vivent sous `tests/<lot>/`, exclus de Jekyll.
- Dev local : Jekyll n'est pas installé sur le Mac, la vérité c'est le build GitHub Pages
- Contenu : collections `_actualites/`, `_talents/`, `_elus/`, données dans `_data/`, pièces jointes dans `assets/docs/`
- Serveur d'administration : `cd ~ && wrangler deploy --config <dépôt>/serveur/wrangler.toml --x-provision=false` (lancé depuis `~`, wrangler lit le `CLOUDFLARE_API_TOKEN` de `~/.env` ; il n'est PAS connecté en OAuth). `--x-provision=false` est indispensable depuis l'espace R2 : sans lui, wrangler vérifie l'espace par l'API avant d'envoyer, et le jeton, sans droit R2, fait échouer la mise en ligne (« Authentication error 10000 »). `--dry-run` valide la configuration sans rien envoyer.
- Banc local du serveur, vidéos comprises : depuis un dossier de travail (jamais le dépôt, ni `~`), `wrangler dev --config <dépôt>/serveur/wrangler.toml --local --port 8787 --persist-to <dossier>/etat --var JETON_GITHUB:faux --var ORIGINES:http://localhost:8899` (KV et R2 simulés, persistés hors du dépôt) ; un compte d'essai s'écrit par `wrangler kv key put "compte:<adresse>" '<json>' --binding COMPTES --local --persist-to <dossier>/etat --config …` (même calcul que `amorcer.mjs`), et l'espace construit (front matter retiré, `{{ site.time }}` remplacé, `config.js` vers `http://localhost:8787`) se sert par `python3 -m http.server 8899`.

## Le serveur d'administration
`serveur/` est un Worker Cloudflare (**gapree-admin**) avec un KV `COMPTES` et une liaison de limitation de débit `LIMITE_CONNEXIONS`. Il porte les comptes de la mairie et la clé d'écriture GitHub, qui ne descend jamais dans le navigateur. `admin/config.js` porte son adresse : vider ce fichier remet tout en démonstration locale.

Routes : `/televerser` dépose photos et PDF sans rien publier, `/publier` assemble tout en un seul enregistrement (puis retire de R2 les vidéos que plus rien ne cite), `/utilisateurs` gère les accès, `/journal` reçoit les comptes rendus d'échec (gardés 30 jours dans le KV, clés `journal:…`), `/video/debut|morceau|fin|abandon` reçoit une vidéo par morceaux de 8 Mo, et `GET /videos/<nom>` la sert à tous, par plages. Les vidéos vivent dans l'espace R2 `gapree-videos` (liaison `VIDEOS`), jamais dans le dépôt.

## Pièges
- **Ordre de mise en ligne** : le serveur d'abord, le site ensuite, et jamais de retour arrière du seul serveur. L'espace d'administration réuni face à l'ancien serveur voit ses retraits ignorés.
- **Liste blanche du serveur** : `/publier` et `/televerser` n'écrivent que `_actualites|_talents|_elus/<nom>.md`, `_data/accueil.yml`, `_data/mairie.yml`, `assets/img/<nom>.(jpg|jpeg|png|webp|gif)` et `assets/docs/<nom>.pdf`. Tout nouvel emplacement de contenu doit y être ajouté.
- **Contrôle de version** : chaque publication envoie la révision sur laquelle l'élément a été ouvert ; le serveur refuse (409) d'écraser un fichier changé entre-temps. Il repose sur `"revision"` de `admin/contenu.json` (`site.github.build_revision`) : après chaque déploiement, vérifier qu'elle porte 40 caractères hexadécimaux ; vide, le contrôle est inactif. Les textes se lisent sur raw.githubusercontent.com à cette révision exacte.
- **Après « Publié »**, l'espace relit `contenu.json` toutes les 15 s jusqu'à la mise en ligne réelle (« Mise en ligne en cours… », puis « En ligne. ») ; il n'y a plus de rechargement aveugle. Au-delà de dix minutes, il demande de prévenir.
- **Dates d'actualité avec l'heure** (`date: AAAA-MM-JJ HH:MM:SS +HHMM`) : sans elle, les articles d'un même jour sortent dans l'ordre alphabétique et l'accueil cache les derniers.
- **Les photos sont réduites à l'envoi** (1800 points, 600 pour les portraits d'élus, qualité 0,85), et partent par paquets de 10 Mo. Ne pas retirer cette réduction : sans elle, un reportage dépasse la mémoire du serveur (128 Mo) et la place réservée aux brouillons. Une photo retirée ou remplacée est supprimée du dépôt à la publication.
- **`litPhoto` rend `{ src, vignette }`, jamais une chaîne** : chacun de ses appels doit prendre `.src`. Tout changement de format d'une fonction partagée se vérifie à TOUS ses appels.
- **Plafond de connexion** : la liaison Cloudflare compte par connexion d'origine seulement. Un plafond par compte a été essayé le 06/10 : il permettait à n'importe qui de bloquer la mairie avec son adresse publique (défaut 51). Ne pas le remettre.
- **Banc d'essai avant de pousser un changement de l'espace d'administration** : l'espace construit (front matter retiré, `{{ site.time }}` remplacé), `DEPOT_RAW` pointé sur un faux serveur qui garde un arbre par révision, applique la liste blanche et le contrôle de version, et simule la reconstruction (`contenu.json` régénéré après un délai). Rejouer les gestes réels : publier puis rouvrir pendant la mise en ligne, article au même titre, photos et PDF, coordonnées de la mairie, portrait, conflit forcé. Détail dans la fiche mémoire (section du 06/10/2026).
- **GitHub n'accepte que 180 écritures par minute** (5 points par POST, 900 points). Le serveur se tient à 150 ; ne pas accélérer sans refaire le calcul.
- **Le brouillon vit dans IndexedDB** (Safari peut l'effacer après sept jours sans visite). Une publication interrompue reprend : ne pas vider `surcouche.deposees` ailleurs qu'après une publication réussie.
- **Historique réécrit le 06/10/2026** (adresses des gestionnaires retirées des messages, remplacées par « compte » et 8 caractères de l'empreinte SHA-256 de l'adresse). Les identifiants de commits d'avant cette date ne sont plus valables : correspondance dans le registre de la revue (`brut/correspondance-sha.txt`).
- Site public d'une commune : ton institutionnel, zéro mention technique en front (règle UI). Mentions légales et page d'accessibilité en ligne depuis le 06/10, à faire valider par la maire (nom du délégué à la protection des données à obtenir).
- Ne jamais inventer de contenu de commune : le vrai vient de la mairie, via Camille Antoni.
- **Vidéos (17/12/2026)** : l'espace R2 `gapree-videos` doit exister AVANT toute mise en ligne d'un serveur qui le cite (sinon `wrangler deploy` échoue), et le jeton de `~/.env` n'a aucun droit R2 (ni KV) : créer, lister ou vider l'espace se fait au tableau de bord Cloudflare. Les morceaux font tous 8 Mo sauf le dernier (R2 refuse des morceaux inégaux ou de moins de 5 Mo). Le banc local de R2 sert une plage au-delà de la fin en entier : le serveur la refuse lui-même (416). Une vidéo HEVC (iPhone) est signalée avant l'envoi : Firefox et beaucoup de Windows ne la lisent pas.
- Le dépôt n'est plus le seul à écrire (la mairie publie depuis l'espace d'administration) : toujours `git pull --rebase` avant de pousser.

## Dernier état (fiche mémoire versée le 21/11/2026)

Site vitrine de la commune de **Gâprée** (Orne, ~140 hab.), projet pour un client de David (intermédiaire avec la mairie). Refonte complète le 13/07/2026 sur brief : « site très simple, grosse photo, 3 onglets (actualités, nos talents, nous contacter), administrable par la mairie ».

- **Local** : `~/Desktop/ClaudeCode/archive/projects/gapree-website/` (archivé le 21/11/2026) ; repo `davidlotaut/gapree-website` (public)
- **Live** : **https://gapree.com** depuis le 04/09/2026 (Pages legacy build sur main, racine ; l'ancienne adresse davidlotaut.github.io/gapree-website/ redirige)
- **Stack** : Jekyll natif GitHub Pages (zéro Action custom), zéro JS public, fonte Barlow Condensed auto-hébergée. Design : plaque d'entrée d'agglomération (blanc/liseré rouge) comme signature, palette bocage (craie/vert prairie/ardoise), cartes-avis avec bloc-date.
- **Phase 13/07 (dépassée depuis le 04/09, voir plus bas) : démo SANS AUCUNE authentification** : site public ouvert ET `/admin/` ouvert à tous. Ne PAS re-proposer de mot de passe/login pour cette phase ; « l'espace d'authentification poussé » viendra à la mise en service. `mode_dev: true` ne pilote que le noindex.
- **Admin = interface MAISON** (plus de Sveltia) : `admin/index.html` + `admin.css` + `app.js`, design du site, 4 onglets (Actualités, Nos talents, Équipe municipale, Réglages), création/édition avec aperçu live/suppression/photos/vidéo YouTube. Contenu réel chargé via `/admin/contenu.json` (export Jekyll) + corps markdown via raw.githubusercontent (CORS ok). Depuis le 04/09/2026, deux états pilotés par le seul `admin/jeton.js` : vide = démonstration (modifs en localStorage `gapree-demo-admin`, bandeau explicatif, bouton réinitialiser) ; rempli = mot de passe puis publication réelle (voir section dédiée plus bas).
- Contenu : la DÉMO fictive (9 actualités, 5 portraits, `assets/img/demo/`) a été RETIRÉE le 04/09/2026 à la demande de la mairie. Le site est vide et attend sa matière ; seuls les 11 élus sont réels. La consigne « site qui paraît PLEIN, toutes cartes illustrées » vaut pour le vrai contenu à venir.
- **Guide mairie** : `/guide-administration/` (noindex).
- **Interlocutrice = Camille Antoni** (antoni.camille@gmail.com, +33 7 77 49 28 36, journaliste reporter d'images, épouse de Nicolas Huguenin donc belle-sœur de David) : elle fait le lien avec la mairie et livre le site à la maire le weekend du 05-06/09/2026. Tutoiement.
- **Corrections mairie appliquées le 01/09/2026** (commit 2716b97, build Pages vérifié, rendu live contrôlé) : téléphone **02 33 27 88 29** (le numéro n'avait plus qu'une source, `_data/mairie.yml` ; les mentions légales le recopiaient en dur et lisent désormais la donnée) et **François Rattier = adjoint au maire**, remonté en ordre 2, les 9 conseillers suivant par ordre alphabétique.
- ⚠ **Divergence de numéro non tranchée** : lannuaire.service-public.gouv.fr publie toujours 02 33 15 04 77 (comme linternaute, la-mairie.com, pappers) ; le 02 33 27 88 29 vient de la mairie via Camille, et n'apparaît en ligne que sur emploi-collectivites.fr, dans une fiche périmée (Rattier encore maire, adresse « Le Bourg »). Confirmation demandée à Camille.
- Trombinoscope : 11 élus des municipales de mars 2026 (liste unique Raimbourg, 1er tour). Rang exact de Rattier (« 1er adjoint » ?) à confirmer. Photo d'accueil = illustration Pexels à remplacer par une vraie photo du village.
- L'historique git d'avant juillet 2026 contient l'ancienne exploration (moodboard 6 directions, ~48 Mo de previews) ; les artisans/actualités de l'ancien `site/data/` étaient FICTIFS (ne jamais les réutiliser comme contenu réel).

## Call Camille du 04/09/2026 (11h) : ses remarques, toutes appliquées

Transcript classé : Base documentaire, `5. Réunions/Messor Capital/2026-09-04 - Site de Gâprée - remarques de la mairie et prise en main.txt`.

1. **Les 3 onglets suffisent** (actualités, nos talents, nous contacter) : aucune fonctionnalité à ajouter, « le reste, c'est trop bien ».
2. **Plus d'actualité en avant** : la « une » en grand suggérait une hiérarchie d'importance. Remplacée par 3 cartes de taille égale, comme les talents. Raison donnée par Camille : « c'est surtout des vieux qui vont regarder ça, faut que ce soit le plus clair possible ». FAIT (commit fa6ab0a).
3. **Retirer les actualités et les talents fictifs**, la mairie mettra les siens. FAIT (commit 0330579) : 9 actualités, 5 portraits et les 12 photos de démo supprimés, états vides soignés sur l'accueil et les deux pages.
4. **Formation à donner** : Camille doit former la maire, donc David doit d'abord former Camille. Support = `/guide-administration/`, réécrit le 04/09 autour du geste « Enregistrer » (brouillon) puis « Publier sur le site », avec section dépannage.
5. **Rappel prévu le 04/09 à 14h30**, Camille sera dans sa voiture (pré-rentrée de son fils Marcel à 12h30).

## Corrections David du 04/09 après-midi

- **Contenu de démonstration REMIS** (revert assumé) : David doit présenter un site plein. Il repartira quand la mairie mettra le vrai, et l'admin sait le supprimer en deux clics.
- **Description des photos** : un seul champ dans l'éditeur, qui sert de légende sous la photo ET de texte alternatif (obligation d'accessibilité pour une collectivité). Les 13 photos de démo sont décrites d'après ce qu'elles montrent vraiment : deux ne correspondaient pas à leur nom de fichier (`route-travaux.jpg` est un chemin forestier en automne, `bibliotheque.jpg` des piles de livres anciens).
- **Quatrième carte** vers la rubrique complète (vert `--sauge-pale`, compte les articles), sur l'accueil, pour les actualités et les talents. Grille d'accueil passée à 4 colonnes (2 sous 1180 px, 1 sous 700 px).
- **Cartes de hauteur égale** : `align-self: start` sur `.card--avis` faisait une carte deux fois plus courte quand l'article n'avait pas de photo (245 px contre 480 px), d'où le trou dans la ligne. Retiré, fond dégradé pour remplir.
- Piège CSS rencontré : `.card` étant défini plus bas dans la feuille, `.card--tout` sortait blanc à spécificité égale. Sélecteur doublé en `.card.card--tout`.

## Publication réelle EN SERVICE depuis le 04/09/2026

Décision de David le 04/09 : le mot de passe unique ne suffit pas, il veut des comptes que la mairie gère elle-même. Le jeton chiffré dans le dépôt public est ABANDONNÉ (`admin/jeton.js` et `scripts/chiffre_jeton.py` supprimés, retrouvables au commit 944bd2d).

- **Serveur en ligne : https://gapree-admin.david-lotaut.workers.dev** (Worker Cloudflare + KV `COMPTES` id f4f34bd179ee47ec920aa02af4d4a46d), sur le **compte Cloudflare personnel de David** (choix assumé du 04/09 ; le compte contient aussi les Pages `qac-landing` et `visibrain-viz`, mais c'était son premier Worker). Code dans `serveur/`.
- **`admin/config.js` porte l'adresse du serveur** : `/admin/` demande adresse électronique + mot de passe. Le site public reste ouvert à tous. Vider ce fichier remet tout en démonstration.
- **Jeton GitHub** : PAT fine-grained (contents write sur le seul dépôt), posé par David en secret du Worker (`wrangler secret put JETON_GITHUB`), sans expiration. Il ne descend JAMAIS dans le navigateur.
- **Comptes créés le 04/09**, tous gestionnaires, mots de passe provisoires à changer à la première connexion : david.lotaut@messorcapital.lu, antoni.camille@gmail.com et mairie.gapree@wanadoo.fr.
- **Deux niveaux de droits, la case est décochée par défaut** : « peut modifier et publier » ou « peut en plus gérer les accès ». Le contrôle est fait côté serveur, pas seulement dans l'affichage. **Aucune hiérarchie entre gestionnaires** : chacun peut retirer ou réinitialiser les autres, jamais lui-même.
- **`PATCH /utilisateurs` promeut ou rétrograde sans toucher au mot de passe**, ajouté le 04/09 après une question de David : rien ne le permettait, le seul contournement était de retirer l'accès puis de le recréer, donc de changer le mot de passe de la personne. Vérifié en production, mot de passe d'origine toujours valable après promotion.
- Filet de sécurité : `serveur/amorcer.mjs` recrée un compte en écrivant directement dans le KV, donc aucun enfermement définitif possible.
- Chaîne vérifiée EN PRODUCTION : connexion depuis le site en ligne (CORS), publication réelle d'un article accentué (commit d40d8fe), suppression (commit 7fa81c5), écran de changement de mot de passe.
- ⚠ **Piège rencontré, à ne pas réintroduire** : le runtime Cloudflare **plafonne PBKDF2 à 100 000 itérations** (310 000 refusés), et cette limite ne s'applique PAS en local, donc le bug n'apparaît qu'en production. `serveur/src/index.js` et `serveur/amorcer.mjs` doivent garder la MÊME valeur, sinon aucun mot de passe ne correspond plus.
- ⚠ **wrangler lit tout seul le `.env` du dossier courant** : lancé depuis `~`, il ramasse `~/.env` et son `CLOUDFLARE_API_TOKEN`, ce qui bloque `wrangler login` et fait échouer les commandes KV (le jeton de David a Workers Scripts mais pas Workers KV). Toujours travailler depuis `serveur/` avec `env -u CLOUDFLARE_API_TOKEN`.
- Les 13 skills Cloudflare installés par wrangler le 04/09 dans `~/.claude/skills` et `~/.copilot/skills` ont été RETIRÉS à la demande de David (ils se chargeaient dans toutes ses sessions, QAC comprise).

## Plusieurs photos par article (06/09/2026)

Demande de Camille du 05/09 (« l'option carrousel photos dans les actualités »), David a dit oui.

- **Une seule liste de photos** dans l'éditeur : la première est l'image de la carte (`image` + `alt` du front matter), les suivantes vont dans `photos: [{src, alt}]`. Aucune migration : les articles à une photo gardent leur format.
- Côté site, elles **défilent côte à côte en CSS pur** (`scroll-snap`), donc le site public reste sans JavaScript. À l'impression, elles se déplient les unes sous les autres.
- Ajout multiple en une fois, ordre modifiable par flèches, une description par photo.
- ⚠ **Piège rattrapé par un test** : `Date.now()` seul pour nommer les fichiers donnait le MÊME nom à plusieurs photos d'un même article (même milliseconde), la dernière écrasant la première. Un aléa a été ajouté au nom.
- **Les photos partent à leur qualité d'origine** : la réduction automatique a été retirée le 06/09 sur décision de David (« pas besoin de réduire, tout le monde a la fibre »), en connaissance des chiffres (2 à 3,6 Mo par photo, 12 Mo pour 3 articles). Il ne reste qu'un plafond de 12 Mo par fichier pour éviter qu'un fichier hors norme fasse échouer une publication. Ne pas remettre la réduction sans qu'il le demande.

## Largeurs et typographie revues (06/09/2026)

David : « t'as un énorme espace vide à droite, mais c'est un problème qu'on a partout sur le site ». C'était structurel, pas une page en particulier :

- les blocs de texte étaient bridés à un nombre fixe de caractères (`.chapo` 70ch, `.prose` 74ch, `.empty` 70ch, `.intro-texte` 76ch) ;
- `.article` était plafonné à 1020 px **et aligné à gauche**, d'où un vide de 400 px sur grand écran ;
- `.video` était plafonné à 900 px ;
- `.prose` gardait une taille figée (18,4 px) pendant que le corps grandissait.

Corrigé : limites en `min(100%, Nch)`, `.article` sans plafond, corps du site en `clamp(1.15rem, 0.98rem + 0.42vw, 1.4rem)` soit **17,3 px sur téléphone et 21,7 px sur grand écran** (contre 18,4 px figés). Mesuré après coup : blanc à droite ramené à 0 sur toutes les pages sauf le corps d'article (98 px, limite de lecture à 92ch, assumée).

Un **lien « Accueil »** a été ajouté en tête de la navigation, il manquait.

**Deuxième passe le 06/09, après retour de David** (« les photos sont trop étirées, je peux pas juste centrer le contenu à la bonne taille ? ») : supprimer les limites avait réglé le blanc mais étiré les images. La photo d'un article était recadrée en bandeau 2,45:1 alors qu'elle est en 4:3, soit **45 % de sa hauteur perdue** (`object-fit: cover` + `max-height: 540px` sur une pleine largeur).

Composition retenue, deux mesures centrées :
- **1400 px** pour `.intro`, `.section`, `.bande-contact`, `.page` (grilles de cartes ; cartes d'accueil à 299 px) ;
- **1180 px** pour `.article` (lecture ; texte à 1065 px sans blanc à droite) ;
- la photo d'article garde ses proportions (`width: auto`, `object-fit: contain`, hauteur bornée à 640 px) et est centrée ;
- le hero de l'accueil reste pleine largeur, c'est voulu.

Le blanc restant est **symétrique** (130 px de chaque côté sur un article) : c'était ça le vrai remède, pas l'élargissement.

## Camille a pris la main (05-06/09/2026)

Elle a publié **9 fois depuis l'espace d'administration** : ajouts, modifications, suppressions, photo d'accueil. Le système fonctionne en conditions réelles, sans intervention. Elle a supprimé presque tout le contenu fictif (il restait 2 actualités et 1 talent au 06/09) et mis une vraie photo d'accueil (« Repas communal 2023 »).

Un conflit git est survenu quand elle a supprimé un article pendant que je lui ajoutais des photos : résolu en respectant SA suppression. Toujours `git pull --rebase` avant de pousser sur ce dépôt, il n'est plus le seul à écrire.

⚠ **À signaler quand l'occasion se présente** : l'article « Le site de la commune fait peau neuve » porte une photo de Camille mais a gardé l'ancienne description (« Collines, haies et prairies d'un paysage de bocage normand »), qui ne correspond plus à l'image. Les photos déjà publiées avant le 06/09 restent lourdes (la réduction ne s'applique qu'aux nouvelles).

## Domaine : gapree.com EN SERVICE depuis le 04/09/2026

Le domaine appartenait déjà à Nicolas Huguenin chez OVH (créé le 01/06/2022, expire le **01/06/2027**, à surveiller). Il servait la page « Site en construction » d'OVH.

Zone DNS modifiée le 04/09 : 4 enregistrements A sur la racine vers GitHub Pages (185.199.108 à 111 .153), CNAME `www` vers `davidlotaut.github.io.`, anciens A vers 213.186.33.5 supprimés. **MX `mx3`/`mx4.mail.ovh.net` intacts** (messagerie du domaine), comme `autoconfig`, `autodiscover`, SRV et `ftp`.

Deux pièges rencontrés, à ne pas réapprendre :
- **un CNAME est interdit sur le domaine racine** (OVH le refuse explicitement), d'où les quatre A ;
- **un CNAME ne cohabite avec aucun autre enregistrement du même nom** : le `TXT "3|welcome"` posé par OVH sur `www` a dû être supprimé avant de créer le CNAME.

Côté dépôt : fichier `CNAME`, `url: "https://gapree.com"`, `baseurl: ""`. HTTPS forcé, certificat GitHub émis (expire le 03/12/2026, renouvelé automatiquement). Vérifié en ligne : les 7 pages répondent, aucune image cassée, aucun lien resté sur l'ancien chemin, redirection http vers https active, et connexion à l'espace d'administration fonctionnelle depuis le nouveau domaine.

⚠ **David a transmis dans le chat les identifiants OVH de Nicolas** (compte `hn110806-ov`) le 04/09 : j'ai refusé de m'en servir (jamais de connexion à un compte avec des identifiants). Le mot de passe a transité par la conversation et devrait être changé. La voie propre reste : Nico fait les manipulations, ou désigne David contact technique du domaine.

## Rendu du projet (04/09/2026)

Mail **ENVOYÉ par David le 04/09 à 20h25** vers Camille, Nicolas Huguenin en copie : site en ligne, accès de Camille, les deux boutons Enregistrer/Publier, lien du guide, rappel que le contenu est fictif, et l'expiration du domaine au 01/06/2027 pour Nico. Camille présente à la maire le 05/09.

⚠ **Le guide a failli devenir un lien mort** : David a demandé sa suppression après l'envoi du mail qui pointe dessus. Le verrou `_GmailGuard` a refusé de toucher au brouillon (déjà envoyé), ce qui a révélé le problème ; la page a été remise en ligne. Elle reste en noindex. À retirer plus tard, quand plus personne ne cliquera sur le lien du mail.

La dernière carte sans photo (« Habitants de Gâprée, faites connaître vos talents ») a reçu une image Pexels libre de droits, `assets/img/demo/atelier-etabli.jpg` : les 12 photos de démo d'origine étaient toutes utilisées.

Le guide `/guide-administration/` a reçu un **sommaire latéral collant** (front matter `sommaire:` + gabarit `page.html` + classe `.page--avec-sommaire`) : la page laissait 547 px de blanc à droite d'une colonne de 836 px, ramenés à 136 px. Les ancres kramdown gardent les accents (`accéder-à-lespace-dadministration`), elles sont écrites en dur dans le front matter.

## Trois verrous avant une vraie mise en service (état au 01/09/2026)

État au 04/09 : verrou 1 levé côté code (jeton à fournir), verrou 2 levé (contenu retiré), verrou 3 en attente des accès OVH de Nico. Historique du 01/09 :
1. **Publication réelle** : l'admin écrivait en localStorage. RÉSOLU côté code le 04/09.
2. **Contenu fictif encore en ligne** : RETIRÉ le 04/09. Il s'agissait de 9 actualités et 5 portraits d'artisans inventés mais plausibles (« budget 2026 voté à l'unanimité », « fête des pommiers en fleurs », « La Forge Renault »), sur un site public d'une vraie commune de 139 habitants. À remplacer avant que la maire ne le diffuse.
3. **Hébergement et domaine** (RÉSOLU le 04/09 pour le domaine) : aujourd'hui `davidlotaut.github.io/gapree-website/`, compte GitHub personnel de David, plus `noindex` global actif (`mode_dev: true`) donc invisible sur Google. **`gapree.fr` est libre au 01/09/2026** (`mairie-gapree.fr` et `commune-gapree.fr` aussi ; `gapree.com` est pris). Cible à arbitrer : domaine au nom de la commune + hébergement qui ne dépende pas du compte de David.

Brouillon messor du 01/09/2026 vers Camille (r3499398741672382661) : corrections faites, 2 confirmations demandées, créneau de 30 min proposé pour la prise en main, et les 3 verrous annoncés.

## Le carrousel casse en conditions réelles (08/09/2026)

Camille a essayé de publier un article de **55 photos** le 08/09 au matin, sans succès. Diagnostic fait le soir même, sur traces mesurées (analytics Cloudflare du Worker `gapree-admin`, API GitHub), pas sur hypothèse :

- **09:28 et 09:39 : deux invocations `exceededMemory`** (31 s et 36 s de temps mur avant la mort de l'isolate).
- **10:15 : une invocation de 58 s, 457 ms de CPU**, terminée sans dépassement de limite, mais **aucun commit n'est arrivé** : GitHub a refusé, l'erreur est remontée en message à Camille.
- **Aucun commit sur le dépôt depuis le 06/09 10:34** : rien n'a jamais été publié.

Trois plafonds franchis, tous documentés et vérifiés à la source le 08/09 :
1. **Corps de requête Cloudflare : 100 Mo** (plans Free et Pro). 55 photos à ~3 Mo font 165 Mo bruts, soit ~220 Mo une fois encodées en base64 dans la requête unique.
2. **Mémoire de l'isolate Worker : 128 Mo.** C'est elle qui tue en premier : `await requete.json()` garde la chaîne ET l'objet parsé en mémoire, donc le plafond pratique est de l'ordre de 10 à 15 photos pleine résolution par publication.
3. **localStorage : 5 Mio par origine** (MDN). Le brouillon (`ecritSurcouche`) y écrit les photos en dataURL : **il casse dès la deuxième photo pleine résolution**.

⚠ **Bug à corriger indépendamment de tout arbitrage** : `ecritSurcouche` n'a **pas** de try/catch (à la différence de `litSurcouche`). Le `QuotaExceededError` interrompt le gestionnaire du clic AVANT `toast("Enregistré")` et `retourListe()` : le bouton « Enregistrer » ne produit alors ni message ni réaction, c'est un échec parfaitement silencieux. La modification reste malgré tout dans la variable `surcouche` en mémoire, donc « Publier » fonctionne encore tant que la page n'est pas rechargée. C'est ce qui explique la séquence du matin.

Le compte est sur **Workers payant** (les invocations à 20-30 ms de CPU du 04-05/09 et les 457 ms du 08/09 dépasseraient les 10 ms du plan gratuit) : la limite de 50 sous-requêtes par invocation ne s'applique donc pas.

**Cause de fond** : le carrousel multi-photos (06/09) et le retrait de la réduction à l'envoi (06/09, même journée) ont été livrés ensemble, sans borne sur le poids total ni test à grand nombre de photos. La décision « pas besoin de réduire, tout le monde a la fibre » avait été prise pour 1 à 3 photos par article ; elle ne tient pas à 55. **La fonctionnalité n'a jamais tourné en vrai avec des photos non réduites.**

**Le besoin réel, à cadrer avec Camille** : elle est journaliste reporter d'images et veut « un carrousel de photos quand il y a un événement et que je fais un petit reportage ». À confirmer : le poids unitaire de ses photos (le plafond client est à 12 Mo, au-delà elles sont écartées avec un toast générique) et la fréquence des reportages.

Options chiffrées soumises à David le 08/09, en attente d'arbitrage :
1. **Réduction à l'envoi (2400 px, ~500 Ko/photo) + brouillon en IndexedDB + envoi par lots + `loading="lazy"`** : 55 photos ≈ 30 Mo, 0 €, 2 à 3 h. Le dépôt encaisse ~360 Mo/an à un reportage par mois, contre 1 Go recommandé par GitHub Pages.
2. **Sortir les images du dépôt vers Cloudflare R2** (10 Go gratuits/mois, puis 0,015 $/Go-mois, **egress gratuit**), envoi direct du navigateur par URL présignée : plus aucune limite de requête ni de mémoire côté Worker, et le dépôt Git ne porte plus que du texte. 4 à 6 h. Seule option qui répond vraiment à « des centaines de photos dans le temps ».
3. **Cloudflare Images** (~5 $/mois) : stockage plus redimensionnement automatique à la volée, meilleur rendu pour une photographe, mais coût récurrent pour la commune.

Rappel des limites GitHub Pages vérifiées le 08/09 : dépôt source recommandé ≤ 1 Go, site publié ≤ 1 Go, bande passante douce de 100 Go/mois, 10 builds/heure, déploiement coupé à 10 min. Git n'oublie jamais : une photo supprimée continue de peser dans l'historique.

**Contournement utilisable dès ce soir, sans une ligne de code** : ajouter les photos par paquets de 3, et publier après chaque paquet sans recharger la page. Les photos déjà en ligne ne repartent pas (`extraitPhoto` ne traite que les valeurs `data:`), donc l'ajout est bien incrémental. Compter environ une minute de build entre deux paquets.

⚠ **Les photos de Camille ne sont récupérables nulle part côté site** : le brouillon vit dans SON navigateur, et rien n'est jamais arrivé sur le serveur. David lui avait répondu « ça suffira sur le site » : c'est faux, il faut qu'elle les envoie.

## Correctif livré le 08/09/2026 au soir : un reportage entier passe en une fois

David a tranché : « qu'elle puisse mettre les 55 d'un coup ou même plus si elle a envie, après tu te débrouilles en interne avec les limites », avec une jauge et une attente acceptable. **La réduction à l'envoi, retirée le 06/09, est donc rétablie sur sa décision explicite.**

**Réglage retenu : 1800 points de côté, qualité 0,85**, mesuré dans le navigateur avant de coder. Le carrousel n'affiche jamais plus de 620 points de large, soit 1240 sur un écran fin : 1800 garde une marge confortable. Une photo de 15 Mpx passe de 2,8 Mo à **460 Ko**. Un reportage de 55 photos pèse **24 Mo au lieu de 165**. Barème complet mesuré (photo de 4519x3393) : 2400px q0,82 = 698 Ko ; 2000px q0,85 = 584 Ko ; 1800px q0,85 = 497 Ko ; 1600px q0,82 = 374 Ko.

Quatre changements, commits be9c9ef, 708989d et 3dbe97b :
1. **Réduction à l'envoi**, une photo à la fois (`createImageBitmap` avec `imageOrientation: "from-image"`, repli sur `<img>`), fond blanc posé avant le dessin pour ne pas noircir une image transparente. Une **vignette de 240 points** est produite en plus, pour l'éditeur et l'aperçu : afficher cent photos pleine taille dans le DOM fige la page. L'aperçu s'arrête aux 12 premières. Plafond d'entrée porté de 12 à 60 Mo, la réduction rendant le fichier d'origine indifférent.
2. **Brouillon dans IndexedDB** (base `gapree-admin`, magasin `brouillon`, clé `etat`), avec repli sur localStorage et message explicite si la base manque. Un brouillon localStorage existant est repris puis la réserve est libérée : personne ne perd son travail en changeant de version. Mesuré : brouillon de **32,9 Mo** accepté, là où localStorage plafonne à 5 Mo.
3. **Envoi par paquets de 10 Mo** vers une nouvelle route `POST /televerser` du Worker, qui crée les blobs GitHub SANS commit et rend leurs SHA ; `/publier` accepte désormais `{chemin, sha}` en plus de `{chemin, base64}` et `{chemin, texte}`. Résultat : **un seul commit, donc un seul build Jekyll**, quel que soit le nombre de photos. Mesuré sur 55 photos : 4 paquets de 9,6 Mo, publication finale de 10,7 Ko.
4. **Jauge de progression** (`#progression` dans `admin/index.html`, styles dans `admin.css`) pour la préparation puis l'envoi.

⚠ **Rythme GitHub, piège vérifié à la source et corrigé avant la mise en service** : GitHub compte **5 points par POST et n'en accepte que 900 par minute sur un même point d'entrée, soit 180 écritures par minute**. Trois dépôts en parallèle sans attente montaient à plus du double, et un reportage de cent photos aurait été refusé en route avec le message « La clé d'écriture du site n'est plus valable », totalement trompeur. Le Worker impose donc **1200 ms par groupe de 3, soit 150 photos par minute**, et reconnaît un freinage (403/429 avec `retry-after` ou « secondary rate limit ») pour attendre le délai demandé et réessayer une fois.

Le Worker refuse aussi proprement (413) tout paquet dépassant **24 Mo**, au lieu d'être arrêté sans un mot par la limite de mémoire.

**Correction d'affichage jointe** (commit 708989d) : le carrousel recadrait les photos de force en 620x420 (`object-fit: cover`), ce qui coupait le haut des horizontales et massacrait les verticales. Elles gardent désormais une hauteur commune et une largeur qui suit leur cadrage, comme la photo unique depuis le 06/09. Vérifié sur quatre proportions, y compris en 375 px de large : aucun débordement.

**Ce qui a été mesuré, pas supposé** (banc d'essai monté dans le scratchpad : copie de `admin/`, faux serveur Python appliquant les mêmes plafonds que le Worker, vrai `contenu.json` du site en ligne, vraie photo de 15 Mpx dupliquée 55 fois, pilotage par le navigateur intégré) :
- 55 photos préparées en **12 s**, jauge fidèle, 55 lignes dans l'éditeur ;
- brouillon de 32,9 Mo écrit dans IndexedDB, réserve locale restée vide ;
- envoi en 4 paquets, 55 chemins tous distincts (l'aléa ajouté le 06/09 tient) ;
- **coupure du serveur en pleine publication** : message clair, jauge masquée, bouton réactivé et **travail conservé** (c'est précisément ce qui manquait le matin) ;
- non-régression à une seule photo : front matter identique (`image:` + `alt:`, pas de `photos:`).

**Reste à valider en conditions réelles** : le dépôt effectif des photos chez GitHub par `/televerser`. Impossible à tester seul, faute d'un compte (le jeton Cloudflare de `~/.env` a Workers Scripts mais **pas Workers KV**, donc `amorcer.mjs` ne peut pas créer de compte d'essai ; confirmé le 08/09, `wrangler kv --remote` refusé pour permissions manquantes). Sans `--remote`, `wrangler kv key list` interroge le stockage LOCAL et renvoie une liste vide : ce n'est pas un KV de production vidé.

Détails d'exploitation : `wrangler` n'est PAS connecté en OAuth, mais fonctionne avec le `CLOUDFLARE_API_TOKEN` de `~/.env` (il suffit pour `deploy` et `secret list`, pas pour le KV) ; le déploiement préserve le secret `JETON_GITHUB`, vérifié après coup. Les fichiers de l'espace d'administration sont servis avec `cache-control: max-age=600` : personne n'a de cache à vider, dix minutes suffisent.

### Première tentative réelle, 08/09/2026 à 15h58 (13h58 UTC) : l'envoi passe, l'enregistrement échoue

Traces du Worker, séquence complète et sans ambiguïté :

| heure UTC | statut | processeur | durée | lecture |
|---|---|---|---|---|
| 13:57:01 | success | 1 ms | 0,1 s | connexion |
| 13:58:08 | success (10 req) | 2 ms | 0,0 s | les preflight CORS |
| 13:58:09 | success | 39 ms | 8,6 s | paquet 1 |
| 13:58:19 | success | 40 ms | 9,7 s | paquet 2 |
| 13:58:29 | success | 24 ms | 6,0 s | paquet 3 |
| 13:58:35 | success | 3 ms | 3,1 s | `/publier` |

**Acquis** : la réduction et l'envoi par paquets fonctionnent en conditions réelles. Trois paquets d'environ 10 Mo, soit à peu près 55 photos à 460 Ko : c'est bien le reportage de Camille, et le blocage du matin (mémoire du serveur dépassée) est levé. Le CPU par paquet (39, 40, 24 ms) confirme des corps de 8 à 10 Mo, à comparer aux 457 ms du 08/09 à 10h15 sur des photos non réduites.

**Non acquis** : `main` est resté sur 3dbe97b, aucun article créé. La dernière étape a échoué. ⚠ Rappel de lecture : dans les analytics Cloudflare, `status: success` signifie seulement qu'aucune limite n'a été franchie ; **une réponse 500 renvoyée par le code compte comme un succès d'invocation**. Ces six lignes ne prouvent donc pas que tout s'est bien passé.

Écarté par un test direct (gh CLI, sans toucher au site, `main` non déplacée) : des blobs créés dans des requêtes séparées s'assemblent parfaitement dans un arbre ensuite. **La mécanique en deux temps de `/televerser` puis `/publier` est donc valide**, ce n'était pas la cause.

Appris au passage : `GitRPC::BadObjectState` (422) est ce que renvoie GitHub quand une entrée d'arbre porte un SHA vide ou invalide, et le Worker le traduirait par « Le site a été modifié entre-temps ». À garder en tête si la piste d'un SHA manquant devait revenir.

⚠ **La liaison réseau de ce Mac vers api.github.com est instable** : deux `dial tcp ... i/o timeout` en quelques minutes le 08/09. Un premier test a été faussé par là (blob non créé, donc SHA vide, donc 422). Toujours vérifier qu'un SHA obtenu par `gh api` n'est pas vide avant de s'en servir.

**Journaux du Worker activés** (`[observability] enabled = true` dans `serveur/wrangler.toml`, déployé) : sans eux, un refus de GitHub ne laisse aucune trace lisible. L'API `observability/telemetry/query` est refusée au jeton de `~/.env` ; passer par `wrangler tail` ou le tableau de bord.

**Ce qui manque pour trancher** : le message affiché à Camille à l'écran. Il vient directement du Worker et désigne la cause : « La clé d'écriture du site n'est plus valable » (401/403), « Le site a été modifié entre-temps » (409/422), ou « Le site n'a pas pu être mis à jour (erreur XXX) ».

### Cause trouvée et corrigée le 08/09/2026 au soir : la publication reprend désormais

David a demandé d'aller au bout en autonomie. Chrome n'étant pas connecté (`list_connected_browsers` rend une liste vide), la voie retenue a été de **faire tourner le vrai code du Worker en local** (`wrangler dev`), avec le vrai jeton GitHub (`gh auth token` dans un `.dev.vars` temporaire, supprimé depuis) et **une branche jetable `essai-photos`** pour ne rien risquer sur le site. Un compte d'essai a été fabriqué dans le KV **local** (`compte-local.mjs` : même PBKDF2, 100 000 tours), donc sans créer le moindre accès en production.

**Ce que les essais ont prouvé** (tous contre le vrai GitHub) :
- 3 photos : publiées, commit créé ;
- **55 photos légères** (arbre de 56 entrées) : publiées ; le nombre n'est pas en cause ;
- **55 photos lourdes** (46 Mo encodés, 32 paquets) : publiées ; le poids non plus.

**Une route de diagnostic temporaire** a ensuite été ajoutée au Worker de PRODUCTION, protégée par un secret jetable, incapable par construction de toucher à une branche autre que `essai-*`. Verdict, avec le vrai jeton de production : **les six étapes passent**, `lire la branche` (352 ms), `lire l'enregistrement` (306), `déposer une photo` (423), `assembler l'arbre` (397), `préparer l'enregistrement` (432), `déplacer la branche` (787). Route et secret retirés dans la foulée, `main` n'a jamais été touchée. Vérifié aussi : **aucune protection ni ruleset sur `main`**.

**Conclusion** : le serveur sait publier de bout en bout, et la somme des six étapes fait **2,7 s, exactement la durée de la dernière invocation observée** lors des deux tentatives. Ce n'était donc pas un refus de GitHub : **la connexion de Camille lâche pendant l'envoi** (elle expédie 30 Mo en quelques dizaines de secondes), le client perd la main, et **tout son travail repartait de zéro**.

**Correctif livré (commit 2cb8e5a)** : chaque paquet confirmé est noté dans le brouillon avec la référence rendue par le serveur ; `extraitPhoto` réutilise cette référence au lieu de renvoyer la photo. Reprendre ne coûte donc que ce qui manquait, et le message d'échec annonce combien de photos sont conservées. La publication finale a le même réessai que les paquets.

⚠ **Piège trouvé par le test lui-même** : deux photos identiques dans un même article ont le même repère de contenu ; sans rang d'occurrence, la seconde effaçait la première et l'article se retrouvait avec une photo répétée. Corrigé par un compteur (`repereUnique`).

**Vérification finale, coupure provoquée après deux paquets sur 55 photos** : 32 photos conservées, **23 renvoyées seulement** à la reprise, article publié avec ses 55 photos et **55 chemins distincts**.

Restent en place : journaux du Worker activés, et le `CLAUDE.md` du dépôt réécrit (il décrivait encore `admin/jeton.js`, abandonné le 04/09).

⚠ **À savoir pour la suite** : ce Mac a une liaison lente et instable vers api.github.com (33 s pour 3 photos, coupures sur un paquet de 10 Mo). Ne jamais conclure sur les temps mesurés en local ; ceux de Cloudflare sont les seuls représentatifs.

### La vraie cause, lue dans les journaux (08/09/2026, 15h39 heure locale)

Troisième tentative de Camille, cette fois avec `wrangler tail` ouvert. Le journal a livré ce que trois heures de déduction n'avaient pas donné :

```
POST /publier  ->  GitHub 422 : {"message":"GitRPC::BadObjectState", ".../git/trees#create-a-tree"}
POST /publier  ->  même erreur (le réessai ajouté le jour même a bien joué)
```

**GitHub refusait l'enregistrement ENTIER parce qu'une entrée de l'arbre n'avait ni référence, ni photo, ni texte.** Le serveur la transmettait telle quelle : `arbre.push({path, mode, type, content: f.texte})` avec `f.texte` indéfini, que `JSON.stringify` efface, d'où une entrée vide. L'erreur GitHub ne nomme jamais l'entrée fautive, ce qui rendait la panne muette.

⚠ **La leçon de la journée** : trois heures passées à déduire à partir de durées et de temps processeur agrégés, alors que **`[observability] enabled = true` plus `wrangler tail` donnent la réponse en une ligne**. Sur ce Worker, ouvrir le journal AVANT de raisonner.

Correctifs (commit 40cf266, Worker version 3669a897) :
- une entrée inutilisable est refusée avec un message actionnable, et le journal nomme le fichier ;
- **un même chemin cité deux fois** n'est plus envoyé en double (autre motif de rejet global) : le premier fait foi ;
- un dépôt de photo qui revient sans référence est signalé immédiatement ;
- côté navigateur, une référence incomplète n'est ni gardée ni réutilisée.

Vérifié contre le serveur réel : l'entrée incomplète rend bien le message attendu, le chemin en double est ignoré et la publication aboutit.

⚠ **Heure de la machine : UTC+1**, pas UTC+2. `wrangler tail` horodate en heure locale, les analytics Cloudflare en UTC : comparer sans corriger fait conclure à deux événements distincts.

Ce qui reste inconnu : **d'où venait l'entrée incomplète**. Les deux extrémités sont désormais protégées et le journal la nommera si elle revient.

### 10/09/2026 : publication réussie avec les vraies photos, et le dernier verrou levé

**Claude in Chrome était connecté ce jour-là** (`list_connected_browsers` renvoyait une liste vide le 08/09, d'où le détour par le serveur local). David s'est connecté lui-même à l'espace d'administration, ce qui a permis de travailler directement en production.

**Les photos de Camille** : mail « photos Gâprée » du 08/09 19h44 sur le compte **messor** (id `1a0821fc8cf7283e`), sans pièces jointes. Ce sont des **liens Google Drive**, un par photo, téléchargeables sans authentification par `https://drive.google.com/uc?export=download&id=<ID>`. 54 liens, 53 fichiers distincts. Fujifilm X-S10 passé par Lightroom, déjà réduites à 2048 px, **801 Ko en moyenne**, dont beaucoup de **portraits** (1365x2048), format qu'aucun test n'avait couvert jusque-là.

**Publication réelle réussie** : 53 photos déposées dans l'espace d'administration en ligne (5 envois de moins de 10 Mo, limite de `file_upload`), puis **publiées en 37 secondes** : trois paquets, un enregistrement, commit `267c2bc` de 54 fichiers, aucune erreur. Rendu vérifié sur la page publique : les 53 photos défilent, proportions gardées, aucun débordement. Les deux articles d'essai ont été supprimés ensuite depuis l'espace lui-même.

**Donc le parcours normal fonctionnait déjà** : ce qui bloquait Camille était l'état de SON brouillon. Les traces du 08/09 à 14h51 le montraient : des `/publier` seuls, sans le moindre envoi de photos, parce que la reprise les considérait comme déjà déposées. Chaque appui rejouait le même échec, sans issue autre qu'effacer tout son travail.

⚠ **LE BUG QUI ANNULAIT LE CORRECTIF, à ne jamais réintroduire** : `addEventListener("click", publieMaintenant)` transmet **l'événement du clic dans le premier paramètre**. `publieMaintenant(deuxiemeChance)` recevait donc un objet toujours vrai : la demande de confirmation sautait, et le rattrapage ne pouvait **jamais** se déclencher. Corrigé par une enveloppe : `function () { publieMaintenant(); }`. Sans ce détail, tout le correctif du jour était mort-né.

**Vérifié en reproduisant le cas exact de Camille** (brouillon portant cinq références gardées, publication qui échoue deux fois de suite pour épuiser le réessai) : les références sont oubliées, **les photos repartent d'elles-mêmes** et l'article est publié. Un seul appui suffit.

Au passage : le réessai simple ajouté le 08/09 **absorbe déjà un échec isolé** de la publication, ce qui a masqué le rattrapage lors des premiers essais et rendu le diagnostic plus long.

État final : commit `f9ba97f` en ligne, aucun article d'essai sur le site, dépôt propre et synchronisé, aucune branche d'essai, aucun secret local.

### 10/09/2026 au soir : LA cause, trouvée en faisant parler son navigateur

David, excédé après trois jours : « t'es pas capable de tracer exactement ce qu'elle fait sur le site ? ». Il avait raison, et c'était faisable depuis le début.

**Instrumentation ajoutée** (version `2026-09-10-c` puis `-d`) : route `POST /journal` sur le Worker, et un compte rendu envoyé par l'espace d'administration au moment de l'appui sur Publier PUIS en cas d'échec. Il porte la version du script, le navigateur, l'étape, l'erreur, le décompte des entrées (référence / photo / texte / rien), les chemins fautifs ou en double, les références gardées, le nombre de suppressions. Rien du contenu des photos ne transite. Lu en direct par `wrangler tail`.

**Le compte rendu est tombé en quelques minutes** et a tout donné :

```
"etape":"reprise après échec"  ->  avecPhoto: 54, referencesGardees: 0   (le rattrapage marchait)
"etape":"publication"          ->  avecReference: 54, sansRien: 0, cheminsEnDouble: []
"suppressions": 1              <- LA CAUSE
```

**GitHub rejette l'enregistrement ENTIER quand on lui demande de retirer un fichier qui n'est plus là**, avec `GitRPC::BadObjectState`, une erreur qui ne nomme rien. Vérifié directement : un arbre portant une seule entrée `{path: "<fichier absent>", sha: null}` renvoie exactement cette erreur. Le brouillon de Camille contenait la suppression d'un article déjà retiré du site : **plus rien ne pouvait être publié, quoi qu'elle fasse, et aucune photo n'y était pour rien**.

Aucun de mes essais ne pouvait le reproduire : **je n'avais jamais de suppression en attente**. Trois jours de corrections réelles mais à côté de la plaque.

Correctif (commit 26f8097) : le serveur lit l'arbre de base (`/git/trees/<sha>?recursive=1`) et **ignore toute suppression sans objet**, en la traçant. Vérifié contre le vrai dépôt : une suppression fantôme laisse la publication aboutir, une suppression légitime retire toujours le fichier.

⚠ **Deuxième défaut vu dans les mêmes traces** : toutes ses requêtes partaient **en double**, deux publications menées de front après deux appuis rapprochés. Un verrou `publicationEnCours` les empêche désormais.

⚠ **Et le défaut qui a fait perdre deux jours** : les fichiers de `/admin/` étaient servis **sans numéro de version**. La page de Camille, ouverte depuis lundi, n'a jamais rechargé le code : aucun correctif ne l'atteignait. Ils portent maintenant l'heure du dernier build (`app.js?v={{ site.time | date: '%s' }}`, front matter vide ajouté à `admin/index.html` pour que Jekyll le traite). **Vérifier la version qui tourne réellement chez la personne AVANT de corriger quoi que ce soit.**

**La leçon de ces trois jours** : sur un problème vécu par quelqu'un d'autre, instrumenter d'abord, deviner ensuite. Le compte rendu automatique a donné en cinq minutes ce que trois jours de déduction n'avaient pas trouvé.

### 11/09/2026, 08h26 : Camille a publié son reportage. Résolu.

Commit `cc32fef`, 55 fichiers, message éloquent :

```
ajout : Souvenir en photos - Repas communal 2023
suppression : 2026-07-05-faites-connaitre-vos-talents.md
```

Ce second fichier est **la suppression fantôme** : un article qui n'était plus dans le dépôt et qui faisait rejeter chaque publication depuis le 08/09. Le correctif l'a ignorée, et tout est passé du premier coup.

En ligne : **« Souvenir en photos - Repas communal 2023 », 54 photos** dans le carrousel, build Pages réussi, photos à ~800 Ko l'unité (ses fichiers Lightroom étaient déjà à 2048 px, plus détaillés que ceux de mes essais).

**Le dépôt a pris ~43 Mo d'un coup** pour ce seul reportage. À ce rythme, le plafond de 1 Go de GitHub Pages arrive vers le vingtième. L'option R2 (10 Go gratuits, egress gratuit, images hors du dépôt Git) reste donc à arbitrer avec David dès que la mairie confirme un rythme régulier de reportages.

⚠ **`wrangler tail` ne tient pas en tâche de fond** : lancé depuis un shell non interactif, il se connecte, capte quelques lignes puis meurt, même avec `nohup`. Deux instances concurrentes s'entretuent en prime. Pour surveiller durablement, s'appuyer plutôt sur les analytics GraphQL (fiables) et sur l'état du dépôt, et n'ouvrir un tail que pour une observation courte et surveillée.

## Navigation photo pour les habitants (11/09/2026)

Demande de David, avec sa raison : « comme c'est des vieux qui vont aller sur le site ». Faire glisser une bande de photos ne va pas de soi, et rien n'indiquait qu'une photo pouvait s'ouvrir en grand.

**Deux ajouts, commits d01de13 et c119f5b :**
1. **Sur `/actualites/`** : les photos d'un article se passent depuis la carte, une flèche de chaque côté, sans ouvrir l'article (`.carte-photos` dans `_includes/card.html`). Un article à une seule photo est inchangé, aucune flèche.
2. **Dans un article** : chaque vignette porte la mention **« Agrandir »** et s'ouvre au centre de l'écran, fond éteint à 98,5 %, **grande flèche ronde de chaque côté** (62 à 86 px), **compteur « 6 / 54 »** sous l'image, bouton **« Fermer » écrit en toutes lettres** plutôt qu'une croix.

**Choix d'architecture : la vue en grand marche SANS JavaScript.** Chaque photo a son ancre (`#photo-N`), la vue s'affiche par `:target`, et les flèches sont de vrais liens vers la photo voisine (navigation circulaire). `body:has(.visionneuse:target)` fige la page derrière. Le script `assets/js/site.js` n'ajoute que le confort : les flèches de défilement des bandes, et les touches du clavier (gauche, droite, Échap). S'il ne charge pas, on garde l'accès à toutes les photos.

Fichiers : `_includes/galerie.html` (la bande puis les vues), `_includes/photo-vue.html` (une vue, paramètres src/alt/rang/total), `assets/js/site.js`, styles dans `style.css`. L'image de tête compte comme la photo 1, d'où le décalage de rang avec `photos`.

⚠ **Deux pièges rencontrés, à ne pas réapprendre :**
- **`loading="lazy"` sans largeur CSS rend la bande non défilable** : les images non chargées font 0 de large, donc `scrollWidth` n'excède jamais `clientWidth`, donc aucune flèche n'apparaît, et comme elles sont hors écran elles ne chargent jamais. Réglé par `flex: 0 0 100%` qui donne la largeur avant tout chargement, plus un `ResizeObserver` et des écouteurs `load` pour réévaluer.
- **`[hidden]` ne masque rien sur un élément en `display: flex`** : il faut `.bande-fleche[hidden] { display: none; }`.

⚠ **Le CSS et le JS publics étaient servis SANS numéro de version**, comme l'espace d'administration avant le 10/09 : après une mise à jour, les visiteurs gardaient l'ancienne feuille en cache et les nouveautés restaient invisibles, y compris pour moi en vérifiant. Corrigé (`?v={{ site.time | date: '%s' }}` dans `_includes/head.html` et `_layouts/default.html`). **Pour vérifier une mise en ligne sans attendre les dix minutes de cache, ajouter un paramètre quelconque à l'URL.**

Vérifié en production sur le vrai reportage : 54 vignettes, 54 vues, compteur « 6 / 54 », navigation avant, arrière, clavier et fermeture, à 1280 et à 375 points de large, sans débordement.

**À signaler à Camille quand l'occasion se présente** : ses 54 photos n'ont aucune description. Le champ de l'éditeur sert à la fois de légende sous la photo et de texte alternatif, obligation d'accessibilité pour une collectivité. En remplir quelques-unes, au moins sur les photos marquantes, vaudrait mieux que rien.

## La suppression qui ne partait pas, et ce qu'elle dit du projet (11/09/2026)

Camille signale à 15h29 qu'un article supprimé « il y a plusieurs heures » est toujours en ligne : **« Les archives des bulletins municipaux »**, créé par erreur à 11h46 (article vide, une photo, pas de texte).

**Rien n'était cassé.** L'article était encore dans le dépôt, et le site l'affichait donc à juste titre : le dernier enregistrement d'origin/main datait de 11h51, aucune suppression n'était jamais partie. Sa suppression dormait dans `surcouche.supprimes`, dans l'IndexedDB de SON navigateur. L'espace d'administration travaille en deux temps (préparer, puis publier) et elle n'a jamais appuyé sur Publier.

**Le défaut est de conception, pas de code** : l'interface annonçait « Supprimé », l'article disparaissait de la liste, et comme la suppression est conservée d'un rechargement à l'autre, il restait absent à chaque retour. Tout confirmait à Camille que c'était fait. La barre « 1 modification en attente » existait, mais en flux normal, donc hors de l'écran dès qu'on faisait défiler la liste, et sur téléphone plus vite encore.

**Corrigé (commit 1ec50b6) :** barre de publication collée en haut et virée à l'ambre tant que quelque chose n'est pas en ligne, confirmation de suppression qui annonce que l'article partira du site à la publication, toasts « Enregistré » et « Supprimé » complétés par « À publier pour que le site change ». Testé sur un banc local (copie de `admin/` servie en démonstration, `contenu.json` statique, shim forçant l'état connecté) : barre à 12 % de la hauteur sur un écran de 375 points, visible au défilement, retour à « Le site en ligne est à jour » après publication.

L'article a été retiré directement du dépôt (commit 8ef008d), site vérifié à 17h06, dépôt et site alignés sur 5 articles.

⚠ **Si la suppression dort encore dans le navigateur de Camille**, sa prochaine publication tentera de retirer un fichier déjà absent : le garde-fou du 10/09 (commit 26f8097) l'ignore, rien ne bloquera.

**Le fond du sujet, à garder pour la suite.** Sur 79 enregistrements, 19 sont des correctifs, presque tous entre le 04 et le 11/09, c'est à dire depuis que la mairie s'en sert pour de vrai. La cause commune n'est pas l'étourderie : c'est qu'un **espace d'administration maison** a remplacé Sveltia le 13/07, puis s'est vu ajouter le 04/09 les comptes nominatifs, le hachage des mots de passe, les accès, l'envoi des photos par paquets, le brouillon persistant et le rythme d'écriture GitHub. Près de 1 900 lignes écrites à la main là où le non différenciant se prend sur étagère, sans aucun test automatisé ni intégration continue dans le dépôt. Les correctifs du 08 au 11/09 sont tous des choses qui ne se voient qu'à l'usage réel : 54 photos d'un coup, une publication interrompue, un cache de navigateur, une interface qui ment.

**Ce qui protégerait vraiment**, avant d'envisager quoi que ce soit d'autre : essayer soi même le geste complet de la mairie (créer, modifier, supprimer, publier) après chaque changement qui touche la publication, sur le banc local décrit plus haut, et regarder Camille s'en servir une fois sans l'aider. Le bug du 11/09 n'aurait été trouvé par aucun test unitaire.

## Portraits d'élus en « [object Object] » (05/10/2026)

Camille (WhatsApp à David, 11h37, capture à l'appui) : une photo ajoutée sur un membre du conseil municipal ne s'affiche pas, seul le texte « Portrait de Pierre Breton » apparaît.

**Cause, lue dans les publications avant toute hypothèse** : les commits « modification : Pierre Breton » et « Lorène Sauvaget » ne contenaient AUCUN fichier photo, seulement `photo: "[object Object]"` dans la fiche. Depuis le 08/09 (réduction à l'envoi), `litPhoto` rend `{src, vignette}` ; l'éditeur d'actualités avait été adapté, **pas ceux du portrait d'élu ni de la photo d'accueil**. Le défaut dormait depuis un mois : personne n'avait encore ajouté de portrait.

Correctifs en ligne (commits ddffcb4, 896076e, 9cbf742, version du script `2026-10-05-a`) :
- `reduite.src` dans les deux éditeurs ;
- `photoValide()` n'accepte qu'une image `data:` ou un chemin `/…` : un brouillon resté avec l'objet est récupéré, une valeur « [object Object] » est écartée au lieu d'être republiée ;
- **défaut voisin trouvé par le banc** : « Enregistrer » dans Réglages ne rafraîchissait pas la barre, qui restait sur « Le site en ligne est à jour » avec le bouton Publier grisé tant qu'on ne changeait pas d'onglet ;
- les deux fiches cassées remises aux initiales. **Les deux portraits sont perdus côté site** (jamais envoyés) : Camille doit les remettre, après avoir rechargé la page de l'administration.

**Banc d'essai qui a servi** (scratchpad, à remonter à l'identique) : `admin/index.html` et `contenu.json` pris sur le site en ligne (déjà construits par Jekyll), `app.js` local, `config.js` vers `http://localhost:8765/api`, faux serveur Python qui répond `/api/moi`, `/api/televerser`, `/api/publier`, `/api/journal` et écrit sur disque ce qui serait publié, `assets/` en lien symbolique vers le dépôt, session forcée par `localStorage["gapree-session"]`, `window.confirm` neutralisé. Photos injectées par `DataTransfer` sur le champ fichier. Quatre parcours vérifiés : portrait, photo d'accueil, brouillon ancien, actualité à deux photos.

⚠ **Claude in Chrome s'est figé sur ce banc** (onglet `localhost:8765` sans réponse après deux `file_upload`, plus aucun outil ne répondait) ; le navigateur intégré a pris le relais sans difficulté.

**Un compte `dl.raimbourg@gmail.com` publie depuis le 05/10** (même nom que la maire, Laëtitia Raimbourg) : sept publications le matin même (Halloween, frelons asiatiques, médiathèque, élections 2027, Ronde classique Ornaise). La mairie se sert donc du site en autonomie.

⚠ **Leçon** : un changement de format d'une fonction partagée se vérifie à TOUS ses appels (`grep litPhoto` : trois appels, un seul adapté le 08/09).

## Revue adversariale des 05-06/10/2026, puis mise en ligne

Déclenchée par un message de Camille du 05/10 (11h37) : un portrait d'élu ne s'affichait pas. Cause : `photo: "[object Object]"`, éditeurs d'élu et de photo d'accueil restés à l'ancien format de `litPhoto` depuis le 08/09 (corrigé le soir même, ddffcb4 avant réécriture ; Camille a remis 10 portraits dans la soirée). David : « j'en ai marre d'avoir des soucis sur ce site » → revue adversariale complète, registre `revues-adversariales/2026-10-05-gapree-website-site-et-administration/`.

- **Trouvé** : 77 défauts (53 distincts), dont la publication qui défaisait la précédente (déjà arrivé le 05/09), l'écrasement entre deux personnes, les adresses des gestionnaires dans l'historique public, les coordonnées de la mairie remplacées par l'adresse de la personne connectée, n'importe quel compte capable de réécrire le code du site (critique), mentions légales fausses, aucune accessibilité, 84 images supprimées encore en ligne.
- **En ligne depuis le 06/10 vers 8h40** : serveur gapree-admin version d6b5192d (liste blanche des emplacements, contrôle de version 409, réponse « inchangé », plafond Cloudflare par connexion d'origine, sessions révoquées au changement de mot de passe, journal des échecs 30 jours) ; site da91d24 (suivi réel de la mise en ligne, édition bloquée pendant un envoi, noms uniques, PDF joints aux actualités, dates avec l'heure, aperçu fidèle par hard_wrap, guide réécrit, mentions légales avec Cloudflare, page /accessibilite/, plus de noindex, image de partage = plaque « Gâprée », portraits à 600 points).
- **Historique Git réécrit** le 06/10 : « Publié par <adresse> » devient « Publié par compte <8 hex> » (SHA-256 de l'adresse) ; anciens identifiants de commits périmés, correspondance dans `brut/correspondance-sha.txt` du registre. Les copies déjà faites ailleurs gardent les anciennes adresses.
- **Ce qui change pour Camille et la mairie** : recharger la page de l'administration une fois ; « Mise en ligne en cours » puis « En ligne. » ; refus nommé si quelqu'un d'autre a changé l'article ; bouton « Documents à télécharger (PDF) » ; question si la photo principale n'a pas de description.
- **Revue CLOSE le 06/10** : domaine gapree.com vérifié sur le compte GitHub de David (entrée TXT `_github-pages-challenge-davidlotaut` posée dans la zone OVH, à laisser en place définitivement ; OVH annonce un renouvellement AUTOMATIQUE du domaine en juin 2027). Reste côté mairie : (2) validation des mentions légales et de la page d'accessibilité par la maire, et nom du délégué à la protection des données de la commune ; (3) dire à la mairie de publier liste des délibérations et procès-verbal dans la semaine de chaque séance ; (4) le libellé de compte est un SHA-256 sans secret, reliable à une adresse connue (remarque du contrôleur, non tranchée).
- ⚠ **Leçon** : les deux seules régressions venaient de mes ajouts de la nuit, faits sur décision de David après la vague de correction ; la contre-vérification les a attrapées. Un ajout de dernière minute repasse par le même contrôle que le reste.
- 06/10/2026 : récap de clôture ENVOYÉ par David à 10h02 (messor), en réponse au fil « Le site de Gâprée est en ligne », Nicolas en copie (prévenu de l'entrée TXT dans sa zone OVH) : ce qui change pour elle, les trois points à voir avec la maire, lien du guide. Sujet clos de notre côté ; prochaine action à l'initiative de la mairie (délégué à la protection des données, validation des mentions).

## Question de Damien Raimbourg sur le rappel des images (07/11/2026)

Damien Raimbourg, fils de la maire Laëtitia Raimbourg et associé de RGAA Tracker (rgaa-tracker.com, suivi de conformité RGAA avec analyse de pertinence), a demandé par un appel de Nicolas Huguenin quelle solution se trouve derrière le message vu par sa mère à l'ajout d'une image. Réponse envoyée par David le 07/11 à 14 h 32 depuis messor (« Site de Gâprée : le message sur les images », texte du brouillon inchangé) : pas d'outil tiers, un rappel écrit pour le site (`admin/app.js`, ajouté le 05/10), qui ne contrôle que le champ vide de la photo principale, sans bloquer ; aucun audit RGAA, site déclaré non conforme.

⚠ Mesuré le 07/11 sur origin/main : **1 photo décrite sur 123 dans les actualités**, et les trois articles publiés après le 06/10 n'ont aucune description malgré le rappel. Chiffre laissé hors du mail. Le plan d'actions de la page accessibilité prévoit de décrire les photos déjà publiées d'ici la fin de 2026.

## Vidéo envoyée depuis l'ordinateur (17/12/2026)

Demande de Camille (appel du 17/12/2026, classé dans `5. Réunions/Messor Capital/`) : son montage CapCut de l'arbre de Noël était bloqué par YouTube pour les droits de la musique ; David : « je fais la mise à jour », et Camille essaie ensuite elle-même. Sur les droits, David a répondu « on s'en fout des droits » ; le risque pour la mairie (une musique protégée diffusée sans licence sur le site d'une commune) lui a été signalé le 17/12/2026.

- **Hors du dépôt** : une vidéo pèse des dizaines ou des centaines de Mo (GitHub refuse 100 Mo par fichier, Pages plafonne le site à 1 Go). Elle part dès qu'elle est choisie, en morceaux de 8 Mo, vers l'espace R2 `gapree-videos`, par le serveur d'administration ; un morceau perdu est renvoyé deux fois (1 s, puis 3 s), ensuite « Reprendre l'envoi » continue là où l'envoi s'est arrêté ; 1 Go au plus ; MP4, M4V ou MOV.
- **L'article ne garde que** `video_fichier` (le nom chez le serveur), `video_affiche` (image de la première seconde, une photo du dépôt comme les autres) et `video_largeur`/`video_hauteur` (la forme du lecteur avant chargement). Le site lit la vidéo à `site.videos` (`_config.yml`) suivi de son nom, sous les photos, avant un éventuel lien YouTube (`_includes/video.html`).
- **Retrait** : une vidéo que plus rien ne cite (retirée, remplacée, article supprimé, ou envoyée puis abandonnée depuis la même page) part de R2 avec la publication, après l'enregistrement seulement (`videosRetirees`). Une vidéo abandonnée sur une page qui ne publie plus ensuite reste dans R2, sans adresse publiée.
- **En ligne le 17/12/2026** : espace `gapree-videos` créé au tableau de bord (Europe de l'Ouest, classe Standard, accès public fermé, envois inachevés effacés après 7 jours), serveur version ec08cc17, site 5b5ba46. Essai réel depuis l'espace d'administration, dans une actualité jamais enregistrée : vidéo de 9,5 Mo en deux morceaux, relue identique à l'octet, plages en 206, plage hors limites en 416, lecture et saut à 9 s dans Chrome ; objet d'essai supprimé ensuite, rien de publié.
- **Coût réel** : le compte Cloudflare porte aussi les données de QAC (125 Go), qui prennent déjà les 10 Go gratuits de R2 : les vidéos de Gâprée coûtent 0,015 $ par Go et par mois (0,0185 $ après le 15/03/2027, tarif annoncé au tableau de bord le 17/12/2026).
- **Vérifié avant mise en ligne** : 263 tests ; banc local (vrai serveur sous `wrangler dev`, R2 simulé, vrai Chrome sans fenêtre) : vidéo H.264 de 20 Mo envoyée en trois morceaux et identique à l'octet, jauge, lecture et saut au milieu servis en 206, vidéo verticale à description en fin de fichier, avertissement sur un vrai fichier HEVC, page publique sans défilement de côté de 320 à 1 440 points.
