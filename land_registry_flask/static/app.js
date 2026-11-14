const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const state = {
  properties: [], filter: 'all', propertyType: 'all', propertySort: 'id_asc', viewMode: 'grid',
  map: null, mapRecords: [], mapMarkers: null, mapBoundaries: null, markerByProperty: new Map(),
  existingDraftLayer: null, existingPoints: [], editingExistingBoundary: false,
  registrationMap: null, registrationLayer: null, registrationPoints: [], drawingRegistrationBoundary: false,
  auth: null, csrfToken: '', transferDraft: null, decisionDraft: null, transferRequests: [], accountRequests: [],
  blockchainBlocks: [], selectedBlock: null, isScanningChain: false,
  activeMapLayer: 'street', mapTileLayers: {},
};

function initTheme() {
  const saved = localStorage.getItem('landchain_theme');
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = saved || (prefersDark ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', theme);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('landchain_theme', next);
  showToast(`Theme switched to ${next} mode`);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function showToast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.remove('hidden');
  window.setTimeout(() => node.classList.add('hidden'), 3200);
}

async function api(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && state.csrfToken) headers['X-CSRF-Token'] = state.csrfToken;
  const response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  const type = response.headers.get('content-type') || '';
  const body = type.includes('application/json') ? await response.json() : await response.text();
  if (response.status === 401 && !path.startsWith('/api/auth/')) window.location.assign('/login');
  if (!response.ok) throw new Error(body?.error || `Request failed (${response.status})`);
  return body;
}

function dateText(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString('en-IN');
}

function shortHash(value) {
  return value ? `${value.slice(0, 12)}…${value.slice(-8)}` : 'Not hashed';
}

