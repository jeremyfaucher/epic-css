document.querySelectorAll('.mobile-nav').forEach(nav => {
  const breakpoint = getComputedStyle(nav).getPropertyValue('--mobile-nav-breakpoint').trim();
  if (!breakpoint) return;

  const toggle = nav.querySelector('.mobile-nav-toggle');
  const links = toggle && document.getElementById(toggle.getAttribute('aria-controls'));
  if (!links || !nav.contains(links)) return;

  const compact = window.matchMedia(`(max-width: ${breakpoint})`);

  function setOpen(open) {
    links.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
  }

  function syncMenu() {
    const focusWasOnToggle = document.activeElement === toggle;
    const focusWasInLinks = links.contains(document.activeElement);
    toggle.hidden = !compact.matches;
    setOpen(false);
    if (compact.matches && focusWasInLinks) toggle.focus();
    if (!compact.matches && focusWasOnToggle) links.querySelector('a')?.focus();
  }

  nav.classList.add('is-ready');
  syncMenu();
  compact.addEventListener('change', syncMenu);
  toggle.addEventListener('click', () => setOpen(!links.classList.contains('is-open')));

  document.addEventListener('click', event => {
    if (!links.classList.contains('is-open') || toggle.contains(event.target)) return;
    if (links.contains(event.target) && !event.target.closest('a')) return;
    if (links.contains(document.activeElement)) toggle.focus();
    setOpen(false);
  });

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !links.classList.contains('is-open')) return;
    setOpen(false);
    toggle.focus();
  });
});
