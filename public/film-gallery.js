// Axial coordinates keep every ring centered even when it contains only a few frames.
function ringPositions(count) {
  const directions = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
  const positions = [];
  for (let radius = 1; positions.length < count; radius++) {
    for (let step = 0; step < radius; step++) {
      for (const side of [0, 3, 1, 4, 2, 5]) {
        if (positions.length === count) return positions;
        const [q, r] = directions[side];
        const [nextQ, nextR] = directions[(side + 1) % 6];
        positions.push([q * (radius - step) + nextQ * step, r * (radius - step) + nextR * step]);
      }
    }
  }
  return positions;
}

export function filmGallery(section) {
  const grid = section.querySelector("[data-film-grid]");
  const dialog = section.querySelector("dialog");
  const previous = section.querySelector("[data-film-prev]");
  const next = section.querySelector("[data-film-next]");
  let album = { photos: [] };
  let page = 0;
  const pageSize = 12;

  function tile(src, label, q, r, radius) {
    const element = document.createElement(src ? "a" : "span");
    element.className = "film-tile";
    element.style.gridColumn = `${2 * q + r + 2 * radius + 1} / span 2`;
    element.style.gridRow = String(r + radius + 1);
    if (src) {
      element.href = src;
      const image = document.createElement("img");
      image.loading = "lazy";
      image.src = src + "?thumb";
      image.alt = label;
      element.append(image);
    } else {
      element.classList.add("camera-placeholder");
      element.setAttribute("aria-hidden", "true");
      const icon = document.createElement("i");
      element.append(icon);
    }
    grid.append(element);
  }

  function draw() {
    grid.replaceChildren();
    const photos = album.photos.slice(page * pageSize, (page + 1) * pageSize);
    const radius = photos.length > 6 ? 2 : 1;
    grid.style.setProperty("--tracks", String(4 * radius + 2));
    tile(album.camera, document.documentElement.lang === "fr" ? "Mon appareil photo argentique" : "My film camera", 0, 0, radius);
    const positions = ringPositions(photos.length);
    photos.forEach((photo, index) => {
      const frame = page * pageSize + index + 1;
      const label = photo.alt.trim() || (document.documentElement.lang === "fr" ? `Photo ${frame}` : `Film photo ${frame}`);
      tile(photo.src, label, ...positions[index], radius);
    });
    section.querySelector("[data-film-pages]").hidden = album.photos.length <= pageSize;
    section.querySelector("[data-film-count]").textContent = `${page + 1} / ${Math.ceil(album.photos.length / pageSize)}`;
    previous.disabled = page === 0;
    next.disabled = (page + 1) * pageSize >= album.photos.length;
  }

  previous.addEventListener("click", () => { page--; draw(); });
  next.addEventListener("click", () => { page++; draw(); });
  grid.addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const label = link.querySelector("img").alt;
    const full = dialog.querySelector("img");
    full.src = link.href;
    full.alt = label;
    dialog.querySelector("figcaption").textContent = label;
    dialog.showModal();
  });
  section.querySelector("[data-film-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => dialog.querySelector("img").removeAttribute("src"));
  return (data) => {
    album = data || { photos: [] };
    page = 0;
    draw();
  };
}
