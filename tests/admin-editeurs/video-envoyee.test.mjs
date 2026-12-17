/* Vidéo envoyée depuis l'éditeur (décision David du 17/12/2026, à la demande
   de la mairie : une vidéo montée sous CapCut, que YouTube bloquait pour les
   droits de sa musique). Elle part dès qu'elle est choisie, en morceaux de
   8 Mo, avec une jauge ; un morceau perdu se renvoie seul ; l'article ne garde
   que son nom, l'image de sa première seconde et ses dimensions ; une vidéo
   que plus rien ne cite est retirée du serveur à la publication. */
import test from "node:test";
import assert from "node:assert/strict";
import { ouvreBanc, contenuDeTest, tailleDe } from "./banc.mjs";

const RONDE = "_actualites/2026-10-05-ronde.md";
const MESSE = "_actualites/2026-09-11-messe.md";
const MO = 1024 * 1024;
const MORCEAU = 8 * MO;
const NOM_SERVEUR = /^[a-z0-9][a-z0-9-]{0,100}\.(mp4|m4v|mov)$/;   // règle du serveur

/* ------------------------------------------- une vraie structure de MP4 */

function boite(type, ...contenus) {
  const corps = Buffer.concat(contenus.map((c) => (Buffer.isBuffer(c) ? c : Buffer.from(c, "latin1"))));
  const tete = Buffer.alloc(8);
  tete.writeUInt32BE(8 + corps.length);
  tete.write(type, 4, "latin1");
  return Buffer.concat([tete, corps]);
}

function piste(gestion, entree) {
  const hdlr = boite("hdlr", Buffer.alloc(8), gestion, Buffer.alloc(12), "Piste\0");
  const stsd = boite("stsd", Buffer.alloc(4), Buffer.from([0, 0, 0, 1]), boite(entree, Buffer.alloc(78)));
  return boite("trak", boite("tkhd", Buffer.alloc(84)),
    boite("mdia", boite("mdhd", Buffer.alloc(24)), hdlr, boite("minf", boite("vmhd", Buffer.alloc(12)), boite("stbl", stsd))));
}

/* Description d'une vidéo : une piste son (mp4a) puis la piste d'images. */
function moov(codec) {
  return boite("moov", boite("mvhd", Buffer.alloc(100)), piste("soun", "mp4a"), piste("vide", codec));
}

/* Un fichier vidéo de `taille` octets, tel que le sélecteur le rend : ses
   octets se lisent par tranches (slice, arrayBuffer) ; la description est en
   tête, ou en fin de fichier (fin: true), comme le laissent certains logiciels. */
function video(nom, taille, extra) {
  const o = Object.assign({ codec: "avc1", fin: false, type: "video/mp4" }, extra || {});
  const ftyp = boite("ftyp", "isom", Buffer.alloc(4), "isomavc1");
  const description = moov(o.codec);
  const enTete = o.fin ? ftyp : Buffer.concat([ftyp, description]);
  const queue = o.fin ? description : Buffer.alloc(0);
  const mdat = Buffer.alloc(8);
  mdat.writeUInt32BE(taille - enTete.length - queue.length);
  mdat.write("mdat", 4, "latin1");
  const debut = Buffer.concat([enTete, mdat]);
  const octet = (i) => (i < debut.length ? debut[i] : i >= taille - queue.length ? queue[i - (taille - queue.length)] : 0);
  const tranche = (a, b) => ({
    size: Math.max(0, b - a),
    arrayBuffer: async () => Uint8Array.from({ length: Math.max(0, b - a) }, (_, k) => octet(a + k)).buffer,
    slice: (c, d) => tranche(a + c, a + Math.min(d, b - a))
  });
  return Object.assign({ name: nom, type: o.type, size: taille, largeur: o.largeur, hauteur: o.hauteur, illisible: o.illisible },
    { slice: (a, b) => tranche(a, Math.min(b === undefined ? taille : b, taille)) });
}

async function choisitVideo(b, fichier, attente) {
  b.choisit("ch-video-fichier", [fichier]);
  await b.pause(attente || 60);
}