function showView(name) {
  window.scrollTo({ top: 0, behavior: 'instant' });
  document.querySelector('.main-content')?.scrollTo({ top: 0, behavior: 'instant' });
  $$('.view').forEach((view) => view.classList.toggle('active', view.id === `${name}View`));
  $$('.nav-item[data-view]').forEach((button) => {
    const active = button.dataset.view === name;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  const titles = {
    dashboard: 'Registry Overview',
    properties: 'Property records',
    verification: 'Verify a record',
    transfers: 'Ownership transfers',
    register: 'Register property',
    map: 'Property map',
    extracts: 'Simulated 7/12 extracts',
    analysis: 'AI-assisted review',
    accountRequests: 'Account requests',
    blockchain: 'Blockchain Explorer',
    security: 'Security & Tampering Lab',
  };
  $('#pageTitle').textContent = titles[name] || 'Land Registry';
  setSidebarOpen(false);
  if (name === 'map') window.setTimeout(() => state.map?.invalidateSize(), 100);
  if (name === 'register') window.setTimeout(initRegistrationMap, 120);
  if (name === 'accountRequests') loadAccountRequests();
  if (name === 'blockchain') loadBlockchainBlocks();
  if (name === 'security') initSecurityLab();
  if (name === 'transfers') {
    loadTransferIntegrity();
    loadTransferRequests();
  }
}

function configureRoleUI(user) {
  const canRequest = ['Registrar', 'Admin'].includes(user.role);
  const canApprove = ['Approver', 'Admin'].includes(user.role);
  $('#registerNav')?.classList.toggle('hidden', !canRequest);
  $('#accountRequestsNav')?.classList.toggle('hidden', user.role !== 'Admin');
  $('#transferRequestSection')?.classList.toggle('hidden', !canRequest);
  $('#approvalQueueSection')?.classList.toggle('hidden', !canApprove);
  $('#mapEditorToolbar')?.classList.toggle('hidden', !canRequest);
  if (user.role === 'Registrar') {
    $('#transferQueueTitle').textContent = 'Transfer requests you submitted';
    $('#transferQueueHelp').textContent = 'Track pending, approved, rejected, or stale requests. Ownership changes only after an independent approval.';
  } else if (user.role === 'Admin') {
    $('#transferQueueTitle').textContent = 'All transfer requests';
    $('#transferQueueHelp').textContent = 'Review requests and outcomes. The submitter cannot approve their own request.';
  }
  $('#profileName').textContent = user.full_name;
  $('#profileRole').textContent = user.role;
  $('#profileAvatar').textContent = user.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  $('#registrationActor').textContent = `${user.full_name} · ${user.role}. Your account is recorded as the registrar for this entry.`;
  $('#demoGuideSection')?.classList.toggle('hidden', !['Registrar', 'Admin'].includes(user.role));
  $('#newTransferBtn')?.classList.toggle('hidden', !canRequest);
  $('#newTransferBtn2')?.classList.toggle('hidden', !canRequest);
}

async function loadAccountRequests() {
  const host = $('#accountRequestQueue');
  if (!host) return;
  host.innerHTML = '<p class="empty-state">Loading account requests…</p>';
  try {
    state.accountRequests = await api('/api/account-requests');
    if (!state.accountRequests.length) { host.innerHTML = '<p class="empty-state">No pending account requests.</p>'; return; }
    host.innerHTML = state.accountRequests.map((r) => `<article class="request-card pending"><div class="request-card-heading"><h4>${escapeHtml(r.full_name)}</h4><span class="request-status pending">Pending</span></div><div class="request-facts"><span><small>Email</small><strong>${escapeHtml(r.email)}</strong></span><span><small>Phone</small><strong>${escapeHtml(r.phone)}</strong></span><span><small>Requested role</small><strong>${escapeHtml(r.requested_role)}</strong></span><span><small>Registry profile</small><strong>${r.existing_user_id ? `Existing user #${r.existing_user_id}` : 'New registry user'}</strong></span></div><label>Role to assign<select data-role-for="${r.account_request_id}"><option>${escapeHtml(r.requested_role)}</option>${['Registrar','Approver','Admin','Auditor'].filter(x=>x!==r.requested_role).map(x=>`<option>${x}</option>`).join('')}</select></label><label>Review note<textarea data-note-for="${r.account_request_id}" minlength="10" maxlength="500" placeholder="Explain the approval or rejection decision"></textarea></label><label class="workflow-attestation"><input type="checkbox" data-confirm-for="${r.account_request_id}"><span>I reviewed the applicant details and deliberately chose this outcome and role.</span></label><div class="request-actions"><button class="outline-btn" data-account-decision="Rejected" data-request-id="${r.account_request_id}">Reject</button><button class="primary-btn" data-account-decision="Approved" data-request-id="${r.account_request_id}">Approve account</button></div></article>`).join('');
  } catch (error) { host.innerHTML = `<p class="empty-state">${escapeHtml(error.message)}</p>`; }
}

async function decideAccountRequest(button) {
  const id = button.dataset.requestId;
  const note = document.querySelector(`[data-note-for="${id}"]`).value.trim();
  const confirmed = document.querySelector(`[data-confirm-for="${id}"]`).checked;
  const assigned_role = document.querySelector(`[data-role-for="${id}"]`).value;
  if (!confirmed || note.length < 10) { showToast('Confirm the review and write a note of at least 10 characters.'); return; }
  const decision = button.dataset.accountDecision;
  if (!window.confirm(`${decision} this account request? ${decision === 'Approved' ? `The account will be activated as ${assigned_role}.` : 'The applicant will not be able to sign in.'}`)) return;
  try { await api(`/api/account-requests/${id}`, { method: 'PUT', body: JSON.stringify({ decision, assigned_role, review_note: note, confirm_review: true }) }); showToast(`Account request ${decision.toLowerCase()}.`); await loadAccountRequests(); }
  catch (error) { showToast(error.message); }
}

async function loadHealthAndDashboard() {
  try {
    const [health, data] = await Promise.all([api('/health'), api('/api/dashboard')]);
    $('#dbHealth').innerHTML = `<span class="pulse"></span> ${escapeHtml(health.database)}`;
    $('#statProperties').textContent = data.stats.total_properties;
    $('#statDocuments').textContent = data.stats.verified_documents;
    $('#statTransfers').textContent = data.stats.transfers;
    $('#statQrs').textContent = data.stats.qr_records;
    $('#latestHash').textContent = shortHash(data.latest_hash);
    renderActivity(data.activity || []);
  } catch (error) {
    $('#dbHealth').textContent = 'Database unavailable';
    showToast(error.message);
  }
  try {
    const featured = await api('/api/properties/P001');
    $('#featuredTitle').textContent = `${featured.property_number} · ${featured.property_type}`;
    $('#featuredStatus').textContent = featured.property_status;
    $('#featuredOwner').textContent = featured.current_owner;
    $('#featuredPlace').textContent = `${featured.village || featured.location}, ${featured.city} · ${featured.area} sq.ft`;
    $('#featuredNumber').textContent = featured.property_number;
    $('#featuredDate').textContent = dateText(featured.registration_date);
    $('#featuredDoc').textContent = featured.documents?.[0]?.document_type || 'No document';
    const verification = await api(`/api/verify/${encodeURIComponent(featured.property_number)}`);
    $('#featuredIntegrity').textContent = verification.verified ? '✓ Verified' : 'Review required';
    $('#verifyQr').src = `/api/properties/${encodeURIComponent(featured.property_number)}/qr.png`;
  } catch (_) { /* The dashboard stays usable if no P001 fixture exists. */ }
}

function renderActivity(items) {
  const host = $('#activityList');
  if (!host) return;
  host.innerHTML = items.map((item) => `<div class="activity-item">
    <span class="activity-icon">${item.transaction_type === 'Transfer' ? '↔' : '+'}</span>
    <div><strong>${escapeHtml(item.transaction_type)}</strong><span>${escapeHtml(item.property_number)} · ${escapeHtml(item.performed_by_name)}</span></div>
    <small>${dateText(item.transaction_date)}</small>
  </div>`).join('') || '<p class="empty-state">No registry activity yet.</p>';
}

async function loadProperties() {
  const search = $('#propertySearch')?.value.trim() || '';
  const status = state.filter === 'all' ? '' : state.filter;
  const params = new URLSearchParams({ search, status });
  try {
    state.properties = await api(`/api/properties?${params}`);
    renderProperties();
    fillPropertySelect();
    fillPropertySuggestions();
  } catch (error) { showToast(error.message); }
}

function fillPropertySuggestions() {
  const list = $('#propertyOptions');
  if (!list) return;
  list.innerHTML = state.properties.map((p) => `<option value="${escapeHtml(p.property_number)}" label="${escapeHtml(p.current_owner)} · ${escapeHtml(p.property_type)}"></option>`).join('');
}

function fillBoundaryPropertySelect() {
  const select = $('#boundaryProperty');
  if (!select) return;
  const properties = state.mapRecords.length ? state.mapRecords : state.properties;
  const previous = select.value;
  select.innerHTML = properties.map((p) => `<option value="${escapeHtml(p.property_number)}">${escapeHtml(p.property_number)} · ${escapeHtml(p.current_owner)}</option>`).join('');
  if (properties.some((p) => p.property_number === previous)) select.value = previous;
}

function renderProperties() {
  const tableBody = $('#propertyTableBody');
  const cardsGrid = $('#propertyCardsGrid');
  const tablePanel = $('#propertyTablePanel');

  let list = [...state.properties];

  // Filter by Property Status
  if (state.filter && state.filter !== 'all') {
    list = list.filter((p) => p.property_status === state.filter);
  }

  // Filter by Property Type
  if (state.propertyType && state.propertyType !== 'all') {
    list = list.filter((p) => p.property_type === state.propertyType);
  }

  // Sorting
  if (state.propertySort === 'area_desc') {
    list.sort((a, b) => Number(b.area || 0) - Number(a.area || 0));
  } else if (state.propertySort === 'area_asc') {
    list.sort((a, b) => Number(a.area || 0) - Number(b.area || 0));
  } else if (state.propertySort === 'date_desc') {
    list.sort((a, b) => new Date(b.registration_date || 0) - new Date(a.registration_date || 0));
  } else if (state.propertySort === 'date_asc') {
    list.sort((a, b) => new Date(a.registration_date || 0) - new Date(b.registration_date || 0));
  } else {
    list.sort((a, b) => Number(a.property_id || 0) - Number(b.property_id || 0));
  }

  // Toggle Table vs Cards View visibility
  if (state.viewMode === 'table') {
    cardsGrid?.classList.add('hidden');
    tablePanel?.classList.remove('hidden');
  } else {
    cardsGrid?.classList.remove('hidden');
    tablePanel?.classList.add('hidden');
  }

  // Render Table Rows
  if (tableBody) {
    tableBody.innerHTML = list.map((p) => `<tr>
      <td><strong>${escapeHtml(p.property_number)}</strong><small>${escapeHtml(p.property_type)}</small></td>
      <td>${escapeHtml(p.village || p.location)}, ${escapeHtml(p.city)}<small>${escapeHtml(p.district || p.state)}</small></td>
      <td>${Number(p.area).toLocaleString('en-IN')} sq.ft</td>
      <td>${escapeHtml(p.current_owner)}</td>
      <td><span class="status-badge ${p.property_status ? p.property_status.toLowerCase() : 'registered'}">${escapeHtml(p.property_status)}</span></td>
      <td>
        <div style="display: flex; gap: 6px;">
          <button class="action-btn-sm" data-property="${escapeHtml(p.property_number)}" type="button">Details</button>
          <button class="action-btn-sm" data-cert="${escapeHtml(p.property_number)}" type="button" title="View Official Title Certificate">Certificate</button>
        </div>
      </td>
    </tr>`).join('') || '<tr><td colspan="6" style="text-align: center; padding: 24px;">No matching properties found.</td></tr>';
  }

  // Render Cards Grid
  if (cardsGrid) {
    if (!list.length) {
      cardsGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 48px; background: var(--card-bg); border: 1px solid var(--border-color); border-radius: 16px;"><p class="empty-state">No matching properties found. Try adjusting your filters.</p></div>';
      return;
    }

    cardsGrid.innerHTML = list.map((p) => {
      const areaSqFt = Number(p.area);
      const areaSqM = (areaSqFt * 0.092903).toFixed(1);
      const initials = (p.current_owner || 'Owner').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
      const statusClass = p.property_status ? p.property_status.toLowerCase() : 'registered';

      return `<article class="property-card">
        <div class="property-card-header">
          <div>
            <div class="property-id-badge">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--brand-emerald)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Z"/></svg>
              <span>${escapeHtml(p.property_number)}</span>
            </div>
            <div class="mini-copy" style="margin-top: 3px;">Reg. ${dateText(p.registration_date)}</div>
          </div>
          <span class="property-type-tag">${escapeHtml(p.property_type)}</span>
        </div>

        <div class="property-card-body">
          <div class="card-info-row">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
            <span><strong>${escapeHtml(p.village || p.location)}</strong>, ${escapeHtml(p.city)}</span>
          </div>

          <div class="card-info-row">
            <div class="avatar" style="width: 22px; height: 22px; font-size: 10px; margin: 0;">${escapeHtml(initials)}</div>
            <span>Owner: <strong>${escapeHtml(p.current_owner)}</strong></span>
          </div>

          <div class="property-card-metrics">
            <div class="metric-item">
              <span>Land Area</span>
              <strong>${areaSqFt.toLocaleString('en-IN')} <small style="font-size: 10px; font-weight: normal;">sq.ft</small></strong>
            </div>
            <div class="metric-item">
              <span>Metric Measure</span>
              <strong>${areaSqM} <small style="font-size: 10px; font-weight: normal;">m²</small></strong>
            </div>
          </div>
        </div>

        <div class="property-card-footer">
          <span class="status-badge ${statusClass}">
            <span class="pulse" style="width: 6px; height: 6px;"></span>
            ${escapeHtml(p.property_status)}
          </span>
          <div class="card-actions">
            <button class="action-btn-sm" data-cert="${escapeHtml(p.property_number)}" type="button" title="View Official Title Certificate">Certificate</button>
            <button class="action-btn-sm" data-property="${escapeHtml(p.property_number)}" type="button">Details</button>
          </div>
        </div>
      </article>`;
    }).join('');
  }
}

async function loadUsers() {
  try {
    const users = await api('/api/users');
    const options = users.map((u) => `<option value="${u.user_id}">${escapeHtml(u.full_name)} (#${u.user_id})</option>`).join('');
    ['registerOwner', 'transferOwner'].forEach((id) => {
      const select = document.getElementById(id);
      if (select) select.innerHTML = options;
    });
  } catch (error) { showToast(error.message); }
}

function fillPropertySelect() {
  const select = $('#transferProperty');
  if (!select) return;
  select.innerHTML = state.properties.map((p) => `<option value="${p.property_id}">${escapeHtml(p.property_number)} · ${escapeHtml(p.current_owner)}</option>`).join('');
  fillBoundaryPropertySelect();
  loadTransferIntegrity();
}

async function loadTransfers() {
  try {
    const rows = await api('/api/transfers');
    $('#transferTimeline').innerHTML = rows.map((t) => `<div class="timeline-entry">
      <div class="timeline-date">${dateText(t.transaction_date)}</div><div class="timeline-marker">↔</div>
      <div class="timeline-copy"><strong>${escapeHtml(t.property_number)} · ${escapeHtml(t.previous_owner || '—')} → ${escapeHtml(t.new_owner || '—')}</strong>
      <span>TX-${t.transaction_id} · ${escapeHtml(t.transaction_status)}</span>
      <span class="timeline-hash">${escapeHtml(shortHash(t.current_data_hash))}</span></div>
      <button class="text-btn" data-property="${escapeHtml(t.property_number)}" type="button">Record</button>
    </div>`).join('') || '<p class="empty-state">No ownership transfers recorded.</p>';
  } catch (error) { showToast(error.message); }
}

async function loadTransferRequests() {
  const host = $('#transferRequestQueue');
  if (!host || !state.auth) return;
  host.innerHTML = '<p class="empty-state">Loading requests…</p>';
  try {
    state.transferRequests = await api('/api/transfer-requests');
    const pendingCount = (state.transferRequests || []).filter(r => r.request_status === 'Pending').length;
    const badge = $('#navTransferBadge');
    if (badge) {
      badge.textContent = pendingCount;
      badge.dataset.count = pendingCount;
      badge.style.display = pendingCount > 0 ? 'inline-block' : 'none';
    }
    const heroPending = $('#heroPendingCount');
    if (heroPending) {
      heroPending.textContent = pendingCount > 0 ? `${pendingCount} Pending Review` : 'All Approved';
    }
    updatePriorityActionDeck(pendingCount);
    const canReview = ['Approver', 'Admin'].includes(state.auth.role);
    host.innerHTML = state.transferRequests.map((item) => {
      const pending = item.request_status === 'Pending';
      const self = Number(item.requested_by) === Number(state.auth.user_id);
      const actions = canReview && pending ? (self ? '<p class="request-self-note">You submitted this request. A different approver must review it.</p>' : `<div class="request-actions"><button class="outline-btn reject-request" data-request-decision="Rejected" data-request-id="${item.transfer_request_id}" type="button">Reject</button><button class="primary-btn" data-request-decision="Approved" data-request-id="${item.transfer_request_id}" type="button">Review and approve</button></div>`) : '';
      return `<article class="request-card ${pending ? 'pending' : ''}"><div class="request-card-heading"><div><span class="section-kicker">REQUEST ${item.transfer_request_id}</span><h4>${escapeHtml(item.property_number)}</h4></div><span class="request-status ${item.request_status.toLowerCase()}">${escapeHtml(item.request_status)}</span></div><div class="request-facts"><span><small>Current owner at request</small><strong>${escapeHtml(item.previous_owner)}</strong></span><span><small>Proposed owner</small><strong>${escapeHtml(item.proposed_owner)}</strong></span><span><small>Requested by</small><strong>${escapeHtml(item.requested_by_name)} · ${dateText(item.requested_at)}</strong></span><span><small>Property details</small><strong>${escapeHtml(item.location)}, ${escapeHtml(item.city)} · ${escapeHtml(item.area)} sq.ft</strong></span></div><div class="request-reason"><strong>Reason</strong><p>${escapeHtml(item.request_reason)}</p><strong>Supporting reference</strong><p>${escapeHtml(item.supporting_document_reference)}</p></div>${item.review_note ? `<div class="request-review-note"><strong>Review note · ${escapeHtml(item.reviewed_by_name || 'Reviewer')}</strong><p>${escapeHtml(item.review_note)}</p></div>` : ''}${item.resulting_transaction_id ? `<div class="request-transaction">Approved · TX-${item.resulting_transaction_id}</div>` : ''}${actions}</article>`;
    }).join('') || '<p class="empty-state">No transfer requests are available for this account.</p>';
  } catch (error) {
    host.innerHTML = `<p class="empty-state">Could not load transfer requests: ${escapeHtml(error.message)}</p>`;
  }
}

function closeWorkflowModal(name) {
  $(`#${name}Modal`)?.classList.add('hidden');
  document.body.classList.remove('modal-open');
}

function showTransferConfirmation() {
  const propertyId = Number($('#transferProperty').value);
  const newOwnerId = Number($('#transferOwner').value);
  const property = state.properties.find((item) => Number(item.property_id) === propertyId);
  const newOwnerOption = $('#transferOwner').selectedOptions[0];
  if (!property || !newOwnerOption) return showToast('Choose a property and proposed owner.');
  if (Number(property.current_owner_id) === newOwnerId) return showToast('The proposed owner is already the current owner.');
  state.transferDraft = { property_id: propertyId, new_owner_id: newOwnerId,
    transfer_reason: $('#transferReason').value.trim(),
    document_reference: $('#transferDocumentReference').value.trim(), confirm_understanding: true };
  $('#transferConfirmSummary').innerHTML = `<dl><dt>Property</dt><dd>${escapeHtml(property.property_number)} · ${escapeHtml(property.property_type)}</dd><dt>Location and area</dt><dd>${escapeHtml(property.location)}, ${escapeHtml(property.city)} · ${escapeHtml(property.area)} sq.ft</dd><dt>Current owner</dt><dd>${escapeHtml(property.current_owner)}</dd><dt>Proposed owner</dt><dd>${escapeHtml(newOwnerOption.textContent)}</dd><dt>Reason</dt><dd>${escapeHtml(state.transferDraft.transfer_reason)}</dd><dt>Supporting document reference</dt><dd>${escapeHtml(state.transferDraft.document_reference)}</dd><dt>Requested by</dt><dd>${escapeHtml(state.auth.full_name)} · ${escapeHtml(state.auth.role)}</dd></dl>`;
  $('#transferConfirmAcknowledgement').checked = false;
  $('#confirmTransferRequest').disabled = true;
  $('#transferConfirmModal').classList.remove('hidden');
  document.body.classList.add('modal-open');
  $('#transferConfirmAcknowledgement').focus();
}

function openDecisionModal(requestId, decision) {
  const item = state.transferRequests.find((requestItem) => Number(requestItem.transfer_request_id) === Number(requestId));
  if (!item) return showToast('This request is no longer in the queue. Refresh and try again.');
  if (Number(item.requested_by) === Number(state.auth.user_id)) return showToast('You cannot review your own request.');
  state.decisionDraft = { transfer_request_id: Number(requestId), decision };
  $('#decisionTitle').textContent = decision === 'Approved' ? 'Approve transfer request?' : 'Reject transfer request?';
  $('#decisionSummary').textContent = `${item.property_number}: ${item.previous_owner} → ${item.proposed_owner}. Reference ${item.supporting_document_reference}. Approval commits the owner change; rejection leaves ownership unchanged.`;
  $('#decisionNote').value = '';
  $('#decisionAcknowledgement').checked = false;
  $('#confirmDecision').textContent = decision === 'Approved' ? 'Confirm approval' : 'Confirm rejection';
  $('#confirmDecision').disabled = true;
  $('#decisionModal').classList.remove('hidden');
  document.body.classList.add('modal-open');
  $('#decisionNote').focus();
}

async function submitTransferRequest() {
  if (!state.transferDraft) return;
  const button = $('#confirmTransferRequest');
  button.disabled = true;
  button.textContent = 'Submitting request…';
  try {
    const result = await api('/api/transfer-requests', { method: 'POST', body: JSON.stringify(state.transferDraft) });
    closeWorkflowModal('transferConfirm');
    state.transferDraft = null;
    $('#transferForm').reset();
    $('#transferMessage').className = 'form-message form-success-message';
    $('#transferMessage').textContent = `${result.message} Request #${result.transfer_request_id} is pending.`;
    await loadTransferRequests();
    showToast('Request submitted. Ownership remains unchanged while it awaits review.');
  } catch (error) {
    $('#transferMessage').className = 'form-message form-error-message';
    $('#transferMessage').textContent = error.message;
  } finally {
    button.disabled = !$('#transferConfirmAcknowledgement').checked;
    button.textContent = 'Submit for independent review';
  }
}

async function submitTransferDecision() {
  if (!state.decisionDraft) return;
  const reviewNote = $('#decisionNote').value.trim();
  if (reviewNote.length < 10) return $('#decisionNote').focus();
  const button = $('#confirmDecision');
  button.disabled = true;
  button.textContent = 'Saving decision…';
  try {
    const result = await api(`/api/transfer-requests/${state.decisionDraft.transfer_request_id}/decision`, {
      method: 'PUT', body: JSON.stringify({ ...state.decisionDraft, review_note: reviewNote, confirm_review: true }),
    });
    closeWorkflowModal('decision');
    state.decisionDraft = null;
    showToast(result.transaction_id ? `${result.message} TX-${result.transaction_id}.` : result.message);
    await Promise.all([loadTransferRequests(), loadTransfers(), loadProperties(), loadHealthAndDashboard(), loadMap()]);
  } catch (error) {
    $('#decisionSummary').textContent = error.message;
  } finally {
    button.disabled = !$('#decisionAcknowledgement').checked || $('#decisionNote').value.trim().length < 10;
    button.textContent = state.decisionDraft?.decision === 'Rejected' ? 'Confirm rejection' : 'Confirm approval';
  }
}

async function loadTransferIntegrity() {
  const host = $('#transferIntegrity');
  const button = $('#commitTransferBtn');
  const selectedId = $('#transferProperty')?.value;
  const record = state.properties.find((property) => String(property.property_id) === String(selectedId));
  if (!host || !button) return;
  if (!record) {
    host.className = 'transfer-integrity';
    host.textContent = 'No property is available to check.';
    button.disabled = true;
    return;
  }
  host.className = 'transfer-integrity checking';
  host.textContent = `Checking registry integrity before transfer of ${record.property_number}…`;
  button.disabled = true;
  try {
    const result = await api(`/api/verify/${encodeURIComponent(record.property_number)}`);
    const chain = result.transaction_chain;
    if (chain.valid) {
      host.className = 'transfer-integrity good';
      host.innerHTML = `<strong>Chain valid</strong><span>${chain.checked} transaction(s) checked across the registry. Transfer is available.</span>`;
      button.disabled = false;
    } else {
      const first = chain.failures?.[0];
      host.className = 'transfer-integrity bad';
      host.innerHTML = `<strong>Transfer blocked: integrity issue found</strong><span>${chain.failures.length} chain issue(s) across ${chain.checked} transaction(s)${first ? ` · first issue at TX-${first.transaction_id}: ${escapeHtml(first.problem)}` : ''}. Resolve or reset the demo tampering before transferring.</span>`;
      button.disabled = true;
    }
  } catch (error) {
    host.className = 'transfer-integrity bad';
    host.textContent = `Could not check chain integrity: ${error.message}`;
    button.disabled = true;
  }
}

function closeModal() {
  $('#recordModal').classList.add('hidden');
  document.body.classList.remove('modal-open');
}

function setSidebarOpen(open) {
  $('#sidebar')?.classList.toggle('open', open);
  document.body.classList.toggle('mobile-nav-open', open);
  $('#mobileMenu')?.setAttribute('aria-expanded', String(open));
}

async function openRecord(identifier) {
  try {
    const p = await api(`/api/properties/${encodeURIComponent(identifier)}`);
    const verification = await api(`/api/verify/${encodeURIComponent(p.property_number)}`);
    const history = p.history.map((h) => `<div><strong>${escapeHtml(h.previous_owner || 'Initial registration')} → ${escapeHtml(h.new_owner)}</strong><span>${dateText(h.transfer_date)} · TX-${h.transaction_id} · ${escapeHtml(shortHash(h.current_data_hash))}</span></div>`).join('');
    const documents = (p.documents || []).map((d) => `<div class="record-card"><span>${escapeHtml(d.document_type)} · ${escapeHtml(d.verification_status)}</span><strong>${escapeHtml(d.document_number)}</strong><small>SHA-256 ${escapeHtml(shortHash(d.document_hash))}</small></div>`).join('') || '<p>No documents stored.</p>';
    const failedTransactionIds = new Set((verification.transaction_chain.failures || []).map((failure) => Number(failure.transaction_id)));
    const firstChainFailure = verification.transaction_chain.failures?.[0];
    const transactions = (p.transactions || []).slice().reverse().map((t) => {
      const failed = failedTransactionIds.has(Number(t.transaction_id));
      const signAction = ['Approver', 'Admin'].includes(state.auth?.role) ? `<button class="text-btn" data-sign="${t.transaction_id}" type="button">Sign / verify</button>` : '';
      return `<article class="hash-step ${failed ? 'broken' : 'linked'}"><div class="hash-step-title"><strong>TX-${t.transaction_id} · ${escapeHtml(t.transaction_type)}</strong><span>${failed ? 'Integrity issue' : 'Hash link recorded'}</span></div><div class="hash-pair"><div><small>Previous hash</small><code>${escapeHtml(shortHash(t.previous_data_hash))}</code></div><div><small>Current hash</small><code>${escapeHtml(shortHash(t.current_data_hash))}</code></div></div>${signAction}</article>`;
    }).join('');
    $('#modalContent').innerHTML = `<div class="record-top"><div><div class="section-kicker">PROPERTY RECORD</div><h2 class="modal-title">${escapeHtml(p.property_number)}</h2><p>${escapeHtml(p.property_type)} · ${escapeHtml(p.property_status)}</p></div><span class="tag ${verification.verified ? 'green' : ''}">${verification.verified ? 'Verified' : 'Review required'}</span></div>
      <div class="record-grid">
        <div class="record-card"><span>Current owner</span><strong>${escapeHtml(p.current_owner)}</strong></div><div class="record-card"><span>Area</span><strong>${escapeHtml(p.area)} sq.ft</strong></div>
        <div class="record-card"><span>Location</span><strong>${escapeHtml(p.village || p.location)}, ${escapeHtml(p.city)}</strong></div><div class="record-card"><span>Registered</span><strong>${dateText(p.registration_date)}</strong></div>
        <div class="record-card"><span>Record chain</span><strong>${verification.transaction_chain.valid ? 'Valid' : 'Tampering detected'}</strong></div><div class="record-card"><span>Documents</span><strong>${verification.document_integrity ? 'Hash verified' : 'Review required'}</strong></div>
      </div>
      <div class="record-section"><h4>Ownership history</h4><div class="record-history">${history || '<span>No history found.</span>'}</div></div>
      <div class="record-section"><h4>Documents</h4><div class="record-grid">${documents}</div></div>
      <div class="record-section"><h4>Hash chain · ${verification.transaction_chain.valid ? 'valid' : 'integrity issue detected'}</h4>${firstChainFailure ? `<div class="hash-chain-alert"><strong>First detected issue: TX-${firstChainFailure.transaction_id}</strong><span>${escapeHtml(firstChainFailure.problem)}. Verification covers the entire registry.</span></div>` : ''}<p class="chain-explainer">Each current hash is calculated from the transaction fields and the previous transaction hash. The verifier recomputes the links across the registry.</p>${transactions || '<span>No transactions found.</span>'}</div>
      <div class="record-actions"><img class="record-qr" src="/api/properties/${encodeURIComponent(p.property_number)}/qr.png" alt="QR for ${escapeHtml(p.property_number)}" /><div><button class="outline-btn" data-verify="${escapeHtml(p.property_number)}" type="button">Verify record</button> <a class="text-btn" href="/property/${encodeURIComponent(p.property_number)}" target="_blank">Open QR page</a><p>Scan the QR to open local verification.</p></div></div>`;
    $('#recordModal').classList.remove('hidden');
    document.body.classList.add('modal-open');
    $('#modalClose')?.focus();
    verifyProperty(p.property_number);
  } catch (error) { showToast(error.message); }
}

async function verifyProperty(identifier) {
  if (!identifier) return;
  try {
    const result = await api(`/api/verify/${encodeURIComponent(identifier)}`);
    $('#verifyInput').value = result.property_number;
    $('#verifyResult').classList.remove('hidden');
    $('#verifyResult').innerHTML = `<div class="verification-state ${result.verified ? 'pass' : 'fail'}"><strong>${result.verified ? '✓ Verified' : '⚠ Review required'}</strong>
      <span>Property exists · ${escapeHtml(result.property_number)}</span><span>Documents: ${result.document_integrity ? 'hash valid' : 'missing or invalid'}</span>
      <span>Transaction chain: ${result.transaction_chain.valid ? 'valid' : 'tampering detected'} (${result.transaction_chain.checked} records)</span>
      ${result.transaction_chain.failures?.length ? `<span>First issue at TX-${result.transaction_chain.failures[0].transaction_id}</span>` : ''}</div>`;
  } catch (error) {
    $('#verifyResult').classList.remove('hidden');
    $('#verifyResult').innerHTML = `<div class="verification-state fail"><strong>Not verified</strong><span>${escapeHtml(error.message)}</span></div>`;
  }
}

function calculatePolygonAreaSqM(points) {
  if (points.length < 3) return 0;
  const radius = 6378137;
  let total = 0;
  const len = points.length;
  for (let i = 0; i < len; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % len];
    const lat1 = (p1[0] * Math.PI) / 180;
    const lat2 = (p2[0] * Math.PI) / 180;
    const lng1 = (p1[1] * Math.PI) / 180;
    const lng2 = (p2[1] * Math.PI) / 180;
    total += (lng2 - lng1) * (2 + Math.sin(lat1) + Math.sin(lat2));
  }
  return Math.abs((total * radius * radius) / 2.0);
}

function calculatePerimeterMeters(points) {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const R = 6371e3;
    const phi1 = (p1[0] * Math.PI) / 180;
    const phi2 = (p2[0] * Math.PI) / 180;
    const deltaPhi = ((p2[0] - p1[0]) * Math.PI) / 180;
    const deltaLambda = ((p2[1] - p1[1]) * Math.PI) / 180;
    const a = Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
              Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    total += R * c;
  }
  return total;
}

function switchMapLayer(layerName) {
  if (!state.map || !state.mapTileLayers[layerName]) return;
  Object.values(state.mapTileLayers).forEach((layer) => {
    if (state.map.hasLayer(layer)) state.map.removeLayer(layer);
  });
  state.mapTileLayers[layerName].addTo(state.map);
  state.mapTileLayers[layerName].bringToBack();
  state.activeMapLayer = layerName;
  $$('.map-layer-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.layer === layerName));
}

async function loadMap() {
  const host = $('#propertyMap');
  if (!host) return;
  try {
    const rows = await api('/api/map/properties');
    if (!window.L) { $('#mapMessage').textContent = 'Map tiles need a network connection to load tiles. Coordinates are still available from the property list.'; return; }
    if (!state.map) {
      state.map = L.map(host).setView([19.4, 75.3], 6);

      state.mapTileLayers.osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' });
      state.mapTileLayers.satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Tiles &copy; Esri &mdash; DigitalGlobe, GeoEye, Earthstar Geographics' });
      state.mapTileLayers.carto = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', { maxZoom: 19, attribution: '&copy; CartoDB' });

      state.mapTileLayers.osm.addTo(state.map);
      state.activeMapLayer = 'osm';

      // Add Custom Layer Switcher HUD on the map
      const layerSwitcher = document.createElement('div');
      layerSwitcher.className = 'map-layer-switcher';
      layerSwitcher.innerHTML = `
        <button class="map-layer-btn active" data-layer="osm" type="button">Street Map</button>
        <button class="map-layer-btn" data-layer="satellite" type="button">🛰️ Satellite Imagery</button>
        <button class="map-layer-btn" data-layer="carto" type="button">Clean Canvas</button>
      `;
      host.appendChild(layerSwitcher);
      layerSwitcher.addEventListener('click', (e) => {
        const btn = e.target.closest('.map-layer-btn');
        if (btn) switchMapLayer(btn.dataset.layer);
      });

      state.mapMarkers = L.featureGroup().addTo(state.map);
      state.mapBoundaries = L.featureGroup().addTo(state.map);
      state.existingDraftLayer = L.featureGroup().addTo(state.map);
      state.map.on('click', (event) => {
        if (state.editingExistingBoundary) addBoundaryPoint('existing', event.latlng);
      });
    }
    state.mapRecords = rows;
    state.mapMarkers.clearLayers();
    state.mapBoundaries.clearLayers();
    state.existingDraftLayer.clearLayers();
    state.markerByProperty.clear();
    let markerCount = 0;
    let syntheticCount = 0;
    let boundaryCount = 0;
    rows.forEach((p) => {
      const latitude = Number(p.latitude), longitude = Number(p.longitude);
      const hasPoint = p.latitude !== null && p.longitude !== null && Number.isFinite(latitude) && Number.isFinite(longitude);
      const coordinateDescription = p.coordinate_source === 'Synthetic demo' ? 'Synthetic demo location' :
        p.coordinate_source === 'Verified survey' ? 'Verified survey coordinate' :
          p.coordinate_source === 'User entered' ? 'User-entered coordinate' : 'No saved point coordinate';
      const overlapText = p.possible_overlaps?.length ? `Possible outline overlap: ${p.possible_overlaps.join(', ')}. Review required.` : 'No overlap found among saved outlines.';
      if (hasPoint) {
        const marker = L.marker([latitude, longitude]).addTo(state.mapMarkers);
        state.markerByProperty.set(p.property_number, marker);
        marker.bindPopup(`<div class="map-popup">
          <strong>${escapeHtml(p.property_number)}</strong>
          <span>${escapeHtml(p.village)}, ${escapeHtml(p.district)}</span>
          <span>Owner: <strong>${escapeHtml(p.current_owner)}</strong></span>
          <span>Area: ${Number(p.area).toLocaleString('en-IN')} sq.ft · ${escapeHtml(p.property_status)}</span>
          <small>${coordinateDescription}</small>
          <small>Documents: ${p.document_integrity ? 'integrity passed' : 'review needed'} · Chain: ${p.transaction_chain_valid ? 'valid' : 'review needed'}</small>
          ${p.boundary_geojson ? `<small>${escapeHtml(overlapText)}</small>` : ''}
          <div style="display: flex; gap: 6px; margin-top: 8px;">
            <button class="action-btn-sm" data-property="${escapeHtml(p.property_number)}" type="button">View record</button>
            <button class="action-btn-sm" data-cert="${escapeHtml(p.property_number)}" type="button">Certificate</button>
          </div>
        </div>`);
        markerCount++;
        if (p.coordinate_source === 'Synthetic demo') syntheticCount++;
      }
      if (p.boundary_geojson) {
        const geometry = typeof p.boundary_geojson === 'string' ? JSON.parse(p.boundary_geojson) : p.boundary_geojson;
        const outline = L.geoJSON(geometry, { style: { color: '#059669', weight: 3, fillColor: '#10b981', fillOpacity: 0.25 } }).addTo(state.mapBoundaries);
        outline.bindPopup(`<div class="map-popup">
          <strong>${escapeHtml(p.property_number)}</strong>
          <span>${escapeHtml(p.boundary_source || 'User drawn')} parcel outline</span>
          <span>Owner: <strong>${escapeHtml(p.current_owner)}</strong></span>
          <span>Area: ${Number(p.area).toLocaleString('en-IN')} sq.ft · ${escapeHtml(p.property_status)}</span>
          <small>Documents: ${p.document_integrity ? 'integrity passed' : 'review needed'} · Chain: ${p.transaction_chain_valid ? 'valid' : 'review needed'}</small>
          <small>${escapeHtml(overlapText)}</small>
          <div style="display: flex; gap: 6px; margin-top: 8px;">
            <button class="action-btn-sm" data-property="${escapeHtml(p.property_number)}" type="button">View record</button>
            <button class="action-btn-sm" data-cert="${escapeHtml(p.property_number)}" type="button">Certificate</button>
          </div>
        </div>`);
        boundaryCount++;
      }
    });
    fillBoundaryPropertySelect();
    $('#mapMessage').textContent = `${markerCount} map markers across ${rows.length} records; ${boundaryCount} saved parcel outline(s). ${syntheticCount} marker(s) use illustrative demo coordinates.`;
  } catch (error) { $('#mapMessage').textContent = error.message; }
}

function initRegistrationMap() {
  const host = $('#registrationMap');
  if (!host || !window.L) {
    if (host) $('#registrationMapMessage').textContent = 'The map needs an internet connection to load its map library and tiles.';
    return;
  }
  if (!state.registrationMap) {
    state.registrationMap = L.map(host).setView([19.4, 75.3], 6);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20, attribution: '&copy; OpenStreetMap contributors' }).addTo(state.registrationMap);
    state.registrationLayer = L.featureGroup().addTo(state.registrationMap);
    state.registrationMap.on('click', (event) => {
      if (state.drawingRegistrationBoundary) addBoundaryPoint('registration', event.latlng);
    });
  }
  window.setTimeout(() => state.registrationMap?.invalidateSize(), 100);
}

