/* Vidéos envoyées depuis l'espace d'administration (décision David du
   17/12/2026) : déposées par morceaux dans l'espace R2 (liaison VIDEOS),
   jamais dans le dépôt, puis servies par plages à /videos/<nom>, à tous et
   sans session. Une publication qui ne cite plus une vidéo la retire de R2,
   après l'enregistrement seulement. */

import { test } from "node:test";
import assert from "node:assert/strict";
import { nouveauBanc, ouvreSession, appel, appelBrut } from "./banc.mjs";

const X = "_actualites/2026-12-17-arbre-de-noel.md";
const NOM = "arbre-de-noel-mxs1ab2c-k3j9x.mp4";

/* Une vidéo fictive : des octets qui ne se répètent pas, pour vérifier
   l'ordre des morceaux et les plages. */
function videoFictive(taille) {
  const b = Buffer.alloc(taille);
  for (let i = 0; i < taille; i++) b[i] = (i * 7 + (i >> 8)) & 255;
  return b;
}

/* Envoie toute la vidéo en morceaux de `morceau` octets ; rend le nom et la réponse finale. */
async function envoie(banc, jeton, octets, morceau, nom) {
  nom = nom || NOM;
  const d = await appel(banc.env, "POST", "/video/debut", { nom, taille: octets.length }, { jeton });
  assert.equal(d.statut, 200, JSON.stringify(d.d));
  const morceaux = [];
  for (let i = 0, n = 1; i < octets.length; i += morceau, n++) {
    const r = await appelBrut(banc.env, "POST", "/video/morceau?nom=" + encodeURIComponent(nom)
      + "&envoi=" + encodeURIComponent(d.d.envoi) + "&numero=" + n, octets.subarray(i, i + morceau), { jeton });
    const corps = await r.json();
    assert.equal(r.status, 200, JSON.stringify(corps));
    morceaux.push({ numero: corps.numero, etag: corps.etag });
  }
  const fin = await appel(banc.env, "POST", "/video/fin", { nom, envoi: d.d.envoi, morceaux }, { jeton });
  return { nom, envoi: d.d.envoi, morceaux, fin };
}

test("une vidéo envoyée en trois morceaux est assemblée à l'octet près dans R2, rien dans le dépôt", async () => {
  const banc = nouveauBanc({ [X]: "---\ntitle: \"Arbre de Noël\"\n---\nTexte.\n" });
  const jeton = await ouvreSession(banc, "camille", false);
  const octets = videoFictive(5000);
  const commits = banc.github.nombreCommits();
  const { fin } = await envoie(banc, jeton, octets, 2048);
  assert.equal(fin.statut, 200, JSON.stringify(fin.d));
  assert.deepEqual(fin.d, { nom: NOM, taille: 5000 });
  assert.ok(banc.r2.objets.get(NOM).octets.equals(octets), "la vidéo doit être identique à celle envoyée");
  assert.equal(banc.r2.objets.get(NOM).httpMetadata.contentType, "video/mp4");
  assert.match(banc.r2.objets.get(NOM).customMetadata.compte, /^compte [0-9a-f]{8}$/, "le compte est désigné par son libellé, jamais par son adresse");
  assert.equal(banc.github.nombreCommits(), commits, "aucun enregistrement dans le dépôt");
  assert.equal(banc.github.ecritures().length, 0, "aucune écriture chez GitHub");
});

