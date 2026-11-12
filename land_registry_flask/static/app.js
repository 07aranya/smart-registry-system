const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const state = {
  properties: [], filter: 'all', map: null, mapRecords: [], mapMarkers: null, mapBoundaries: null, markerByProperty: new Map(),
  existingDraftLayer: null, existingPoints: [], editingExistingBoundary: false,
  registrationMap: null, registrationLayer: null, registrationPoints: [], drawingRegistrationBoundary: false,
  auth: null, csrfToken: '', transferDraft: null, decisionDraft: null, transferRequests: [], accountRequests: [],
};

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
  $$('.view').forEach((view) => view.classList.toggle('active', view.id === `${name}View`));
  $$('.nav-item[data-view]').forEach((button) => {
    const active = button.dataset.view === name;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  const titles = { dashboard: 'Registry Overview', properties: 'Property records', verification: 'Verify a record', transfers: 'Ownership transfers', register: 'Register property', map: 'Property map', extracts: 'Simulated 7/12 extracts', analysis: 'AI-assisted review', accountRequests: 'Account requests' };
  $('#pageTitle').textContent = titles[name] || 'Land Registry';
  setSidebarOpen(false);
  if (name === 'map') window.setTimeout(() => state.map?.invalidateSize(), 100);
  if (name === 'register') window.setTimeout(initRegistrationMap, 120);
  if (name === 'accountRequests') loadAccountRequests();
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
  const body = $('#propertyTableBody');
  if (!body) return;
  body.innerHTML = state.properties.map((p) => `<tr>
    <td><strong>${escapeHtml(p.property_number)}</strong><small>${escapeHtml(p.property_type)}</small></td>
    <td>${escapeHtml(p.village || p.location)}, ${escapeHtml(p.city)}<small>${escapeHtml(p.district || p.state)}</small></td>
    <td>${escapeHtml(p.area)} sq.ft</td><td>${escapeHtml(p.current_owner)}</td>
    <td><span class="tag ${p.property_status === 'Registered' ? 'green' : ''}">${escapeHtml(p.property_status)}</span></td>
    <td><button class="text-btn" data-property="${escapeHtml(p.property_number)}" type="button">Open</button></td>
  </tr>`).join('') || '<tr><td colspan="6">No matching properties.</td></tr>';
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

async function loadMap() {
  const host = $('#propertyMap');
  if (!host) return;
  try {
    const rows = await api('/api/map/properties');
    if (!window.L) { $('#mapMessage').textContent = 'Map tiles need a network connection to the free OpenStreetMap tile service. Coordinates are still available from the property list.'; return; }
    if (!state.map) {
      state.map = L.map(host).setView([19.4, 75.3], 6);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(state.map);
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
      const overlapText = p.possible_overlaps?.length ? `Possible outline overlap: ${p.possible_overlaps.join(', ')}. Review required; overlap alone is not proof of fraud.` : 'No overlap found among saved outlines.';
      if (hasPoint) {
        const marker = L.marker([latitude, longitude]).addTo(state.mapMarkers);
        state.markerByProperty.set(p.property_number, marker);
        marker.bindPopup(`<div class="map-popup"><strong>${escapeHtml(p.property_number)}</strong><span>${escapeHtml(p.village)}, ${escapeHtml(p.district)}</span><span>Owner: ${escapeHtml(p.current_owner)}</span><span>Area: ${escapeHtml(p.area)} sq.ft · ${escapeHtml(p.property_status)}</span><small>${coordinateDescription}</small><small>Documents: ${p.document_integrity ? 'integrity passed' : 'review needed'} · Chain: ${p.transaction_chain_valid ? 'valid' : 'review needed'}</small>${p.boundary_geojson ? `<small>${escapeHtml(overlapText)}</small>` : ''}<button class="map-record-link" data-property="${escapeHtml(p.property_number)}" type="button">View property record</button></div>`);
        markerCount++;
        if (p.coordinate_source === 'Synthetic demo') syntheticCount++;
      }
      if (p.boundary_geojson) {
        const geometry = typeof p.boundary_geojson === 'string' ? JSON.parse(p.boundary_geojson) : p.boundary_geojson;
        const outline = L.geoJSON(geometry, { style: { color: '#7655d7', weight: 3, fillColor: '#8b73e8', fillOpacity: 0.2 } }).addTo(state.mapBoundaries);
        outline.bindPopup(`<div class="map-popup"><strong>${escapeHtml(p.property_number)}</strong><span>${escapeHtml(p.boundary_source || 'User drawn')} parcel outline</span><span>Owner: ${escapeHtml(p.current_owner)}</span><span>Area: ${escapeHtml(p.area)} sq.ft · ${escapeHtml(p.property_status)}</span><small>Documents: ${p.document_integrity ? 'integrity passed' : 'review needed'} · Chain: ${p.transaction_chain_valid ? 'valid' : 'review needed'}</small><small>${escapeHtml(overlapText)}</small><button class="map-record-link" data-property="${escapeHtml(p.property_number)}" type="button">View property record</button></div>`);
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
    L.circleMarker(point, { radius: 5, color: '#fff', weight: 2, fillColor: '#2469dd', fillOpacity: 1 })
      .bindTooltip(String(index + 1)).addTo(layer);
  });
  if (points.length >= 2) {
    if (points.length >= 3) L.polygon(points, { color: '#2469dd', weight: 3, fillColor: '#4388f4', fillOpacity: 0.2 }).addTo(layer);
    else L.polyline(points, { color: '#2469dd', weight: 3, dashArray: '6 5' }).addTo(layer);
  }
}

function addBoundaryPoint(kind, latlng) {
  const points = kind === 'registration' ? state.registrationPoints : state.existingPoints;
  points.push([latlng.lat, latlng.lng]);
  renderBoundaryDraft(kind);
  const message = kind === 'registration' ? $('#registrationMapMessage') : $('#existingMapMessage');
  message.textContent = `${points.length} corner${points.length === 1 ? '' : 's'} added. Click each plot corner in order, then finish the outline.`;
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
  host.innerHTML = '<div class="analysis-loading">Comparing registry and extract details…</div>';
  try {
    const result = await api(`/api/712/${encodeURIComponent(identifier)}`);
    const extract = result.extract;
    const comparisons = result.comparisons || {};
    const rows = [
      { label: 'Survey / property number', registry: extract.registry_survey, copy: extract.survey_number, matches: comparisons.survey_number_matches },
      { label: 'Current owner', registry: extract.current_owner, copy: extract.recorded_owner_name, matches: comparisons.owner_name_matches },
      { label: 'Area', registry: `${extract.registry_area} sq.ft`, copy: `${extract.area} sq.ft`, matches: comparisons.area_matches },
    ];
    const rowHtml = rows.map((row) => `<div class="extract-row ${row.matches ? 'match' : 'mismatch'}"><strong>${row.label}</strong><span>${escapeHtml(row.registry)}</span><span>${escapeHtml(row.copy)}</span><b>${row.matches ? 'Match' : 'Different'}</b></div>`).join('');
    const allClear = Boolean(result.matches && result.record_hash_valid);
    host.innerHTML = `<div class="analysis-card ${allClear ? 'looks-clear' : 'needs-review'}">
      <div class="analysis-card-heading"><div><span class="analysis-kicker">SYNTHETIC 7/12 COMPARISON</span><h3>${escapeHtml(extract.registry_survey)}</h3></div><span class="analysis-badge ${allClear ? 'good' : 'warning'}">${allClear ? 'Values match' : 'Review differences'}</span></div>
      <p class="extract-caption">Registry values are compared with the saved sample extract. “Registry” is the current property record; “7/12 extract” is the synthetic sample.</p>
      <div class="extract-table"><div class="extract-row extract-head"><strong>Field</strong><strong>Registry</strong><strong>7/12 extract</strong><strong>Result</strong></div>${rowHtml}</div>
      <div class="extract-integrity ${result.record_hash_valid ? 'integrity-good' : 'integrity-bad'}"><strong>Extract integrity:</strong> ${result.record_hash_valid ? 'Hash check passed' : 'Hash check failed'}</div>
      <p class="analysis-notice">This is fictional teaching data, not an official government 7/12 extract or proof of ownership.</p>
    </div>`;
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
  const decisionButton = event.target.closest('[data-request-decision]');
  if (decisionButton) openDecisionModal(decisionButton.dataset.requestId, decisionButton.dataset.requestDecision);
});
$('#propertySearch')?.addEventListener('input', () => {
  window.clearTimeout(window.searchTimer);
  window.searchTimer = window.setTimeout(loadProperties, 250);
});
$$('[data-filter]').forEach((button) => button.addEventListener('click', () => {
  state.filter = button.dataset.filter;
  $$('[data-filter]').forEach((item) => item.classList.toggle('active', item === button));
  loadProperties();
}));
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

async function start() {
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