function renderBoundaryDraft(kind) {
  const points = kind === 'registration' ? state.registrationPoints : state.existingPoints;
  const layer = kind === 'registration' ? state.registrationLayer : state.existingDraftLayer;
  if (!layer) return;
  layer.clearLayers();
  points.forEach((point, index) => {
    L.circleMarker(point, { radius: 6, color: '#fff', weight: 2, fillColor: '#059669', fillOpacity: 1 })
      .bindTooltip(String(index + 1), { permanent: true, direction: 'top', className: 'plot-point-tooltip' }).addTo(layer);
  });
  if (points.length >= 2) {
    if (points.length >= 3) L.polygon(points, { color: '#059669', weight: 3, fillColor: '#10b981', fillOpacity: 0.3 }).addTo(layer);
    else L.polyline(points, { color: '#059669', weight: 3, dashArray: '6 5' }).addTo(layer);
  }
}

function addBoundaryPoint(kind, latlng) {
  const points = kind === 'registration' ? state.registrationPoints : state.existingPoints;
  points.push([latlng.lat, latlng.lng]);
  renderBoundaryDraft(kind);
  const message = kind === 'registration' ? $('#registrationMapMessage') : $('#existingMapMessage');

  if (points.length >= 3) {
    const areaSqM = calculatePolygonAreaSqM(points);
    const areaSqFt = (areaSqM * 10.7639).toFixed(1);
    const gunthas = (areaSqFt / 1089).toFixed(2);
    const perimeterM = calculatePerimeterMeters(points).toFixed(1);
    const perimeterFt = (perimeterM * 3.28084).toFixed(1);
    message.innerHTML = `<strong>${points.length} corners plotted:</strong> Estimated Area ~<strong>${Number(areaSqFt).toLocaleString('en-IN')} sq.ft</strong> (${Number(areaSqM).toFixed(1)} m² / ${gunthas} Gunthas) · Perimeter ~${perimeterFt} ft (${perimeterM} m). Finish outline to save.`;
  } else {
    message.textContent = `${points.length} corner${points.length === 1 ? '' : 's'} added. Click each plot corner in order (minimum 3 corners needed).`;
  }
}

