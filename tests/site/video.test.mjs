// Vidéo envoyée depuis l'espace d'administration (décision David du
// 17/12/2026) : le site la lit chez le serveur d'administration (site.videos
// suivi de son nom), sous les photos et avant un éventuel lien YouTube, dans
// un lecteur qui garde sa forme grâce à ses dimensions et montre son affiche.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lit, attributs } from "./outils.mjs";

const config = lit("_config.yml");
const gabarit = lit("_includes/video.html");
const article = lit("_layouts/article.html");
const css = lit("assets/css/style.css");

test("l'adresse des vidéos est celle du serveur d'administration, qui les sert à /videos/", () => {
  const m = /^videos: "([^"]+)"$/m.exec(config);
  assert.ok(m, "_config.yml doit porter videos:");
  const serveur = /window\.GAPREE_SERVEUR = "([^"]+)"/.exec(lit("admin/config.js"));
  assert.ok(serveur, "admin/config.js porte l'adresse du serveur");
  assert.equal(m[1], serveur[1] + "/videos/", "même serveur que l'espace d'administration");
  assert.match(lit("serveur/src/index.js"), /\/\^\\\/videos\\\/\(\[\^\/\]\+\)\$\//, "route /videos/<nom> du serveur");
});

test("la vidéo envoyée s'affiche sous les photos, avant le lien YouTube, dans le lecteur du navigateur", () => {
  const video = article.indexOf("{% if page.video_fichier %}{% include video.html %}{% endif %}");
  const youtube = article.indexOf("{% include youtube.html url=page.video %}");
  const photos = article.indexOf("{% include galerie.html %}");
  assert.ok(video > photos && video < youtube, "ordre : photos, vidéo envoyée, YouTube");
  assert.match(gabarit, /<video controls preload="metadata" playsinline/);
  assert.match(gabarit, /\{%- assign adresse = site\.videos \| append: page\.video_fichier -%\}/);
  assert.match(gabarit, / src="\{\{ adresse \}\}"/);
  assert.match(gabarit, /poster="\{\{ page\.video_affiche \| relative_url \}\}"/, "l'affiche évite le cadre noir des iPhone");
  assert.match(gabarit, /<a href="\{\{ adresse \}\}">Voir la vidéo<\/a>/, "un lien pour les navigateurs sans lecteur");
});

test("le lecteur est nommé pour les lecteurs d'écran, titre échappé", () => {
  const nom = attributs(gabarit).find((a) => a.balise === "video" && a.nom === "aria-label");
  assert.ok(nom, "aria-label du lecteur");
  assert.equal(nom.valeur, "Vidéo : {{ page.title | escape }}");
});

test("verticale ou horizontale, la vidéo garde sa forme ; sans dimensions, du 16:9", () => {
  assert.match(gabarit, /width="\{\{ largeur \}\}" height="\{\{ hauteur \}\}"/);
  assert.match(gabarit, /\{%- if hauteur > largeur -%\}\{%- assign forme = "verticale" -%\}/);
  assert.match(css, /\.video-fichier--horizontale video \{\s*width: 100%;\s*height: auto;\s*max-height: 80vh;/);
  assert.match(css, /\.video-fichier--verticale video \{\s*width: auto;\s*height: min\(80vh, 720px\);/);
  assert.match(css, /\.video-fichier--sans-format video \{[^}]*aspect-ratio: 16 \/ 9;/);
  assert.match(css, /\.video-fichier video \{[^}]*max-width: 100%;/, "jamais plus large que l'écran");
});

test("l'espace d'administration relit les champs de la vidéo dans contenu.json", () => {
  const contenu = lit("admin/contenu.json");
  for (const objet of ["a", "t"]) {
    for (const champ of ["video_fichier", "video_affiche", "video_largeur", "video_hauteur"]) {
      assert.ok(contenu.includes('"' + champ + '": {{ ' + objet + "." + champ + " | jsonify }}"), champ + " pour " + objet);
    }
  }
});
