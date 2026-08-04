import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);

test("every id queried by the app exists in the document", async () => {
  const [html, app] = await Promise.all([
    readFile(new URL("index.html", root), "utf8"),
    readFile(new URL("src/app.js", root), "utf8"),
  ]);
  const queriedIds = [...app.matchAll(/querySelector\(\"#([^\"]+)\"\)/g)].map(
    (match) => match[1],
  );
  assert.ok(queriedIds.length > 10);
  for (const id of queriedIds) {
    assert.match(html, new RegExp(`id=[\"']${id}[\"']`), `missing #${id}`);
  }
});

test("the page has no outbound script, stylesheet, image, or audio requests", async () => {
  const [html, css] = await Promise.all([
    readFile(new URL("index.html", root), "utf8"),
    readFile(new URL("styles.css", root), "utf8"),
  ]);
  const source = `${html}\n${css}`;
  assert.doesNotMatch(source, /(?:src|href)=[\"']https?:\/\//i);
  assert.doesNotMatch(source, /url\([\"']?https?:\/\//i);
});

test("the upload input only accepts images", async () => {
  const html = await readFile(new URL("index.html", root), "utf8");
  assert.match(html, /id="photoInput"[^>]+accept="image\/\*"/);
});

test("the project ships the local avatar sprite atlas", async () => {
  const [atlas, app] = await Promise.all([
    readFile(new URL("assets/avatar-sprite-atlas-key.png", root)),
    readFile(new URL("src/app.js", root), "utf8"),
  ]);
  assert.deepEqual([...atlas.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(atlas.readUInt32BE(16), 1254);
  assert.equal(atlas.readUInt32BE(20), 1254);
  assert.match(app, /avatar-sprite-atlas-key\.png/);
  assert.match(app, /bodyMarks/);
});