function finishBoundaryDrawing(kind) {
  const points = kind === 'registration' ? state.registrationPoints : state.existingPoints;
  const message = kind === 'registration' ? $('#registrationMapMessage') : $('#existingMapMessage');
  if (points.length < 3) {
    message.textContent = 'Add at least three corners to make a plot boundary.';
    return;
  }
  const geometry = L.polygon(points).toGeoJSON().geometry;
  if (kind === 'registration') {
    state.drawingRegistrationBoundary = false;
    $('#registerBoundary').value = JSON.stringify(geometry);
    const center = L.polygon(points).getBounds().getCenter();
    $('#registerLatitude').value = center.lat.toFixed(7);
    $('#registerLongitude').value = center.lng.toFixed(7);
    message.textContent = `${points.length} corners drawn. The map marker will use the saved parcel’s center. This is user-drawn, not a verified survey.`;
  } else {
    state.editingExistingBoundary = false;
    message.textContent = `${points.length} corners drawn. Choose Save boundary to attach this outline to the selected property.`;
  }
}

function clearBoundaryDraft(kind) {
  if (kind === 'registration') {
    const hadDrawnBoundary = Boolean($('#registerBoundary').value);
    state.drawingRegistrationBoundary = false;
    state.registrationPoints = [];
    state.registrationLayer?.clearLayers();
    $('#registerBoundary').value = '';
    if (hadDrawnBoundary) {
      $('#registerLatitude').value = '';
      $('#registerLongitude').value = '';
    }
    $('#registrationMapMessage').textContent = 'Outline cleared. Draw a boundary to use its center as the map marker, or enter coordinates above.';
  } else {
    state.editingExistingBoundary = false;
    state.existingPoints = [];
    state.existingDraftLayer?.clearLayers();
    $('#existingMapMessage').textContent = 'Draft cleared. A saved boundary is unchanged until a new outline is saved.';
  }
}

function undoBoundaryPoint(kind) {
  const points = kind === 'registration' ? state.registrationPoints : state.existingPoints;
  if (points.length) points.pop();
  renderBoundaryDraft(kind);
  const message = kind === 'registration' ? $('#registrationMapMessage') : $('#existingMapMessage');
  message.textContent = `${points.length} corners remain. Continue drawing or finish the outline when ready.`;
}

function useCurrentLocation(map, message) {
  if (!navigator.geolocation) {
    message.textContent = 'This browser does not provide location access. Pan and zoom the map to the plot instead.';
    return;
  }
  message.textContent = 'Waiting for browser location permission…';
  navigator.geolocation.getCurrentPosition((position) => {
    const point = [position.coords.latitude, position.coords.longitude];
    map.setView(point, 18);
    message.textContent = 'Map centered on this device. Confirm the plot location before drawing; device GPS can be approximate.';
    if (map === state.registrationMap) {
      $('#registerLatitude').value = point[0].toFixed(7);
      $('#registerLongitude').value = point[1].toFixed(7);
    }
  }, () => { message.textContent = 'Could not get device location. Allow location access or pan and zoom manually.'; }, { enableHighAccuracy: true, timeout: 10000 });
}

function locateSelectedProperty() {
  const identifier = $('#boundaryProperty').value;
  const record = state.mapRecords.find((item) => item.property_number === identifier);
  if (!record || !state.map) return;
  const latitude = Number(record.latitude), longitude = Number(record.longitude);
  if (record.latitude === null || record.longitude === null || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    $('#existingMapMessage').textContent = 'This property has no saved coordinates. Pan and zoom to its actual location, or use device location if you are on site.';
    return;
  }
  const illustrative = record.coordinate_source === 'Synthetic demo';
  state.map.setView([latitude, longitude], Math.max(state.map.getZoom(), illustrative ? 13 : 17));
  const marker = state.markerByProperty.get(identifier);
  if (marker) marker.openPopup();
  const locationWarning = illustrative ? ' The saved point is illustrative; navigate to the real plot before drawing a precise outline.' : '';
  $('#existingMapMessage').textContent = (record.boundary_geojson ?
    'Located record. It already has a saved outline; drawing a new one and saving will replace that outline.' :
    'Located record. Draw its parcel outline, then save it to this existing property.') + locationWarning;
}

async function saveExistingBoundary() {
  const identifier = $('#boundaryProperty').value;
  if (!identifier) return showToast('Choose a property first.');
  if (state.existingPoints.length < 3) return showToast('Draw and finish a parcel outline before saving.');
  const geometry = L.polygon(state.existingPoints).toGeoJSON().geometry;
  try {
    const result = await api(`/api/properties/${encodeURIComponent(identifier)}/boundary`, {
      method: 'PUT', body: JSON.stringify({ boundary_geojson: geometry })
    });
    state.editingExistingBoundary = false;
    const overlapNotice = result.possible_overlaps?.length ? ` Possible overlap with ${result.possible_overlaps.join(', ')}; review the records because overlap alone does not prove fraud.` : ' No overlap was detected among the other saved outlines.';
    $('#existingMapMessage').textContent = `Boundary saved for ${result.property_number}. Its center coordinate was saved as user-entered.${overlapNotice}`;
    state.existingPoints = [];
    state.existingDraftLayer.clearLayers();
    await Promise.all([loadMap(), loadProperties()]);
    showToast(`Parcel boundary saved for ${result.property_number}.`);
  } catch (error) { $('#existingMapMessage').textContent = error.message; }
}