test("la vidéo se lit sans session, entière ou par plages, comme le demande le lecteur du navigateur", async () => {
  const banc = nouveauBanc({});
  const jeton = await ouvreSession(banc, "camille", false);
  const octets = videoFictive(5000);
  await envoie(banc, jeton, octets, 2048);
  let lecturesStockage = 0;
  const get = banc.kv.get.bind(banc.kv);
  banc.kv.get = (...a) => { lecturesStockage++; return get(...a); };

  const entiere = await appelBrut(banc.env, "GET", "/videos/" + NOM);
  assert.equal(entiere.status, 200);
  assert.ok(Buffer.from(await entiere.arrayBuffer()).equals(octets));
  assert.equal(entiere.headers.get("Content-Type"), "video/mp4");
  assert.equal(entiere.headers.get("Accept-Ranges"), "bytes");
  assert.equal(entiere.headers.get("Cache-Control"), "public, max-age=31536000, immutable");
  assert.equal(entiere.headers.get("Access-Control-Allow-Origin"), "*");
  assert.ok(entiere.headers.get("ETag"));

  const milieu = await appelBrut(banc.env, "GET", "/videos/" + NOM, null, { entetes: { Range: "bytes=10-19" } });
  assert.equal(milieu.status, 206);
  assert.equal(milieu.headers.get("Content-Range"), "bytes 10-19/5000");
  assert.ok(Buffer.from(await milieu.arrayBuffer()).equals(octets.subarray(10, 20)));

  const suite = await appelBrut(banc.env, "GET", "/videos/" + NOM, null, { entetes: { Range: "bytes=4990-" } });
  assert.equal(suite.status, 206);
  assert.equal(suite.headers.get("Content-Range"), "bytes 4990-4999/5000");
  assert.ok(Buffer.from(await suite.arrayBuffer()).equals(octets.subarray(4990)));

  const fin = await appelBrut(banc.env, "GET", "/videos/" + NOM, null, { entetes: { Range: "bytes=-5" } });
  assert.equal(fin.status, 206);
  assert.equal(fin.headers.get("Content-Range"), "bytes 4995-4999/5000");

  const auDela = await appelBrut(banc.env, "GET", "/videos/" + NOM, null, { entetes: { Range: "bytes=6000-" } });
  assert.equal(auDela.status, 416);
  assert.equal(auDela.headers.get("Content-Range"), "bytes */5000");

  banc.r2.plageHorsFinEntiere = true;
  const auDelaEntiere = await appelBrut(banc.env, "GET", "/videos/" + NOM, null, { entetes: { Range: "bytes=6000-" } });
  assert.equal(auDelaEntiere.status, 416, "même quand R2 rend la vidéo entière");
  assert.equal(auDelaEntiere.headers.get("Content-Range"), "bytes */5000");
  banc.r2.plageHorsFinEntiere = false;

  const tete = await appelBrut(banc.env, "HEAD", "/videos/" + NOM);
  assert.equal(tete.status, 200);
  assert.equal(tete.headers.get("Content-Length"), "5000");

  const dejaVue = await appelBrut(banc.env, "GET", "/videos/" + NOM, null, { entetes: { "If-None-Match": entiere.headers.get("ETag") } });
  assert.equal(dejaVue.status, 304);

  assert.equal(lecturesStockage, 0, "la lecture d'une vidéo ne touche pas au stockage des comptes");
});

test("une vidéo absente, un nom illisible ou une autre méthode ne rendent rien", async () => {
  const banc = nouveauBanc({});
  for (const chemin of ["/videos/absente.mp4", "/videos/..%2Fadmin%2Fapp.js", "/videos/MAJUSCULE.mp4", "/videos/x.exe", "/videos/%E0%A4%A"]) {
    const r = await appelBrut(banc.env, "GET", chemin);
    assert.equal(r.status, 404, chemin);
  }
  const ecriture = await appelBrut(banc.env, "POST", "/videos/" + NOM, Buffer.from("x"));
  assert.equal(ecriture.status, 405);
  const sansEspace = nouveauBanc({}, { sansVideos: true });
  assert.equal((await appelBrut(sansEspace.env, "GET", "/videos/" + NOM)).status, 404);
});

test("l'envoi demande une session, et un serveur sans espace R2 le dit en clair", async () => {
  const banc = nouveauBanc({});
  const sans = await appel(banc.env, "POST", "/video/debut", { nom: NOM, taille: 10 });
  assert.equal(sans.statut, 401);
  const morceau = await appelBrut(banc.env, "POST", "/video/morceau?nom=" + NOM + "&envoi=x&numero=1", Buffer.from("abc"));
  assert.equal(morceau.status, 401);
  assert.equal(banc.r2.appels.length, 0);

  const ancien = nouveauBanc({}, { sansVideos: true });
  const jeton = await ouvreSession(ancien, "camille", false);
  const r = await appel(ancien.env, "POST", "/video/debut", { nom: NOM, taille: 10 }, { jeton });
  assert.equal(r.statut, 503);
  assert.match(r.d.erreur, /pas encore installé/);
});

