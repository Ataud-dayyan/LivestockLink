/**
 * Dayro Link (by Dayro) — B2B Workspace Application
 */

let currentUser = null;
let currentView = '';

// Initialize Portal
document.addEventListener('DOMContentLoaded', async () => {
  currentUser = API.getCurrentUser();
  const token = API.getToken();

  if (!currentUser || !token) {
    window.location.href = '/index.html';
    return;
  }

  // Set user info in sidebar
  document.getElementById('user-display-name').innerText = currentUser.fullName;
  document.getElementById('user-display-role').innerText = currentUser.role;
  document.getElementById('user-display-profile').innerText = currentUser.profileName || currentUser.email;
  document.getElementById('portal-role-badge').innerText = currentUser.role;

  // Wire collapsible sidebar (desktop collapse rail + mobile slide-over drawer)
  const appContainer = document.querySelector('.app-container');
  const sidebar = document.getElementById('app-sidebar');
  const sidebarToggleBtn = document.getElementById('btn-mobile-sidebar');

  // Restore saved desktop collapse preference
  try {
    if (window.innerWidth > 1024 && localStorage.getItem('dayro_sidebar_collapsed') === 'true') {
      appContainer?.classList.add('sidebar-collapsed');
      sidebarToggleBtn?.setAttribute('aria-expanded', 'false');
    }
  } catch { /* ignore */ }

  sidebarToggleBtn?.addEventListener('click', () => {
    if (window.innerWidth <= 1024) {
      const isOpen = sidebar.classList.toggle('is-open');
      sidebarToggleBtn.setAttribute('aria-expanded', String(isOpen));
    } else {
      const isCollapsed = appContainer.classList.toggle('sidebar-collapsed');
      sidebarToggleBtn.setAttribute('aria-expanded', String(!isCollapsed));
      try {
        localStorage.setItem('dayro_sidebar_collapsed', String(isCollapsed));
      } catch { /* ignore */ }
    }
  });

  // Wire notifications popover
  const notifBtn = document.getElementById('btn-notif');
  const notifPopover = document.getElementById('notif-popover');
  notifBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = notifPopover.classList.toggle('open');
    notifBtn.setAttribute('aria-expanded', String(isOpen));
  });
  document.addEventListener('click', (e) => {
    if (notifPopover && !notifPopover.contains(e.target) && e.target !== notifBtn) {
      notifPopover.classList.remove('open');
      notifBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  // Close modal on backdrop click or Escape
  document.getElementById('app-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'app-modal') closeAppModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAppModal();
  });

  // Build sidebar navigation based on role
  buildSidebarNav(currentUser.role);

  // Populate unread notifications bell from persistent /api/notifications API
  loadNotifications();

  // Set default view
  if (currentUser.role === 'Restaurant') {
    navigateTo('restaurant-catalogue');
    const urlOrderProductId = new URLSearchParams(window.location.search).get('order');
    if (urlOrderProductId) {
      setTimeout(() => openOrderModal(urlOrderProductId), 350);
    }
  } else if (currentUser.role === 'Supplier') {
    navigateTo('supplier-dashboard');
  } else if (currentUser.role === 'Admin') {
    navigateTo('admin-dashboard');
  }
});

// Build Sidebar Navigation
function buildSidebarNav(role) {
  const navContainer = document.getElementById('sidebar-nav-items');
  navContainer.innerHTML = '';

  let links = [];

  if (role === 'Restaurant') {
    links = [
      { id: 'restaurant-catalogue', icon: '◈', label: 'Marketplace' },
      { id: 'restaurant-dashboard', icon: '◫', label: 'Buyer Dashboard' },
      { id: 'restaurant-orders', icon: '◷', label: 'Orders & Delivery Tracking' },
      { id: 'notifications', icon: '◔', label: 'Notifications' },
      { id: 'account-settings', icon: '⚙', label: 'Account & Preferences' }
    ];
  } else if (role === 'Supplier') {
    links = [
      { id: 'supplier-dashboard', icon: '◫', label: 'Supplier Dashboard' },
      { id: 'supplier-orders', icon: '◷', label: 'Incoming Orders & Dispatch' },
      { id: 'supplier-products', icon: '◈', label: 'Inventory & Listings' },
      { id: 'notifications', icon: '◔', label: 'Notifications' },
      { id: 'account-settings', icon: '⚙', label: 'Account & Preferences' }
    ];
  } else if (role === 'Admin') {
    links = [
      { id: 'admin-dashboard', icon: '◫', label: 'Command Centre' },
      { id: 'admin-orders', icon: '◷', label: 'All Orders' },
      { id: 'admin-disputes', icon: '△', label: 'Disputes Center' },
      { id: 'admin-suppliers', icon: '◈', label: 'Suppliers Directory' },
      { id: 'admin-restaurants', icon: '◎', label: 'Buyers Directory' },
      { id: 'notifications', icon: '◔', label: 'Notifications' },
      { id: 'account-settings', icon: '⚙', label: 'Account & Preferences' }
    ];
  }

  links.forEach(item => {
    const btn = document.createElement('button');
    btn.className = 'sidebar-btn';
    btn.id = `nav-${item.id}`;
    btn.title = item.label;
    btn.innerHTML = `<span aria-hidden="true">${item.icon}</span> <span>${item.label}</span>`;
    btn.onclick = () => {
      document.getElementById('app-sidebar')?.classList.remove('is-open');
      navigateTo(item.id);
    };
    navContainer.appendChild(btn);
  });
}

// Navigation Controller
function navigateTo(viewId) {
  currentView = viewId;

  // Update active sidebar button
  document.querySelectorAll('.sidebar-btn').forEach(btn => btn.classList.remove('active'));
  const activeBtn = document.getElementById(`nav-${viewId}`);
  if (activeBtn) activeBtn.classList.add('active');

  const container = document.getElementById('main-content');
  container.innerHTML = `
    <div class="metrics-grid">
      <div class="skeleton" style="height: 110px;"></div>
      <div class="skeleton" style="height: 110px;"></div>
      <div class="skeleton" style="height: 110px;"></div>
    </div>
    <div class="skeleton" style="height: 280px;"></div>`;

  // Keep unread bell synced on every view transition
  if (typeof loadNotifications === 'function') {
    loadNotifications();
  }

  switch (viewId) {
    // Restaurant Views
    case 'restaurant-dashboard':
      renderRestaurantDashboard();
      break;
    case 'restaurant-catalogue':
      renderRestaurantCatalogue();
      break;
    case 'restaurant-orders':
      renderRestaurantOrders();
      break;

    // Supplier Views
    case 'supplier-dashboard':
      renderSupplierDashboard();
      break;
    case 'supplier-orders':
      renderSupplierOrders();
      break;
    case 'supplier-products':
      renderSupplierProducts();
      break;

    // Admin Views
    case 'admin-dashboard':
      renderAdminDashboard();
      break;
    case 'admin-orders':
      renderAdminOrders();
      break;
    case 'admin-disputes':
      renderAdminDisputes();
      break;
    case 'admin-suppliers':
      renderAdminSuppliers();
      break;
    case 'admin-restaurants':
      renderAdminRestaurants();
      break;

    // Shared Notifications Archive & Account Settings
    case 'notifications':
      renderNotificationsView();
      break;
    case 'account-settings':
      renderAccountSettings();
      break;

    default:
      container.innerHTML = '<div class="empty-state">View not found.</div>';
  }
}

// ==========================================
// TOAST & MODAL HELPERS
// ==========================================
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 4000);
  if ((type === 'success' || type === 'info') && typeof loadNotifications === 'function') {
    loadNotifications();
  }
}

function openAppModal(title, contentHtml) {
  document.getElementById('app-modal-title').innerText = title;
  document.getElementById('app-modal-body').innerHTML = contentHtml;
  document.getElementById('app-modal').classList.add('active');
}

function closeAppModal() {
  document.getElementById('app-modal').classList.remove('active');
}

// Helper to switch demo accounts instantly
async function switchDemoAccount(email) {
  if (!email) return;
  try {
    const res = await API.post('/api/auth/login', {
      email: email,
      password: 'Password123!'
    });
    API.setToken(res.token);
    API.setCurrentUser(res.user);
    showToast(`Switched account to: ${res.user.fullName} (${res.user.role})`, 'success');
    setTimeout(() => window.location.reload(), 600);
  } catch (err) {
    showToast(`Failed to switch: ${err.message}`, 'error');
  }
}

// ==========================================
// RESTAURANT BUYER VIEWS
// ==========================================