async function compareExtract() {
  const identifier = $('#extractInput').value.trim();
  const host = $('#extractResult');
  if (!identifier) return showToast('Enter a property number first.');
  host.classList.remove('hidden');
  host.innerHTML = '<div class="analysis-loading">Comparing registry and official 7/12 extract details…</div>';
  try {
    const result = await api(`/api/712/${encodeURIComponent(identifier)}`);
    const extract = result.extract;
    const comparisons = result.comparisons || {};
    const allClear = Boolean(result.matches && result.record_hash_valid);
    const areaSqFt = Number(extract.area);
    const areaGuntha = (areaSqFt / 1089).toFixed(2);
    const areaHectare = (areaSqFt / 107639).toFixed(4);

    host.innerHTML = `
      <div class="analysis-card ${allClear ? 'looks-clear' : 'needs-review'}" style="margin-bottom: 20px;">
        <div class="analysis-card-heading">
          <div><span class="analysis-kicker">CROSS-RECORD AUDIT RESULT</span><h3>${escapeHtml(extract.registry_survey)}</h3></div>
          <span class="analysis-badge ${allClear ? 'good' : 'warning'}">${allClear ? '✓ All Fields & Hash Match' : '⚠ Discrepancy Found'}</span>
        </div>
        <p class="extract-caption">Automated cross-check comparing live relational registry data with the revenue office 7/12 land extract.</p>
        <div class="extract-table">
          <div class="extract-row extract-head"><strong>Field</strong><strong>Registry Value</strong><strong>7/12 Extract Record</strong><strong>Audit Status</strong></div>
          <div class="extract-row ${comparisons.survey_number_matches ? 'match' : 'mismatch'}">
            <strong>Survey / Property No.</strong><span>${escapeHtml(extract.registry_survey)}</span><span>${escapeHtml(extract.survey_number)}</span><b>${comparisons.survey_number_matches ? 'Match' : 'Mismatch'}</b>
          </div>
          <div class="extract-row ${comparisons.owner_name_matches ? 'match' : 'mismatch'}">
            <strong>Recorded Legal Owner</strong><span>${escapeHtml(extract.current_owner)}</span><span>${escapeHtml(extract.recorded_owner_name)}</span><b>${comparisons.owner_name_matches ? 'Match' : 'Mismatch'}</b>
          </div>
          <div class="extract-row ${comparisons.area_matches ? 'match' : 'mismatch'}">
            <strong>Registered Area</strong><span>${escapeHtml(extract.registry_area)} sq.ft</span><span>${escapeHtml(extract.area)} sq.ft</span><b>${comparisons.area_matches ? 'Match' : 'Mismatch'}</b>
          </div>
        </div>
        <div class="extract-integrity ${result.record_hash_valid ? 'integrity-good' : 'integrity-bad'}">
          <strong>Extract SHA-256 Digest Integrity:</strong> ${result.record_hash_valid ? 'Valid (Hash matches pre-image data)' : 'Invalid (Cryptographic digest failed)'}
        </div>
      </div>

      <!-- Authentic Maharashtra Government 7/12 (Satbara) Presentation View -->
      <div class="official-712-paper">
        <div class="watermark-layer">७ / १२ MAHARASHTRA</div>
        <div class="official-header">
          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; font-weight: 700; color: #78350f;">महाराष्ट्र शासन · महसूल विभाग (GOVERNMENT OF MAHARASHTRA)</div>
          <h2>गाव नमुना ७ (अधिकार अभिलेख पत्रक) आणि गाव नमुना १२ (पिकांची पाहणी)</h2>
          <h3>Village Form VII-XII · Record of Rights and Crop Inspection Register</h3>
          <div style="font-size: 11px; color: #78350f; margin-top: 4px;">अंतिम प्रमाणित नोंद (Digitally Signed Revenue Record)</div>
        </div>

        <table class="official-table">
          <tr>
            <th style="width: 25%;">गाव (Village)</th>
            <td style="width: 25%; font-weight: 700;">${escapeHtml(extract.village || 'Demo Village')}</td>
            <th style="width: 25%;">तालुका (Taluka)</th>
            <td style="width: 25%;">${escapeHtml(extract.taluka || 'Demo Taluka')}</td>
          </tr>
          <tr>
            <th>जिल्हा (District)</th>
            <td>${escapeHtml(extract.district || 'Maharashtra')}</td>
            <th>भूमापन / गट क्र. (Survey No.)</th>
            <td><strong style="color: #78350f; font-size: 14px;">${escapeHtml(extract.survey_number)}</strong></td>
          </tr>
          <tr>
            <th>भोगवटादाराचे नाव (Occupant / Owner)</th>
            <td colspan="3"><strong style="font-size: 14px;">${escapeHtml(extract.recorded_owner_name)}</strong> (खाते क्र. ${extract.property_id})</td>
          </tr>
          <tr>
            <th>एकूण क्षेत्र (Total Area)</th>
            <td><strong>${areaSqFt.toLocaleString('en-IN')} चौ. फूट</strong></td>
            <th>हेक्टर-आर / गुंठे (Standard Measure)</th>
            <td>${areaHectare} हे. (${areaGuntha} गुंठे / Gunthas)</td>
          </tr>
          <tr>
            <th>आकारणी (Land Assessment Tax)</th>
            <td>रु. ${(areaSqFt * 0.05).toFixed(2)}</td>
            <th>पोट-खराब (Uncultivable Area)</th>
            <td>निरंक (Nil)</td>
          </tr>
          <tr>
            <th>इतर हक्क व बोजा (Encumbrances / Liabilities)</th>
            <td colspan="3">कोणताही बोजा नाही (Free from encumbrance / Clean Title Record)</td>
          </tr>
        </table>

        <div style="margin-top: 16px; border-top: 1px dashed #78350f; padding-top: 12px; display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #78350f;">
          <div>
            <div>Extract Identification: <strong>${escapeHtml(extract.extract_number || 'EXT-712-DEMO')}</strong></div>
            <div>Digital Record Digest: <code style="font-size: 10px;">${escapeHtml(extract.record_hash)}</code></div>
          </div>
          <div style="text-align: right;">
            <div style="font-weight: 700;">तलाठी / मंडल अधिकारी</div>
            <div>कार्यालय, महाराष्ट्र शासन</div>
          </div>
        </div>
      </div>
    `;
  } catch (error) {
    host.innerHTML = `<div class="analysis-card needs-review"><div class="analysis-card-heading"><h3>Could not compare this record</h3></div><p>${escapeHtml(error.message)}</p></div>`;
  }
}

async function analyzeProperty() {
  const identifier = $('#analysisInput').value.trim();
  const host = $('#analysisResult');
  if (!identifier) return showToast('Enter a property number first.');
  host.classList.remove('hidden');
  host.innerHTML = '<div class="analysis-loading">Checking the available record…</div>';
  try {
    const result = await api(`/api/ai/analyze/${encodeURIComponent(identifier)}`);
    const chainValid = Boolean(result.cryptographic_chain_valid);
    const checks = result.checks || [];
    const decisionNeedsReview = checks.some((check) => !check.passed) || result.decision === 'Review recommended' || result.decision === 'Manual review required';
    const passedChecks = checks.filter((check) => check.passed);
    const reviewChecks = checks.filter((check) => !check.passed);
    const checkRows = (items) => items.map((check) => `<li class="ai-check ${check.passed ? 'passed' : 'failed'}"><span class="ai-check-icon">${check.passed ? '✓' : '!'}</span><div><strong>${escapeHtml(check.label)}</strong><small>${escapeHtml(check.detail)}</small></div><b>${check.passed ? 'Passed' : 'Review'}</b></li>`).join('');
    const notices = [result.notice, result.spatial_note].filter(Boolean).map((notice) => `<p class="analysis-notice">${escapeHtml(notice)}</p>`).join('');
    const notChecked = result.spatial_note?.includes('no drawn outline') ? ['Parcel overlap screening (no saved outline)'] : [];
    host.innerHTML = `<div class="analysis-card ${decisionNeedsReview ? 'needs-review' : 'looks-clear'}">
      <div class="analysis-card-heading"><div><span class="analysis-kicker">LOCAL RULE-BASED REVIEW</span><h3>${escapeHtml(result.property_number)}</h3></div><span class="analysis-badge ${decisionNeedsReview ? 'warning' : 'good'}">${decisionNeedsReview ? 'Review recommended' : 'Checks passed'}</span></div>
      <div class="analysis-summary"><span><small>Current owner</small><strong>${escapeHtml(result.current_owner)}</strong></span><span><small>Registry transaction chain</small><strong>${chainValid ? 'Integrity check passed' : 'Integrity check failed'}</strong></span><span><small>Overall result</small><strong>${escapeHtml(result.decision || 'Review complete')}</strong></span></div>
      <div class="review-groups">
        <section class="review-group passed-group"><h4>Passed <span>${passedChecks.length}</span></h4><ul class="ai-check-list">${checkRows(passedChecks) || '<li class="review-empty">No checks passed.</li>'}</ul></section>
        <section class="review-group flagged-group"><h4>Needs review <span>${reviewChecks.length}</span></h4><ul class="ai-check-list">${checkRows(reviewChecks) || '<li class="review-empty">No issues flagged by the configured rules.</li>'}</ul></section>
        <section class="review-group unchecked-group"><h4>Not checked <span>${notChecked.length}</span></h4><ul class="ai-check-list">${notChecked.map((item) => `<li class="review-empty">${escapeHtml(item)}</li>`).join('') || '<li class="review-empty">All available checks ran for this record.</li>'}</ul></section>
      </div>
      <div class="analysis-actions"><button class="outline-btn" data-property="${escapeHtml(result.property_number)}" type="button">View transaction hash chain</button></div>
      ${notices || '<p class="analysis-notice">This local rule-based check is a screening aid. It does not establish legal ownership.</p>'}
    </div>`;
  } catch (error) {
    host.innerHTML = `<div class="analysis-card needs-review"><div class="analysis-card-heading"><h3>Could not analyze this record</h3></div><p>${escapeHtml(error.message)}</p></div>`;
  }
}

function selectedDemoIdentifier() { return $('#demoPropertyInput')?.value.trim() || ''; }

async function refreshDemoStatus() {
  const identifier = selectedDemoIdentifier();
  const host = $('#demoMessage');
  if (!identifier) {
    host.textContent = 'Enter or choose a dedicated demo property number first.';
    return null;
  }
  host.className = 'demo-message checking';
  host.textContent = 'Checking demo eligibility and current chain status…';
  try {
    const status = await api(`/api/demo/tamper/${encodeURIComponent(identifier)}`);
    const tamperButton = $('#demoTamperBtn');
    const resetButton = $('#demoResetBtn');
    tamperButton.disabled = !status.eligible || status.tampered || !status.chain_valid;
    resetButton.disabled = !status.tampered;
    host.className = `demo-message ${status.tampered || !status.chain_valid ? 'warning' : 'good'}`;
    host.innerHTML = `<strong>${status.eligible ? (status.tampered ? 'Demo tampering is active' : 'Demo record ready') : 'Not an eligible demo ID'}</strong><span>${status.eligible ? (status.tampered ? `Registration history changed at TX-${status.transaction_id}; current registry chain is ${status.chain_valid ? 'valid' : 'invalid'}.` : (status.chain_valid ? 'Registry chain currently passes. You can run the controlled tamper demonstration.' : 'Registry already has integrity issues; reset or resolve them before starting.')) : 'Use an ID beginning DEMO- or MH-2026-DEMO-.'}</span>`;
    return status;
  } catch (error) {
    host.className = 'demo-message warning';
    host.textContent = error.message;
    $('#demoTamperBtn').disabled = true;
    $('#demoResetBtn').disabled = true;
    return null;
  }
}

async function runDemoTamper() {
  const identifier = selectedDemoIdentifier();
  if (!identifier) return showToast('Choose a demo-prefixed property first.');
  if (!window.confirm(`Change the registration history for ${identifier} to demonstrate hash-chain detection? The original value will be saved for reset.`)) return;
  const button = $('#demoTamperBtn');
  button.disabled = true;
  try {
    const result = await api(`/api/demo/tamper/${encodeURIComponent(identifier)}`, { method: 'POST', body: '{}' });
    $('#demoMessage').textContent = `${result.message} Now reviewing TX-${result.transaction_id}…`;
    await refreshDemoStatus();
    $('#verifyInput').value = identifier;
    await verifyProperty(identifier);
    $('#analysisInput').value = identifier;
    await analyzeProperty();
    showView('analysis');
    showToast(`Controlled tampering detected for ${identifier}.`);
  } catch (error) {
    $('#demoMessage').className = 'demo-message warning';
    $('#demoMessage').textContent = error.message;
    await refreshDemoStatus();
  }
}

async function resetDemoTamper() {
  const identifier = selectedDemoIdentifier();
  if (!identifier) return showToast('Choose a demo-prefixed property first.');
  const button = $('#demoResetBtn');
  button.disabled = true;
  try {
    const result = await api(`/api/demo/tamper/${encodeURIComponent(identifier)}`, { method: 'DELETE' });
    $('#demoMessage').textContent = `${result.message} Rechecking the chain…`;
    await refreshDemoStatus();
    $('#verifyInput').value = identifier;
    await verifyProperty(identifier);
    $('#analysisInput').value = identifier;
    await analyzeProperty();
    showView('analysis');
    showToast(`Demo record ${identifier} restored.`);
  } catch (error) {
    $('#demoMessage').className = 'demo-message warning';
    $('#demoMessage').textContent = error.message;
    await refreshDemoStatus();
  }
}

function validateRegistration(form) {
  form.querySelectorAll('.field-error').forEach((node) => node.remove());
  form.querySelectorAll('.field-invalid').forEach((node) => node.classList.remove('field-invalid'));
  const issues = [];
  const addIssue = (input, message) => {
    input.classList.add('field-invalid');
    const note = document.createElement('small');
    note.className = 'field-error';
    note.textContent = message;
    input.insertAdjacentElement('afterend', note);
    issues.push({ input, message });
  };
  if (!form.reportValidity()) return false;
  const latitude = $('#registerLatitude').value.trim();
  const longitude = $('#registerLongitude').value.trim();
  if ((latitude && !longitude) || (!latitude && longitude)) {
    addIssue(latitude ? $('#registerLongitude') : $('#registerLatitude'), 'Enter both coordinates, or clear both fields.');
  }
  if (state.registrationPoints.length && !$('#registerBoundary').value) {
    addIssue($('#finishRegistrationPlot'), 'Finish the parcel outline or clear the unfinished draft.');
  }
  if (Number(form.elements.area.value) <= 0) addIssue(form.elements.area, 'Area must be greater than zero.');
  if (issues.length) {
    issues[0].input.focus();
    $('#registerMessage').className = 'form-message form-error-message';
    $('#registerMessage').textContent = `Please fix ${issues.length} registration detail${issues.length === 1 ? '' : 's'} highlighted above.`;
    return false;
  }
  $('#registerMessage').className = 'form-message';
  return true;
}