/* Le bloc « Vidéo » de l'éditeur, apostrophes rendues lisibles. */
const zone = (b) => b.el("zone-video").innerHTML.replace(/&#39;/g, "'").replace(/&quot;/g, '"');

/* ------------------------------------------------------------------ tests */

test("une vidéo H.264 de 20 Mo part en trois morceaux de 8 Mo au plus, puis se regarde dans le champ", async () => {
  const b = await ouvreBanc();
  b.ouvre(RONDE);
  await b.pause(10);
  assert.match(b.el("ch-video-fichier").getAttribute("accept"), /video\/mp4/);
  assert.match(zone(b), /Aucune vidéo pour le moment/);
  await choisitVideo(b, video("Arbre de Noël.mp4", 20 * MO));

  assert.equal(b.videos.debuts.length, 1);
  assert.equal(b.videos.debuts[0].taille, 20 * MO);
  const nom = b.videos.debuts[0].nom;
  assert.match(nom, NOM_SERVEUR, "nom accepté par le serveur");
  assert.match(nom, /^ronde-classique-[a-z0-9]+-[a-z0-9]+\.mp4$/, "le titre de l'article, puis une marque unique");
  assert.deepEqual(b.videos.morceaux.map((m) => m.taille), [MORCEAU, MORCEAU, 20 * MO - 2 * MORCEAU]);
  assert.deepEqual(b.videos.fins[0].morceaux.map((m) => m.numero), [1, 2, 3]);
  assert.match(zone(b), /<video class="video-apercu" controls preload="metadata" playsinline src="blob:banc-/);
  assert.match(zone(b), /poster="data:image\/jpeg;base64,/, "l'image de la première seconde sert d'affiche");
  assert.match(zone(b), /Vidéo envoyée \(20,0 Mo\)/);
  assert.match(b.dernierToast(), /Vidéo envoyée/);
  assert.match(b.el("apercu").innerHTML, /<figure class="apercu-video"><img src="data:image\/jpeg;base64,/);
  assert.equal(b.el("btn-enregistrer").disabled, false);
  b.ferme();
});

test("enregistrée puis publiée, l'actualité porte le nom de la vidéo, son affiche déposée comme une photo et ses dimensions", async () => {
  const b = await ouvreBanc();
  b.ouvre(RONDE);
  await b.pause(10);
  await choisitVideo(b, video("montage.mp4", 3 * MO, { largeur: 1080, hauteur: 1920 }));
  const nom = b.videos.debuts[0].nom;
  b.clic("btn-enregistrer");
  await b.pause(5);
  const p = await b.publie();
  const fichier = b.fichierPublie(p, RONDE);
  assert.ok(fichier.includes('video_fichier: "' + nom + '"\n'), fichier);
  const affiche = /video_affiche: "\/(assets\/img\/ronde-classique-video-[a-z0-9-]+\.jpg)"/.exec(fichier);
  assert.ok(affiche, "l'affiche est une photo du site : " + fichier);
  assert.ok(fichier.includes("video_largeur: 1080\nvideo_hauteur: 1920\n"), fichier);
  const depot = b.televersements.flat().find((f) => f.chemin === affiche[1]);
  assert.ok(depot, "l'affiche est déposée avec les photos");
  assert.deepEqual(tailleDe("data:image/jpeg;base64," + depot.base64), { largeur: 720, hauteur: 1280 }, "affiche réduite à 1280 points de côté");
  assert.deepEqual(p.videosRetirees, [], "rien à retirer");
  assert.equal(b.videos.morceaux.length, 1, "la vidéo ne repart pas à la publication");
  b.ferme();
});

test("pendant l'envoi, l'article ne s'enregistre ni ne se quitte, et les onglets attendent ; la jauge avance", async () => {
  const b = await ouvreBanc();
  b.ouvre(RONDE);
  await b.pause(10);
  b.videos.retenir = true;
  await choisitVideo(b, video("long.mp4", 17 * MO));
  assert.match(b.el("video-etat").textContent, /^Envoi de la vidéo : \d+ % \(.+ sur 17,0 Mo\)$/);
  assert.equal(b.el("btn-enregistrer").disabled, true);
  assert.equal(b.el("btn-retour").disabled, true);
  assert.equal(b.el("btn-annuler").disabled, true);
  assert.equal(b.el("ch-video-fichier").disabled, true);
  assert.ok(b.document.querySelectorAll(".onglets button").every((o) => o.disabled), "onglets tenus");
  assert.equal(b.el("ch-texte").disabled, false, "le texte reste modifiable");
  const avant = b.el("video-jauge").style.width;
  b.videos.retenus.shift()();
  await b.pause(10);
  assert.notEqual(b.el("video-jauge").style.width, avant, "la jauge avance");
  /* Le premier morceau (8 Mo) est arrivé, la moitié du deuxième est partie. */
  assert.equal(b.el("video-etat").textContent, "Envoi de la vidéo : 70 % (12,0 Mo sur 17,0 Mo)");
  while (b.videos.retenus.length || b.videos.fins.length === 0) {
    if (b.videos.retenus.length) b.videos.retenus.shift()();
    await b.pause(5);
  }
  await b.pause(10);
  assert.equal(b.el("btn-enregistrer").disabled, false);
  assert.ok(b.document.querySelectorAll(".onglets button").every((o) => !o.disabled), "onglets rendus");
  b.ferme();
});

test("une vidéo HEVC ne part pas sans accord : « Choisir une autre vidéo » l'écarte, « Envoyer quand même » l'envoie", async () => {
  const b = await ouvreBanc();
  b.ouvre(RONDE);
  await b.pause(10);
  await choisitVideo(b, video("IMG_0042.MOV", 9 * MO, { codec: "hvc1", type: "video/quicktime" }));
  assert.match(zone(b), /format HEVC/);
  assert.equal(b.videos.debuts.length, 0, "rien ne part avant la réponse");
  assert.equal(b.el("btn-enregistrer").disabled, true);
  b.clic("btn-video-autre");
  await b.pause(5);
  assert.match(zone(b), /Aucune vidéo/);
  assert.equal(b.el("btn-enregistrer").disabled, false);

  await choisitVideo(b, video("IMG_0042.MOV", 9 * MO, { codec: "hvc1", type: "video/quicktime" }));
  b.clic("btn-video-quand-meme");
  await b.pause(60);
  assert.equal(b.videos.debuts.length, 1);
  assert.match(b.videos.debuts[0].nom, /\.mov$/);
  assert.match(zone(b), /Vidéo envoyée/);
  b.ferme();
});

test("le format se lit aussi quand la description est en fin de fichier ; une vidéo AV1 est signalée", async () => {
  const b = await ouvreBanc();
  b.ouvre(RONDE);
  await b.pause(10);
  await choisitVideo(b, video("fin.mp4", 9 * MO, { codec: "hev1", fin: true }));
  assert.match(zone(b), /format HEVC/);
  b.clic("btn-video-autre");
  await b.pause(5);
  await choisitVideo(b, video("av1.mp4", 9 * MO, { codec: "av01" }));
  assert.match(zone(b), /format AV1/);
  b.clic("btn-video-autre");
  await b.pause(5);
  await choisitVideo(b, video("h264-fin.mp4", 9 * MO, { codec: "avc1", fin: true }));
  assert.match(zone(b), /Vidéo envoyée/, "H.264 en fin de fichier : envoyée sans question");
  b.ferme();
});

test("un morceau perdu en route est renvoyé seul, sans recommencer la vidéo", async () => {
  const b = await ouvreBanc({ accelere: true });
  b.ouvre(RONDE);
  await b.pause(10);
  b.videos.panne = (numero, essai) => (numero === 2 && essai === 1 ? { statut: 502, message: "Un morceau de la vidéo n'est pas arrivé." } : null);
  await choisitVideo(b, video("coupure.mp4", 20 * MO), 120);
  assert.deepEqual(b.videos.morceaux.map((m) => m.numero + "#" + m.essai), ["1#1", "2#1", "2#2", "3#1"]);
  assert.equal(b.videos.debuts.length, 1, "un seul envoi");
  assert.match(zone(b), /Vidéo envoyée/);
  b.ferme();
});

test("une coupure qui dure arrête l'envoi ; « Reprendre » continue là où il s'était arrêté", async () => {
  const b = await ouvreBanc({ accelere: true });
  b.ouvre(RONDE);
  await b.pause(10);
  let coupe = true;
  b.videos.panne = (numero) => (numero === 2 && coupe ? { message: "Le serveur est injoignable. Vérifiez la connexion internet." } : null);
  await choisitVideo(b, video("train.mp4", 20 * MO), 150);
  assert.match(zone(b), /L'envoi de la vidéo s'est interrompu : Le serveur est injoignable/);
  assert.match(zone(b), /Ce qui est déjà parti est gardé/);
  assert.equal(b.el("btn-enregistrer").disabled, true, "la vidéo doit arriver ou être abandonnée");
  assert.equal(b.videos.morceaux.filter((m) => m.numero === 2).length, 3, "trois essais pour le morceau 2");
  coupe = false;
  b.clic("btn-video-reprend");
  await b.pause(60);
  assert.deepEqual(b.videos.morceaux.filter((m) => m.essai === 1 || m.numero === 2).map((m) => m.numero), [1, 2, 2, 2, 2, 3]);
  assert.equal(b.videos.morceaux.filter((m) => m.numero === 1).length, 1, "le morceau 1 n'est pas renvoyé");
  assert.equal(b.videos.debuts.length, 1, "même envoi, repris");
  assert.match(zone(b), /Vidéo envoyée/);
  b.ferme();
});

test("« Arrêter l'envoi » abandonne la vidéo chez le serveur et rend l'article", async () => {
  const b = await ouvreBanc();
  b.ouvre(RONDE);
  await b.pause(10);
  b.videos.retenir = true;
  await choisitVideo(b, video("trop-long.mp4", 30 * MO));
  b.videos.retenus.shift()();
  await b.pause(10);
  b.clic("btn-arrete-video");
  await b.pause(10);
  assert.equal(b.videos.annules.length, 1, "le morceau en route est interrompu");
  assert.deepEqual(b.videos.abandons, [{ nom: b.videos.debuts[0].nom, envoi: "envoi-1" }]);
  assert.match(zone(b), /Aucune vidéo/);
  assert.equal(b.dernierToast(), "Envoi de la vidéo arrêté");
  assert.equal(b.el("btn-enregistrer").disabled, false);
  b.ferme();
});

test("un fichier qui n'est pas une vidéo MP4 ou MOV, ou de plus de 1 Go, est écarté sans rien envoyer", async () => {
  const b = await ouvreBanc();
  b.ouvre(RONDE);
  await b.pause(10);
  b.choisit("ch-video-fichier", [{ name: "photo.jpg", type: "image/jpeg", size: 3e6 }]);
  await b.pause(5);
  assert.match(b.dernierToast(), /pas une vidéo MP4 ou MOV \(une photo se met dans « Photos »\)/);
  b.choisit("ch-video-fichier", [{ name: "film.webm", type: "video/webm", size: 3e6 }]);
  await b.pause(5);
  assert.match(b.dernierToast(), /pas une vidéo MP4 ou MOV/);
  b.choisit("ch-video-fichier", [video("enorme.mp4", 1024 * MO + 1)]);
  await b.pause(5);
  assert.match(b.dernierToast(), /1 Go au plus/);
  assert.equal(b.videos.debuts.length, 0);
  b.ferme();
});

function contenuAvecVideo() {
  const c = contenuDeTest();
  const ronde = c.actualites.find((a) => a.chemin === RONDE);
  Object.assign(ronde, { video_fichier: "ronde-mxs1ab2c-k3j9x.mp4", video_affiche: "/assets/img/ronde-video-mxs1ab2c-aaaaa.jpg", video_largeur: 1920, video_hauteur: 1080 });
  return c;
}

test("rouvert, un article à vidéo montre le lecteur du serveur et l'affiche publiée", async () => {
  const b = await ouvreBanc({ contenu: contenuAvecVideo() });
  const ligne = b.document.querySelectorAll(".ligne").find((l) => l.dataset.chemin === RONDE);
  assert.ok(ligne);
  b.ouvre(RONDE);
  await b.pause(10);
  assert.match(zone(b), /src="https:\/\/serveur\.invalid\/videos\/ronde-mxs1ab2c-k3j9x\.mp4"/);
  assert.match(zone(b), /poster="\.\.\/assets\/img\/ronde-video-mxs1ab2c-aaaaa\.jpg"/);
  /* Une retouche du texte garde la vidéo, et ne retire rien. */
  b.saisit("ch-texte", "La ronde passe par le bourg, et par la mairie.");
  b.clic("btn-enregistrer");
  await b.pause(5);
  const p = await b.publie();
  const fichier = b.fichierPublie(p, RONDE);
  assert.ok(fichier.includes('video_fichier: "ronde-mxs1ab2c-k3j9x.mp4"\nvideo_affiche: "/assets/img/ronde-video-mxs1ab2c-aaaaa.jpg"\nvideo_largeur: 1920\nvideo_hauteur: 1080\n'), fichier);
  assert.deepEqual(p.videosRetirees, []);
  assert.ok(!p.suppressions.some((s) => String(s.chemin || s).includes("ronde-video")), "l'affiche reste");
  b.ferme();
});

test("retirée d'un article publié, la vidéo part du serveur avec son affiche, à la publication", async () => {
  const b = await ouvreBanc({ contenu: contenuAvecVideo() });
  b.ouvre(RONDE);
  await b.pause(10);
  b.clic("btn-retire-video");
  await b.pause(5);
  assert.match(zone(b), /Aucune vidéo/);
  assert.doesNotMatch(b.el("apercu").innerHTML, /apercu-video/);
  b.clic("btn-enregistrer");
  await b.pause(5);
  const p = await b.publie();
  assert.ok(!b.fichierPublie(p, RONDE).includes("video_"), "plus de vidéo dans l'article");
  assert.deepEqual(p.videosRetirees, ["ronde-mxs1ab2c-k3j9x.mp4"]);
  assert.ok(p.suppressions.includes("assets/img/ronde-video-mxs1ab2c-aaaaa.jpg"), JSON.stringify(p.suppressions));
  b.ferme();
});

test("un article supprimé emporte sa vidéo ; une vidéo remplacée part, la nouvelle reste", async () => {
  const b = await ouvreBanc({ contenu: contenuAvecVideo() });
  b.ouvre(RONDE);
  await b.pause(10);
  await choisitVideo(b, video("nouvelle.mp4", 2 * MO));
  const nouvelle = b.videos.debuts[0].nom;
  b.clic("btn-enregistrer");
  await b.pause(5);
  let p = await b.publie();
  assert.ok(b.fichierPublie(p, RONDE).includes('video_fichier: "' + nouvelle + '"'));
  assert.deepEqual(p.videosRetirees, ["ronde-mxs1ab2c-k3j9x.mp4"], "seule l'ancienne vidéo part");
  b.ferme();

  const b2 = await ouvreBanc({ contenu: contenuAvecVideo() });
  b2.ouvre(RONDE);
  await b2.pause(10);
  b2.clic("btn-supprimer");
  await b2.pause(5);
  p = await b2.publie();
  assert.deepEqual(p.videosRetirees, ["ronde-mxs1ab2c-k3j9x.mp4"]);
  b2.ferme();
});

test("une vidéo envoyée puis abandonnée avant l'enregistrement est retirée du serveur à la publication suivante", async () => {
  const b = await ouvreBanc();
  b.ouvre(RONDE);
  await b.pause(10);
  await choisitVideo(b, video("essai.mp4", 2 * MO));
  const nom = b.videos.debuts[0].nom;
  b.clic("btn-annuler");
  await b.pause(5);
  b.ouvre(MESSE);
  await b.pause(10);
  b.saisit("ch-texte", "Chaque année a lieu une messe, le dimanche.");
  b.clic("btn-enregistrer");
  await b.pause(5);
  const p = await b.publie();
  assert.deepEqual(p.videosRetirees, [nom]);
  b.ferme();
});

test("session expirée pendant l'envoi : reconnexion demandée, puis reprise", async () => {
  const b = await ouvreBanc({ accelere: true });
  b.ouvre(RONDE);
  await b.pause(10);
  let expiree = true;
  b.videos.panne = (numero) => (numero === 2 && expiree ? { statut: 401, message: "Session expirée. Reconnectez-vous." } : null);
  await choisitVideo(b, video("session.mp4", 20 * MO), 80);
  assert.match(zone(b), /Votre session a expiré : reconnectez-vous, puis reprenez l'envoi/);
  assert.equal(b.el("connexion").hidden, false, "l'écran de connexion s'ouvre");
  expiree = false;
  b.clic("btn-video-reprend");
  await b.pause(60);
  assert.match(zone(b), /Vidéo envoyée/);
  b.ferme();
});