test("noms, tailles et numéros hors règle sont refusés avant tout appel à R2", async () => {
  const banc = nouveauBanc({});
  const jeton = await ouvreSession(banc, "camille", false);
  for (const nom of ["../admin/app.js", "x.exe", "Majuscule.mp4", "-tiret.mp4", "video.webm", "a/b.mp4", "", "x".repeat(120) + ".mp4"]) {
    const r = await appel(banc.env, "POST", "/video/debut", { nom, taille: 10 }, { jeton });
    assert.equal(r.statut, 400, JSON.stringify(nom));
  }
  for (const taille of [0, -1, "beaucoup", 1024 * 1024 * 1024 + 1]) {
    const r = await appel(banc.env, "POST", "/video/debut", { nom: NOM, taille }, { jeton });
    assert.equal(r.statut, 413, JSON.stringify(taille));
  }
  assert.equal(banc.r2.appels.length, 0, "aucun appel à R2");

  const d = await appel(banc.env, "POST", "/video/debut", { nom: NOM, taille: 10 }, { jeton });
  const base = "/video/morceau?nom=" + NOM + "&envoi=" + encodeURIComponent(d.d.envoi);
  for (const numero of ["0", "-1", "1.5", "10001", "", "x"]) {
    const r = await appelBrut(banc.env, "POST", base + "&numero=" + numero, Buffer.from("abc"), { jeton });
    assert.equal(r.status, 400, "numéro " + numero);
  }
  const lourd = await appelBrut(banc.env, "POST", base + "&numero=1", Buffer.alloc(32 * 1024 * 1024 + 1), { jeton });
  assert.equal(lourd.status, 413);
});

test("un nom déjà pris n'écrase jamais une vidéo en ligne", async () => {
  const banc = nouveauBanc({});
  const jeton = await ouvreSession(banc, "camille", false);
  banc.r2.pose(NOM, Buffer.from("vidéo en ligne"));
  const r = await appel(banc.env, "POST", "/video/debut", { nom: NOM, taille: 10 }, { jeton });
  assert.equal(r.statut, 409);
  assert.equal(banc.r2.objets.get(NOM).octets.toString(), "vidéo en ligne");
});

test("un envoi abandonné ou expiré est refusé en 410 : la vidéo doit repartir de zéro", async () => {
  const banc = nouveauBanc({});
  const jeton = await ouvreSession(banc, "camille", false);
  const d = await appel(banc.env, "POST", "/video/debut", { nom: NOM, taille: 4000 }, { jeton });
  const ab = await appel(banc.env, "POST", "/video/abandon", { nom: NOM, envoi: d.d.envoi }, { jeton });
  assert.equal(ab.statut, 200);
  assert.equal(banc.r2.envois.size, 0, "l'envoi est abandonné chez R2");
  const r = await appelBrut(banc.env, "POST", "/video/morceau?nom=" + NOM + "&envoi=" + encodeURIComponent(d.d.envoi) + "&numero=1",
    Buffer.alloc(2048), { jeton });
  assert.equal(r.status, 410);
  assert.match((await r.json()).erreur, /expiré/);
  const fin = await appel(banc.env, "POST", "/video/fin", { nom: NOM, envoi: d.d.envoi, morceaux: [{ numero: 1, etag: "x" }] }, { jeton });
  assert.equal(fin.statut, 410);
  /* Abandonner deux fois ne pose aucun problème. */
  assert.equal((await appel(banc.env, "POST", "/video/abandon", { nom: NOM, envoi: d.d.envoi }, { jeton })).statut, 200);
});