async function submitRegistration(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!validateRegistration(form)) return;
  const data = Object.fromEntries(new FormData(form).entries());
  data.owner_id = Number($('#registerOwner').value);
  ['latitude', 'longitude'].forEach((key) => { if (data[key] === '') delete data[key]; else if (data[key]) data[key] = Number(data[key]); });
  const submitButton = form.querySelector('[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = 'Registering property…';
  $('#registerMessage').textContent = 'Saving the property, history, document reference, and QR record…';
  try {
    const result = await api('/api/properties', { method: 'POST', body: JSON.stringify(data) });
    $('#registerMessage').textContent = `${result.message} ID ${result.property_number}, TX-${result.transaction_id}`;
    $('#registerMessage').className = 'form-message form-success-message';
    form.reset();
    clearBoundaryDraft('registration');
    await Promise.all([loadProperties(), loadHealthAndDashboard(), loadMap()]);
    openRecord(result.property_number);
    showToast('Property registration committed.');
  } catch (error) {
    $('#registerMessage').className = 'form-message form-error-message';
    $('#registerMessage').textContent = error.message.includes('(500)') ? `${error.message}. Check the Flask PowerShell window for the traceback; no registration should be assumed complete until a success message appears.` : error.message;
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = 'Register and generate QR';
  }
}

async function submitTransfer(event) {
  event.preventDefault();
  if (!event.currentTarget.reportValidity()) return;
  $('#transferMessage').className = 'form-message';
  $('#transferMessage').textContent = '';
  showTransferConfirmation();
}

$$('.nav-item[data-view]').forEach((button) => button.addEventListener('click', () => showView(button.dataset.view)));
$$('[data-jump]').forEach((button) => button.addEventListener('click', () => showView(button.dataset.jump)));
$('#mobileMenu')?.addEventListener('click', () => setSidebarOpen(!$('#sidebar').classList.contains('open')));
$('#modalClose')?.addEventListener('click', closeModal);
$('#recordModal')?.addEventListener('click', (event) => { if (event.target.id === 'recordModal') closeModal(); });
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!$('#recordModal')?.classList.contains('hidden')) closeModal();
  else if (!$('#transferConfirmModal')?.classList.contains('hidden')) closeWorkflowModal('transferConfirm');
  else if (!$('#decisionModal')?.classList.contains('hidden')) closeWorkflowModal('decision');
  else setSidebarOpen(false);
});
document.addEventListener('click', (event) => {
  if (window.matchMedia('(max-width: 760px)').matches && $('#sidebar')?.classList.contains('open') &&
      !event.target.closest('#sidebar') && !event.target.closest('#mobileMenu')) setSidebarOpen(false);
});
document.addEventListener('click', (event) => {
  const propertyButton = event.target.closest('[data-property]');
  if (propertyButton) openRecord(propertyButton.dataset.property);
  const verifyButton = event.target.closest('[data-verify]');
  if (verifyButton) verifyProperty(verifyButton.dataset.verify);
  const signButton = event.target.closest('[data-sign]');
  if (signButton) {
    const id = signButton.dataset.sign;
    api(`/api/signatures/${id}`, { method: 'POST', body: '{}' })
      .then(() => api(`/api/signatures/${id}`)).then((data) => showToast(`TX-${id} signature ${data.valid ? 'valid' : 'invalid'}.`))
      .catch((error) => showToast(error.message));
  }
  const certButton = event.target.closest('[data-cert]');
  if (certButton) openDeedCertificate(certButton.dataset.cert);

  const blockNode = event.target.closest('[data-inspect-block]');
  if (blockNode) openBlockInspector(blockNode.dataset.inspectBlock);

  const decisionButton = event.target.closest('[data-request-decision]');
  if (decisionButton) openDecisionModal(decisionButton.dataset.requestId, decisionButton.dataset.requestDecision);
});

// --- Blockchain Explorer Logic ---
async function loadBlockchainBlocks() {
  const ribbon = $('#blockChainRibbon');
  if (!ribbon) return;
  ribbon.innerHTML = '<div class="skeleton skeleton-card" style="width: 280px; flex-shrink: 0;"></div><div class="skeleton skeleton-card" style="width: 280px; flex-shrink: 0;"></div><div class="skeleton skeleton-card" style="width: 280px; flex-shrink: 0;"></div>';
  try {
    const data = await api('/api/blockchain/blocks');
    state.blockchainBlocks = data.blocks || [];
    $('#chainTotalBlocks').textContent = `${data.total_blocks} Blocks`;
    const valid = data.valid_chain;
    const badge = $('#chainStatusBadge');
    if (badge) {
      badge.textContent = valid ? '✓ Cryptographically Valid' : '⚠ Integrity Tamper Detected';
      badge.className = valid ? 'verified-text' : 'status-badge disputed';
    }
    renderBlockchainRibbon();
    if (state.blockchainBlocks.length > 0 && !state.selectedBlock) {
      openBlockInspector(state.blockchainBlocks[state.blockchainBlocks.length - 1].block_number);
    }
  } catch (err) {
    ribbon.innerHTML = `<p class="empty-state">Could not load blocks: ${escapeHtml(err.message)}</p>`;
  }
}

function renderBlockchainRibbon() {
  const ribbon = $('#blockChainRibbon');
  if (!ribbon) return;
  if (!state.blockchainBlocks.length) {
    ribbon.innerHTML = '<p class="empty-state">No blocks found in transaction ledger.</p>';
    return;
  }
  ribbon.innerHTML = state.blockchainBlocks.map((b, idx) => {
    const isBroken = !b.is_valid;
    const isSelected = state.selectedBlock && state.selectedBlock.block_number === b.block_number;
    return `<div class="block-node ${isBroken ? 'broken' : 'valid'}" style="${isSelected ? 'border-color: var(--brand-blue); box-shadow: var(--shadow-md);' : ''}" data-inspect-block="${b.block_number}">
      <div class="block-node-header">
        <span class="block-height">Block #${b.block_number}</span>
        <span class="tag ${b.transaction_type === 'Registration' ? 'green' : 'amber'}">${escapeHtml(b.transaction_type)}</span>
      </div>
      <div class="mini-copy" style="margin-bottom: 6px;"><strong>${escapeHtml(b.property_number)}</strong> · ${escapeHtml(b.city || '')}</div>
      <div style="font-size: 10px; color: var(--text-muted); text-transform: uppercase;">Prev Hash</div>
      <div class="block-node-hash">${escapeHtml(b.previous_data_hash)}</div>
      <div style="font-size: 10px; color: var(--text-muted); text-transform: uppercase; margin-top: 4px;">Block Hash</div>
      <div class="block-node-hash" style="color: ${isBroken ? 'var(--brand-rose)' : 'var(--brand-emerald)'}; font-weight: 700;">${escapeHtml(b.current_data_hash)}</div>
      <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 8px; font-size: 11px;">
        <span style="color: var(--text-secondary);">${dateText(b.transaction_date)}</span>
        <span style="font-weight: 700; color: ${isBroken ? 'var(--brand-rose)' : 'var(--brand-emerald)'};">${isBroken ? 'TAMPERED' : '✓ VALID'}</span>
      </div>
      ${idx < state.blockchainBlocks.length - 1 ? '<span class="block-connector">➔</span>' : ''}
    </div>`;
  }).join('');
}

function openBlockInspector(blockNum) {
  const block = state.blockchainBlocks.find((b) => Number(b.block_number) === Number(blockNum));
  if (!block) return;
  state.selectedBlock = block;
  renderBlockchainRibbon();
  $('#inspectorBlockTitle').textContent = `Block #${block.block_number} · ${block.transaction_type} for ${block.property_number}`;
  const tag = $('#inspectorBlockTag');
  if (tag) {
    tag.textContent = block.is_valid ? 'Valid Proof' : 'Integrity Mismatch';
    tag.className = `tag ${block.is_valid ? 'green' : 'amber'}`;
  }
  const content = $('#blockInspectorContent');
  if (!content) return;
  content.innerHTML = `
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; margin-bottom: 16px;">
      <div class="summary-pill">
        <small>Target Property</small>
        <strong>${escapeHtml(block.property_number)}</strong>
        <span class="mini-copy">${escapeHtml(block.property_type || '')} · ${escapeHtml(block.city || '')}</span>
      </div>
      <div class="summary-pill">
        <small>Ownership Transition</small>
        <strong>${escapeHtml(block.previous_owner_name)} → ${escapeHtml(block.new_owner_name)}</strong>
        <span class="mini-copy">Reason: ${escapeHtml(block.transfer_reason)}</span>
      </div>
      <div class="summary-pill">
        <small>Recorded By</small>
        <strong>${escapeHtml(block.performed_by_name)}</strong>
        <span class="mini-copy">Timestamp: ${escapeHtml(block.transaction_date)}</span>
      </div>
      <div class="summary-pill">
        <small>Ed25519 Cryptographic Signature</small>
        <strong>${block.has_signature ? '✓ Digitally Signed' : 'Demo Unsigned'}</strong>
        <span class="mini-copy">${block.has_signature ? 'Verified with public key' : 'Click sign in record modal to sign'}</span>
      </div>
    </div>

    <div style="margin-bottom: 14px;">
      <div class="section-kicker">CRYPTOGRAPHIC HASH FORMULA</div>
      <div style="background: var(--bg-tertiary); padding: 12px 16px; border-radius: 10px; font-family: monospace; font-size: 12px; margin-top: 6px;">
        SHA-256( <span style="color: var(--brand-blue);">Previous_Hash</span> + <span style="color: var(--brand-amber);">Canonical_JSON(Payload)</span> ) = <span style="color: ${block.is_valid ? 'var(--brand-emerald)' : 'var(--brand-rose)'}; font-weight: 700;">${escapeHtml(block.current_data_hash)}</span>
      </div>
    </div>

    <div>
      <div class="section-kicker">CANONICAL TRANSACTION PAYLOAD (Pre-Image Payload)</div>
      <pre style="background: var(--bg-tertiary); border: 1px solid var(--border-color); border-radius: 10px; padding: 14px; font-family: monospace; font-size: 12px; color: var(--text-primary); overflow-x: auto; margin-top: 6px;">${escapeHtml(JSON.stringify(block.canonical_payload, null, 2))}</pre>
    </div>
  `;
}

async function runChainVerificationScan() {
  if (state.isScanningChain) return;
  state.isScanningChain = true;
  const progressCard = $('#scanProgressCard');
  const progressBar = $('#scanProgressBar');
  const progressLabel = $('#scanProgressLabel');
  const progressDetail = $('#scanProgressDetail');
  const resultBadge = $('#scanResultBadge');
  const scanBtn = $('#scanChainBtn');

  if (scanBtn) scanBtn.disabled = true;
  progressCard.classList.remove('hidden');
  resultBadge.textContent = 'Scanning…';
  resultBadge.className = 'tag';

  await loadBlockchainBlocks();
  const blocks = state.blockchainBlocks;
  const total = blocks.length;

  let anyFailure = false;
  for (let i = 0; i < total; i++) {
    const b = blocks[i];
    const pct = Math.round(((i + 1) / total) * 100);
    progressBar.style.width = `${pct}%`;
    progressDetail.textContent = `Scanning block ${i + 1} of ${total} (Block #${b.block_number})`;
    if (!b.is_valid) anyFailure = true;
    if (i % 8 === 0 || i === total - 1) {
      await new Promise((r) => setTimeout(r, 40));
    }
  }

  if (anyFailure) {
    resultBadge.textContent = 'Tampering Detected';
    resultBadge.className = 'tag red';
    progressLabel.textContent = 'Verification Alert: Cryptographic mismatch identified in chain!';
    showToast('Chain verification flagged an integrity mismatch.');
  } else {
    resultBadge.textContent = 'All Valid';
    resultBadge.className = 'tag green';
    progressLabel.textContent = `Chain Audit Complete: All ${total} consecutive blocks cryptographically valid.`;
    showToast(`All ${total} blocks verified successfully.`);
  }

  state.isScanningChain = false;
  if (scanBtn) scanBtn.disabled = false;
}

