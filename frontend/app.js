const properties = [
  {
    id: 'P001',
    type: 'Residential Flat',
    area: 1200,
    location: 'Kothrud',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411038',
    owner: 'Priya Patil',
    ownerInitials: 'PP',
    ownerId: 2,
    registered: '15 Jan 2023',
    status: 'Registered',
    doc: 'Sale Deed',
    docNo: 'SD-P001-2023',
    verified: true,
    hash: '9f8b72e4...b9d41c',
    qr: '/property/P001',
    history: [
      ['15 Jun 2022', 'Amit Deshmukh → Priya Patil', 'Transfer'],
      ['20 Dec 2022', 'Priya Patil → Rahul Sharma', 'Transfer'],
      ['18 Sep 2026', 'Rahul Sharma → Priya Patil', 'Transfer']
    ]
  },

  {
    id: 'P002',
    type: 'Residential Plot',
    area: 2400,
    location: 'Baner',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411045',
    owner: 'Priya Patil',
    ownerInitials: 'PP',
    ownerId: 2,
    registered: '20 Jun 2023',
    status: 'Registered',
    doc: 'Property Card',
    docNo: 'PC-P002-2023',
    verified: true,
    hash: '4a90c133...7ab211',
    qr: '/property/P002',
    history: [
      ['20 Jun 2023', 'Initial registration', 'Registration']
    ]
  },

  {
    id: 'P003',
    type: 'Agricultural Land',
    area: 5000,
    location: 'Nashik Road',
    city: 'Nashik',
    state: 'Maharashtra',
    pincode: '422101',
    owner: 'Amit Deshmukh',
    ownerInitials: 'AD',
    ownerId: 3,
    registered: '10 Nov 2022',
    status: 'Registered',
    doc: 'Land Record',
    docNo: 'LR-P003-2022',
    verified: true,
    hash: 'b23d6c00...21bc76',
    qr: '/property/P003',
    history: [
      ['10 Nov 2022', 'Initial registration', 'Registration']
    ]
  },

  {
    id: 'P004',
    type: 'Commercial Shop',
    area: 850,
    location: 'Shivajinagar',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411005',
    owner: 'Sneha Kulkarni',
    ownerInitials: 'SK',
    ownerId: 4,
    registered: '05 Feb 2024',
    status: 'Registered',
    doc: 'Sale Deed',
    docNo: 'SD-P004-2024',
    verified: false,
    hash: '71ac0092...f62d0a',
    qr: '/property/P004',
    history: [
      ['05 Feb 2024', 'Initial registration', 'Registration']
    ]
  },

  {
    id: 'P005',
    type: 'Residential Flat',
    area: 1100,
    location: 'Andheri',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400053',
    owner: 'Rahul Sharma',
    ownerInitials: 'RS',
    ownerId: 1,
    registered: '12 May 2024',
    status: 'Registered',
    doc: 'Sale Deed',
    docNo: 'SD-P005-2024',
    verified: true,
    hash: 'c3198b77...fd0103',
    qr: '/property/P005',
    history: [
      ['12 May 2024', 'Initial registration', 'Registration']
    ]
  },

  {
    id: 'P006',
    type: 'Residential Plot',
    area: 1800,
    location: 'Wakad',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411057',
    owner: 'Ananya Joshi',
    ownerInitials: 'AJ',
    ownerId: 6,
    registered: '30 Sep 2026',
    status: 'Registered',
    doc: 'Property Card',
    docNo: 'PC-P006-2026',
    verified: true,
    hash: 'd4fa1290...a0c122',
    qr: '/property/P006',
    history: [
      ['30 Sep 2026', 'Initial registration', 'Registration']
    ]
  }
];


// ============================================================
// DASHBOARD ACTIVITY
// ============================================================

const activity = [
  [
    '↔',
    'Ownership transferred',
    'P001 · Rahul Sharma → Priya Patil',
    '8 min ago'
  ],
  [
    '✓',
    'Document verified',
    'P003 · Land Record',
    '31 min ago'
  ],
  [
    '+',
    'Property registered',
    'P006 · Wakad, Pune',
    '1 hr ago'
  ],
  [
    '⌁',
    'QR record generated',
    'P005 · Andheri, Mumbai',
    '2 hrs ago'
  ],
  [
    '!',
    'Document pending review',
    'P004 · Sale Deed',
    '3 hrs ago'
  ]
];


