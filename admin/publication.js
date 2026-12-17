/* Lien entre l'espace d'administration et le serveur de la mairie.

   Sans serveur configuré (config.js vide), l'espace reste en démonstration :
   on peut tout essayer, rien n'est publié.

   Avec un serveur, chaque personne a son adresse électronique et son mot de
   passe. La clé qui autorise à écrire sur le site ne descend jamais dans le
   navigateur : elle reste sur le serveur.                                    */

(function () {
  "use strict";

  var CLE_JETON = "gapree-session";
  var jeton = null;
  var moi = null;

  function serveur() {
    return (window.GAPREE_SERVEUR || "").replace(/\/+$/, "");
  }

  function estArme() { return serveur().length > 0; }
  function estConnecte() { return jeton !== null && moi !== null; }
  function utilisateur() { return moi; }

  function appel(chemin, options) {
    var o = options || {};
    var entetes = { "Content-Type": "application/json" };
    if (jeton) entetes.Authorization = "Bearer " + jeton;
    return fetch(serveur() + chemin, {
      method: o.method || "GET",
      headers: entetes,
      body: o.corps ? JSON.stringify(o.corps) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (donnees) {
        if (!r.ok) {
          if (r.status === 401 && jeton) oublie();
          /* Le statut et les chemins en conflit servent à l'écran : reconnexion
             sur place, entrées refusées signalées une à une. */
          var e = new Error(donnees.erreur || "Le serveur n'a pas répondu correctement.");
          e.statut = r.status;
          if (Array.isArray(donnees.conflits)) e.conflits = donnees.conflits;
          throw e;
        }
        return donnees;
      });
    }, function () {
      throw new Error("Le serveur est injoignable. Vérifiez la connexion internet.");
    });
  }

  function memorise(nouveauJeton) {
    jeton = nouveauJeton;
    try { localStorage.setItem(CLE_JETON, nouveauJeton); } catch (e) { /* navigation privée */ }
  }

  function oublie() {
    jeton = null;
    moi = null;
    try { localStorage.removeItem(CLE_JETON); } catch (e) { /* rien à faire */ }
  }

  /* Reprend la session laissée ouverte sur ce navigateur, si elle vit encore. */
  function reprendSession() {
    var garde = null;
    try { garde = localStorage.getItem(CLE_JETON); } catch (e) { garde = null; }
    if (!garde) return Promise.resolve(false);
    jeton = garde;
    return appel("/moi").then(function (info) {
      moi = info;
      return true;
    }).catch(function () {
      oublie();
      return false;
    });
  }

  function connecte(email, motDePasse) {
    return appel("/connexion", { method: "POST", corps: { email: email, motDePasse: motDePasse } })
      .then(function (r) {
        memorise(r.jeton);
        moi = { email: r.email, admin: r.admin, doitChangerMotDePasse: r.doitChangerMotDePasse };
        return moi;
      });
  }

  function deconnecte() {
    return appel("/deconnexion", { method: "POST" }).catch(function () { /* la session part quand même */ })
      .then(oublie);
  }

  function changeMotDePasse(nouveau) {
    return appel("/motdepasse", { method: "POST", corps: { nouveau: nouveau } })
      .then(function () { if (moi) moi.doitChangerMotDePasse = false; });
  }

  function listeUtilisateurs() {
    return appel("/utilisateurs").then(function (r) { return r.comptes || []; });
  }

  function ajouteUtilisateur(email, admin) {
    return appel("/utilisateurs", { method: "POST", corps: { email: email, admin: !!admin } });
  }

  function reinitialiseUtilisateur(email) {
    return appel("/utilisateurs", { method: "POST", corps: { email: email, reinitialiser: true } });
  }

  function changeDroits(email, admin) {
    return appel("/utilisateurs", { method: "PATCH", corps: { email: email, admin: !!admin } });
  }

  function retireUtilisateur(email) {
    return appel("/utilisateurs?email=" + encodeURIComponent(email), { method: "DELETE" });
  }

  /* Fait remonter le détail d'un échec, pour qu'il soit lisible ailleurs que
     sur l'écran de la personne. Silencieux par construction. */
  function journal(quoi) {
    return appel("/journal", { method: "POST", corps: quoi })
      .catch(function () { /* un compte rendu perdu ne doit rien casser */ });
  }

  /* Dépose un paquet de photos sans rien publier. Rend, pour chacune, la
     référence que la publication finale réutilisera. */
  function televerse(fichiers) {
    return appel("/televerser", { method: "POST", corps: { fichiers: fichiers } })
      .then(function (r) { return r.fichiers || []; });
  }

  function publie(changements) {
    return appel("/publier", {
      method: "POST",
      corps: {
        message: changements.message,
        fichiers: changements.fichiers,
        suppressions: changements.suppressions,
        videosRetirees: changements.videosRetirees || []
      }
    });
  }

  /* --- vidéos : envoyées en morceaux dès qu'elles sont choisies ------------ */

  /* Adresse publique d'une vidéo déposée, servie par le serveur. */
  function adresseVideo(nom) {
    return serveur() + "/videos/" + encodeURIComponent(nom);
  }

  function debutVideo(nom, taille) {
    return appel("/video/debut", { method: "POST", corps: { nom: nom, taille: taille } });
  }

  /* Un morceau de la vidéo, avec la part déjà partie au fil de l'envoi : sur
     une connexion lente, un morceau de 8 Mo prend plus d'une minute, et la
     jauge doit avancer pendant ce temps. controle.annule() l'interrompt. */
  function envoieMorceau(nom, envoi, numero, morceau, surProgression, controle) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open("POST", serveur() + "/video/morceau?nom=" + encodeURIComponent(nom)
        + "&envoi=" + encodeURIComponent(envoi) + "&numero=" + numero);
      if (jeton) xhr.setRequestHeader("Authorization", "Bearer " + jeton);
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      if (xhr.upload && surProgression) {
        xhr.upload.onprogress = function (e) { if (e.lengthComputable) surProgression(e.loaded); };
      }
      xhr.onload = function () {
        var donnees = {};
        try { donnees = JSON.parse(xhr.responseText || "{}"); } catch (e) { donnees = {}; }
        if (xhr.status >= 200 && xhr.status < 300) return resolve(donnees);
        if (xhr.status === 401 && jeton) oublie();
        var erreur = new Error(donnees.erreur || "Le serveur n'a pas répondu correctement.");
        erreur.statut = xhr.status;
        reject(erreur);
      };
      xhr.onerror = function () { reject(new Error("Le serveur est injoignable. Vérifiez la connexion internet.")); };
      xhr.onabort = function () {
        var arret = new Error("Envoi arrêté.");
        arret.arrete = true;
        reject(arret);
      };
      if (controle) controle.annule = function () { xhr.abort(); };
      xhr.send(morceau);
    });
  }

  function finVideo(nom, envoi, morceaux) {
    return appel("/video/fin", { method: "POST", corps: { nom: nom, envoi: envoi, morceaux: morceaux } });
  }

  /* Un envoi qu'on arrête n'occupe plus de place chez R2 ; perdu, R2 l'efface
     de lui-même au bout de sept jours. Silencieux par construction. */
  function abandonVideo(nom, envoi) {
    return appel("/video/abandon", { method: "POST", corps: { nom: nom, envoi: envoi } })
      .catch(function () { /* rien à faire */ });
  }

  /* Taille d'une vidéo déjà en ligne, ou null : sert à reconnaître un
     assemblage réussi dont la réponse s'est perdue. */
  function tailleVideoEnLigne(nom) {
    return fetch(adresseVideo(nom), { method: "HEAD", cache: "no-store" }).then(function (r) {
      return r.ok ? parseInt(r.headers.get("Content-Length") || "", 10) || null : null;
    }, function () { return null; });
  }

  window.GapreePublication = {
    estArme: estArme,
    estConnecte: estConnecte,
    utilisateur: utilisateur,
    reprendSession: reprendSession,
    connecte: connecte,
    deconnecte: deconnecte,
    changeMotDePasse: changeMotDePasse,
    listeUtilisateurs: listeUtilisateurs,
    ajouteUtilisateur: ajouteUtilisateur,
    reinitialiseUtilisateur: reinitialiseUtilisateur,
    changeDroits: changeDroits,
    retireUtilisateur: retireUtilisateur,
    televerse: televerse,
    journal: journal,
    publie: publie,
    adresseVideo: adresseVideo,
    debutVideo: debutVideo,
    envoieMorceau: envoieMorceau,
    finVideo: finVideo,
    abandonVideo: abandonVideo,
    tailleVideoEnLigne: tailleVideoEnLigne
  };
})();