// --- Security Lab Logic & Avalanche Effect ---
async function computeSha256(message) {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function updateAvalancheDemo() {
  const textA = $('#avalancheInputA')?.value || '';
  const textB = $('#avalancheInputB')?.value || '';
  const [hashA, hashB] = await Promise.all([computeSha256(textA), computeSha256(textB)]);

  $('#avalancheHashA').textContent = hashA;
  $('#avalancheHashB').textContent = hashB;

  let diffChars = 0;
  for (let i = 0; i < 64; i++) {
    if (hashA[i] !== hashB[i]) diffChars++;
  }
  const pct = ((diffChars / 64) * 100).toFixed(1);
  const summary = $('#avalancheDiffSummary');
  if (summary) {
    summary.innerHTML = `<strong>Avalanche Analysis:</strong> <code>${diffChars} of 64</code> hex characters diverged (<strong>${pct}% difference</strong>) despite almost identical input text!`;
  }
}

function initSecurityLab() {
  updateAvalancheDemo();
  const demoInput = $('#securityDemoProperty');
  if (demoInput && !demoInput.value) {
    demoInput.value = 'MH-2026-DEMO-0005';
  }
  checkSecurityTamperStatus();
}

async function checkSecurityTamperStatus() {
  const identifier = $('#securityDemoProperty')?.value.trim() || 'MH-2026-DEMO-0005';
  const msg = $('#securityMessage');
  const tamperBtn = $('#securityTamperBtn');
  const resetBtn = $('#securityResetBtn');
  if (!identifier) return;
  try {
    const status = await api(`/api/demo/tamper/${encodeURIComponent(identifier)}`);
    tamperBtn.disabled = !status.eligible || status.tampered || !status.chain_valid;
    resetBtn.disabled = !status.tampered;
    if (msg) {
      if (status.tampered) {
        msg.className = 'demo-message warning';
        msg.innerHTML = `<strong>Tampering Active:</strong> Registration history on ${identifier} (TX-${status.transaction_id}) has been altered. Chain is invalid.`;
      } else if (!status.chain_valid) {
        msg.className = 'demo-message warning';
        msg.innerHTML = `<strong>Chain Broken:</strong> A record in the registry is currently modified. Reset it to restore validity.`;
      } else {
        msg.className = 'demo-message good';
        msg.innerHTML = `<strong>Ledger Secure:</strong> ${identifier} is in its pristine state. Cryptographic chain passes across all records.`;
      }
    }
  } catch (err) {
    if (msg) msg.textContent = err.message;
  }
}

// --- Official Title Deed Certificate Generator ---
async function openDeedCertificate(identifier) {
  try {
    const p = await api(`/api/properties/${encodeURIComponent(identifier)}`);
    const verification = await api(`/api/verify/${encodeURIComponent(p.property_number)}`);
    const modal = $('#certificateModal');
    const content = $('#certificateContent');
    if (!modal || !content) return;

    const areaSqFt = Number(p.area);
    const areaSqM = (areaSqFt * 0.092903).toFixed(1);
    const areaGunthas = (areaSqFt / 1089).toFixed(2);
    const latestTx = p.transactions?.[0] || {};
    const latestHash = latestTx.current_data_hash || '0000000000000000000000000000000000000000000000000000000000000000';

    content.innerHTML = `
      <div class="deed-certificate printable-area">
        <div class="watermark-layer">VERIFIED TITLE</div>
        <div class="cert-emblem">
          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.16em; font-weight: 700; color: #065f46;">GOVERNMENT OF MAHARASHTRA · REVENUE DEPARTMENT</div>
          <div style="font-size: 12px; color: #64748b; margin-top: 2px;">DEPARTMENT OF REGISTRATION AND INSPECTION OF LAND RECORDS</div>
          <h1 class="cert-title">Certificate of Title Registration</h1>
          <div class="cert-subtitle">सत्यमेव जयते · Official Digital Title Deed Certificate · Record ID: <strong>${escapeHtml(p.property_number)}</strong></div>
        </div>

        <div class="cert-body">
          <p>This is to certify that pursuant to the Maharashtra Land Revenue Code, 1966 and the Digital Cadastral Registry System, the parcel of real property described hereunder stands duly entered in the computerized land records repository with cryptographic tamper-evident logging:</p>
          
          <table class="official-table" style="margin: 20px 0;">
            <tr>
              <th style="width: 25%;">Survey / Property No.</th>
              <td style="width: 25%;"><strong>${escapeHtml(p.property_number)}</strong></td>
              <th style="width: 25%;">Registration Date</th>
              <td style="width: 25%;">${dateText(p.registration_date)}</td>
            </tr>
            <tr>
              <th>Current Legal Owner</th>
              <td><strong>${escapeHtml(p.current_owner)}</strong></td>
              <th>Property Classification</th>
              <td>${escapeHtml(p.property_type)}</td>
            </tr>
            <tr>
              <th>Location & Locality</th>
              <td>${escapeHtml(p.village || p.location)}, ${escapeHtml(p.city)}</td>
              <th>District / State</th>
              <td>${escapeHtml(p.district || 'Pune')}, ${escapeHtml(p.state || 'Maharashtra')} - ${escapeHtml(p.pincode || '')}</td>
            </tr>
            <tr>
              <th>Registered Area</th>
              <td colspan="3">
                <strong>${areaSqFt.toLocaleString('en-IN')} Sq. Ft.</strong> 
                (${areaSqM} Sq. Meters / approx. ${areaGunthas} Gunthas)
              </td>
            </tr>
          </table>

          <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; margin-top: 16px;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; letter-spacing: 0.08em; margin-bottom: 6px;">
              Cryptographic Audit Proof & Ledger Integrity
            </div>
            <div style="display: grid; grid-template-columns: 1fr auto; gap: 14px; align-items: center;">
              <div>
                <div style="font-size: 11px; color: #64748b;">SHA-256 Transaction Block Hash:</div>
                <code style="font-size: 11px; word-break: break-all; color: #065f46; font-weight: 700;">${escapeHtml(latestHash)}</code>
                <div style="margin-top: 6px; font-size: 11px; color: #334155;">
                  Verification State: <strong>${verification.verified ? '✓ Passed (Tamper-evident chain valid)' : '⚠ Integrity Review Required'}</strong> · 
                  Status: <span class="tag green" style="font-size: 10px;">${escapeHtml(p.property_status)}</span>
                </div>
              </div>
              <img src="/api/properties/${encodeURIComponent(p.property_number)}/qr.png" alt="Verification QR" style="width: 72px; height: 72px; border: 1px solid #e2e8f0; border-radius: 6px;" />
            </div>
          </div>

          <div class="cert-signatures">
            <div>
              <div class="signature-stamp">
                DIGITALLY SEALED<br />LANDCHAIN GOVTECH<br />VERIFIED
              </div>
            </div>
            <div style="text-align: right; font-size: 12px; color: #475569;">
              <div style="font-family: serif; font-size: 16px; font-weight: 700; color: #0f172a;">Sub-Registrar of Assurances</div>
              <div>Government of Maharashtra</div>
              <div style="font-size: 10px; color: #94a3b8; margin-top: 4px;">Issued under electronic seal and signature</div>
            </div>
          </div>
        </div>
      </div>
    `;

    modal.classList.remove('hidden');
    document.body.classList.add('modal-open');
  } catch (err) {
    showToast(err.message);
  }
}

// --- Search, Filter & View Mode Controls ---
$('#propertySearch')?.addEventListener('input', () => {
  window.clearTimeout(window.searchTimer);
  window.searchTimer = window.setTimeout(loadProperties, 250);
});
$('#propertyTypeFilter')?.addEventListener('change', (e) => {
  state.propertyType = e.target.value;
  renderProperties();
});
$('#propertySort')?.addEventListener('change', (e) => {
  state.propertySort = e.target.value;
  renderProperties();
});
$('#viewModeTable')?.addEventListener('click', () => {
  state.viewMode = 'table';
  $('#viewModeTable')?.classList.add('active');
  $('#viewModeGrid')?.classList.remove('active');
  renderProperties();
});
$('#viewModeGrid')?.addEventListener('click', () => {
  state.viewMode = 'grid';
  $('#viewModeGrid')?.classList.add('active');
  $('#viewModeTable')?.classList.remove('active');
  renderProperties();
});
$('#themeToggle')?.addEventListener('click', toggleTheme);

$$('[data-filter]').forEach((button) => button.addEventListener('click', () => {
  state.filter = button.dataset.filter;
  $$('[data-filter]').forEach((item) => item.classList.toggle('active', item === button));
  renderProperties();
}));

$('#printCertBtn')?.addEventListener('click', () => window.print());
$('#closeCertBtn')?.addEventListener('click', () => {
  $('#certificateModal')?.classList.add('hidden');
  document.body.classList.remove('modal-open');
});
$('#certificateModal')?.addEventListener('click', (e) => {
  if (e.target.id === 'certificateModal') {
    $('#certificateModal').classList.add('hidden');
    document.body.classList.remove('modal-open');
  }
});

$('#scanChainBtn')?.addEventListener('click', runChainVerificationScan);
$('#avalancheInputA')?.addEventListener('input', updateAvalancheDemo);
$('#avalancheInputB')?.addEventListener('input', updateAvalancheDemo);
$('#securityStatusBtn')?.addEventListener('click', checkSecurityTamperStatus);
$('#securityDemoProperty')?.addEventListener('change', checkSecurityTamperStatus);
$('#securityTamperBtn')?.addEventListener('click', async () => {
  const id = $('#securityDemoProperty')?.value.trim();
  if (!id) return showToast('Choose a demo property first.');
  if (!confirm(`Inject tamper on ${id}?`)) return;
  try {
    const res = await api(`/api/demo/tamper/${encodeURIComponent(id)}`, { method: 'POST', body: '{}' });
    showToast(res.message);
    checkSecurityTamperStatus();
    loadBlockchainBlocks();
  } catch (err) { showToast(err.message); }
});
$('#securityResetBtn')?.addEventListener('click', async () => {
  const id = $('#securityDemoProperty')?.value.trim();
  if (!id) return showToast('Choose a demo property first.');
  try {
    const res = await api(`/api/demo/tamper/${encodeURIComponent(id)}`, { method: 'DELETE' });
    showToast(res.message);
    checkSecurityTamperStatus();
    loadBlockchainBlocks();
  } catch (err) { showToast(err.message); }
});
$('#securityVerifyBtn')?.addEventListener('click', () => showView('blockchain'));

$('#verifyBtn')?.addEventListener('click', () => verifyProperty($('#verifyInput').value.trim()));
$('#verifyInput')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') verifyProperty(event.currentTarget.value.trim()); });
$('#registerForm')?.addEventListener('submit', submitRegistration);
$('#transferForm')?.addEventListener('submit', submitTransfer);
$('#confirmTransferRequest')?.addEventListener('click', submitTransferRequest);
$('#transferConfirmAcknowledgement')?.addEventListener('change', (event) => { $('#confirmTransferRequest').disabled = !event.currentTarget.checked; });
$('#confirmDecision')?.addEventListener('click', submitTransferDecision);
$('#decisionAcknowledgement')?.addEventListener('change', () => {
  $('#confirmDecision').disabled = !$('#decisionAcknowledgement').checked || $('#decisionNote').value.trim().length < 10;
});
$('#decisionNote')?.addEventListener('input', () => {
  $('#confirmDecision').disabled = !$('#decisionAcknowledgement').checked || $('#decisionNote').value.trim().length < 10;
});
$$('[data-close-workflow="transfer"]').forEach((button) => button.addEventListener('click', () => closeWorkflowModal('transferConfirm')));
$$('[data-close-workflow="decision"]').forEach((button) => button.addEventListener('click', () => closeWorkflowModal('decision')));
$('#refreshTransferRequests')?.addEventListener('click', loadTransferRequests);
$('#refreshAccountRequests')?.addEventListener('click', loadAccountRequests);
$('#accountRequestQueue')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-account-decision]');
  if (button) decideAccountRequest(button);
});
$('#extractBtn')?.addEventListener('click', compareExtract);
$('#extractInput')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') compareExtract(); });
$('#analysisBtn')?.addEventListener('click', analyzeProperty);
$('#analysisInput')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') analyzeProperty(); });
$('#transferProperty')?.addEventListener('change', loadTransferIntegrity);
$('#demoStatusBtn')?.addEventListener('click', refreshDemoStatus);
$('#demoTamperBtn')?.addEventListener('click', runDemoTamper);
$('#demoResetBtn')?.addEventListener('click', resetDemoTamper);
$('#demoAnalyzeBtn')?.addEventListener('click', async () => {
  const identifier = selectedDemoIdentifier();
  if (!identifier) return showToast('Choose a demo-prefixed property first.');
  $('#analysisInput').value = identifier;
  await analyzeProperty();
  showView('analysis');
});
$('#demoPropertyInput')?.addEventListener('change', refreshDemoStatus);
$('#startRegistrationPlot')?.addEventListener('click', () => {
  initRegistrationMap();
  const hadDrawnBoundary = Boolean($('#registerBoundary').value);
  state.registrationPoints = [];
  state.registrationLayer?.clearLayers();
  $('#registerBoundary').value = '';
  if (hadDrawnBoundary) {
    $('#registerLatitude').value = '';
    $('#registerLongitude').value = '';
  }
  state.drawingRegistrationBoundary = true;
  $('#registrationMapMessage').textContent = 'Drawing mode is on. Click at least three parcel corners in order, then finish the outline.';
});
$('#finishRegistrationPlot')?.addEventListener('click', () => finishBoundaryDrawing('registration'));
$('#undoRegistrationPoint')?.addEventListener('click', () => undoBoundaryPoint('registration'));
$('#clearRegistrationPlot')?.addEventListener('click', () => clearBoundaryDraft('registration'));
$('#registrationMyLocation')?.addEventListener('click', () => {
  initRegistrationMap();
  if (state.registrationMap) useCurrentLocation(state.registrationMap, $('#registrationMapMessage'));
});
$('#locateBoundaryProperty')?.addEventListener('click', locateSelectedProperty);
$('#startExistingPlot')?.addEventListener('click', () => {
  if (!$('#boundaryProperty').value) return showToast('Choose a property first.');
  state.existingPoints = [];
  state.existingDraftLayer?.clearLayers();
  state.editingExistingBoundary = true;
  const record = state.mapRecords.find((item) => item.property_number === $('#boundaryProperty').value);
  const sourceWarning = record?.coordinate_source === 'Synthetic demo' ? ' The current point is illustrative; pan/zoom to the true parcel before plotting.' : '';
  $('#existingMapMessage').textContent = 'Drawing mode is on. Click the parcel corners in order, then finish the outline.' + sourceWarning;
});
$('#finishExistingPlot')?.addEventListener('click', () => finishBoundaryDrawing('existing'));
$('#undoExistingPoint')?.addEventListener('click', () => undoBoundaryPoint('existing'));
$('#clearExistingPlot')?.addEventListener('click', () => clearBoundaryDraft('existing'));
$('#existingMyLocation')?.addEventListener('click', () => {
  if (state.map) useCurrentLocation(state.map, $('#existingMapMessage'));
});
$('#saveExistingPlot')?.addEventListener('click', saveExistingBoundary);
$('#boundaryProperty')?.addEventListener('change', locateSelectedProperty);
$('#newTransferBtn')?.addEventListener('click', () => showView('transfers'));
$('#newTransferBtn2')?.addEventListener('click', () => document.getElementById('transferForm').scrollIntoView({ behavior: 'smooth' }));
$('#logoutButton')?.addEventListener('click', async () => {
  try { await api('/api/auth/logout', { method: 'POST', body: '{}' }); }
  finally { window.location.assign('/login'); }
});