// ============================================================
// TIMELINE DATA
// ============================================================

const timelineData = [
  [
    '18 Sep 2026',
    'P001',
    'Ownership transfer',
    'Rahul Sharma → Priya Patil',
    'TXN-008',
    '9f8b72e4...b9d41c'
  ],
  [
    '30 Sep 2026',
    'P006',
    'Property registration',
    'Ananya Joshi',
    'TXN-009',
    'd4fa1290...a0c122'
  ],
  [
    '12 May 2024',
    'P005',
    'Property registration',
    'Rahul Sharma',
    'TXN-005',
    'c3198b77...fd0103'
  ],
  [
    '05 Feb 2024',
    'P004',
    'Property registration',
    'Sneha Kulkarni',
    'TXN-004',
    '71ac0092...f62d0a'
  ],
  [
    '20 Jun 2023',
    'P002',
    'Property registration',
    'Priya Patil',
    'TXN-002',
    '4a90c133...7ab211'
  ]
];


// ============================================================
// HELPERS
// ============================================================

const $ = (selector) => document.querySelector(selector);

const $$ = (selector) => [
  ...document.querySelectorAll(selector)
];


// ============================================================
// VIEW NAVIGATION
// ============================================================

function showView(view) {
  $$('.nav-item').forEach((button) => {
    button.classList.toggle(
      'active',
      button.dataset.view === view
    );
  });

  $$('.view').forEach((section) => {
    section.classList.toggle(
      'active',
      section.id === `${view}View`
    );
  });

  const titleMap = {
    dashboard: 'Registry Overview',
    properties: 'Property Records',
    verification: 'Verify Record',
    transfers: 'Ownership Transfers'
  };

  $('#pageTitle').textContent =
    titleMap[view] || 'Registry Overview';

  $('#sidebar').classList.remove('open');
}


// ============================================================
// DASHBOARD ACTIVITY
// ============================================================

function renderActivity() {
  $('#activityList').innerHTML = activity
    .map((item) => {
      return `
        <div class="activity-item">
          <div class="activity-dot">
            ${item[0]}
          </div>

          <div class="activity-copy">
            <strong>${item[1]}</strong>
            <span>${item[2]}</span>
          </div>

          <div class="activity-time">
            ${item[3]}
          </div>
        </div>
      `;
    })
    .join('');
}


// ============================================================
// STATUS BADGE
// ============================================================

function statusTag(property) {
  if (property.status === 'Pending') {
    return `
      <span class="tag amber">
        Pending
      </span>
    `;
  }

  if (property.status === 'Disputed') {
    return `
      <span class="tag gray">
        Disputed
      </span>
    `;
  }

  return `
    <span class="tag green">
      Registered
    </span>
  `;
}


// ============================================================
// PROPERTY TABLE
// ============================================================

function renderProperties() {
  const query =
    ($('#propertySearch').value || '')
      .toLowerCase()
      .trim();

  const activeFilter =
    $('.filter-chip.active')?.dataset.filter || 'all';

  const filtered = properties.filter((property) => {

    const matchesText =
      !query ||
      [
        property.id,
        property.type,
        property.location,
        property.city,
        property.owner
      ]
        .some((value) =>
          String(value)
            .toLowerCase()
            .includes(query)
        );

    const matchesStatus =
      activeFilter === 'all' ||
      property.status === activeFilter;

    return matchesText && matchesStatus;
  });

  $('#propertyTableBody').innerHTML =
    filtered.length
      ? filtered
          .map((property) => {
            return `
              <tr>

                <td>
                  <strong>${property.id}</strong>
                  <small>${property.type}</small>
                </td>

                <td>
                  ${property.location}, ${property.city}
                  <small>${property.pincode}</small>
                </td>

                <td>
                  ${property.area.toLocaleString()} sq.ft
                </td>

                <td>
                  ${property.owner}
                </td>

                <td>
                  ${statusTag(property)}
                </td>

                <td>
                  <button
                    class="row-action"
                    data-property="${property.id}"
                    type="button">
                    View →
                  </button>
                </td>

              </tr>
            `;
          })
          .join('')

      : `
        <tr>
          <td
            colspan="6"
            style="
              text-align:center;
              padding:40px;
              color:#7e8fa3
            ">
            No properties found.
          </td>
        </tr>
      `;
}


// ============================================================
// TRANSFER TIMELINE
// ============================================================

