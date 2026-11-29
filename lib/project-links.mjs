function webUrl(value, base) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value, base);
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return url;
  } catch { /* An empty or malformed destination is omitted from the gallery. */ }
  return null;
}

function githubRepository(value) {
  const url = webUrl(value);
  return url?.hostname === "github.com" && /^\/[\w.-]+\/[\w.-]+\/?$/.test(url.pathname) ? url.href : null;
}

export function galleryProjects(projects) {
  const visible = [];
  for (const project of projects) {
    if (!project?.name) continue;
    const relative = /^(?:\.{1,2}\/|\/(?!\/)|#)/.test(project.url);
    const live = webUrl(project.url, relative ? "https://angad-portfolio.onrender.com/" : undefined);
    // Earlier versions stored repository links in the single website field.
    let destination = live?.hostname === "github.com" ? githubRepository(project.url) : live?.href;
    destination ||= githubRepository(project.repositoryUrl);
    if (destination) visible.push({ ...project, url: destination });
  }
  return visible;
}
