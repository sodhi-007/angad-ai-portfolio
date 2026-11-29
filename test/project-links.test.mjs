import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { galleryProjects } from "../lib/project-links.mjs";

test("the gallery prefers live destinations, falls back to repositories, and skips unlinked projects", () => {
  const repo = "https://github.com/sodhi-007/posture-buddy";
  const items = [
    { name: "Live", url: "https://example.org/demo", repositoryUrl: repo },
    { name: "Source", repositoryUrl: repo },
    { name: "Old record", url: repo },
    { name: "Invalid live URL", url: "javascript:void(0)", repositoryUrl: repo },
    { name: "Unlinked" }, { name: "Invalid repository", repositoryUrl: "https://example.org" }
  ];
  assert.deepEqual(galleryProjects(items).map((item) => item.url), [items[0].url, repo, repo, repo]);
});

test("the static hexagons and the seeded gallery use identical direct links", async () => {
  const seed = JSON.parse(await readFile(new URL("../data/portfolio.json", import.meta.url), "utf8"));
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const hrefs = Array.from(html.matchAll(/<a class="project-pair" href="([^"]+)"/g), (match) => match[1]);
  assert.deepEqual(hrefs, galleryProjects(seed.projects).map((item) => item.url));
});
