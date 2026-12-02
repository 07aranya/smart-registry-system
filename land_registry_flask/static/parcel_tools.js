function downloadParcelFile(text, type, name) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportParcelCsv(rows) {
  const columns = ['property_number', 'property_type', 'current_owner', 'area', 'location', 'city', 'property_status'];
  function cell(value) {
    let text = String(value ?? '');
    if (/^\s*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }
  const lines = rows.map(row => columns.map(key => cell(row[key])).join(','));
  downloadParcelFile('\uFEFF' + [columns.join(','), ...lines].join('\r\n'), 'text/csv;charset=utf-8', 'parcel-search.csv');
}

function addParcelDownloads(parcel) {
  const host = $('#modalContent .record-actions > div');
  if (state.auth?.user_id || state.auth?.role) {
    const link = document.createElement('a');
    link.className = 'outline-btn';
    link.href = '/api/properties/' + encodeURIComponent(parcel.property_number) + '/summary.pdf';
    link.textContent = 'Download PDF';
    host.append(link);
  }
  if (!parcel.boundary_geojson) return;
  const button = document.createElement('button');
  button.className = 'outline-btn';
  button.textContent = 'Download boundary (GeoJSON)';
  button.onclick = () => {
    const feature = { type: 'Feature', properties: { property_number: parcel.property_number },
                      geometry: parcel.boundary_geojson };
    downloadParcelFile(JSON.stringify(feature, null, 2), 'application/geo+json', parcel.property_number + '.geojson');
  };
  host.append(button);
}

function ownershipTimeline(parcel) {
  const transactions = new Map(parcel.transactions.map(row => [row.transaction_id, row]));
  return parcel.history.map(entry => {
    const tx = transactions.get(entry.transaction_id);
    return `<details class="ownership-event"><summary>${dateText(entry.transfer_date)} · ${escapeHtml(entry.new_owner)}</summary>
      <p>Previous owner · ${escapeHtml(entry.previous_owner || 'Initial registration')}<br>
      New owner · ${escapeHtml(entry.new_owner)}<br>Reason · ${escapeHtml(entry.transfer_reason || '—')}</p>
      <strong>TX-${escapeHtml(entry.transaction_id)} · ${escapeHtml(tx?.transaction_type)}</strong>
      <p>${dateText(tx?.transaction_date)} · ${escapeHtml(tx?.transaction_status)}</p>
      <code>${escapeHtml(tx?.current_data_hash)}</code></details>`;
  }).join('');
}

function renderTransferMonths(rows) {
  const months = new Map();
  for (const row of rows) {
    const month = new Date(row.transaction_date).toISOString().slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(row);
  }
  const peak = Math.max(1, ...Array.from(months.values(), group => group.length));
  $('#transferMonths').innerHTML = [...months.keys()].sort().reverse().map(month => {
    const items = months.get(month);
    const label = new Date(month + '-01T00:00:00Z').toLocaleString(undefined, {month: 'short', year: 'numeric', timeZone: 'UTC'});
    return `<details class="transfer-month"><summary>${label}
      <span class="month-track"><i style="width:${100 * items.length / peak}%"></i></span> ${items.length}</summary>
      <ul>${items.map(t => `<li><button class="text-btn" type="button" data-property="${escapeHtml(t.property_number)}">${escapeHtml(t.property_number)}</button>
      · TX-${escapeHtml(t.transaction_id)} · ${dateText(t.transaction_date)} · ${escapeHtml(t.previous_owner || '—')} → ${escapeHtml(t.new_owner || '—')}</li>`).join('')}</ul></details>`;
  }).join('') || 'No ownership transfers recorded.';
}

async function runExtractReview() {
  const input = $('#extractInput');
  const changed = $('#changedSurvey');
  const identifier = input.value.trim();
  if (!identifier) return showToast('Enter a property number first.');
  const host = $('#modelResult');
  const button = $('#reviewExtract');
  button.disabled = input.disabled = changed.disabled = true;
  host.textContent = 'Reviewing extract text with the local model…';
  try {
    const result = await api('/api/712/' + encodeURIComponent(identifier) + '/review', {
      method: 'POST', body: JSON.stringify({changed_survey: changed.checked})
    });
    const names = { survey_number: 'Survey number', owner: 'Owner', area_sqft: 'Area (sq.ft)' };
    host.innerHTML = `<h3>Review for ${escapeHtml(identifier)}</h3>
      <p>${escapeHtml(result.model)} · ${result.changed_survey ? 'Changed survey sample' : 'Stored extract'} · Human approval required</p>
      ${result.fields.map(f => `<article class="record-card"><strong>${names[f.field]} · ${escapeHtml(f.status)}</strong>
      <span>Document text · ${escapeHtml(f.document || '(blank)')}</span>
      <span>Database value · ${escapeHtml(f.registry || '(blank)')}</span>
      ${f.status === 'match' ? '' : `<p>Check · ${escapeHtml(f.check)}</p>`}</article>`).join('')}`;
  } catch (error) {
    host.textContent = error.message;
  } finally {
    button.disabled = input.disabled = changed.disabled = false;
  }
}