test("une liste de morceaux illisible est refusée, un assemblage refusé par R2 aussi, sans rien laisser en ligne", async () => {
  const banc = nouveauBanc({});
  const jeton = await ouvreSession(banc, "camille", false);
  const d = await appel(banc.env, "POST", "/video/debut", { nom: NOM, taille: 4000 }, { jeton });
  const url = (n) => "/video/morceau?nom=" + NOM + "&envoi=" + encodeURIComponent(d.d.envoi) + "&numero=" + n;
  const m1 = await (await appelBrut(banc.env, "POST", url(1), Buffer.alloc(500, 1), { jeton })).json();
  const m2 = await (await appelBrut(banc.env, "POST", url(2), Buffer.alloc(500, 2), { jeton })).json();
  for (const morceaux of [[], [{ numero: 2, etag: m2.etag }], [{ numero: 1 }], "x"]) {
    const r = await appel(banc.env, "POST", "/video/fin", { nom: NOM, envoi: d.d.envoi, morceaux }, { jeton });
    assert.equal(r.statut, 400, JSON.stringify(morceaux));
  }
  /* Premier morceau sous le plancher de R2 : l'assemblage échoue, message lisible. */
  const r = await appel(banc.env, "POST", "/video/fin", { nom: NOM, envoi: d.d.envoi, morceaux: [{ numero: 1, etag: m1.etag }, { numero: 2, etag: m2.etag }] }, { jeton });
  assert.equal(r.statut, 502);
  assert.match(r.d.erreur, /n'a pas pu être assemblée/);
  assert.equal(banc.r2.objets.has(NOM), false);
});

test("un morceau refusé par R2 est gardé au journal, sans contenu, et l'espace peut le renvoyer", async () => {
  const banc = nouveauBanc({});
  const jeton = await ouvreSession(banc, "camille", false);
  const d = await appel(banc.env, "POST", "/video/debut", { nom: NOM, taille: 4000 }, { jeton });
  banc.r2.pannes.push({ quand: (op) => op === "morceau", erreur: "We encountered an internal error. Please try again." });
  const url = "/video/morceau?nom=" + NOM + "&envoi=" + encodeURIComponent(d.d.envoi) + "&numero=1";
  const r = await appelBrut(banc.env, "POST", url, Buffer.alloc(2048, 9), { jeton });
  assert.equal(r.status, 502);
  const journal = banc.kv.cles("journal:");
  assert.equal(journal.length, 1);
  const v = JSON.parse(banc.kv.brut(journal[0]));
  assert.equal(v.route, "/video/morceau");
  assert.equal(v.envoi.numero, 1);
  assert.equal(v.envoi.longueur, 2048);
  assert.doesNotMatch(banc.kv.brut(journal[0]), /camille@/);
  banc.r2.pannes.length = 0;
  const r2 = await appelBrut(banc.env, "POST", url, Buffer.alloc(2048, 9), { jeton });
  assert.equal(r2.status, 200, "le même morceau renvoyé passe");
});

test("une publication qui ne cite plus une vidéo la retire de R2, après l'enregistrement seulement", async () => {
  const ancien = "---\ntitle: \"Arbre de Noël\"\nvideo_fichier: \"" + NOM + "\"\n---\nTexte.\n";
  const banc = nouveauBanc({ [X]: ancien });
  const jeton = await ouvreSession(banc, "camille", false);
  banc.r2.pose(NOM, Buffer.from("vidéo"));
  banc.r2.pose("autre-video-mxs1ab2c-aaaaa.mp4", Buffer.from("autre"));
  const base = banc.github.tete();

  /* Conflit : rien n'est publié, rien n'est retiré. */
  banc.github.publieDirect({ [X]: ancien.replace("Texte.", "Changé ailleurs.") });
  const refus = await appel(banc.env, "POST", "/publier", {
    message: "modification : Arbre de Noël",
    fichiers: [{ chemin: X, texte: "---\ntitle: \"Arbre de Noël\"\n---\nTexte.\n", base }],
    videosRetirees: [NOM]
  }, { jeton });
  assert.equal(refus.statut, 409);
  assert.ok(banc.r2.objets.has(NOM), "une publication refusée ne retire aucune vidéo");

  /* Publication acceptée : la vidéo part, les noms illisibles sont ignorés, l'autre vidéo reste. */
  const ok = await appel(banc.env, "POST", "/publier", {
    message: "modification : Arbre de Noël",
    fichiers: [{ chemin: X, texte: "---\ntitle: \"Arbre de Noël\"\n---\nTexte.\n", base: banc.github.tete() }],
    videosRetirees: [NOM, "../admin/app.js", 42, "absente-mxs1ab2c-bbbbb.mp4"]
  }, { jeton });
  assert.equal(ok.statut, 200, JSON.stringify(ok.d));
  assert.ok(ok.d.commit);
  assert.equal(banc.r2.objets.has(NOM), false, "la vidéo que plus rien ne cite est retirée");
  assert.ok(banc.r2.objets.has("autre-video-mxs1ab2c-aaaaa.mp4"));
  const retrait = banc.r2.appels.find((a) => a[0] === "delete");
  assert.deepEqual(retrait[1], [NOM, "absente-mxs1ab2c-bbbbb.mp4"]);
});

test("une publication « inchangée » (réessai) retire aussi la vidéo, et un échec de R2 ne la fait pas échouer", async () => {
  const texte = "---\ntitle: \"Arbre de Noël\"\n---\nTexte.\n";
  const banc = nouveauBanc({ [X]: texte });
  const jeton = await ouvreSession(banc, "camille", false);
  banc.r2.pose(NOM, Buffer.from("vidéo"));
  const r = await appel(banc.env, "POST", "/publier", {
    message: "réessai", fichiers: [{ chemin: X, texte }], videosRetirees: [NOM]
  }, { jeton });
  assert.equal(r.statut, 200);
  assert.equal(r.d.inchange, true);
  assert.equal(banc.r2.objets.has(NOM), false);

  banc.r2.pose(NOM, Buffer.from("vidéo"));
  banc.r2.pannes.push({ quand: (op) => op === "delete" });
  const r2 = await appel(banc.env, "POST", "/publier", {
    message: "modification", fichiers: [{ chemin: X, texte: texte.replace("Texte.", "Autre.") }], videosRetirees: [NOM]
  }, { jeton });
  assert.equal(r2.statut, 200, "la publication passe même si R2 ne répond pas");
  assert.ok(r2.d.commit);
});
