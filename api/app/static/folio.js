const root = document.documentElement;
const theme = document.querySelector('.theme');
root.dataset.theme = localStorage.getItem('folio.theme') ||
  (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
theme.onclick = () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('folio.theme', root.dataset.theme);
};

const toast = document.querySelector('[role=status]');
let hide;
for (const button of document.querySelectorAll('[data-link]')) {
  button.onclick = async () => {
    const url = button.dataset.link;
    try {
      if (navigator.share) return await navigator.share({url});
      await navigator.clipboard.writeText(url);
      toast.textContent = 'Link copied';
      toast.hidden = false;
      clearTimeout(hide);
      hide = setTimeout(() => toast.hidden = true, 2200);
    } catch (err) {
      if (err.name !== 'AbortError') prompt('Copy link', url);
    }
  };
}
