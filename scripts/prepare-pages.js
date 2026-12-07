const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..', 'dist');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
// GitHub Pages has no server rewrite rules. Known routes get an index document;
// dynamic routes use its custom 404 document to bootstrap the Angular router.
for (const route of ['home','about','genealogy','geneoalogy','gallery','history','contact','venue','administration','finance','office-bearers','family-tree','events/posts','events/events','events/obituaries']) {
  const target = path.join(root, route);
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, 'index.html'), html);
}
fs.writeFileSync(path.join(root, '404.html'), html);
fs.writeFileSync(path.join(root, '.nojekyll'), '');
fs.writeFileSync(path.join(root, 'CNAME'), 'peralummoottilkudumbayogam.org\n');
fs.mkdirSync(path.join(root, 'venue/2026/location'), { recursive: true });
fs.writeFileSync(path.join(root, 'venue/2026/location/index.html'), '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=https://maps.app.goo.gl/6v8uFqN1drAvpWYD8"><a href="https://maps.app.goo.gl/6v8uFqN1drAvpWYD8">Open venue location</a>');