// 1. Restaurant Dashboard
async function renderRestaurantDashboard() {
  const container = document.getElementById('main-content');
  try {
    const orders = await API.get('/api/orders/restaurant');

    const totalOrders = orders.length;
    const completedOrders = orders.filter(o => o.status === 'Completed');
    const totalSpent = completedOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const activeOrders = orders.filter(o => ['Submitted', 'Accepted', 'Dispatched'].includes(o.status));

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Restaurant Buyer Dashboard</h1>
          <div class="page-subtitle">Welcome back, ${API.escapeHtml(currentUser.profileName || currentUser.fullName)}</div>
        </div>
        <button class="btn btn-primary" onclick="navigateTo('restaurant-catalogue')">
          🛒 Browse Marketplace
        </button>
      </div>

      <div class="metrics-grid">
        <div class="metric-card">
          <div class="metric-label">Active Orders</div>
          <div class="metric-value">${activeOrders.length}</div>
          <div class="metric-sub">In review, preparation, or transit</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Completed Deliveries</div>
          <div class="metric-value">${completedOrders.length}</div>
          <div class="metric-sub">Confirmed kitchen receipts</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Total Spend (Completed)</div>
          <div class="metric-value">${API.formatNaira(totalSpent)}</div>
          <div class="metric-sub">Across ${completedOrders.length} fulfilled orders</div>
        </div>
      </div>

      <div class="page-header" style="margin-top: 2rem;">
        <h2 style="font-size: 1.25rem; font-weight: 700;">Recent Order Requests</h2>
        <button class="btn btn-secondary btn-sm" onclick="navigateTo('restaurant-orders')">View All Orders</button>
      </div>

      <div class="table-card">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Order Number</th>
                <th>Product</th>
                <th>Supplier</th>
                <th>Quantity</th>
                <th>Total Value</th>
                <th>Delivery Date</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${orders.length === 0 ? `
                <tr><td colspan="8" class="empty-state">No orders placed yet. Browse the catalogue to order!</td></tr>
              ` : orders.slice(0, 5).map(o => `
                <tr>
                  <td><strong>${API.escapeHtml(o.orderNumber)}</strong></td>
                  <td>${API.escapeHtml(o.productTitle)}</td>
                  <td>${API.escapeHtml(o.supplierName)}</td>
                  <td>${o.quantity} ${API.escapeHtml(o.unit)}</td>
                  <td><strong>${API.formatNaira(o.totalAmount)}</strong></td>
                  <td>${API.formatDate(o.preferredDeliveryDate)}</td>
                  <td><span class="badge badge-${o.status.toLowerCase()}">${API.escapeHtml(o.status)}</span></td>
                  <td>
                    <button class="btn btn-secondary btn-sm" onclick="viewOrderDetails('${o.id}')">Details</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><div class="empty-desc">${API.escapeHtml(err.message)}</div></div>`;
  }
}

// 2. Restaurant Catalogue View
let currentCatalogueFilter = {
  category: '',
  search: '',
  form: '',
  sort: ''
};

async function renderRestaurantCatalogue() {
  const container = document.getElementById('main-content');
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Livestock & Protein Catalogue</h1>
        <div class="page-subtitle">Verified Nigerian poultry farms, catfish hatcheries, and meat processors</div>
      </div>
    </div>

    <!-- Search & Filter Controls -->
    <div class="filter-bar">
      <input type="text" id="catalogue-search" class="search-input" placeholder="Search broilers, catfish, beef cuts, goats..." value="${currentCatalogueFilter.search}">
      
      <select id="catalogue-category" class="filter-select">
        <option value="">All Categories</option>
        <option value="Poultry" ${currentCatalogueFilter.category === 'Poultry' ? 'selected' : ''}>Poultry (Broilers, Layers)</option>
        <option value="CattleBeef" ${currentCatalogueFilter.category === 'CattleBeef' ? 'selected' : ''}>Cattle / Beef</option>
        <option value="GoatsSheep" ${currentCatalogueFilter.category === 'GoatsSheep' ? 'selected' : ''}>Goats & Sheep (Ram)</option>
        <option value="CatfishFish" ${currentCatalogueFilter.category === 'CatfishFish' ? 'selected' : ''}>Catfish & Aquaculture</option>
        <option value="OtherLivestock" ${currentCatalogueFilter.category === 'OtherLivestock' ? 'selected' : ''}>Other Livestock</option>
      </select>

      <select id="catalogue-form" class="filter-select">
        <option value="">All Product Forms</option>
        <option value="LiveAnimal" ${currentCatalogueFilter.form === 'LiveAnimal' ? 'selected' : ''}>Live Animal</option>
        <option value="ProcessedMeat" ${currentCatalogueFilter.form === 'ProcessedMeat' ? 'selected' : ''}>Processed Meat</option>
        <option value="CleanedFish" ${currentCatalogueFilter.form === 'CleanedFish' ? 'selected' : ''}>Cleaned Fish</option>
        <option value="SmokedDried" ${currentCatalogueFilter.form === 'SmokedDried' ? 'selected' : ''}>Smoked / Dried</option>
        <option value="PackagedCuts" ${currentCatalogueFilter.form === 'PackagedCuts' ? 'selected' : ''}>Packaged Cuts</option>
      </select>

      <select id="catalogue-sort" class="filter-select">
        <option value="">Sort: Newest First</option>
        <option value="price_asc" ${currentCatalogueFilter.sort === 'price_asc' ? 'selected' : ''}>Price: Low to High</option>
        <option value="price_desc" ${currentCatalogueFilter.sort === 'price_desc' ? 'selected' : ''}>Price: High to Low</option>
        <option value="name" ${currentCatalogueFilter.sort === 'name' ? 'selected' : ''}>Alphabetical</option>
      </select>

      <button class="btn btn-primary btn-sm" onclick="applyCatalogueFilters()">Filter</button>
      <button class="btn btn-secondary btn-sm" onclick="resetCatalogueFilters()">Reset</button>
    </div>

    <!-- Product Grid -->
    <div id="product-grid-container" class="product-grid">
      <div style="grid-column: 1/-1; text-align: center; padding: 2rem;">Loading products...</div>
    </div>
  `;

  // Attach search on Enter key
  document.getElementById('catalogue-search').addEventListener('keyup', (e) => {
    if (e.key === 'Enter') applyCatalogueFilters();
  });

  await loadCatalogueProducts();
}

async function applyCatalogueFilters() {
  currentCatalogueFilter.search = document.getElementById('catalogue-search').value.trim();
  currentCatalogueFilter.category = document.getElementById('catalogue-category').value;
  currentCatalogueFilter.form = document.getElementById('catalogue-form').value;
  currentCatalogueFilter.sort = document.getElementById('catalogue-sort').value;
  await loadCatalogueProducts();
}

function resetCatalogueFilters() {
  currentCatalogueFilter = { category: '', search: '', form: '', sort: '' };
  document.getElementById('catalogue-search').value = '';
  document.getElementById('catalogue-category').value = '';
  document.getElementById('catalogue-form').value = '';
  document.getElementById('catalogue-sort').value = '';
  loadCatalogueProducts();
}

async function loadCatalogueProducts() {
  const grid = document.getElementById('product-grid-container');
  try {
    let queryParams = [];
    if (currentCatalogueFilter.category) queryParams.push(`Category=${currentCatalogueFilter.category}`);
    if (currentCatalogueFilter.form) queryParams.push(`ProductForm=${currentCatalogueFilter.form}`);
    if (currentCatalogueFilter.search) queryParams.push(`SearchQuery=${encodeURIComponent(currentCatalogueFilter.search)}`);
    if (currentCatalogueFilter.sort) queryParams.push(`SortBy=${currentCatalogueFilter.sort}`);

    const queryString = queryParams.length > 0 ? `?${queryParams.join('&')}` : '';
    const products = await API.get(`/api/products${queryString}`);

    if (products.length === 0) {
      grid.innerHTML = `
        <div style="grid-column: 1/-1;" class="empty-state">
          <div class="empty-icon">🔍</div>
          <div class="empty-title">No listings match your filter criteria</div>
          <div class="empty-desc">Try resetting filters or searching with different keywords.</div>
          <button class="btn btn-secondary btn-sm" onclick="resetCatalogueFilters()">Clear Filters</button>
        </div>
      `;
      return;
    }

    grid.innerHTML = products.map((p, idx) => {
      const fallback = API.getFallbackImage(p.category);
      const imgSrc = API.sanitizeUrl(p.imageUrl, fallback);
      return `
      <article class="product-card stagger-in" style="--stagger: ${Math.min(idx, 8)};">
        <div class="product-media">
          <img src="${imgSrc}" alt="${API.escapeHtml(p.title)}" loading="lazy" data-fallback="${fallback}">
          <div class="product-media-badges">
            <span class="media-pill">${API.escapeHtml(API.formatCategory(p.categoryName || p.category))}</span>
            <span class="media-pill media-pill-gold">${API.escapeHtml(API.formatProductForm(p.productFormName || p.productForm))}</span>
          </div>
        </div>
        <div class="product-body">
          <button type="button" class="product-supplier-link" onclick="openPortalSupplierProfile('${API.escapeHtml(p.supplierProfileId)}')">
            ${API.escapeHtml(p.supplierName)} &middot; ${API.escapeHtml(p.supplierState)}
          </button>
          <h3 class="product-title">${API.escapeHtml(p.title)}</h3>
          <p class="product-desc">${API.escapeHtml(p.description || '')}</p>
          <div class="product-meta">
            <span>MOQ: <strong style="color: var(--text-strong);">${p.minimumOrderQuantity} ${API.escapeHtml(p.unit)}</strong></span>
            <span>Stock: <strong style="color: var(--success);">${p.availableQuantity}</strong></span>
          </div>
          <div style="font-size: 0.76rem; color: var(--text-subtle); margin-top: 0.6rem;">
            Coverage: ${API.escapeHtml(p.deliveryCoverage)}
          </div>
          <div class="product-footer">
            <div>
              <div class="product-price">${API.formatNaira(p.pricePerUnit)}</div>
              <div class="product-unit">per ${API.escapeHtml(p.unit)}</div>
            </div>
            <button type="button" class="btn btn-primary btn-sm" onclick="openOrderModal('${API.escapeHtml(p.id)}')">
              Bulk Order
            </button>
          </div>
        </div>
      </article>
    `;
    }).join('');

    grid.querySelectorAll('img[data-fallback]').forEach(img => {
      img.addEventListener('error', function onErr() {
        img.removeEventListener('error', onErr);
        img.src = img.dataset.fallback;
      });
    });
  } catch (err) {
    grid.innerHTML = `<div style="grid-column: 1/-1;" class="empty-state"><div class="empty-desc">${API.escapeHtml(err.message)}</div></div>`;
  }
}

// 3. Product Details & Order Placement Modal
async function openOrderModal(productId) {
  try {
    const product = await API.get(`/api/products/${productId}`);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const minDateStr = tomorrow.toISOString().split('T')[0];

    const fallbackImg = API.getFallbackImage(product.category);
    const contentHtml = `
      <div style="display: flex; gap: 1.25rem; margin-bottom: 1.25rem; flex-wrap: wrap;">
        <img src="${API.sanitizeUrl(product.imageUrl, fallbackImg)}" style="width: 140px; height: 110px; object-fit: cover; border-radius: var(--radius-sm);" onerror="this.src='${fallbackImg}'">
        <div style="flex: 1;">
          <h4 style="font-size: 1.15rem; font-weight: 700; margin-bottom: 0.25rem;">${API.escapeHtml(product.title)}</h4>
          <div style="font-size: 0.85rem; color: var(--slate-600); margin-bottom: 0.25rem;">Supplier: <strong>${API.escapeHtml(product.supplierName)}</strong></div>
          <div style="font-size: 0.85rem; color: var(--slate-600); margin-bottom: 0.5rem;">Farm: ${API.escapeHtml(product.supplierLocation)}, ${API.escapeHtml(product.supplierState)}</div>
          <div style="font-size: 1.3rem; font-weight: 800; color: var(--primary);">
            ${API.formatNaira(product.pricePerUnit)} <span style="font-size: 0.85rem; font-weight: normal; color: var(--slate-500);">per ${API.escapeHtml(product.unit)}</span>
          </div>
        </div>
      </div>

      <div style="background: var(--slate-50); padding: 0.85rem; border-radius: var(--radius-sm); border: 1px solid var(--slate-200); margin-bottom: 1.25rem; font-size: 0.85rem; color: var(--slate-600);">
        ${API.escapeHtml(product.description)}
        <div style="margin-top: 0.5rem; font-weight: 600; color: var(--slate-700);">
          Delivery Coverage: ${API.escapeHtml(product.deliveryCoverage)}
        </div>
      </div>

      <form id="submit-order-form" onsubmit="handleOrderSubmission(event, '${product.id}', ${product.pricePerUnit})">
        <div class="form-row">
          <div class="form-col form-group">
            <label class="form-label">Order Quantity (${product.unit})</label>
            <input type="number" id="order-qty" class="form-control" 
              value="${product.minimumOrderQuantity}" 
              min="${product.minimumOrderQuantity}" 
              max="${product.availableQuantity}" 
              oninput="updateOrderCalculator(${product.pricePerUnit}, '${product.unit}')" required>
            <div class="form-text">Min: ${product.minimumOrderQuantity} | Max Available: ${product.availableQuantity} ${product.unit}</div>
          </div>
          <div class="form-col form-group">
            <label class="form-label">Preferred Delivery Date</label>
            <input type="date" id="order-date" class="form-control" min="${minDateStr}" value="${minDateStr}" required>
          </div>
        </div>

        <!-- Live Price Calculation Card -->
        <div style="background: var(--success-bg); border: 1px solid var(--border-strong); padding: 1rem; border-radius: var(--radius-sm); margin-bottom: 1.25rem; display: flex; justify-content: space-between; align-items: center;">
          <div>
            <div style="font-size: 0.75rem; text-transform: uppercase; color: var(--success); font-weight: 700;">Estimated Order Value</div>
            <div id="calc-breakdown" style="font-size: 0.85rem; color: var(--text-muted);">
              ${product.minimumOrderQuantity} ${API.escapeHtml(product.unit)} × ${API.formatNaira(product.pricePerUnit)}
            </div>
          </div>
          <div id="calc-total" style="font-size: 1.5rem; font-weight: 800; color: var(--text-strong);" class="tabular-nums">
            ${API.formatNaira(product.minimumOrderQuantity * product.pricePerUnit)}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Delivery Address</label>
          <input type="text" id="order-address" class="form-control" placeholder="Kitchen delivery address" required>
        </div>

        <div class="form-row">
          <div class="form-col form-group">
            <label class="form-label">City</label>
            <input type="text" id="order-city" class="form-control" placeholder="e.g. Lagos / Abuja" required>
          </div>
          <div class="form-col form-group">
            <label class="form-label">State</label>
            <input type="text" id="order-state" class="form-control" placeholder="e.g. Lagos State" required>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Kitchen Notes / Special Requests (Optional)</label>
          <textarea id="order-notes" class="form-control" rows="2" placeholder="e.g. Delivery before 10 AM; please ensure crates are ventilated."></textarea>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 1.5rem;">
          <button type="button" class="btn btn-secondary" onclick="closeAppModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Submit Order Request</button>
        </div>
      </form>
    `;

    openAppModal(`Place Order: ${product.title}`, contentHtml);
  } catch (err) {
    showToast(`Error opening order modal: ${err.message}`, 'error');
  }
}

function updateOrderCalculator(unitPrice, unit) {
  const qty = parseInt(document.getElementById('order-qty').value, 10) || 0;
  const total = qty * unitPrice;
  document.getElementById('calc-breakdown').innerText = `${qty} ${unit} × ${API.formatNaira(unitPrice)}`;
  document.getElementById('calc-total').innerText = API.formatNaira(total);
}

async function handleOrderSubmission(e, productId, unitPrice) {
  e.preventDefault();
  const qty = parseInt(document.getElementById('order-qty').value, 10);
  const deliveryDate = document.getElementById('order-date').value;
  const address = document.getElementById('order-address').value;
  const city = document.getElementById('order-city').value;
  const state = document.getElementById('order-state').value;
  const notes = document.getElementById('order-notes').value;

  try {
    const payload = {
      productId: productId,
      quantity: qty,
      preferredDeliveryDate: new Date(deliveryDate).toISOString(),
      deliveryAddress: address,
      deliveryCity: city,
      deliveryState: state,
      restaurantNotes: notes
    };

    const res = await API.post('/api/orders', payload);
    closeAppModal();
    showToast(`Order ${res.orderNumber} successfully submitted! Supplier will review.`, 'success');
    navigateTo('restaurant-orders');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// 4. Restaurant Order History & Workflow View
async function renderRestaurantOrders() {
  const container = document.getElementById('main-content');
  try {
    const orders = await API.get('/api/orders/restaurant');

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">My Orders & Deliveries</h1>
          <div class="page-subtitle">Track incoming shipments, confirm deliveries, and review completed orders</div>
        </div>
        <button class="btn btn-primary" onclick="navigateTo('restaurant-catalogue')">
          + Place New Order
        </button>
      </div>

      <div class="table-card">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Order Number</th>
                <th>Item & Details</th>
                <th>Supplier</th>
                <th>Quantity</th>
                <th>Total Value</th>
                <th>Delivery Date</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${orders.length === 0 ? `
                <tr><td colspan="8" class="empty-state">No orders found. Click "Place New Order" to start!</td></tr>
              ` : orders.map(o => `
                <tr>
                  <td><strong>${API.escapeHtml(o.orderNumber)}</strong><br><small style="color:var(--slate-400);">${API.formatDate(o.submittedAt)}</small></td>
                  <td><strong>${API.escapeHtml(o.productTitle)}</strong><br><small style="color:var(--slate-500);">${API.escapeHtml(o.productForm)}</small></td>
                  <td>${API.escapeHtml(o.supplierName)}</td>
                  <td>${o.quantity} ${API.escapeHtml(o.unit)}</td>
                  <td><strong>${API.formatNaira(o.totalAmount)}</strong></td>
                  <td>${API.formatDate(o.preferredDeliveryDate)}</td>
                  <td><span class="badge badge-${o.status.toLowerCase()}">${API.escapeHtml(o.status)}</span></td>
                  <td>
                    <div style="display: flex; gap: 0.35rem; flex-wrap: wrap;">
                      <button class="btn btn-secondary btn-sm" onclick="viewOrderDetails('${o.id}')">View</button>

                      ${o.status === 'Submitted' ? `
                        <button class="btn btn-danger btn-sm" onclick="openCancelModal('${o.id}')">Cancel</button>
                      ` : ''}

                      ${o.status === 'Dispatched' ? `
                        <button class="btn btn-success btn-sm" onclick="confirmDelivery('${o.id}')">Confirm Delivery</button>
                        <button class="btn btn-danger btn-sm" onclick="openDisputeModal('${o.id}')">Dispute</button>
                      ` : ''}
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><div class="empty-desc">${API.escapeHtml(err.message)}</div></div>`;
  }
}

// Order Details Modal (Shared across roles)
async function viewOrderDetails(orderId) {
  try {
    const order = await API.get(`/api/orders/${orderId}`);

    // Workflow steps progress
    const steps = ['Submitted', 'Accepted', 'Dispatched', 'Completed'];
    const currentIdx = steps.indexOf(order.status);

    const contentHtml = `
      <!-- Delivery & Logistics Timeline -->
      <div class="timeline">
        <div class="timeline-step ${order.submittedAt ? 'is-done' : ''}">
          <span class="timeline-step-label">1. Submitted</span>
          <span class="timeline-step-time">${order.submittedAt ? API.formatDate(order.submittedAt) : 'Pending'}</span>
        </div>
        <div class="timeline-step ${order.acceptedAt ? 'is-done' : (order.status === 'Submitted' ? 'is-current' : (order.status === 'Rejected' || order.status === 'Cancelled' ? 'is-alert' : ''))}">
          <span class="timeline-step-label">2. Accepted</span>
          <span class="timeline-step-time">${order.acceptedAt ? API.formatDate(order.acceptedAt) : (order.status === 'Rejected' ? 'Rejected' : order.status === 'Cancelled' ? 'Cancelled' : 'Awaiting')}</span>
        </div>
        <div class="timeline-step ${order.dispatchedAt ? 'is-done' : (order.status === 'Accepted' ? 'is-current' : '')}">
          <span class="timeline-step-label">3. Dispatched</span>
          <span class="timeline-step-time">${order.dispatchedAt ? API.formatDate(order.dispatchedAt) : 'Pending'}</span>
        </div>
        <div class="timeline-step ${order.completedAt ? 'is-done' : (order.status === 'Disputed' ? 'is-alert' : (order.status === 'Dispatched' ? 'is-current' : ''))}">
          <span class="timeline-step-label">4. ${order.status === 'Disputed' ? 'Disputed' : 'Completed'}</span>
          <span class="timeline-step-time">${order.completedAt ? API.formatDate(order.completedAt) : (order.status === 'Disputed' ? 'Under review' : 'Awaiting receipt')}</span>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1.25rem;">
        <div>
          <div style="font-size: 0.8rem; color: var(--slate-500); text-transform: uppercase; font-weight: 700;">Order Reference</div>
          <div style="font-size: 1.1rem; font-weight: 800;">${API.escapeHtml(order.orderNumber)}</div>
        </div>
        <div>
          <div style="font-size: 0.8rem; color: var(--slate-500); text-transform: uppercase; font-weight: 700;">Status</div>
          <div><span class="badge badge-${order.status.toLowerCase()}">${API.escapeHtml(order.status)}</span></div>
        </div>
      </div>

      <div class="table-card" style="margin-bottom: 1.25rem;">
        <table class="data-table">
          <tr>
            <th>Product</th>
            <td>${API.escapeHtml(order.productTitle)} (${API.escapeHtml(order.productCategory)} - ${API.escapeHtml(order.productForm)})</td>
          </tr>
          <tr>
            <th>Quantity</th>
            <td>${order.quantity} ${API.escapeHtml(order.unit)} @ ${API.formatNaira(order.unitPriceAtOrder)}</td>
          </tr>
          <tr>
            <th>Total Amount</th>
            <td><strong style="color: var(--primary); font-size: 1.1rem;">${API.formatNaira(order.totalAmount)}</strong></td>
          </tr>
          <tr>
            <th>Supplier</th>
            <td>${API.escapeHtml(order.supplierName)} (Phone: ${API.escapeHtml(order.supplierPhone) || 'N/A'})</td>
          </tr>
          <tr>
            <th>Buyer / Restaurant</th>
            <td>${API.escapeHtml(order.restaurantName)} (Contact: ${API.escapeHtml(order.restaurantContactPerson)})</td>
          </tr>
          <tr>
            <th>Delivery Location</th>
            <td>${API.escapeHtml(order.deliveryAddress)}, ${API.escapeHtml(order.deliveryCity)}, ${API.escapeHtml(order.deliveryState)}</td>
          </tr>
          <tr>
            <th>Preferred Date</th>
            <td>${API.formatDate(order.preferredDeliveryDate)}</td>
          </tr>
          ${order.restaurantNotes ? `<tr><th>Restaurant Notes</th><td>${API.escapeHtml(order.restaurantNotes)}</td></tr>` : ''}
          ${order.supplierNotes ? `<tr><th>Supplier Notes</th><td>${API.escapeHtml(order.supplierNotes)}</td></tr>` : ''}
          ${order.rejectionReason ? `<tr style="color: var(--danger);"><th>Rejection Reason</th><td>${API.escapeHtml(order.rejectionReason)}</td></tr>` : ''}
          ${order.cancellationReason ? `<tr style="color: var(--slate-500);"><th>Cancellation Reason</th><td>${API.escapeHtml(order.cancellationReason)}</td></tr>` : ''}
          ${order.dispatchNotes ? `
            <tr style="background: var(--info-bg);">
              <th>Logistics / Dispatch</th>
              <td style="color: var(--text-strong);">
                <strong>Notes:</strong> ${API.escapeHtml(order.dispatchNotes)}<br>
                <strong>Courier / Driver:</strong> ${API.escapeHtml(order.courierContact) || 'N/A'}
              </td>
            </tr>
          ` : ''}
        </table>
      </div>

      <!-- Commission Section (Visible to Supplier and Admin) -->
      ${order.commission ? `
        <div style="background: var(--success-bg); border: 1px solid var(--border-strong); padding: 1rem; border-radius: var(--radius-sm); margin-bottom: 1.25rem;">
          <div style="font-size: 0.8rem; font-weight: 700; color: var(--success); text-transform: uppercase;">Brokerage &amp; Commission Breakdown</div>
          <div style="display: flex; justify-content: space-between; margin-top: 0.5rem; font-size: 0.9rem; color: var(--text);">
            <span>Gross Order Value:</span> <strong class="tabular-nums">${API.formatNaira(order.commission.totalOrderValue)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 0.9rem; color: var(--warning);">
            <span>Platform Commission (${order.commission.commissionPercentage}%):</span> <strong class="tabular-nums">- ${API.formatNaira(order.commission.commissionAmount)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 1rem; color: var(--text-strong); font-weight: 800; border-top: 1px dashed var(--border-strong); padding-top: 0.5rem; margin-top: 0.5rem;">
            <span>Supplier Net Payout:</span> <strong class="tabular-nums">${API.formatNaira(order.commission.supplierNetPayout)}</strong>
          </div>
        </div>
      ` : ''}

      <!-- Dispute Section if applicable -->
      ${order.dispute ? `
        <div style="background: var(--danger-bg); border: 1px solid var(--danger); padding: 1rem; border-radius: var(--radius-sm); margin-bottom: 1.25rem;">
          <div style="font-size: 0.8rem; font-weight: 700; color: var(--danger); text-transform: uppercase;">Dispute Record</div>
          <div style="font-size: 0.9rem; margin-top: 0.25rem; color: var(--text-strong);"><strong>Reason:</strong> ${API.escapeHtml(order.dispute.reason)}</div>
          <div style="font-size: 0.85rem; color: var(--text-muted); margin-top: 0.25rem;">${API.escapeHtml(order.dispute.description)}</div>
          <div style="margin-top: 0.5rem;"><span class="badge badge-${order.dispute.status.toLowerCase()}">${API.escapeHtml(order.dispute.status)}</span></div>
          ${order.dispute.resolutionNotes ? `<div style="font-size: 0.85rem; margin-top: 0.5rem; color: var(--success);"><strong>Resolution:</strong> ${API.escapeHtml(order.dispute.resolutionNotes)}</div>` : ''}
        </div>
      ` : ''}

      <div style="display: flex; justify-content: flex-end; gap: 0.5rem;">
        <button class="btn btn-secondary" onclick="closeAppModal()">Close</button>
      </div>
    `;

    openAppModal(`Order Details: ${order.orderNumber}`, contentHtml);
  } catch (err) {
    showToast(`Error fetching order details: ${err.message}`, 'error');
  }
}

// Confirm Delivery Action (Restaurant)
async function confirmDelivery(orderId) {
  if (!confirm('Have you physically received and inspected the livestock/goods in good condition at your kitchen? Confirming delivery completes the order.')) {
    return;
  }

  try {
    const res = await API.post(`/api/orders/${orderId}/confirm-delivery`, {});
    showToast(`Delivery confirmed for ${res.orderNumber}! Platform commission calculated.`, 'success');
    renderRestaurantOrders();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Cancel Order Modal (Restaurant)
function openCancelModal(orderId) {
  const contentHtml = `
    <form onsubmit="handleCancelSubmit(event, '${orderId}')">
      <div class="form-group">
        <label class="form-label">Reason for Cancellation</label>
        <textarea id="cancel-reason" class="form-control" rows="3" placeholder="e.g. Menu changes, inventory restocked from partner kitchen" required></textarea>
      </div>
      <div style="display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 1rem;">
        <button type="button" class="btn btn-secondary" onclick="closeAppModal()">Back</button>
        <button type="submit" class="btn btn-danger">Confirm Cancellation</button>
      </div>
    </form>
  `;
  openAppModal('Cancel Order Request', contentHtml);
}

async function handleCancelSubmit(e, orderId) {
  e.preventDefault();
  const reason = document.getElementById('cancel-reason').value;
  try {
    await API.post(`/api/orders/${orderId}/cancel`, { reason });
    closeAppModal();
    showToast('Order successfully cancelled. Product stock has been restored.', 'success');
    renderRestaurantOrders();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Raise Dispute Modal (Restaurant)
function openDisputeModal(orderId) {
  const contentHtml = `
    <form onsubmit="handleDisputeSubmit(event, '${orderId}')">
      <div class="form-group">
        <label class="form-label">Dispute Reason</label>
        <select id="dispute-reason" class="form-control" required>
          <option value="Damaged Cargo / Mortality in transit">Damaged Cargo / High mortality during transit</option>
          <option value="Short Quantity Delivered">Delivered quantity less than ordered quantity</option>
          <option value="Spoiled or Off-Spec Meat">Spoiled or off-specification product form</option>
          <option value="Non-Delivery">Driver did not arrive at designated delivery address</option>
          <option value="Other Quality Concern">Other quality concern</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Detailed Description of Issue</label>
        <textarea id="dispute-desc" class="form-control" rows="3" placeholder="Provide exact counts, driver remarks, and kitchen condition on arrival" required></textarea>
      </div>
      <div style="display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 1rem;">
        <button type="button" class="btn btn-secondary" onclick="closeAppModal()">Close</button>
        <button type="submit" class="btn btn-danger">Submit Dispute to Admin</button>
      </div>
    </form>
  `;
  openAppModal('Raise Order Delivery Dispute', contentHtml);
}

async function handleDisputeSubmit(e, orderId) {
  e.preventDefault();
  const reason = document.getElementById('dispute-reason').value;
  const description = document.getElementById('dispute-desc').value;
  try {
    await API.post(`/api/disputes/${orderId}`, { reason, description });
    closeAppModal();
    showToast('Dispute submitted. Platform Administrator will review and resolve.', 'warning');
    renderRestaurantOrders();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ==========================================
// SUPPLIER VIEWS
// ==========================================

// 1. Supplier Dashboard & Revenue
async function renderSupplierDashboard() {
  const container = document.getElementById('main-content');
  try {
    const orders = await API.get('/api/orders/supplier');

    const completed = orders.filter(o => o.status === 'Completed');
    const grossSales = completed.reduce((sum, o) => sum + o.totalAmount, 0);
    const commissionDeducted = completed.reduce((sum, o) => sum + (o.commission ? o.commission.commissionAmount : 0), 0);
    const netEarnings = grossSales - commissionDeducted;

    const pendingRequests = orders.filter(o => o.status === 'Submitted');
    const activeDispatched = orders.filter(o => o.status === 'Dispatched');

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Supplier Operations & Revenue</h1>
          <div class="page-subtitle">${API.escapeHtml(currentUser.profileName || currentUser.fullName)} — Livestock & Agro Fulfillment</div>
        </div>
        <div style="display: flex; gap: 0.5rem;">
          <button class="btn btn-primary" onclick="openAddProductModal()">+ Add New Listing</button>
          <button class="btn btn-secondary" onclick="navigateTo('supplier-orders')">View Orders Queue</button>
        </div>
      </div>

      <div class="metrics-grid">
        <div class="metric-card">
          <div class="metric-label">Gross Completed Sales</div>
          <div class="metric-value" style="color: var(--primary);">${API.formatNaira(grossSales)}</div>
          <div class="metric-sub">${completed.length} successfully delivered orders</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Platform Commissions</div>
          <div class="metric-value" style="color: var(--warning);">- ${API.formatNaira(commissionDeducted)}</div>
          <div class="metric-sub">Standard 5.0% brokerage deduction</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Net Supplier Earnings</div>
          <div class="metric-value" style="color: var(--success);">${API.formatNaira(netEarnings)}</div>
          <div class="metric-sub">Direct net payable to farm</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Pending Action</div>
          <div class="metric-value">${pendingRequests.length}</div>
          <div class="metric-sub">${pendingRequests.length} incoming requests awaiting review</div>
        </div>
      </div>

      <div class="page-header" style="margin-top: 2rem;">
        <h2 style="font-size: 1.25rem; font-weight: 700;">Recent Order Activity</h2>
        <button class="btn btn-secondary btn-sm" onclick="navigateTo('supplier-orders')">View All Incoming</button>
      </div>

      <div class="table-card">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Order Number</th>
                <th>Restaurant Buyer</th>
                <th>Item Ordered</th>
                <th>Quantity</th>
                <th>Total Value</th>
                <th>Net Payout</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${orders.length === 0 ? `
                <tr><td colspan="8" class="empty-state">No orders received yet. Make sure your product listings are active!</td></tr>
              ` : orders.slice(0, 5).map(o => `
                <tr>
                  <td><strong>${API.escapeHtml(o.orderNumber)}</strong></td>
                  <td><strong>${API.escapeHtml(o.restaurantName)}</strong><br><small style="color:var(--slate-500);">${API.escapeHtml(o.deliveryCity)}, ${API.escapeHtml(o.deliveryState)}</small></td>
                  <td>${API.escapeHtml(o.productTitle)}</td>
                  <td>${o.quantity} ${API.escapeHtml(o.unit)}</td>
                  <td>${API.formatNaira(o.totalAmount)}</td>
                  <td><strong style="color: var(--success);">${o.commission ? API.formatNaira(o.commission.supplierNetPayout) : 'Est: ' + API.formatNaira(o.totalAmount * 0.95)}</strong></td>
                  <td><span class="badge badge-${o.status.toLowerCase()}">${API.escapeHtml(o.status)}</span></td>
                  <td>
                    <button class="btn btn-secondary btn-sm" onclick="viewOrderDetails('${o.id}')">View</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><div class="empty-desc">${API.escapeHtml(err.message)}</div></div>`;
  }
}

// 2. Supplier Product Listings Management
async function renderSupplierProducts() {
  const container = document.getElementById('main-content');
  try {
    const products = await API.get('/api/products/my-listings');

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Manage Product Listings</h1>
          <div class="page-subtitle">Configure pricing, available stock levels, minimum order quantities, and coverage</div>
        </div>
        <button class="btn btn-primary" onclick="openAddProductModal()">+ Add New Product Listing</button>
      </div>

      <div class="table-card">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Price</th>
                <th>Stock</th>
                <th>MOQ</th>
                <th>Coverage</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${products.length === 0 ? `
                <tr><td colspan="7" class="empty-state">No product listings found. Click "+ Add New Product Listing" to start selling!</td></tr>
              ` : products.map(p => {
                const fallback = API.getFallbackImage(p.category);
                return `
                <tr>
                  <td style="min-width: 240px;">
                    <div style="display: flex; align-items: center; gap: 0.75rem;">
                      <img src="${API.sanitizeUrl(p.imageUrl, fallback)}" style="width: 42px; height: 42px; flex-shrink: 0; border-radius: var(--radius-sm); object-fit: cover;" onerror="this.src='${fallback}'">
                      <div style="min-width: 0;">
                        <div style="font-weight: 600; color: var(--text-strong);">${API.escapeHtml(p.title)}</div>
                        <div style="font-size: 0.76rem; color: var(--text-subtle); margin-top: 0.15rem;">
                          ${API.escapeHtml(API.formatCategory(p.categoryName || p.category))} &middot; ${API.escapeHtml(API.formatProductForm(p.productFormName || p.productForm))}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td style="white-space: nowrap;" class="tabular-nums"><strong>${API.formatNaira(p.pricePerUnit)}</strong> <span style="color: var(--text-subtle); font-size: 0.78rem;">/ ${API.escapeHtml(p.unit)}</span></td>
                  <td style="white-space: nowrap;" class="tabular-nums">${p.availableQuantity} ${API.escapeHtml(p.unit)}</td>
                  <td style="white-space: nowrap;" class="tabular-nums">${p.minimumOrderQuantity} ${API.escapeHtml(p.unit)}</td>
                  <td style="min-width: 140px;"><small style="color: var(--text-muted);">${API.escapeHtml(p.deliveryCoverage)}</small></td>
                  <td style="white-space: nowrap;">
                    <span class="badge ${p.isActive ? 'badge-completed' : 'badge-cancelled'}">
                      ${p.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td style="white-space: nowrap;">
                    <div style="display: flex; gap: 0.35rem;">
                      <button class="btn btn-secondary btn-sm" onclick="toggleProductActive('${API.escapeHtml(p.id)}')">
                        ${p.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button class="btn btn-primary btn-sm" onclick="openEditProductModal('${API.escapeHtml(p.id)}')">Edit</button>
                    </div>
                  </td>
                </tr>
              `; }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><div class="empty-desc">${API.escapeHtml(err.message)}</div></div>`;
  }
}

async function toggleProductActive(productId) {
  try {
    await API.patch(`/api/products/${productId}/toggle-active`);
    showToast('Product status updated.', 'success');
    renderSupplierProducts();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Add Product Modal
function openAddProductModal() {
  const contentHtml = `
    <form onsubmit="handleAddProductSubmit(event)">
      <div class="form-group">
        <label class="form-label">Product Title</label>
        <input type="text" id="prod-title" class="form-control" placeholder="e.g. Farm-Fresh Broiler Birds (Live)" required>
      </div>

      <div class="form-row">
        <div class="form-col form-group">
          <label class="form-label">Category</label>
          <select id="prod-category" class="form-control" required>
            <option value="Poultry">Poultry</option>
            <option value="CattleBeef">Cattle / Beef</option>
            <option value="GoatsSheep">Goats & Sheep</option>
            <option value="CatfishFish">Catfish & Aquaculture</option>
            <option value="OtherLivestock">Other Animal Protein</option>
          </select>
        </div>
        <div class="form-col form-group">
          <label class="form-label">Product Form</label>
          <select id="prod-form" class="form-control" required>
            <option value="LiveAnimal">Live Animal</option>
            <option value="ProcessedMeat">Processed Meat</option>
            <option value="CleanedFish">Cleaned / Gutted Fish</option>
            <option value="SmokedDried">Smoked / Dried</option>
            <option value="PackagedCuts">Packaged Cuts</option>
          </select>
        </div>
      </div>

      <div class="form-row">
        <div class="form-col form-group">
          <label class="form-label">Pricing Unit</label>
          <input type="text" id="prod-unit" class="form-control" placeholder="e.g. Bird, Kg, Head, Bag, Crate" required>
        </div>
        <div class="form-col form-group">
          <label class="form-label">Price per Unit (₦)</label>
          <input type="number" id="prod-price" class="form-control" placeholder="e.g. 8000" min="1" step="1" required>
        </div>
      </div>

      <div class="form-row">
        <div class="form-col form-group">
          <label class="form-label">Available Stock</label>
          <input type="number" id="prod-stock" class="form-control" placeholder="e.g. 200" min="0" required>
        </div>
        <div class="form-col form-group">
          <label class="form-label">Minimum Order Qty</label>
          <input type="number" id="prod-minorder" class="form-control" placeholder="e.g. 10" min="1" value="1" required>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Delivery Coverage Areas</label>
        <input type="text" id="prod-coverage" class="form-control" placeholder="e.g. Lagos Mainland, Lagos Island, Ibadan, Ogun State" required>
      </div>

      <div class="form-group">
        <label class="form-label">Image URL (Optional)</label>
        <input type="url" id="prod-image" class="form-control" placeholder="https://images.unsplash.com/...">
      </div>

      <div class="form-group">
        <label class="form-label">Description & Quality Specifications</label>
        <textarea id="prod-desc" class="form-control" rows="3" placeholder="Specify age, average weight, feeding regime, cold-chain packaging..."></textarea>
      </div>

      <div style="display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 1rem;">
        <button type="button" class="btn btn-secondary" onclick="closeAppModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Create Listing</button>
      </div>
    </form>
  `;

  openAppModal('Add New Livestock Product Listing', contentHtml);
}

async function handleAddProductSubmit(e) {
  e.preventDefault();
  const payload = {
    title: document.getElementById('prod-title').value.trim(),
    category: document.getElementById('prod-category').value,
    productForm: document.getElementById('prod-form').value,
    unit: document.getElementById('prod-unit').value.trim(),
    pricePerUnit: parseFloat(document.getElementById('prod-price').value),
    availableQuantity: parseInt(document.getElementById('prod-stock').value, 10),
    minimumOrderQuantity: parseInt(document.getElementById('prod-minorder').value, 10),
    deliveryCoverage: document.getElementById('prod-coverage').value.trim(),
    imageUrl: document.getElementById('prod-image').value.trim(),
    description: document.getElementById('prod-desc').value.trim()
  };

  try {
    await API.post('/api/products', payload);
    closeAppModal();
    showToast('Product listing published successfully!', 'success');
    renderSupplierProducts();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Edit Product Modal
async function openEditProductModal(productId) {
  try {
    const p = await API.get(`/api/products/my-listings/${encodeURIComponent(productId)}`);

    const contentHtml = `
      <form onsubmit="handleEditProductSubmit(event, '${API.escapeHtml(productId)}')">
        <div class="form-group">
          <label class="form-label">Product Title</label>
          <input type="text" id="edit-title" class="form-control" value="${API.escapeHtml(p.title)}" required>
        </div>

        <div class="form-row">
          <div class="form-col form-group">
            <label class="form-label">Category</label>
            <select id="edit-category" class="form-control" required>
              <option value="Poultry" ${p.category === 'Poultry' ? 'selected' : ''}>Poultry</option>
              <option value="CattleBeef" ${p.category === 'CattleBeef' ? 'selected' : ''}>Cattle / Beef</option>
              <option value="GoatsSheep" ${p.category === 'GoatsSheep' ? 'selected' : ''}>Goats & Sheep</option>
              <option value="CatfishFish" ${p.category === 'CatfishFish' ? 'selected' : ''}>Catfish & Aquaculture</option>
              <option value="OtherLivestock" ${p.category === 'OtherLivestock' ? 'selected' : ''}>Other Animal Protein</option>
            </select>
          </div>
          <div class="form-col form-group">
            <label class="form-label">Product Form</label>
            <select id="edit-form" class="form-control" required>
              <option value="LiveAnimal" ${p.productForm === 'LiveAnimal' ? 'selected' : ''}>Live Animal</option>
              <option value="ProcessedMeat" ${p.productForm === 'ProcessedMeat' ? 'selected' : ''}>Processed Meat</option>
              <option value="CleanedFish" ${p.productForm === 'CleanedFish' ? 'selected' : ''}>Cleaned Fish</option>
              <option value="SmokedDried" ${p.productForm === 'SmokedDried' ? 'selected' : ''}>Smoked / Dried</option>
              <option value="PackagedCuts" ${p.productForm === 'PackagedCuts' ? 'selected' : ''}>Packaged Cuts</option>
            </select>
          </div>
        </div>

        <div class="form-row">
          <div class="form-col form-group">
            <label class="form-label">Pricing Unit</label>
            <input type="text" id="edit-unit" class="form-control" value="${API.escapeHtml(p.unit)}" required>
          </div>
          <div class="form-col form-group">
            <label class="form-label">Price per Unit (₦)</label>
            <input type="number" id="edit-price" class="form-control" value="${p.pricePerUnit}" min="1" step="1" required>
          </div>
        </div>

        <div class="form-row">
          <div class="form-col form-group">
            <label class="form-label">Available Stock</label>
            <input type="number" id="edit-stock" class="form-control" value="${p.availableQuantity}" min="0" required>
          </div>
          <div class="form-col form-group">
            <label class="form-label">Min. Order Qty</label>
            <input type="number" id="edit-minorder" class="form-control" value="${p.minimumOrderQuantity}" min="1" required>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Delivery Coverage</label>
          <input type="text" id="edit-coverage" class="form-control" value="${API.escapeHtml(p.deliveryCoverage)}" required>
        </div>

        <div class="form-group">
          <label class="form-label">Description</label>
          <textarea id="edit-desc" class="form-control" rows="3">${API.escapeHtml(p.description || '')}</textarea>
        </div>

        <div class="form-group">
          <label style="display: flex; align-items: center; gap: 0.5rem; cursor: pointer;">
            <input type="checkbox" id="edit-active" ${p.isActive ? 'checked' : ''}>
            <span style="font-size: 0.9rem; font-weight: 600;">Listing is Active and Available to Buyers</span>
          </label>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 1rem;">
          <button type="button" class="btn btn-secondary" onclick="closeAppModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    `;

    openAppModal(`Edit Listing: ${p.title}`, contentHtml);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleEditProductSubmit(e, productId) {
  e.preventDefault();
  const payload = {
    title: document.getElementById('edit-title').value.trim(),
    category: document.getElementById('edit-category').value,
    productForm: document.getElementById('edit-form').value,
    unit: document.getElementById('edit-unit').value.trim(),
    pricePerUnit: parseFloat(document.getElementById('edit-price').value),
    availableQuantity: parseInt(document.getElementById('edit-stock').value, 10),
    minimumOrderQuantity: parseInt(document.getElementById('edit-minorder').value, 10),
    deliveryCoverage: document.getElementById('edit-coverage').value.trim(),
    description: document.getElementById('edit-desc').value.trim(),
    isActive: document.getElementById('edit-active').checked
  };

  try {
    await API.put(`/api/products/${productId}`, payload);
    closeAppModal();
    showToast('Listing updated successfully.', 'success');
    renderSupplierProducts();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// 3. Supplier Incoming Orders Queue
async function renderSupplierOrders() {
  const container = document.getElementById('main-content');
  try {
    const orders = await API.get('/api/orders/supplier');

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Incoming Order Requests</h1>
          <div class="page-subtitle">Review, accept, dispatch, and track orders from restaurant kitchens</div>
        </div>
      </div>

      <div class="table-card">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Order Number</th>
                <th>Restaurant Buyer</th>
                <th>Item Ordered</th>
                <th>Quantity</th>
                <th>Gross Total</th>
                <th>Delivery Date & Destination</th>
                <th>Status</th>
                <th>Fulfillment Action</th>
              </tr>
            </thead>
            <tbody>
              ${orders.length === 0 ? `
                <tr><td colspan="8" class="empty-state">No incoming orders in your queue.</td></tr>
              ` : orders.map(o => `
                <tr>
                  <td><strong>${API.escapeHtml(o.orderNumber)}</strong><br><small style="color:var(--slate-400);">${API.formatDate(o.submittedAt)}</small></td>
                  <td><strong>${API.escapeHtml(o.productTitle)}</strong></td>
                  <td>${API.escapeHtml(o.restaurantName)}<br><small style="color:var(--slate-500);">${API.escapeHtml(o.restaurantPhone) || ''}</small></td>
                  <td>${o.quantity} ${API.escapeHtml(o.unit)}</td>
                  <td><strong>${API.formatNaira(o.totalAmount)}</strong></td>
                  <td>${API.formatDate(o.preferredDeliveryDate)}<br><small style="color:var(--slate-500);">${API.escapeHtml(o.deliveryCity)}, ${API.escapeHtml(o.deliveryState)}</small></td>
                  <td><span class="badge badge-${o.status.toLowerCase()}">${API.escapeHtml(o.status)}</span></td>
                  <td>
                    <div style="display: flex; gap: 0.35rem; flex-wrap: wrap;">
                      <button class="btn btn-secondary btn-sm" onclick="viewOrderDetails('${o.id}')">View</button>

                      ${o.status === 'Submitted' ? `
                        <button class="btn btn-primary btn-sm" onclick="acceptOrder('${o.id}')">Accept</button>
                        <button class="btn btn-danger btn-sm" onclick="openRejectModal('${o.id}')">Reject</button>
                      ` : ''}

                      ${o.status === 'Accepted' ? `
                        <button class="btn btn-success btn-sm" onclick="openDispatchModal('${o.id}')">Dispatch</button>
                      ` : ''}

                      ${o.status === 'Dispatched' ? `
                        <span style="font-size:0.75rem; color:var(--info); font-weight:600;">En Route</span>
                      ` : ''}

                      ${o.status === 'Completed' ? `
                        <span style="font-size:0.75rem; color:var(--success); font-weight:700;">Delivered</span>
                      ` : ''}
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><div class="empty-desc">${API.escapeHtml(err.message)}</div></div>`;
  }
}

async function acceptOrder(orderId) {
  try {
    await API.post(`/api/orders/${orderId}/accept`, { supplierNotes: "Order accepted. Cages/packaging ready." });
    showToast('Order accepted! You can now prepare and dispatch.', 'success');
    renderSupplierOrders();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openRejectModal(orderId) {
  const contentHtml = `
    <form onsubmit="handleRejectSubmit(event, '${orderId}')">
      <div class="form-group">
        <label class="form-label">Rejection Reason</label>
        <textarea id="reject-reason" class="form-control" rows="3" placeholder="e.g. Stock reserved for existing contract; delivery distance outside today's logistics route" required></textarea>
      </div>
      <div style="display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 1rem;">
        <button type="button" class="btn btn-secondary" onclick="closeAppModal()">Cancel</button>
        <button type="submit" class="btn btn-danger">Reject Order</button>
      </div>
    </form>
  `;
  openAppModal('Reject Order Request', contentHtml);
}

async function handleRejectSubmit(e, orderId) {
  e.preventDefault();
  const reason = document.getElementById('reject-reason').value;
  try {
    await API.post(`/api/orders/${orderId}/reject`, { reason });
    closeAppModal();
    showToast('Order rejected. Product stock restored.', 'info');
    renderSupplierOrders();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openDispatchModal(orderId) {
  const contentHtml = `
    <form id="dispatch-order-form">
      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="dispatch-vehicle">Vehicle Description</label>
          <input type="text" id="dispatch-vehicle" class="form-control" placeholder="e.g. Refrigerated agro van" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="dispatch-plate">Plate Number</label>
          <input type="text" id="dispatch-plate" class="form-control" placeholder="e.g. LAG-442-XY" required>
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="dispatch-driver-name">Courier / Driver Name</label>
          <input type="text" id="dispatch-driver-name" class="form-control" placeholder="e.g. Musa Ibrahim" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="dispatch-driver-phone">Driver Contact Info</label>
          <input type="tel" id="dispatch-driver-phone" class="form-control" placeholder="e.g. +234 802 111 2233" required>
        </div>
      </div>

      <div class="order-summary-box" style="font-size: 0.82rem; color: var(--text-muted);">
        <div style="font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-subtle); margin-bottom: 0.35rem;">Auto-Formatted Dispatch Note</div>
        <div id="dispatch-preview-notes" style="color: var(--text-strong);">Dispatched in a [vehicle description] with plate number [plate number]</div>
        <div id="dispatch-preview-courier" style="margin-top: 0.25rem; color: var(--text-muted);">Courier: [Driver Name] ([Contact info])</div>
      </div>

      <div style="display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 1rem;">
        <button type="button" class="btn btn-secondary" onclick="closeAppModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Confirm Dispatch</button>
      </div>
    </form>
  `;
  openAppModal('Mark Order as Dispatched', contentHtml);

  const updatePreview = () => {
    const vehicle = document.getElementById('dispatch-vehicle')?.value.trim() || '[vehicle description]';
    const plate = document.getElementById('dispatch-plate')?.value.trim() || '[plate number]';
    const name = document.getElementById('dispatch-driver-name')?.value.trim() || '[Driver Name]';
    const phone = document.getElementById('dispatch-driver-phone')?.value.trim() || '[Contact info]';
    const notesEl = document.getElementById('dispatch-preview-notes');
    const courierEl = document.getElementById('dispatch-preview-courier');
    if (notesEl) notesEl.textContent = `Dispatched in a ${vehicle} with plate number ${plate}`;
    if (courierEl) courierEl.textContent = `Courier: ${name} (${phone})`;
  };

  ['dispatch-vehicle', 'dispatch-plate', 'dispatch-driver-name', 'dispatch-driver-phone'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', updatePreview);
  });

  document.getElementById('dispatch-order-form')?.addEventListener('submit', (e) => handleDispatchSubmit(e, orderId));
}

async function handleDispatchSubmit(e, orderId) {
  e.preventDefault();
  const vehicle = document.getElementById('dispatch-vehicle').value.trim();
  const plate = document.getElementById('dispatch-plate').value.trim();
  const driverName = document.getElementById('dispatch-driver-name').value.trim();
  const driverPhone = document.getElementById('dispatch-driver-phone').value.trim();

  const dispatchNotes = `Dispatched in a ${vehicle} with plate number ${plate}`;
  const courierContact = `${driverName} (${driverPhone})`;

  try {
    await API.post(`/api/orders/${orderId}/dispatch`, { dispatchNotes, courierContact });
    closeAppModal();
    showToast('Order marked as dispatched! The buyer has been notified.', 'success');
    loadNotifications();
    renderSupplierOrders();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ==========================================
// ADMINISTRATOR / PLATFORM OWNER VIEWS
// ==========================================

// 1. Admin Platform Overview & Commission Settings
async function renderAdminDashboard() {
  const container = document.getElementById('main-content');
  try {
    const metrics = await API.get('/api/admin/metrics');
    const recentOrders = await API.get('/api/orders/all');
    const commissions = await API.get('/api/admin/commissions').catch(() => []);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <span class="eyebrow">Dayro Link Operations</span>
          <h1 class="page-title" style="margin-top: 0.45rem;">Admin Command Centre</h1>
          <div class="page-subtitle">Marketplace volume, brokerage revenue, and live transaction oversight</div>
        </div>
      </div>

      <div class="metrics-grid">
        <div class="metric-card">
          <div class="metric-label">Total Transaction Volume (GMV)</div>
          <div class="metric-value">${API.formatNaira(metrics.totalTransactionVolume)}</div>
          <div class="metric-sub">${metrics.completedOrdersCount} completed transactions</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Commission Revenue Earned</div>
          <div class="metric-value" style="color: var(--success);">${API.formatNaira(metrics.totalCommissionRevenue)}</div>
          <div class="metric-sub">Active brokerage rate: ${metrics.currentCommissionRate}%</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Total Orders Handled</div>
          <div class="metric-value">${metrics.totalOrdersCount}</div>
          <div class="metric-sub">${metrics.pendingOrdersCount} pending &middot; ${metrics.dispatchedOrdersCount} in transit</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Disputed Orders</div>
          <div class="metric-value" style="color: ${metrics.disputedOrdersCount > 0 ? 'var(--danger)' : 'var(--text-strong)'};">${metrics.disputedOrdersCount}</div>
          <div class="metric-sub"><button type="button" class="btn btn-ghost btn-sm" style="padding: 0;" onclick="navigateTo('admin-disputes')">Review disputes &rarr;</button></div>
        </div>
      </div>

      <!-- Commission Rate Configuration Card -->
      <div class="table-card" style="padding: 1.5rem; margin-bottom: 2rem;">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem;">
          <div>
            <h3 style="font-size: 1.1rem; font-weight: 700; color: var(--text-strong);">Platform Brokerage Commission Rate</h3>
            <p style="font-size: 0.85rem; color: var(--text-muted); margin-top: 0.25rem;">
              Applied automatically when a restaurant buyer confirms delivery.
            </p>
          </div>
          <form onsubmit="handleUpdateCommissionRate(event)" style="display: flex; align-items: center; gap: 0.5rem;">
            <div style="display: flex; align-items: center; gap: 0.35rem;">
              <input type="number" id="admin-comm-rate" class="form-control" style="width: 100px;" value="${metrics.currentCommissionRate}" step="0.1" min="0.1" max="50" required>
              <span style="font-weight: 700; color: var(--text);">%</span>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">Update Rate</button>
          </form>
        </div>
      </div>

      <div class="page-header" style="margin-bottom: 1rem;">
        <h2 style="font-size: 1.2rem; font-weight: 700; color: var(--text-strong);">Live Brokerage Transactions</h2>
        <button class="btn btn-secondary btn-sm" onclick="navigateTo('admin-orders')">View All (${recentOrders.length})</button>
      </div>

      <div class="table-card" style="margin-bottom: 2rem;">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Order Number</th>
                <th>Buyer</th>
                <th>Supplier</th>
                <th>Item Ordered</th>
                <th>Total Value</th>
                <th>Commission</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${recentOrders.slice(0, 6).map(o => `
                <tr>
                  <td><strong>${API.escapeHtml(o.orderNumber)}</strong></td>
                  <td>${API.escapeHtml(o.restaurantName)}</td>
                  <td>${API.escapeHtml(o.supplierName)}</td>
                  <td>${API.escapeHtml(o.productTitle)} (${o.quantity} ${API.escapeHtml(o.unit)})</td>
                  <td class="tabular-nums">${API.formatNaira(o.totalAmount)}</td>
                  <td class="tabular-nums"><strong style="color: var(--success);">${o.commission ? API.formatNaira(o.commission.commissionAmount) : 'Pending'}</strong></td>
                  <td><span class="badge badge-${o.status.toLowerCase()}">${API.escapeHtml(o.status)}</span></td>
                  <td>
                    <button class="btn btn-secondary btn-sm" onclick="viewOrderDetails('${API.escapeHtml(o.id)}')">Inspect</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="page-header" style="margin-bottom: 1rem;">
        <h2 style="font-size: 1.2rem; font-weight: 700; color: var(--text-strong);">Commission Ledger (${commissions.length})</h2>
      </div>
      <div class="table-card">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Calculated At</th>
                <th>Order Value</th>
                <th>Rate</th>
                <th>Platform Commission</th>
                <th>Supplier Net Payout</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${commissions.length === 0
                ? '<tr><td colspan="6" style="text-align: center; color: var(--text-subtle); padding: 2rem;">No completed commission records yet.</td></tr>'
                : commissions.slice(0, 10).map(c => `
                  <tr>
                    <td>${API.formatDateTime(c.calculatedAt)}</td>
                    <td class="tabular-nums">${API.formatNaira(c.totalOrderValue)}</td>
                    <td class="tabular-nums">${c.commissionPercentage}%</td>
                    <td class="tabular-nums"><strong style="color: var(--success);">${API.formatNaira(c.commissionAmount)}</strong></td>
                    <td class="tabular-nums">${API.formatNaira(c.supplierNetPayout)}</td>
                    <td><span class="badge badge-completed">${API.escapeHtml(c.status)}</span></td>
                  </tr>
                `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><div class="empty-desc">${API.escapeHtml(err.message)}</div></div>`;
  }
}

async function handleUpdateCommissionRate(e) {
  e.preventDefault();
  const rate = parseFloat(document.getElementById('admin-comm-rate').value);
  try {
    await API.put('/api/admin/commission-rate', { commissionPercentage: rate });
    showToast(`Commission rate successfully updated to ${rate}%!`, 'success');
    renderAdminDashboard();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// 2. Admin All Orders View
async function renderAdminOrders() {
  const container = document.getElementById('main-content');
  try {
    const orders = await API.get('/api/orders/all');

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">All Platform Transactions</h1>
          <div class="page-subtitle">Full transaction record of all restaurant orders, statuses, and commission calculations</div>
        </div>
      </div>

      <div class="table-card">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Order Ref</th>
                <th>Date</th>
                <th>Restaurant Buyer</th>
                <th>Supplier Farm</th>
                <th>Item & Qty</th>
                <th>Order Value</th>
                <th>Commission (5%)</th>
                <th>Supplier Net</th>
                <th>Status</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              ${orders.map(o => `
                <tr>
                  <td><strong>${API.escapeHtml(o.orderNumber)}</strong></td>
                  <td><small>${API.formatDate(o.submittedAt)}</small></td>
                  <td><strong>${API.escapeHtml(o.restaurantName)}</strong><br><small style="color:var(--slate-500);">${API.escapeHtml(o.deliveryCity)}</small></td>
                  <td>${API.escapeHtml(o.supplierName)}</td>
                  <td>${API.escapeHtml(o.productTitle)}<br><small>${o.quantity} ${API.escapeHtml(o.unit)}</small></td>
                  <td><strong>${API.formatNaira(o.totalAmount)}</strong></td>
                  <td style="color: var(--warning);" class="tabular-nums">${o.commission ? API.formatNaira(o.commission.commissionAmount) : '—'}</td>
                  <td style="color: var(--success); font-weight: 600;" class="tabular-nums">${o.commission ? API.formatNaira(o.commission.supplierNetPayout) : '—'}</td>
                  <td><span class="badge badge-${o.status.toLowerCase()}">${API.escapeHtml(o.status)}</span></td>
                  <td>
                    <button class="btn btn-secondary btn-sm" onclick="viewOrderDetails('${o.id}')">Inspect</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><div class="empty-desc">${API.escapeHtml(err.message)}</div></div>`;
  }
}

// 3. Admin Disputes Management
async function renderAdminDisputes() {
  const container = document.getElementById('main-content');
  try {
    const disputes = await API.get('/api/disputes');

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Disputes & Complaints Center</h1>
          <div class="page-subtitle">Resolve delivery discrepancies, spoiled goods, or transit damage claims</div>
        </div>
      </div>

      <div class="table-card">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Order Number</th>
                <th>Filed At</th>
                <th>Reason</th>
                <th>Description</th>
                <th>Status</th>
                <th>Resolution Notes</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${disputes.length === 0 ? `
                <tr><td colspan="7" class="empty-state">No disputes filed. Platform fulfillment running smoothly!</td></tr>
              ` : disputes.map(d => `
                <tr>
                  <td><strong>${API.escapeHtml(d.orderNumber)}</strong></td>
                  <td><small>${API.formatDateTime(d.raisedAt)}</small></td>
                  <td><strong style="color: var(--danger);">${API.escapeHtml(d.reason)}</strong></td>
                  <td><small style="max-width: 250px; display: inline-block;">${API.escapeHtml(d.description)}</small></td>
                  <td><span class="badge badge-${d.status.toLowerCase()}">${API.escapeHtml(d.status)}</span></td>
                  <td><small>${API.escapeHtml(d.resolutionNotes) || 'Pending review'}</small></td>
                  <td>
                    ${d.status === 'Pending' ? `
                      <button class="btn btn-primary btn-sm js-resolve-dispute" data-dispute-id="${API.escapeHtml(d.id)}" data-order-number="${API.escapeHtml(d.orderNumber)}">Resolve</button>
                    ` : `
                      <span style="font-size: 0.75rem; color: var(--slate-500); font-weight:600;">Resolved</span>
                    `}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelectorAll('.js-resolve-dispute').forEach(btn => {
      btn.addEventListener('click', () => {
        openResolveDisputeModal(btn.dataset.disputeId, btn.dataset.orderNumber);
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><div class="empty-desc">${API.escapeHtml(err.message)}</div></div>`;
  }
}

function openResolveDisputeModal(disputeId, orderNumber) {
  const contentHtml = `
    <form id="resolve-dispute-form">
      <div class="form-group">
        <label class="form-label">Resolution Decision</label>
        <select id="resolve-status" class="form-control" required>
          <option value="ResolvedCompleted">Mark Completed & Calculate Commission (Goods accepted / resolved with kitchen)</option>
          <option value="ResolvedRefunded">Cancel Order & Restore Stock (Goods rejected / damaged beyond use)</option>
          <option value="Rejected">Dismiss Dispute & Resume Dispatch Status</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Resolution Notes</label>
        <textarea id="resolve-notes" class="form-control" rows="3" placeholder="Provide administrator ruling details and audit rationale" required></textarea>
      </div>
      <div style="display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 1rem;">
        <button type="button" class="btn btn-secondary" onclick="closeAppModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Apply Resolution</button>
      </div>
    </form>
  `;
  openAppModal(`Resolve Dispute: ${orderNumber}`, contentHtml);
  document.getElementById('resolve-dispute-form').addEventListener('submit', (e) => {
    handleResolveDisputeSubmit(e, disputeId);
  });
}

async function handleResolveDisputeSubmit(e, disputeId) {
  e.preventDefault();
  const status = document.getElementById('resolve-status').value;
  const resolutionNotes = document.getElementById('resolve-notes').value;

  try {
    await API.post(`/api/disputes/${disputeId}/resolve`, { status, resolutionNotes });
    closeAppModal();
    showToast('Dispute resolved successfully!', 'success');
    renderAdminDisputes();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// 4. Admin Suppliers Management
async function renderAdminSuppliers() {
  const container = document.getElementById('main-content');
  try {
    const suppliers = await API.get('/api/admin/suppliers');

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Livestock Suppliers Directory</h1>
          <div class="page-subtitle">Approve or suspend farm suppliers, inspect fulfilled orders, and track commission deductions</div>
        </div>
      </div>

      <div class="table-card">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Farm Business</th>
                <th>Contact</th>
                <th>Location & Coverage</th>
                <th>Active Listings</th>
                <th>Orders Fulfilled</th>
                <th>Gross Sales</th>
                <th>Commission Paid</th>
                <th>Net Earnings</th>
                <th>Approval Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${suppliers.map(s => `
                <tr>
                  <td><strong>${API.escapeHtml(s.businessName)}</strong></td>
                  <td>${API.escapeHtml(s.contactPerson)}<br><small style="color:var(--slate-500);">${API.escapeHtml(s.email)} | ${API.escapeHtml(s.phone)}</small></td>
                  <td>${API.escapeHtml(s.location)}, ${API.escapeHtml(s.state)}<br><small style="color:var(--slate-400);">Cov: ${API.escapeHtml(s.deliveryCoverage)}</small></td>
                  <td><strong>${s.productCount}</strong></td>
                  <td>${s.totalOrdersFulfilled}</td>
                  <td>${API.formatNaira(s.totalGrossSales)}</td>
                  <td style="color: var(--warning);" class="tabular-nums">${API.formatNaira(s.totalCommissionDeducted)}</td>
                  <td style="color: var(--success); font-weight: 700;" class="tabular-nums">${API.formatNaira(s.totalNetEarnings)}</td>
                  <td>
                    <span class="badge ${s.isApproved ? 'badge-completed' : 'badge-rejected'}">
                      ${s.isApproved ? 'Approved' : 'Suspended'}
                    </span>
                  </td>
                  <td>
                    <button class="btn ${s.isApproved ? 'btn-danger' : 'btn-success'} btn-sm" onclick="setSupplierApproval('${s.id}', ${!s.isApproved})">
                      ${s.isApproved ? 'Suspend' : 'Approve'}
                    </button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><div class="empty-desc">${API.escapeHtml(err.message)}</div></div>`;
  }
}

async function setSupplierApproval(supplierId, newApprovalStatus) {
  try {
    await API.post(`/api/admin/suppliers/${supplierId}/approval`, { isApproved: newApprovalStatus });
    showToast(`Supplier status updated to: ${newApprovalStatus ? 'Approved' : 'Suspended'}`, 'success');
    renderAdminSuppliers();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// 5. Admin Restaurants Directory
async function renderAdminRestaurants() {
  const container = document.getElementById('main-content');
  try {
    const restaurants = await API.get('/api/admin/restaurants');

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Registered Restaurants Directory</h1>
          <div class="page-subtitle">Commercial restaurants, hotel banquets, and corporate caterers ordering protein</div>
        </div>
      </div>

      <div class="table-card">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Restaurant Name</th>
                <th>Contact Person</th>
                <th>Email & Phone</th>
                <th>City & Address</th>
                <th>Total Orders</th>
                <th>Total Completed Spend</th>
                <th>Account Status</th>
              </tr>
            </thead>
            <tbody>
              ${restaurants.map(r => `
                <tr>
                  <td><strong>${API.escapeHtml(r.restaurantName)}</strong></td>
                  <td>${API.escapeHtml(r.contactPerson)}</td>
                  <td>${API.escapeHtml(r.email)}<br><small style="color:var(--slate-500);">${API.escapeHtml(r.phone)}</small></td>
                  <td>${API.escapeHtml(r.city)}, ${API.escapeHtml(r.state)}<br><small style="color:var(--slate-400);">${API.escapeHtml(r.address)}</small></td>
                  <td><strong>${r.totalOrdersPlaced}</strong></td>
                  <td><strong style="color: var(--primary);">${API.formatNaira(r.totalSpend)}</strong></td>
                  <td>
                    <span class="badge ${r.isActive ? 'badge-completed' : 'badge-rejected'}">
                      ${r.isActive ? 'Active' : 'Deactivated'}
                    </span>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><div class="empty-desc">${API.escapeHtml(err.message)}</div></div>`;
  }
}


// ==========================================
// DAYRO LINK SHARED PORTAL ENHANCEMENTS
// (Derived Notifications, Supplier Profile Modal, Account & Theme Settings)
// ==========================================

let notifArchiveFilter = { status: 'all', category: 'all' };

async function loadNotifications() {
  const listEl = document.getElementById('notif-list');
  const countEl = document.getElementById('notif-count');
  const dotEl = document.getElementById('notif-dot');
  if (!listEl || !currentUser) return;

  try {
    const feed = await API.get('/api/notifications?status=unread');
    const items = feed.items || [];
    const unreadCount = feed.unreadCount || 0;

    if (countEl) countEl.textContent = String(unreadCount);
    if (dotEl) dotEl.style.display = unreadCount > 0 ? 'block' : 'none';

    if (items.length === 0) {
      listEl.innerHTML = '<div style="padding: 1.5rem; text-align: center; font-size: 0.82rem; color: var(--text-subtle);">All caught up — no unread notifications.</div>';
      return;
    }

    listEl.innerHTML = '';
    items.slice(0, 10).forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'notif-item';
      btn.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.5rem;">
          <span style="font-size: 0.84rem; font-weight: 600; color: var(--text-strong);">${API.escapeHtml(item.title)}</span>
          <span class="badge badge-pending" style="font-size: 0.65rem; padding: 0.14rem 0.48rem;">${API.escapeHtml(item.category)}</span>
        </div>
        <div style="font-size: 0.77rem; color: var(--text-muted); margin-top: 0.2rem;">${API.escapeHtml(item.message)}</div>
        <div style="font-size: 0.7rem; color: var(--text-subtle); margin-top: 0.25rem;">${API.formatDateTime(item.createdAt)}</div>
      `;
      btn.addEventListener('click', () => handleNotificationClick(item));
      listEl.appendChild(btn);
    });
  } catch {
    listEl.innerHTML = '<div style="padding: 1.25rem; text-align: center; font-size: 0.82rem; color: var(--text-subtle);">Notifications unavailable.</div>';
  }
}

async function handleNotificationClick(item) {
  document.getElementById('notif-popover')?.classList.remove('open');
  if (!item.isRead) {
    try {
      await API.patch(`/api/notifications/${item.id}/read`);
    } catch {
      // Proceed with navigation even if mark-read fails transiently
    }
    await loadNotifications();
  }

  if (item.targetView) {
    navigateTo(item.targetView);
  }
  if (item.category === 'Order' && item.relatedEntityId) {
    setTimeout(() => viewOrderDetails(item.relatedEntityId), 200);
  }
}

async function markAllNotificationsRead() {
  try {
    await API.patch('/api/notifications/read-all');
    await loadNotifications();
    if (currentView === 'notifications') {
      renderNotificationsView();
    }
    showToast('All notifications marked as read.', 'success');
  } catch (err) {
    showToast(err.message || 'Could not update notifications.', 'error');
  }
}

async function renderNotificationsView() {
  const container = document.getElementById('main-content');
  try {
    const params = new URLSearchParams();
    if (notifArchiveFilter.status && notifArchiveFilter.status !== 'all') params.set('status', notifArchiveFilter.status);
    if (notifArchiveFilter.category && notifArchiveFilter.category !== 'all') params.set('category', notifArchiveFilter.category);

    const feed = await API.get(`/api/notifications?${params.toString()}`);
    const items = feed.items || [];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <span class="eyebrow">30-Day Retention Archive</span>
          <h1 class="page-title" style="margin-top: 0.45rem;">Notifications</h1>
          <div class="page-subtitle">Saved automatically for your account (${API.escapeHtml(currentUser.role)}). Purged by the system after ${feed.retentionDays || 30} days — user deletion is disabled.</div>
        </div>
        <div style="display: flex; gap: 0.6rem; align-items: center;">
          ${feed.unreadCount > 0 ? `<button type="button" class="btn btn-primary btn-sm" id="btn-notif-read-all">Mark All Read (${feed.unreadCount})</button>` : ''}
        </div>
      </div>

      <div class="filter-bar" style="justify-content: space-between;">
        <div class="category-tabs" id="notif-status-tabs">
          <button type="button" class="chip ${notifArchiveFilter.status === 'all' ? 'active' : ''}" data-notif-status="all">All</button>
          <button type="button" class="chip ${notifArchiveFilter.status === 'unread' ? 'active' : ''}" data-notif-status="unread">Unread (${feed.unreadCount})</button>
          <button type="button" class="chip ${notifArchiveFilter.status === 'read' ? 'active' : ''}" data-notif-status="read">Read</button>
        </div>
        <select id="notif-category-filter" class="filter-select" aria-label="Filter notifications by category">
          <option value="all" ${notifArchiveFilter.category === 'all' ? 'selected' : ''}>All Categories</option>
          <option value="Order" ${notifArchiveFilter.category === 'Order' ? 'selected' : ''}>Orders</option>
          <option value="Dispute" ${notifArchiveFilter.category === 'Dispute' ? 'selected' : ''}>Disputes</option>
          <option value="System" ${notifArchiveFilter.category === 'System' ? 'selected' : ''}>System</option>
        </select>
      </div>

      <div class="table-card">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Category</th>
                <th>Notification</th>
                <th>Received</th>
                <th>Auto-Purge</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody id="notif-archive-tbody">
              ${items.length === 0 ? `
                <tr><td colspan="6" style="text-align: center; padding: 2.5rem; color: var(--text-subtle);">No saved notifications match the current filter.</td></tr>
              ` : items.map(n => `
                <tr>
                  <td><span class="badge ${n.isRead ? 'badge-completed' : 'badge-pending'}">${n.isRead ? 'Read' : 'Unread'}</span></td>
                  <td><span class="badge badge-dispatched">${API.escapeHtml(n.category)}</span></td>
                  <td>
                    <div style="font-weight: 600; color: var(--text-strong);">${API.escapeHtml(n.title)}</div>
                    <div style="font-size: 0.82rem; color: var(--text-muted); margin-top: 0.15rem;">${API.escapeHtml(n.message)}</div>
                  </td>
                  <td><small>${API.formatDateTime(n.createdAt)}</small></td>
                  <td><small style="color: var(--text-subtle);">${API.formatDate(n.expiresAt)}</small></td>
                  <td>
                    <button type="button" class="btn btn-secondary btn-sm js-open-notif" data-notif-id="${API.escapeHtml(n.id)}">Open</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('btn-notif-read-all')?.addEventListener('click', markAllNotificationsRead);

    document.getElementById('notif-status-tabs')?.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-notif-status]');
      if (!chip) return;
      notifArchiveFilter.status = chip.dataset.notifStatus;
      renderNotificationsView();
    });

    document.getElementById('notif-category-filter')?.addEventListener('change', (e) => {
      notifArchiveFilter.category = e.target.value;
      renderNotificationsView();
    });

    const itemsById = new Map(items.map(x => [x.id, x]));
    container.querySelectorAll('.js-open-notif').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = itemsById.get(btn.dataset.notifId);
        if (item) handleNotificationClick(item);
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="error-state">Failed to load notifications: ${API.escapeHtml(err.message)}</div>`;
  }
}

async function openPortalSupplierProfile(supplierId) {
  openAppModal('Supplier Profile', '<div class="skeleton" style="height: 180px;"></div>');
  try {
    const s = await API.get(`/api/suppliers/${supplierId}`);
    const productsHtml = (s.products || []).length
      ? s.products.map(p => `
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: 0.8rem 0; border-bottom: 1px solid var(--border);">
            <div>
              <div style="font-weight: 600; color: var(--text-strong); font-size: 0.9rem;">${API.escapeHtml(p.title)}</div>
              <div style="font-size: 0.78rem; color: var(--text-subtle);">MOQ ${p.minimumOrderQuantity} ${API.escapeHtml(p.unit)} &middot; Stock ${p.availableQuantity}</div>
            </div>
            <div style="display: flex; align-items: center; gap: 0.75rem;">
              <strong class="tabular-nums">${API.formatNaira(p.pricePerUnit)}</strong>
              ${currentUser?.role === 'Restaurant'
                ? `<button type="button" class="btn btn-primary btn-sm" onclick="openOrderModal('${API.escapeHtml(p.id)}')">Order</button>`
                : ''}
            </div>
          </div>`).join('')
      : '<div class="empty-state" style="padding: 1.25rem;">No active listings.</div>';

    openAppModal(s.businessName, `
      <span class="verified-tag">Verified Dayro Link Producer</span>
      <p style="margin-top: 0.85rem; font-size: 0.9rem; color: var(--text-muted);">${API.escapeHtml(s.description)}</p>
      <div class="order-summary-box" style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; font-size: 0.85rem;">
        <div><span style="color: var(--text-subtle); display: block;">Location</span><strong>${API.escapeHtml(s.farmLocation)}</strong></div>
        <div><span style="color: var(--text-subtle); display: block;">State</span><strong>${API.escapeHtml(s.state)}</strong></div>
        <div style="grid-column: 1 / -1;"><span style="color: var(--text-subtle); display: block;">Delivery Coverage</span><strong>${API.escapeHtml(s.deliveryCoverage)}</strong></div>
      </div>
      <h4 style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-subtle); margin: 1.15rem 0 0.5rem;">Active Wholesale Catalog</h4>
      <div>${productsHtml}</div>
    `);
  } catch (err) {
    openAppModal('Supplier Profile', `<div class="error-state">${API.escapeHtml(err.message)}</div>`);
  }
}

async function renderAccountSettings() {
  const container = document.getElementById('main-content');
  try {
    const profile = await API.get('/api/auth/me').catch(() => currentUser);
    const activeTheme = window.DayroTheme ? window.DayroTheme.get() : 'light';

    container.innerHTML = `
      <div class="page-header">
        <div>
          <span class="eyebrow">Workspace Preferences</span>
          <h1 class="page-title" style="margin-top: 0.45rem;">Account &amp; Appearance</h1>
          <div class="page-subtitle">Review your verified Dayro Link account details and theme preference.</div>
        </div>
      </div>

      <div class="onboarding-grid">
        <div class="table-card" style="padding: 1.75rem;">
          <h3 style="font-size: 1.05rem; font-weight: 700; color: var(--text-strong); margin-bottom: 1.1rem;">Verified Profile</h3>
          <div style="display: grid; gap: 0.85rem; font-size: 0.9rem;">
            <div><span style="font-size: 0.75rem; color: var(--text-subtle); display: block;">Full Name</span><strong>${API.escapeHtml(profile.fullName)}</strong></div>
            <div><span style="font-size: 0.75rem; color: var(--text-subtle); display: block;">Email Address</span><strong>${API.escapeHtml(profile.email)}</strong></div>
            <div><span style="font-size: 0.75rem; color: var(--text-subtle); display: block;">Phone Number</span><strong>${API.escapeHtml(profile.phoneNumber || 'Not provided')}</strong></div>
            <div><span style="font-size: 0.75rem; color: var(--text-subtle); display: block;">Organization / Profile</span><strong>${API.escapeHtml(profile.profileName || profile.role)}</strong></div>
            <div><span style="font-size: 0.75rem; color: var(--text-subtle); display: block;">Role &amp; Status</span>
              <span class="badge badge-completed">${API.escapeHtml(profile.role)} &middot; ${profile.isActive ? 'Active' : 'Inactive'}</span>
            </div>
          </div>
          <p class="form-text" style="margin-top: 1.25rem;">Profile details are managed by Dayro Link administration to preserve B2B trading verification.</p>
        </div>

        <div class="table-card" style="padding: 1.75rem;">
          <h3 style="font-size: 1.05rem; font-weight: 700; color: var(--text-strong); margin-bottom: 0.5rem;">Interface Theme</h3>
          <p style="font-size: 0.86rem; color: var(--text-muted); margin-bottom: 1.25rem;">Choose how Dayro Link appears across your browser. Your selection is saved automatically.</p>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.85rem;">
            <button type="button" id="pref-theme-light" class="btn ${activeTheme === 'light' ? 'btn-primary' : 'btn-secondary'}" style="padding: 1rem;">
              Light (Warm Ivory)
            </button>
            <button type="button" id="pref-theme-dark" class="btn ${activeTheme === 'dark' ? 'btn-primary' : 'btn-secondary'}" style="padding: 1rem;">
              Dark (Charcoal Green)
            </button>
          </div>
          <div class="order-summary-box" style="margin-top: 1.5rem; font-size: 0.84rem; color: var(--text-muted);">
            <strong style="color: var(--text-strong); display: block; margin-bottom: 0.25rem;">Dayro Ecosystem</strong>
            You are signed into <strong>Dayro Link</strong> (B2B Agricultural Marketplace) under the Dayro brand.
          </div>
        </div>
      </div>
    `;

    document.getElementById('pref-theme-light')?.addEventListener('click', () => {
      window.DayroTheme?.set('light');
      renderAccountSettings();
      showToast('Light theme activated.', 'success');
    });
    document.getElementById('pref-theme-dark')?.addEventListener('click', () => {
      window.DayroTheme?.set('dark');
      renderAccountSettings();
      showToast('Dark theme activated.', 'success');
    });
  } catch (err) {
    container.innerHTML = `<div class="error-state">${API.escapeHtml(err.message)}</div>`;
  }
}
