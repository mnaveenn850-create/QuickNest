/* Landing page: fills the [data-icon] placeholders with SVG icons. */
document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = icon(el.dataset.icon); });