// --- Dynamic Priority Action Deck & Omnibox Search ---
function updatePriorityActionDeck(pendingCount) {
  const deck = $('#priorityActionDeck');
  const deckTag = $('#deckTag');
  const deckTitle = $('#deckTitle');
  const deckDesc = $('#deckDesc');
  const deckActionBtn = $('#deckActionBtn');
  if (!deck || !state.auth) return;

  const role = state.auth.role;
  if (role === 'Approver' || role === 'Admin') {
    if (pendingCount > 0) {
      deck.className = 'priority-action-deck';
      deckTag.textContent = 'ACTION REQUIRED · TWO-PERSON REVIEW';
      deckTitle.textContent = `${pendingCount} Transfer Mutation(s) Awaiting Your Review`;
      deckDesc.textContent = 'Independent scrutiny is required to finalize land record changes.';
      deckActionBtn.textContent = 'Review Requests →';
      deckActionBtn.onclick = () => showView('transfers');
    } else {
      deck.className = 'priority-action-deck highlight-green';
      deckTag.textContent = 'INTEGRITY STATUS: SYNCHRONIZED';
      deckTitle.textContent = 'All Transfer Mutations Approved & Anchored';
      deckDesc.textContent = 'No pending mutation requests require action. Cadastre ledger is up to date.';
      deckActionBtn.textContent = 'View Mutation Log →';
      deckActionBtn.onclick = () => showView('transfers');
    }
  } else if (role === 'Registrar') {
    deck.className = 'priority-action-deck highlight-green';
    deckTag.textContent = 'REGISTRAR CADASTRE WORKSPACE';
    deckTitle.textContent = 'Mutation Filing & Parcel Enrollment';
    deckDesc.textContent = 'Prepare new ownership transfer requests or register newly surveyed parcel boundaries.';
    deckActionBtn.textContent = 'Initiate Transfer →';
    deckActionBtn.onclick = () => showView('transfers');
  } else {
    deck.className = 'priority-action-deck';
    deckTag.textContent = 'PUBLIC CADASTRE ACCESS';
    deckTitle.textContent = 'Search Verified Maharashtra Land Records';
    deckDesc.textContent = 'Inspect computerized 7/12 extracts and cryptographic blockchain certificates.';
    deckActionBtn.textContent = 'Explore Parcels →';
    deckActionBtn.onclick = () => showView('properties');
  }
}

// --- Global Omnibox Search (Ctrl+K) ---
function initOmnibox() {
  const input = $('#globalOmnibox');
  const dropdown = $('#omniboxDropdown');
  const resultsHost = $('#omniboxResults');
  if (!input || !dropdown || !resultsHost) return;

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      input.focus();
      input.select();
    }
  });

  function renderOmnibox(query) {
    const q = query.trim().toLowerCase();
    if (!q) {
      dropdown.classList.add('hidden');
      return;
    }
    const matches = (state.properties || []).filter(p =>
      p.property_number.toLowerCase().includes(q) ||
      (p.current_owner && p.current_owner.toLowerCase().includes(q)) ||
      (p.location && p.location.toLowerCase().includes(q)) ||
      (p.city && p.city.toLowerCase().includes(q)) ||
      (p.property_type && p.property_type.toLowerCase().includes(q))
    ).slice(0, 6);

    if (!matches.length) {
      resultsHost.innerHTML = `<div class="omnibox-no-results">No parcels matching "<strong>${escapeHtml(query)}</strong>"</div>`;
    } else {
      resultsHost.innerHTML = matches.map(p => `
        <div class="omnibox-item" data-omni-prop="${escapeHtml(p.property_number)}">
          <div class="omnibox-item-main">
            <div class="omnibox-item-header">
              <span class="omnibox-item-id">${escapeHtml(p.property_number)}</span>
              <span class="omnibox-item-type">${escapeHtml(p.property_type)}</span>
            </div>
            <div class="omnibox-item-meta">${escapeHtml(p.current_owner)} · ${escapeHtml(p.location)}, ${escapeHtml(p.city)} (${escapeHtml(p.area)} sq.ft)</div>
          </div>
          <div class="omnibox-item-actions">
            <button type="button" class="omnibox-act-btn" data-omni-act="deed" data-prop="${escapeHtml(p.property_number)}">Deed</button>
            <button type="button" class="omnibox-act-btn" data-omni-act="extract" data-prop="${escapeHtml(p.property_number)}">7/12</button>
            <button type="button" class="omnibox-act-btn" data-omni-act="verify" data-prop="${escapeHtml(p.property_number)}">Verify</button>
            <button type="button" class="omnibox-act-btn" data-omni-act="transfer" data-prop="${escapeHtml(p.property_number)}">Transfer</button>
          </div>
        </div>
      `).join('');
    }
    dropdown.classList.remove('hidden');
  }

  input.addEventListener('input', () => renderOmnibox(input.value));
  input.addEventListener('focus', () => { if (input.value.trim()) renderOmnibox(input.value); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') dropdown.classList.add('hidden');
    if (e.key === 'Enter') {
      const q = input.value.trim();
      if (!q) return;
      dropdown.classList.add('hidden');
      showView('properties');
      $('#propertySearch').value = q;
      loadProperties();
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.omnibox-container')) dropdown.classList.add('hidden');
  });

  resultsHost.addEventListener('click', (e) => {
    const actBtn = e.target.closest('[data-omni-act]');
    if (actBtn) {
      e.stopPropagation();
      dropdown.classList.add('hidden');
      const prop = actBtn.dataset.prop;
      const act = actBtn.dataset.omniAct;
      if (act === 'deed') openDeedCertificate(prop);
      else if (act === 'extract') {
        showView('extracts');
        $('#extractInput').value = prop;
        compareExtract();
      } else if (act === 'verify') {
        showView('verification');
        verifyProperty(prop);
      } else if (act === 'transfer') {
        showView('transfers');
      }
      return;
    }
    const row = e.target.closest('[data-omni-prop]');
    if (row) {
      dropdown.classList.add('hidden');
      openRecord(row.dataset.omniProp);
    }
  });
}

// --- Showcase Launchpad Click Handlers ---
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.launch-card [data-action]');
  if (!btn) return;
  const prop = btn.dataset.prop;
  const act = btn.dataset.action;
  if (act === 'cert') openDeedCertificate(prop);
  else if (act === 'extract') {
    showView('extracts');
    $('#extractInput').value = prop;
    compareExtract();
  } else if (act === 'verify') {
    showView('verification');
    verifyProperty(prop);
  } else if (act === 'map') {
    showView('map');
    locateProperty(prop);
  } else if (act === 'transfer') {
    showView('transfers');
  } else if (act === 'security') {
    showView('security');
    $('#securityDemoProperty').value = prop;
    checkSecurityTamperStatus();
  }
});

// --- Demo Persona Switcher Handlers ---
function initRoleSwitcher() {
  $('#openRoleSwitchBtn')?.addEventListener('click', () => {
    $('#roleSwitcherModal')?.classList.remove('hidden');
    document.body.classList.add('modal-open');
  });
  $('#closeRoleSwitcher')?.addEventListener('click', () => {
    $('#roleSwitcherModal')?.classList.add('hidden');
    document.body.classList.remove('modal-open');
  });
  $('#roleSwitcherModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'roleSwitcherModal') {
      $('#roleSwitcherModal').classList.add('hidden');
      document.body.classList.remove('modal-open');
    }
  });

  $$('.rsw-card-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const user = btn.dataset.switchUser;
      const pass = btn.dataset.switchPass;
      try {
        btn.disabled = true;
        const auth = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: user, password: pass })
        });
        state.auth = auth;
        state.csrfToken = auth.csrf_token;
        configureRoleUI(auth);
        $('#roleSwitcherModal')?.classList.add('hidden');
        document.body.classList.remove('modal-open');
        showToast(`Switched persona to ${auth.full_name} (${auth.role})`);
        await Promise.all([loadHealthAndDashboard(), loadProperties(), loadTransferRequests()]);
      } catch (err) {
        showToast(`Could not switch persona: ${err.message}`);
      } finally {
        btn.disabled = false;
      }
    });
  });
}

async function start() {
  initTheme();
  const scanned = window.location.pathname.match(/^\/property\/(.+)$/);
  let user;
  try {
    user = await api('/api/auth/me');
  } catch (error) {
    if (scanned) {
      const identifier = decodeURIComponent(scanned[1]);
      showView('verification');
      verifyProperty(identifier);
      openRecord(identifier);
      return;
    }
    window.location.assign('/login');
    return;
  }
  state.auth = user;
  state.csrfToken = user.csrf_token;
  configureRoleUI(user);
  initOmnibox();
  initRoleSwitcher();
  await Promise.all([loadHealthAndDashboard(), loadProperties(), loadUsers(), loadTransfers()]);
  refreshDemoStatus();
  if (scanned) {
    const identifier = decodeURIComponent(scanned[1]);
    showView('verification');
    verifyProperty(identifier);
    openRecord(identifier);
  } else {
    verifyProperty('P001');
  }
  loadMap();
}

start();


// Global Event Delegation for Persona Switcher
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('.rsw-card-btn');
  if (!btn) return;
  const user = btn.dataset.switchUser;
  const pass = btn.dataset.switchPass;
  if (!user || !pass) return;
  try {
    btn.disabled = true;
    const auth = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: user, password: pass })
    });
    state.auth = auth;
    state.csrfToken = auth.csrf_token;
    configureRoleUI(auth);
    $('#roleSwitcherModal')?.classList.add('hidden');
    document.body.classList.remove('modal-open');
    showToast(`Switched persona to ${auth.full_name} (${auth.role})`);
    await Promise.all([loadHealthAndDashboard(), loadProperties(), loadTransferRequests()]);
  } catch (err) {
    showToast(`Could not switch persona: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
});