function renderTransfers() {
  $('#transferTimeline').innerHTML =
    timelineData
      .map((item, index) => {
        return `
          <div class="timeline-entry">

            <div class="timeline-date">
              ${item[0]}
            </div>

            <div class="timeline-marker">
              ${index + 1}
            </div>

            <div class="timeline-copy">
              <strong>
                ${item[1]} · ${item[2]}
              </strong>

              <span>
                ${item[3]} · ${item[4]}
              </span>
            </div>

            <div class="timeline-hash">
              ${item[5]}
            </div>

          </div>
        `;
      })
      .join('');
}


// ============================================================
// PROPERTY RECORD MODAL
// ============================================================

function openRecord(id) {
  const property =
    properties.find((item) => item.id === id);

  if (!property) {
    return;
  }

  $('#modalContent').innerHTML = `

    <div class="record-top">

      <div>

        <div class="section-kicker">
          PROPERTY RECORD
        </div>

        <h2
          class="modal-title"
          id="modalTitle">
          ${property.id} · ${property.type}
        </h2>

        <div
          style="
            font-size:11px;
            color:#7d8da1">
          ${property.location},
          ${property.city},
          ${property.state}
        </div>

      </div>

      ${statusTag(property)}

    </div>


    <div class="record-grid">

      <div class="record-card">
        <span>Current owner</span>
        <strong>${property.owner}</strong>
      </div>

      <div class="record-card">
        <span>Area</span>
        <strong>
          ${property.area.toLocaleString()} sq.ft
        </strong>
      </div>

      <div class="record-card">
        <span>Registration date</span>
        <strong>${property.registered}</strong>
      </div>

      <div class="record-card">

        <span>Document status</span>

        <strong
          style="
            color:
              ${property.verified
                ? 'var(--green)'
                : 'var(--amber)'
              }">

          ${
            property.verified
              ? '✓ Verified'
              : '◌ Pending review'
          }

        </strong>

      </div>

      <div class="record-card">
        <span>Document no.</span>
        <strong>${property.docNo}</strong>
      </div>

      <div class="record-card">

        <span>Latest hash</span>

        <strong
          style="
            font-family:monospace;
            font-size:10px">
          ${property.hash}
        </strong>

      </div>

    </div>


    <div class="record-section">

      <h4>
        Ownership history
      </h4>

      <div class="record-history">

        ${
          property.history
            .map((historyItem) => {
              return `
                <div>

                  <strong>
                    ${historyItem[1]}
                  </strong>

                  <span>
                    ${historyItem[0]}
                    ·
                    ${historyItem[2]}
                  </span>

                </div>
              `;
            })
            .join('')
        }

      </div>

    </div>
  `;

  $('#recordModal').classList.remove('hidden');
}


// ============================================================
// PROPERTY VERIFICATION
// ============================================================

function verifyProperty(id) {
  const input = $('#verifyInput');

  input.value = id;

  const property =
    properties.find(
      (item) =>
        item.id.toLowerCase() ===
        id.toLowerCase()
    );

  const resultBox =
    $('#verifyResult');

  resultBox.classList.remove(
    'hidden',
    'success',
    'warn'
  );

  if (!property) {

    resultBox.classList.add('warn');

    resultBox.innerHTML = `
      <strong>
        Record not found
      </strong>

      <span>
        No matching property exists
        in the local demo registry.
      </span>
    `;

    return;
  }

  resultBox.classList.add(
    property.verified
      ? 'success'
      : 'warn'
  );

  resultBox.innerHTML = `

    <strong>
      ${
        property.verified
          ? '✓ Record verified'
          : '◌ Record found — document review pending'
      }
    </strong>

    <span>
      ${property.id}
      ·
      ${property.owner}
      ·
      ${property.location},
      ${property.city}
    </span>


    <div class="result-line">

      <span>
        Ownership
      </span>

      <strong>
        ${property.owner}
      </strong>

    </div>


    <div class="result-line">

      <span>
        Document
      </span>

      <strong>
        ${property.doc}
        ·
        ${property.docNo}
      </strong>

    </div>


    <div class="result-line">

      <span>
        Hash
      </span>

      <strong
        style="font-family:monospace">
        ${property.hash}
      </strong>

    </div>
  `;
}


// ============================================================
// MOCK TRANSFER WORKFLOW
// ============================================================

