/**
 * Dayro Link (by Dayro) — Landing Page & Public Marketplace Controller
 * Connects directly to live /api/products, /api/suppliers, and /api/auth endpoints.
 */
(function () {
  let activeCategory = '';
  let searchTimer = null;

  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 4200);
  }

  // ---------- Modals ----------
  function openAuthModal(tab = 'login', defaultRole = null) {
    const modal = document.getElementById('auth-modal');
    if (!modal) return;
    modal.classList.add('active');
    switchAuthTab(tab);
    if (tab === 'register' && defaultRole) {
      const roleSelect = document.getElementById('reg-role');
      if (roleSelect) {
        roleSelect.value = defaultRole;
        toggleRoleFields();
      }
    }
  }

  function closeAuthModal() {
    document.getElementById('auth-modal')?.classList.remove('active');
  }

  function openDetailModal(title, html) {
    document.getElementById('detail-modal-title').textContent = title;
    document.getElementById('detail-modal-body').innerHTML = html;
    document.getElementById('detail-modal').classList.add('active');
  }

  function closeDetailModal() {
    document.getElementById('detail-modal')?.classList.remove('active');
  }

  function switchAuthTab(tab) {
    const isLogin = tab === 'login';
    document.getElementById('tab-login').className = isLogin ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary';
    document.getElementById('tab-register').className = !isLogin ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary';
    document.getElementById('form-login').style.display = isLogin ? 'block' : 'none';
    document.getElementById('form-register').style.display = !isLogin ? 'block' : 'none';
    document.getElementById('auth-modal-title').textContent = isLogin ? 'Sign In to Dayro Link' : 'Create a Dayro Link Account';
  }

  function toggleRoleFields() {
    const role = document.getElementById('reg-role')?.value;
    const isRest = role === 'Restaurant';
    document.getElementById('restaurant-fields').style.display = isRest ? 'block' : 'none';
    document.getElementById('supplier-fields').style.display = !isRest ? 'block' : 'none';
  }

  // ---------- Auth Actions ----------
  async function handleLoginSubmit(e) {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    try {
      const res = await API.post('/api/auth/login', { email, password });
      API.setToken(res.token);
      API.setCurrentUser(res.user);
      showToast('Signed in. Opening your workspace...', 'success');
      setTimeout(() => { window.location.href = '/app.html'; }, 600);
    } catch (err) {
      showToast(err.message || 'Sign in failed.', 'error');
    }
  }

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    const role = document.getElementById('reg-role').value;
    const payload = {
      fullName: document.getElementById('reg-fullname').value,
      phone: document.getElementById('reg-phone').value,
      phoneNumber: document.getElementById('reg-phone').value,
      email: document.getElementById('reg-email').value,
      password: document.getElementById('reg-password').value,
      role,
      restaurantName: document.getElementById('reg-rest-name')?.value,
      city: document.getElementById('reg-rest-city')?.value,
      state: role === 'Restaurant'
        ? document.getElementById('reg-rest-state')?.value
        : document.getElementById('reg-supp-state')?.value,
      businessAddress: document.getElementById('reg-rest-address')?.value,
      supplierBusinessName: document.getElementById('reg-supp-name')?.value,
      farmLocation: document.getElementById('reg-supp-location')?.value,
      deliveryCoverage: document.getElementById('reg-supp-coverage')?.value
    };

    try {
      const res = await API.post('/api/auth/register', payload);
      API.setToken(res.token);
      API.setCurrentUser(res.user);
      showToast('Account created! Redirecting to Dayro Link...', 'success');
      setTimeout(() => { window.location.href = '/app.html'; }, 600);
    } catch (err) {
      showToast(err.message || 'Registration failed.', 'error');
    }
  }

  async function quickLogin(roleType) {
    const accounts = {
      restaurant: 'mamacass@livestocklink.ng',
      restaurant2: 'calabarkitchen@livestocklink.ng',
      supplier: 'albarakah@livestocklink.ng',
      supplier2: 'nigervalley@livestocklink.ng',
      admin: 'admin@livestocklink.ng'
    };
    const email = accounts[roleType] || accounts.restaurant;
    try {
      const res = await API.post('/api/auth/login', { email, password: 'Password123!' });
      API.setToken(res.token);
      API.setCurrentUser(res.user);
      showToast(`Signed in as ${res.user.fullName}. Opening workspace...`, 'success');
      setTimeout(() => { window.location.href = '/app.html'; }, 500);
    } catch (err) {
      showToast(`Demo login failed: ${err.message}`, 'error');
    }
  }

  // ---------- Live Public Marketplace ----------
  async function loadPublicProducts() {
    const grid = document.getElementById('landing-product-grid');
    if (!grid) return;

    grid.innerHTML = '<div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div>';

    const params = new URLSearchParams();
    if (activeCategory) params.set('Category', activeCategory);
    const search = document.getElementById('landing-search')?.value.trim();
    if (search) params.set('SearchQuery', search);
    const sort = document.getElementById('landing-sort')?.value;
    if (sort) params.set('SortBy', sort);

    try {
      const products = await API.get(`/api/products?${params.toString()}`);

      // Update hero stat on unfiltered load with smooth count-up
      const statEl = document.getElementById('stat-products');
      if (statEl && !activeCategory && !search) {
        animateCounter(statEl, products.length);
      }

      if (!products.length) {
        grid.innerHTML = `
          <div class="empty-state" style="grid-column: 1 / -1;">
            <strong style="color: var(--text-strong); display: block; margin-bottom: 0.4rem;">No listings match this filter</strong>
            <span>Try clearing your search query or selecting another category.</span>
          </div>`;
        return;
      }

      grid.innerHTML = products.map((p, idx) => {
        const fallback = API.getFallbackImage(p.category);
        const imgUrl = API.sanitizeUrl(p.imageUrl, fallback);
        return `
          <article class="product-card stagger-in" style="--stagger: ${Math.min(idx, 8)};">
            <div class="product-media">
              <img src="${imgUrl}" alt="${API.escapeHtml(p.title)}" loading="lazy" data-fallback="${fallback}">
              <div class="product-media-badges">
                <span class="media-pill">${API.escapeHtml(API.formatCategory(p.category))}</span>
                <span class="media-pill media-pill-gold">${API.escapeHtml(API.formatProductForm(p.productForm))}</span>
              </div>
            </div>
            <div class="product-body">
              <button type="button" class="product-supplier-link" data-supplier-id="${API.escapeHtml(p.supplierProfileId)}">
                ${API.escapeHtml(p.supplierName)} &middot; ${API.escapeHtml(p.supplierState || p.supplierLocation)}
              </button>
              <h3 class="product-title">${API.escapeHtml(p.title)}</h3>
              <p class="product-desc">${API.escapeHtml(p.description)}</p>
              <div class="product-meta">
                <span>MOQ: <strong style="color: var(--text-strong);">${p.minimumOrderQuantity} ${API.escapeHtml(p.unit)}</strong></span>
                <span>Stock: <strong style="color: var(--success);">${p.availableQuantity}</strong></span>
              </div>
              <div class="product-footer">
                <div>
                  <div class="product-price">${API.formatNaira(p.pricePerUnit)}</div>
                  <div class="product-unit">per ${API.escapeHtml(p.unit)}</div>
                </div>
                <div style="display: flex; gap: 0.45rem;">
                  <button type="button" class="btn btn-secondary btn-sm" data-product-detail="${API.escapeHtml(p.id)}">Details</button>
                  <button type="button" class="btn btn-primary btn-sm" data-product-order="${API.escapeHtml(p.id)}">Order</button>
                </div>
              </div>
            </div>
          </article>`;
      }).join('');

      // Attach safe image fallbacks without inline onerror strings
      grid.querySelectorAll('img[data-fallback]').forEach((img) => {
        img.addEventListener('error', function onErr() {
          img.removeEventListener('error', onErr);
          img.src = img.dataset.fallback;
        });
      });
    } catch (err) {
      grid.innerHTML = `<div class="error-state" style="grid-column: 1 / -1;">Unable to load marketplace listings: ${API.escapeHtml(err.message)}</div>`;
    }
  }

  async function openPublicProductDetail(productId) {
    openDetailModal('Product Details', '<div class="skeleton" style="height: 240px;"></div>');
    try {
      const p = await API.get(`/api/products/${productId}`);
      const fallback = API.getFallbackImage(p.category);
      const imgUrl = API.sanitizeUrl(p.imageUrl, fallback);
      const html = `
        <div style="border-radius: var(--radius-md); overflow: hidden; aspect-ratio: 16 / 9; margin-bottom: 1.25rem; background: var(--surface-subtle);">
          <img src="${imgUrl}" alt="${API.escapeHtml(p.title)}" style="width: 100%; height: 100%; object-fit: cover;" data-fallback="${fallback}">
        </div>
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap;">
          <div>
            <span class="badge badge-dispatched">${API.escapeHtml(API.formatCategory(p.category))} &middot; ${API.escapeHtml(API.formatProductForm(p.productForm))}</span>
            <h4 style="font-size: 1.35rem; margin-top: 0.6rem; color: var(--text-strong);">${API.escapeHtml(p.title)}</h4>
          </div>
          <div style="text-align: right;">
            <div class="product-price" style="font-size: 1.5rem;">${API.formatNaira(p.pricePerUnit)}</div>
            <div class="product-unit">per ${API.escapeHtml(p.unit)}</div>
          </div>
        </div>
        <p style="margin-top: 0.9rem; font-size: 0.92rem; color: var(--text-muted);">${API.escapeHtml(p.description)}</p>
        <div class="order-summary-box" style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.85rem; font-size: 0.85rem;">
          <div><span style="color: var(--text-subtle); display: block;">Verified Supplier</span><strong>${API.escapeHtml(p.supplierName)}</strong></div>
          <div><span style="color: var(--text-subtle); display: block;">Origin</span><strong>${API.escapeHtml(p.supplierLocation || p.supplierState)}</strong></div>
          <div><span style="color: var(--text-subtle); display: block;">Minimum Order</span><strong>${p.minimumOrderQuantity} ${API.escapeHtml(p.unit)}</strong></div>
          <div><span style="color: var(--text-subtle); display: block;">Available Stock</span><strong style="color: var(--success);">${p.availableQuantity} ${API.escapeHtml(p.unit)}</strong></div>
          <div style="grid-column: 1 / -1;"><span style="color: var(--text-subtle); display: block;">Delivery Coverage</span><strong>${API.escapeHtml(p.deliveryCoverage)}</strong></div>
        </div>
        <div style="display: flex; justify-content: flex-end; gap: 0.65rem; margin-top: 1.25rem;">
          <button type="button" class="btn btn-secondary" data-supplier-id="${API.escapeHtml(p.supplierProfileId)}">View Supplier</button>
          <button type="button" class="btn btn-primary" data-product-order="${API.escapeHtml(p.id)}">Start Bulk Order</button>
        </div>`;
      openDetailModal(p.title, html);
      const modalImg = document.querySelector('#detail-modal-body img[data-fallback]');
      if (modalImg) {
        modalImg.addEventListener('error', () => { modalImg.src = modalImg.dataset.fallback; }, { once: true });
      }
    } catch (err) {
      openDetailModal('Product Details', `<div class="error-state">${API.escapeHtml(err.message)}</div>`);
    }
  }

  async function loadPublicSuppliers() {
    const grid = document.getElementById('landing-supplier-grid');
    if (!grid) return;
    try {
      const suppliers = await API.get('/api/suppliers');
      const statEl = document.getElementById('stat-suppliers');
      if (statEl) animateCounter(statEl, suppliers.length);

      if (!suppliers.length) {
        grid.innerHTML = '<div class="empty-state" style="grid-column: 1 / -1;">No verified suppliers available yet.</div>';
        return;
      }

      grid.innerHTML = suppliers.map((s) => `
        <article class="supplier-card">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.75rem;">
            <span class="verified-tag">Verified Producer</span>
            <span style="font-size: 0.78rem; color: var(--text-subtle); font-weight: 600;">${s.productCount} Active Listing${s.productCount === 1 ? '' : 's'}</span>
          </div>
          <div>
            <h3 style="font-size: 1.15rem; font-weight: 700; color: var(--text-strong); letter-spacing: -0.02em;">${API.escapeHtml(s.businessName)}</h3>
            <div style="font-size: 0.82rem; color: var(--text-subtle); margin-top: 0.25rem;">${API.escapeHtml(s.farmLocation)} &middot; ${API.escapeHtml(s.state)}</div>
          </div>
          <p style="font-size: 0.86rem; color: var(--text-muted); flex: 1;">${API.escapeHtml(s.description)}</p>
          <div style="font-size: 0.8rem; color: var(--text-muted); padding-top: 0.75rem; border-top: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; gap: 0.75rem;">
            <span>Coverage: <strong style="color: var(--text);">${API.escapeHtml(s.deliveryCoverage)}</strong></span>
            <button type="button" class="btn btn-secondary btn-sm" data-supplier-id="${API.escapeHtml(s.id)}">Profile</button>
          </div>
        </article>`).join('');
    } catch (err) {
      grid.innerHTML = `<div class="error-state" style="grid-column: 1 / -1;">Unable to load suppliers: ${API.escapeHtml(err.message)}</div>`;
    }
  }

  async function openSupplierProfile(supplierId) {
    openDetailModal('Supplier Profile', '<div class="skeleton" style="height: 200px;"></div>');
    try {
      const s = await API.get(`/api/suppliers/${supplierId}`);
      const productsHtml = (s.products || []).length
        ? s.products.map((p) => `
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: 0.8rem 0; border-bottom: 1px solid var(--border);">
              <div>
                <div style="font-weight: 600; color: var(--text-strong); font-size: 0.9rem;">${API.escapeHtml(p.title)}</div>
                <div style="font-size: 0.78rem; color: var(--text-subtle);">${API.escapeHtml(API.formatCategory(p.category))} &middot; MOQ ${p.minimumOrderQuantity} ${API.escapeHtml(p.unit)} &middot; Stock ${p.availableQuantity}</div>
              </div>
              <div style="display: flex; align-items: center; gap: 0.75rem;">
                <strong class="tabular-nums">${API.formatNaira(p.pricePerUnit)}</strong>
                <button type="button" class="btn btn-primary btn-sm" data-product-order="${API.escapeHtml(p.id)}">Order</button>
              </div>
            </div>`).join('')
        : '<div class="empty-state" style="padding: 1.5rem;">No active listings from this supplier.</div>';

      openDetailModal(s.businessName, `
        <span class="verified-tag">Verified Dayro Link Producer</span>
        <p style="margin-top: 0.9rem; font-size: 0.92rem; color: var(--text-muted);">${API.escapeHtml(s.description)}</p>
        <div class="order-summary-box" style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; font-size: 0.85rem;">
          <div><span style="color: var(--text-subtle); display: block;">Location</span><strong>${API.escapeHtml(s.farmLocation)}</strong></div>
          <div><span style="color: var(--text-subtle); display: block;">State</span><strong>${API.escapeHtml(s.state)}</strong></div>
          <div style="grid-column: 1 / -1;"><span style="color: var(--text-subtle); display: block;">Delivery Coverage</span><strong>${API.escapeHtml(s.deliveryCoverage)}</strong></div>
        </div>
        <h4 style="font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-subtle); margin: 1.25rem 0 0.5rem;">Active Wholesale Catalog</h4>
        <div>${productsHtml}</div>`);
    } catch (err) {
      openDetailModal('Supplier Profile', `<div class="error-state">${API.escapeHtml(err.message)}</div>`);
    }
  }

  function handleOrderIntent(productId) {
    closeDetailModal();
    const user = API.getCurrentUser();
    if (user && API.getToken()) {
      window.location.href = `/app.html?order=${encodeURIComponent(productId)}`;
    } else {
      showToast('Sign in or register as a commercial buyer to place a bulk order.', 'info');
      openAuthModal('login');
    }
  }

  // ---------- Scroll Reveals, Count-Up, Spotlight & Subtle Parallax ----------
  function animateCounter(el, target) {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !target || target <= 0) {
      el.textContent = String(target);
      return;
    }
    const duration = 650;
    const start = performance.now();
    function step(now) {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = String(Math.round(eased * target));
      if (progress < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function initMotion() {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const reveals = document.querySelectorAll('.reveal');

    if (prefersReduced || !('IntersectionObserver' in window)) {
      reveals.forEach((el) => el.classList.add('is-visible'));
    } else {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12 });
      reveals.forEach((el) => io.observe(el));
    }

    // Subtle cursor spotlight on dark Trust cards
    if (!prefersReduced) {
      document.querySelectorAll('.trust-card').forEach((card) => {
        card.addEventListener('pointermove', (e) => {
          const rect = card.getBoundingClientRect();
          card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
          card.style.setProperty('--my', `${e.clientY - rect.top}px`);
        });
      });
    }

    // Navbar scroll elevation, scroll progress bar & optional subtle hero parallax
    const navbar = document.getElementById('site-navbar');
    const heroMedia = document.getElementById('hero-parallax-media');
    const progressEl = document.getElementById('scroll-progress');
    let ticking = false;

    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const y = window.scrollY;
        if (navbar) navbar.classList.toggle('is-scrolled', y > 24);
        if (progressEl) {
          const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
          progressEl.style.transform = `scaleX(${Math.min(y / maxScroll, 1)})`;
        }
        if (heroMedia && !prefersReduced && y < 900) {
          heroMedia.style.transform = `translate3d(0, ${Math.round(y * 0.16)}px, 0)`;
        }
        ticking = false;
      });
    }, { passive: true });
  }

  // ---------- Bootstrap ----------
  document.addEventListener('DOMContentLoaded', () => {
    const yearEl = document.getElementById('footer-year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    // If user is already logged in, surface direct workspace CTA
    const user = API.getCurrentUser();
    if (user && API.getToken()) {
      const navActions = document.getElementById('nav-auth-actions');
      if (navActions) {
        document.getElementById('btn-nav-login')?.remove();
        document.getElementById('btn-nav-register')?.remove();
        const dashLink = document.createElement('a');
        dashLink.href = '/app.html';
        dashLink.className = 'btn btn-primary btn-sm';
        dashLink.textContent = `Open Workspace (${user.role})`;
        navActions.appendChild(dashLink);
      }
    }

    // Wire buttons & forms
    document.getElementById('btn-nav-login')?.addEventListener('click', () => openAuthModal('login'));
    document.getElementById('btn-nav-register')?.addEventListener('click', () => openAuthModal('register', 'Restaurant'));
    document.getElementById('btn-hero-supplier')?.addEventListener('click', () => openAuthModal('register', 'Supplier'));
    document.getElementById('btn-onboard-buyer')?.addEventListener('click', () => openAuthModal('register', 'Restaurant'));
    document.getElementById('btn-onboard-supplier')?.addEventListener('click', () => openAuthModal('register', 'Supplier'));
    document.getElementById('btn-final-register')?.addEventListener('click', () => openAuthModal('register', 'Restaurant'));
    document.getElementById('btn-final-login')?.addEventListener('click', () => openAuthModal('login'));

    document.getElementById('btn-close-auth')?.addEventListener('click', closeAuthModal);
    document.getElementById('btn-close-detail')?.addEventListener('click', closeDetailModal);
    document.getElementById('tab-login')?.addEventListener('click', () => switchAuthTab('login'));
    document.getElementById('tab-register')?.addEventListener('click', () => switchAuthTab('register'));
    document.getElementById('reg-role')?.addEventListener('change', toggleRoleFields);
    document.getElementById('form-login')?.addEventListener('submit', handleLoginSubmit);
    document.getElementById('form-register')?.addEventListener('submit', handleRegisterSubmit);

    // Close modals on backdrop click or Escape
    ['auth-modal', 'detail-modal'].forEach((id) => {
      document.getElementById(id)?.addEventListener('click', (e) => {
        if (e.target.id === id) e.currentTarget.classList.remove('active');
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeAuthModal();
        closeDetailModal();
      }
    });

    // Category tabs
    document.getElementById('landing-category-tabs')?.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-cat]');
      if (!chip) return;
      activeCategory = chip.dataset.cat;
      document.querySelectorAll('#landing-category-tabs .chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      loadPublicProducts();
    });

    // Category bento jump tiles
    document.querySelectorAll('[data-category-jump]').forEach((tile) => {
      tile.addEventListener('click', () => {
        activeCategory = tile.dataset.categoryJump;
        document.querySelectorAll('#landing-category-tabs .chip').forEach((c) => {
          c.classList.toggle('active', c.dataset.cat === activeCategory);
        });
        document.getElementById('marketplace')?.scrollIntoView({ behavior: 'smooth' });
        loadPublicProducts();
      });
    });

    // Search & sort
    document.getElementById('landing-search')?.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadPublicProducts, 260);
    });
    document.getElementById('landing-sort')?.addEventListener('change', loadPublicProducts);

    // Event delegation for product detail, supplier profile, order intent, quick login
    document.addEventListener('click', (e) => {
      const prodBtn = e.target.closest('[data-product-detail]');
      if (prodBtn) {
        openPublicProductDetail(prodBtn.dataset.productDetail);
        return;
      }
      const orderBtn = e.target.closest('[data-product-order]');
      if (orderBtn) {
        handleOrderIntent(orderBtn.dataset.productOrder);
        return;
      }
      const suppBtn = e.target.closest('[data-supplier-id]');
      if (suppBtn) {
        openSupplierProfile(suppBtn.dataset.supplierId);
        return;
      }
      const demoBtn = e.target.closest('[data-quick-login]');
      if (demoBtn) {
        quickLogin(demoBtn.dataset.quickLogin);
      }
    });

    initMotion();
    loadPublicProducts();
    loadPublicSuppliers();
  });
})();
