import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { KnowledgeStore, knowledgeChunks } from "../lib/knowledge-store.mjs";

test("stores editable knowledge and seeds the official CIMA+ source", async () => {
  const directory = await mkdtemp(join(tmpdir(), "portfolio-knowledge-"));
  try {
    const store = await KnowledgeStore.open({ path: join(directory, "knowledge.sqlite") });
    const seeded = await store.list();
    assert.equal(seeded.length, 1);
    assert.equal(seeded[0].title, "What is CIMA+?");
    assert.equal(seeded[0].sourceUrl, "https://www.cima.ca/en/about-us/");

    const note = await store.upsert({
      title: "Preferred AI work",
      category: "Career",
      content: "Angad focuses on production RAG systems and applied AI engineering.",
      tags: ["AI", "RAG"],
      visibility: "assistant_only"
    });
    assert.equal((await store.get(note.id)).tags.length, 2);
    assert.equal((await store.list()).length, 2);
    assert.equal(await store.health(), true);

    const document = await store.addDocument({
      originalName: "career-notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Angad builds reliable retrieval systems."),
      text: "Angad builds reliable retrieval systems with grounded evidence and measurable evaluations.",
      title: "Career notes",
      category: "Documents",
      tags: ["career"],
      visibility: "assistant_only"
    });
    assert.equal(document.sourceType, "document");
    assert.equal(document.document.name, "career-notes.txt");
    assert.equal(document.document.size, 40);

    const saved = await store.replaceAll(await store.list());
    assert.ok(saved.some((item) => item.document?.name === "career-notes.txt"));
    assert.equal(await store.remove(note.id), true);
    assert.equal(await store.get(note.id), null);
    store.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("knowledge, settings, and assets survive reopening the database", async () => {
  const directory = await mkdtemp(join(tmpdir(), "portfolio-knowledge-reopen-"));
  const path = join(directory, "knowledge.sqlite");
  try {
    const first = await KnowledgeStore.open({ path });
    await first.addDocument({
      originalName: "resume.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF fake"),
      text: "Angad shipped a bilingual RAG agent.", title: "Résumé", category: "Documents"
    });
    await first.setSetting("portfolio", { identity: { name: "Angad Singh Sodhi" } });
    await first.putAsset("profile-photo", "image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    first.close();

    const second = await KnowledgeStore.open({ path });
    const items = await second.list();
    assert.ok(items.some((item) => item.document?.name === "resume.pdf"));
    assert.equal(items.filter((item) => item.title === "What is CIMA+?").length, 1, "seed must not duplicate");
    assert.equal((await second.getSetting("portfolio")).identity.name, "Angad Singh Sodhi");
    const photo = await second.getAsset("profile-photo");
    assert.equal(photo.mimeType, "image/jpeg");
    assert.deepEqual([...photo.data], [0xff, 0xd8, 0xff, 0xd9]);
    assert.equal(await second.getSetting("missing"), null);
    assert.equal(await second.getAsset("missing"), null);
    second.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("retrieval chunks exclude disabled and private entries", () => {
  const entries = [
    { id: "public", title: "Public fact", category: "General", content: "This can be retrieved.", sourceType: "manual", sourceUrl: "", tags: [], visibility: "public", enabled: true },
    { id: "private", title: "Private fact", category: "General", content: "This must stay private.", sourceType: "manual", sourceUrl: "", tags: [], visibility: "private", enabled: true },
    { id: "disabled", title: "Disabled fact", category: "General", content: "This is disabled.", sourceType: "manual", sourceUrl: "", tags: [], visibility: "assistant_only", enabled: false }
  ];
  const chunks = knowledgeChunks(entries);
  assert.equal(chunks.length, 1);
  assert.match(chunks[0].text, /can be retrieved/);
});

test("updates legacy project links on an already installed site and respects later edits", async () => {
  const directory = await mkdtemp(join(tmpdir(), "portfolio-links-"));
  const store = await KnowledgeStore.open({ path: join(directory, "links.sqlite") });
  try {
    const repo = "https://github.com/sodhi-007/relayquote-sms-agent";
    const live = "https://api-production-7a272805.up.railway.app/docs";
    const seed = { projects: [{ id: "relayquote", name: "RelayQuote", url: live, repositoryUrl: repo }] };
    await store.setSetting("projects.posture-buddy-relayquote", true);
    await store.setSetting("portfolio", { projects: [{ name: "Custom title", url: repo }] });
    const updated = await store.loadPortfolio(seed);
    assert.deepEqual(updated.projects, [{ name: "Custom title", url: live, repositoryUrl: repo }]);
    updated.projects[0].url = "";
    updated.projects[0].repositoryUrl = "";
    await store.setSetting("portfolio", updated);
    assert.deepEqual(await store.loadPortfolio(seed), updated);
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("seeds film photos once without restoring removed photos or replacing an edited bio", async () => {
  const directory = await mkdtemp(join(tmpdir(), "portfolio-film-"));
  const store = await KnowledgeStore.open({ path: join(directory, "film.sqlite") });
  try {
    const original = { projects: [], site: { sectionOrder: ["about", "projects", "contact"] }, identity: { summary: "My own bio" } };
    const album = { camera: null, photos: [{ src: "/media/film-01", alt: "The lake" }] };
    await store.setSetting("portfolio", original);
    const seed = { ...original, photography: album, identity: { summary: "New default" } };
    const installed = await store.loadPortfolio(seed);
    assert.deepEqual(installed.photography, album);
    assert.deepEqual(installed.site.sectionOrder, ["about", "projects", "photography", "contact"]);
    assert.equal(installed.identity.summary, "My own bio");
    installed.photography.photos = [];
    await store.setSetting("portfolio", installed);
    assert.deepEqual(await store.loadPortfolio(seed), installed);
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("installs the Rolleiflex once and preserves the owner's gallery and camera choices", async () => {
  const directory = await mkdtemp(join(tmpdir(), "portfolio-camera-"));
  try {
    const seed = { projects: [], photography: { camera: "/media/film-00", photos: [] } };
    for (const existingCamera of [null, "/media/film-08"]) {
      const store = await KnowledgeStore.open({ path: join(directory, existingCamera ? "custom.sqlite" : "empty.sqlite") });
      try {
        const photos = [{ src: "/media/film-03", alt: "My own caption" }];
        const site = { sectionOrder: ["about", "projects", "contact", "photography"] };
        await store.setSetting("portfolio", { projects: [], site, photography: { camera: existingCamera, photos } });
        await store.setSetting("photography.hobbies-order", true);
        const updated = await store.loadPortfolio(seed);
        assert.deepEqual(updated.photography, { camera: existingCamera || seed.photography.camera, photos });
        assert.deepEqual(updated.site.sectionOrder, ["about", "projects", "photography", "contact"]);
        updated.photography.camera = null;
        updated.site.sectionOrder = site.sectionOrder;
        await store.setSetting("portfolio", updated);
        assert.deepEqual(await store.loadPortfolio(seed), updated);
      } finally {
        store.close();
      }
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("installs the new portfolio projects once while preserving owner edits and removals", async () => {
  const directory = await mkdtemp(join(tmpdir(), "portfolio-projects-"));
  const store = await KnowledgeStore.open({ path: join(directory, "projects.sqlite") });
  try {
    const posture = { id: "posture-buddy", name: "Posture Buddy", url: "https://github.com/sodhi-007/posture-buddy" };
    const relay = { id: "relayquote", name: "RelayQuote", url: "https://github.com/sodhi-007/relayquote-sms-agent" };
    const seed = { projects: [posture, relay, { name: "Seed project" }] };
    const owner = { identity: { name: "Owner" }, projects: [{ name: "My SMS agent", url: relay.url }] };
    await store.setSetting("portfolio", owner);
    const upgraded = await store.loadPortfolio(seed);
    assert.deepEqual(upgraded, { ...owner, projects: [posture, ...owner.projects] });
    assert.deepEqual(await store.getSetting("portfolio"), upgraded);
    await store.setSetting("portfolio", owner);
    assert.deepEqual(await store.loadPortfolio(seed), owner);
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("migrates an existing knowledge database to document support", async () => {
  const directory = await mkdtemp(join(tmpdir(), "portfolio-knowledge-migration-"));
  const path = join(directory, "knowledge.sqlite");
  try {
    const legacy = new DatabaseSync(path);
    legacy.exec(`
      CREATE TABLE knowledge_sources (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, content TEXT NOT NULL,
        source_type TEXT NOT NULL CHECK (source_type IN ('manual', 'web')), source_url TEXT,
        tags TEXT NOT NULL DEFAULT '[]', visibility TEXT NOT NULL, enabled INTEGER NOT NULL,
        content_hash TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, fetched_at TEXT
      ) STRICT;
      INSERT INTO knowledge_sources VALUES ('legacy', 'Legacy note', 'General', 'Existing knowledge remains available.', 'manual', NULL, '[]', 'assistant_only', 1, 'hash', '2026-01-01', '2026-01-01', NULL);
    `);
    legacy.close();
    const store = await KnowledgeStore.open({ path });
    assert.equal((await store.get("legacy")).content, "Existing knowledge remains available.");
    const columns = (await store.client.execute("PRAGMA table_info(knowledge_sources)")).rows.map((column) => column.name);
    assert.ok(columns.includes("document_id"));
    store.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