function openTransferMock() {

  $('#modalContent').innerHTML = `

    <div class="section-kicker">
      TRANSFER WORKFLOW
    </div>

    <h2
      class="modal-title"
      style="padding-right:40px">
      Start an ownership transfer
    </h2>

    <p
      style="
        font-size:12px;
        color:#738398;
        line-height:1.6">

      This is a frontend showcase.
      The form is intentionally mock-only
      for now; Flask will validate and
      commit the transfer later.

    </p>


    <div class="record-grid">

      <label class="record-card">

        <span>
          Property ID
        </span>

        <input
          id="mockProp"
          value="P001"
          style="
            border:0;
            background:transparent;
            outline:0;
            width:100%;
            padding-top:5px;
            font-weight:700">

      </label>


      <label class="record-card">

        <span>
          New owner
        </span>

        <input
          id="mockOwner"
          value="Priya Patil"
          style="
            border:0;
            background:transparent;
            outline:0;
            width:100%;
            padding-top:5px;
            font-weight:700">

      </label>

    </div>


    <button
      class="primary-btn full"
      id="mockSubmit"
      type="button">

      Review transfer

    </button>
  `;

  $('#recordModal')
    .classList
    .remove('hidden');


  setTimeout(() => {

    $('#mockSubmit')
      ?.addEventListener(
        'click',
        () => {

          $('#recordModal')
            .classList
            .add('hidden');

          showToast(
            'Transfer draft saved — Flask will handle the real transaction.'
          );
        }
      );

  }, 0);
}


// ============================================================
// TOAST MESSAGE
// ============================================================

function showToast(message) {

  const toast = $('#toast');

  toast.textContent = message;

  toast.classList.remove('hidden');

  clearTimeout(window.__toast);

  window.__toast =
    setTimeout(() => {
      toast.classList.add('hidden');
    }, 2600);
}


// ============================================================
// EVENT LISTENERS
// ============================================================

// Sidebar navigation
$$('.nav-item')
  .forEach((button) => {

    button.addEventListener(
      'click',
      () => showView(button.dataset.view)
    );

  });


// Dashboard jump buttons
$$('[data-jump]')
  .forEach((button) => {

    button.addEventListener(
      'click',
      () => showView(button.dataset.jump)
    );

  });


// Mobile menu
$('#mobileMenu')
  .addEventListener(
    'click',
    () => {
      $('#sidebar')
        .classList
        .toggle('open');
    }
  );


// Property search
$('#propertySearch')
  .addEventListener(
    'input',
    renderProperties
  );


// Property filters
$$('.filter-chip')
  .forEach((button) => {

    button.addEventListener(
      'click',
      () => {

        $$('.filter-chip')
          .forEach((item) =>
            item.classList.remove('active')
          );

        button
          .classList
          .add('active');

        renderProperties();
      }
    );

  });


// Property view buttons
document.addEventListener(
  'click',
  (event) => {

    const propertyButton =
      event.target.closest(
        '[data-property]'
      );

    if (propertyButton) {
      openRecord(
        propertyButton.dataset.property
      );
    }

  }
);


// Close modal
$('#modalClose')
  .addEventListener(
    'click',
    () => {
      $('#recordModal')
        .classList
        .add('hidden');
    }
  );


// Close modal when clicking outside
$('#recordModal')
  .addEventListener(
    'click',
    (event) => {

      if (
        event.target ===
        $('#recordModal')
      ) {
        $('#recordModal')
          .classList
          .add('hidden');
      }

    }
  );


// Verification button
$('#verifyBtn')
  .addEventListener(
    'click',
    () => {

      verifyProperty(
        $('#verifyInput')
          .value
          .trim() || 'P001'
      );

    }
  );


// Verification input Enter key
$('#verifyInput')
  .addEventListener(
    'keydown',
    (event) => {

      if (event.key === 'Enter') {

        verifyProperty(
          $('#verifyInput')
            .value
            .trim()
        );

      }

    }
  );


// Verification shortcut buttons
$$('[data-verify]')
  .forEach((button) => {

    button.addEventListener(
      'click',
      () => {
        verifyProperty(
          button.dataset.verify
        );
      }
    );

  });


// Transfer buttons
$('#newTransferBtn')
  .addEventListener(
    'click',
    openTransferMock
  );

$('#newTransferBtn2')
  .addEventListener(
    'click',
    openTransferMock
  );


// ============================================================
// INITIAL RENDER
// ============================================================

renderActivity();
renderProperties();
renderTransfers();
verifyProperty('P001');
