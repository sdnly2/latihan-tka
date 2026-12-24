/**
   * ==========================================================================
   * FILE: ScriptsAdmin.html
   * PROJECT: RUANG LATIHAN TKA SD
   * DESKRIPSI: Logika Frontend Lengkap untuk 13 Menu Panel Guru / Admin,
   *            termasuk fitur Ubah Password Admin langsung dari Website dan
   *            Pengaturan Bahasa Indonesia yang ramah pengguna awam.
   * ==========================================================================
   */

  var AdminApp = {
    activeTab: 'TAB_BERANDA',
    monitorInterval: null,
    cachedPackages: [],
    currentPreviewData: null,
    currentPreviewIndex: 0,
    studentPage: 1,
    inspectedStudentSheetInfo: null,
    inspectedQuestionSheetInfo: null,

    submitAdminLogin: function(event) {
      if (event) event.preventDefault();
      var errBox = document.getElementById('adminLoginErrorBox');
      errBox.classList.add('hidden');
      var password = document.getElementById('adminPasswordInput').value;
      if (!password) {
        errBox.textContent = 'Password admin wajib diisi.';
        errBox.classList.remove('hidden');
        return;
      }
      UILoader.show('Memverifikasi Password Admin...', 'Mohon tunggu sebentar');
      callServerRpc('loginAdmin', [{
        password: password,
        userAgent: navigator.userAgent
      }])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            errBox.textContent = (res && res.message) || 'Password admin tidak sesuai.';
            errBox.classList.remove('hidden');
            return;
          }
          AppState.adminSessionToken = res.sessionToken;
          localStorage.setItem('TKA_SD_ADMIN_TOKEN', res.sessionToken);
          document.getElementById('adminPasswordInput').value = '';
          UIToast.show('Selamat datang di Panel Admin!', 'success');
          AdminApp.enterAdminPanel(res.admin);
        })
        .catch(function(err) {
          UILoader.hide();
          errBox.textContent = 'Gagal menghubungi server: ' + err.message;
          errBox.classList.remove('hidden');
        });
    },

    enterAdminPanel: function(adminProfile) {
      var label = document.getElementById('adminSidebarUserLabel');
      if (label && adminProfile) {
        label.textContent = (adminProfile.displayName || adminProfile.namaLengkap || adminProfile.username || 'Administrator');
      }
      AppRouter.switchView('VIEW_ADMIN_PANEL');
      // Setelah muat ulang otomatis (loading macet), kembali ke menu terakhir
      var restoreTab = '';
      try { restoreTab = sessionStorage.getItem('TKA_ADMIN_RESTORE_TAB') || ''; sessionStorage.removeItem('TKA_ADMIN_RESTORE_TAB'); } catch (e) {}
      this.openTab(restoreTab || 'TAB_BERANDA');
      if (restoreTab) UIToast.show('Halaman sudah dimuat ulang. Silakan ulangi aksi terakhir bila belum tersimpan.', 'info', 5000);
    },

    logoutAdmin: function() {
      this.stopMonitorPolling();
      var tok = AppState.adminSessionToken;
      AppState.adminSessionToken = '';
      localStorage.removeItem('TKA_SD_ADMIN_TOKEN');
      if (tok) {
        callServerRpc('logoutStudent', [tok, 'ADMIN_LOGOUT']);
      }
      AppRouter.switchView('VIEW_ADMIN_LOGIN');
      UIToast.show('Anda telah keluar dari Panel Admin.', 'info');
    },

    toggleMobileSidebar: function() {
      var sb = document.getElementById('adminSidebar');
      if (sb) sb.classList.toggle('sidebar-open');
    },

    stopMonitorPolling: function() {
      if (this.monitorInterval) {
        clearInterval(this.monitorInterval);
        this.monitorInterval = null;
      }
    },

    openTab: function(tabId) {
      this.stopMonitorPolling();
      this.activeTab = tabId;

      var buttons = document.querySelectorAll('.admin-nav-btn');
      var activeTitle = 'Dashboard Admin';
      for (var i = 0; i < buttons.length; i++) {
        var btn = buttons[i];
        if (btn.getAttribute('data-tab') === tabId) {
          btn.classList.add('active');
          activeTitle = btn.textContent.replace(/^[^A-Za-z]+/, '');
          // Buka grup menu yang berisi tab aktif
          var grp = btn.closest('details.nav-group');
          if (grp) grp.open = true;
        } else {
          btn.classList.remove('active');
        }
      }

      var mobTitle = document.getElementById('adminMobileHeaderTitle');
      if (mobTitle) mobTitle.textContent = activeTitle;

      var sb = document.getElementById('adminSidebar');
      if (sb) sb.classList.remove('sidebar-open');

      if (tabId === 'TAB_BERANDA') this.renderBerandaTab();
      else if (tabId === 'TAB_SISWA') this.renderSiswaTab(1);
      else if (tabId === 'TAB_IMPORT_SISWA') this.renderImportSiswaTab();
      else if (tabId === 'TAB_BANK_SOAL') this.renderBankSoalTab('Matematika');
      else if (tabId === 'TAB_IMPORT_SOAL') this.renderImportSoalTab();
      else if (tabId === 'TAB_PAKET_UJIAN') this.renderPaketUjianTab();
      else if (tabId === 'TAB_PRATINJAU') this.renderPratinjauTab();
      else if (tabId === 'TAB_MONITOR') this.renderMonitorTab();
      else if (tabId === 'TAB_HASIL') this.renderHasilUjianTab();
      else if (tabId === 'TAB_ANALISIS') this.renderAnalisisTab();
      else if (tabId === 'TAB_LEADERBOARD') this.renderAdminLeaderboardTab();
      else if (tabId === 'TAB_LOG') this.renderLogTab('AKTIVITAS');
      else if (tabId === 'TAB_UJI_BEBAN') this.renderUjiBebanTab();
      else if (tabId === 'TAB_PENGATURAN') this.renderPengaturanTab();
    },

    /* ========================================================================
       MENU 1: BERANDA ADMIN
       ======================================================================== */
    renderBerandaTab: function() {
      var container = document.getElementById('adminMainContent');
      container.innerHTML = '<div class="card"><p class="text-muted">Memuat statistik real-time dari database...</p></div>';

      callServerRpc('getAdminDashboard', [AppState.adminSessionToken, {}])
        .then(function(res) {
          if (!res || !res.ok) {
            container.innerHTML = '<div class="card"><div class="inline-alert inline-alert-danger">' + escapeHtmlClient((res && res.message) || 'Gagal memuat dashboard') + '</div></div>';
            return;
          }

          var s = res.stats;
          var syncText = s.lastSync
            ? (s.lastSync.jenisImpor + ' (' + s.lastSync.status + ' — ' + s.lastSync.timestamp + ')')
            : 'Belum ada riwayat impor eksternal';

          var anomaliesHtml = '';
          var list = s.recentAnomalies || [];
          for (var i = 0; i < list.length; i++) {
            var a = list[i];
            anomaliesHtml += '<tr>' +
              '<td style="white-space:nowrap;">' + escapeHtmlClient(AdminApp.formatShortTime_(a.timestamp)) + '</td>' +
              '<td><strong>' + escapeHtmlClient(a.namaSiswa || a.siswaId) + '</strong><div class="text-muted" style="font-size:0.72rem;">Kelas ' + escapeHtmlClient(a.kelas || '-') + '</div></td>' +
              '<td>' + escapeHtmlClient(a.sesi || a.segmen) + '</td>' +
              '<td><span style="margin-right:4px;">' + escapeHtmlClient(a.ikon || '') + '</span><strong>' + escapeHtmlClient(a.judul || a.jenisAktivitas) + '</strong>' + (a.penjelasan ? '<div class="text-muted" style="font-size:0.74rem;">' + escapeHtmlClient(a.penjelasan) + '</div>' : '') + '</td>' +
              '<td><span class="sev-pill sev-' + escapeHtmlClient(String(a.tingkatKeparahan || '').toLowerCase()) + '">' + (a.tingkatKeparahan === 'HIGH' ? 'Tinggi' : (a.tingkatKeparahan === 'MEDIUM' ? 'Sedang' : 'Rendah')) + '</span></td>' +
            '</tr>';
          }

          container.innerHTML =
            '<div class="section-top-bar">' +
              '<div>' +
                '<h2 class="page-title">Beranda Statistik &amp; Kesehatan Sistem</h2>' +
                '<p class="text-muted">Ringkasan operasional Ruang Latihan TKA SD berdasarkan data aktual Google Sheets.</p>' +
              '</div>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.renderBerandaTab()">Segarkan Data</button>' +
                (s.systemHealth && s.systemHealth.databaseUrl
                  ? '<a href="' + escapeHtmlClient(s.systemHealth.databaseUrl) + '" target="_blank" rel="noopener" class="btn btn-outline btn-sm">Buka Google Sheets Database &nearr;</a>'
                  : '') +
              '</div>' +
            '</div>' +

            '<div class="stats-grid-4">' +
              '<div class="stat-card stat-card-blue"><span class="stat-label">Total Siswa Terdaftar</span><strong class="stat-value">' + s.totalRegisteredStudents + '</strong><span class="stat-foot">Siswa Aktif: ' + s.totalActiveStudents + '</span></div>' +
              '<div class="stat-card stat-card-amber"><span class="stat-label">Sedang Mengerjakan</span><strong class="stat-value">' + s.activeParticipantsCount + '</strong><span class="stat-foot">Belum Selesai: ' + s.unfinishedExamsCount + '</span></div>' +
              '<div class="stat-card"><span class="stat-label">Ujian Selesai Hari Ini</span><strong class="stat-value" style="color:#16a34a;">' + s.completedTodayCount + '</strong><span class="stat-foot">Laporan Soal Baru: ' + s.openQuestionReports + '</span></div>' +
              '<div class="stat-card stat-card-teal"><span class="stat-label">Rata-rata Nilai Inti</span><strong class="stat-value-sm">MTK: ' + s.avgMathScore + ' | BIN: ' + s.avgBinScore + '</strong><span class="stat-foot">Total: ' + s.totalMathExams + ' MTK &amp; ' + s.totalBinExams + ' BIN</span></div>' +
            '</div>' +

            '<div class="dashboard-two-col">' +
              '<div class="card">' +
                '<h3 class="section-heading">Aktivitas Anomali &amp; Peringatan Terbaru</h3>' +
                '<div class="table-responsive">' +
                  '<table class="data-table">' +
                    '<thead><tr><th>Waktu</th><th>Nama Siswa</th><th>Sesi</th><th>Kejadian</th><th>Tingkat</th></tr></thead>' +
                    '<tbody>' + (anomaliesHtml || '<tr><td colspan="5">Tidak ada aktivitas anomali terbaru.</td></tr>') + '</tbody>' +
                  '</table>' +
                '</div>' +
              '</div>' +
              '<div class="card">' +
                '<h3 class="section-heading">Status Sistem &amp; Sinkronisasi</h3>' +
                '<div class="rec-item mb-12"><strong>Kesehatan Database:</strong> ' + (s.systemHealth && s.systemHealth.healthy ? 'SEHAT (16 Sheet Lengkap)' : 'Perlu Pemeriksaan') + '</div>' +
                '<div class="rec-item mb-12"><strong>Sinkronisasi Terakhir:</strong><br>' + escapeHtmlClient(syncText) + '</div>' +
                '<button type="button" class="btn btn-primary btn-block" onclick="AdminApp.openTab(\'TAB_MONITOR\')">Buka Monitoring Peserta Real-Time &rarr;</button>' +
              '</div>' +
            '</div>';
        });
    },

    /* ========================================================================
       MENU 2: MANAJEMEN SISWA PER ANGKATAN (PILIH BANYAK, AKSI MASSAL)
       ======================================================================== */
    studentAngkatan: '',
    selectedStudentIds: {},
    angkatanCache: null,

    loadAngkatanList_: function() {
      return callServerRpc('adminGetAngkatanList', [AppState.adminSessionToken]).then(function(res) {
        if (res && res.ok) AdminApp.angkatanCache = res;
        return res;
      });
    },

    formatAngkatanLabel_: function(val) {
      if (val === '__SEMUA__') return 'Semua Angkatan';
      if (val === '__TANPA__') return 'Belum Ada Angkatan';
      return 'Angkatan ' + val;
    },

    renderSiswaTab: function(pageNum) {
      if (!this.studentAngkatan) {
        this.renderAngkatanPicker_();
        return;
      }
      this.renderStudentList_(pageNum || 1);
    },

    renderAngkatanPicker_: function() {
      var container = document.getElementById('adminMainContent');
      UILoader.show('Memuat Daftar Angkatan...', 'Menghitung jumlah siswa per angkatan');
      this.loadAngkatanList_().then(function(res) {
        UILoader.hide();
        if (!res || !res.ok) {
          UIModal.danger('Gagal Memuat Angkatan', (res && res.message) || 'Error');
          return;
        }
        var cards = '';
        for (var i = 0; i < res.angkatan.length; i++) {
          var a = res.angkatan[i];
          cards += '<button type="button" class="angkatan-card" onclick="AdminApp.openAngkatan_(\'' + escapeHtmlClient(a.nama) + '\')">' +
            '<span class="angkatan-card-year">' + escapeHtmlClient(a.nama) + '</span>' +
            '<span class="angkatan-card-count">' + a.jumlahSiswa + ' siswa</span>' +
          '</button>';
        }
        if (res.tanpaAngkatan > 0) {
          cards += '<button type="button" class="angkatan-card angkatan-card-muted" onclick="AdminApp.openAngkatan_(\'__TANPA__\')">' +
            '<span class="angkatan-card-year">Belum Ada Angkatan</span>' +
            '<span class="angkatan-card-count">' + res.tanpaAngkatan + ' siswa (data lama)</span>' +
          '</button>';
        }
        container.innerHTML =
          '<div class="section-top-bar">' +
            '<div>' +
              '<h2 class="page-title">Data Siswa</h2>' +
              '<p class="text-muted">Pilih angkatan yang ingin dilihat terlebih dahulu.</p>' +
            '</div>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.openAngkatan_(\'__SEMUA__\')">Lihat Semua Angkatan</button>' +
          '</div>' +
          '<div class="card mb-12">' +
            '<div class="angkatan-grid">' + cards + '</div>' +
          '</div>' +
          '<div class="card">' +
            '<h3 class="section-heading" style="margin-top:0;">Tambah Angkatan Baru</h3>' +
            '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">' +
              '<input type="text" id="newAngkatanInput" class="form-control" style="max-width:220px;" placeholder="Contoh: ' + escapeHtmlClient(res.saranBaru) + '">' +
              '<button type="button" class="btn btn-primary btn-sm" onclick="AdminApp.addAngkatan_()">+ Tambah Angkatan</button>' +
              '<span class="form-hint">Format: TAHUN/TAHUN, misal 2027/2028.</span>' +
            '</div>' +
          '</div>';
      });
    },

    addAngkatan_: function(afterFn) {
      var input = document.getElementById('newAngkatanInput');
      var nama = input ? input.value.trim() : '';
      callServerRpc('adminManageAngkatan', [AppState.adminSessionToken, { action: 'ADD', nama: nama }])
        .then(function(res) {
          if (!res || !res.ok) {
            UIModal.warning('Gagal Menambah Angkatan', (res && res.message) || 'Error');
            return;
          }
          UIToast.show(res.message, 'success');
          if (typeof afterFn === 'function') afterFn();
          else AdminApp.renderAngkatanPicker_();
        });
    },

    openAngkatan_: function(nama) {
      this.studentAngkatan = nama;
      this.selectedStudentIds = {};
      this.renderStudentList_(1);
    },

    renderStudentList_: function(pageNum) {
      this.studentPage = pageNum || 1;
      var container = document.getElementById('adminMainContent');
      var searchVal = document.getElementById('stuFilterSearch') ? document.getElementById('stuFilterSearch').value : '';
      var statusVal = document.getElementById('stuFilterStatus') ? document.getElementById('stuFilterStatus').value : '';
      var ang = this.studentAngkatan;

      UILoader.show('Memuat Data Siswa...', AdminApp.formatAngkatanLabel_(ang) + ' • Halaman ' + this.studentPage);
      callServerRpc('adminGetStudents', [AppState.adminSessionToken, {
        search: searchVal,
        status: statusVal,
        angkatan: ang,
        page: this.studentPage,
        pageSize: 50,
        includeDemo: true
      }]).then(function(res) {
        UILoader.hide();
        if (!res || !res.ok) {
          UIModal.danger('Gagal Memuat Siswa', (res && res.message) || 'Error');
          return;
        }
        var list = res.students || [];
        AdminApp.lastStudentList = list;
        var rowsHtml = '';
        for (var i = 0; i < list.length; i++) {
          var st = list[i];
          var stJson = encodeURIComponent(JSON.stringify(st));
          var checked = AdminApp.selectedStudentIds[st.siswaId] ? 'checked' : '';
          rowsHtml += '<tr class="' + (checked ? 'row-selected' : '') + '">' +
            '<td><input type="checkbox" class="stu-check" data-id="' + escapeHtmlClient(st.siswaId) + '" ' + checked + ' onchange="AdminApp.toggleStudentSelect_(this)"></td>' +
            '<td><strong>' + escapeHtmlClient(st.namaLengkap) + '</strong>' + (st.isDemo ? ' <span class="q-type-chip">DEMO</span>' : '') +
              '<div class="text-muted" style="font-size:0.75rem;">NISN ' + escapeHtmlClient(st.nisn) + ' • ' + escapeHtmlClient(st.tempatLahir) + ', ' + escapeHtmlClient(st.tanggalLahir) + '</div></td>' +
            '<td><code>' + escapeHtmlClient(st.username) + '</code></td>' +
            '<td>' + (st.password
              ? '<code style="background:#fef9c3;color:#713f12;">' + escapeHtmlClient(st.password) + '</code>'
              : '<span class="text-muted" style="font-size:0.75rem;">Klik Reset Sandi</span>') + '</td>' +
            '<td>' + escapeHtmlClient(st.kelas) + '<div class="text-muted" style="font-size:0.72rem;">' + escapeHtmlClient(st.angkatan || '-') + '</div></td>' +
            '<td><span class="status-pill ' + (st.statusAkun === 'AKTIF' ? 'status-on' : 'status-off') + '">' + escapeHtmlClient(st.statusAkun) + '</span></td>' +
            '<td style="white-space:nowrap;">' +
              '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.openStudentFormModal(\'' + stJson + '\')">Edit</button> ' +
              '<button type="button" class="btn btn-outline btn-sm" onclick="AdminApp.promptResetStudentPassword(\'' + st.siswaId + '\', \'' + escapeHtmlClient(st.namaLengkap) + '\')">Reset Sandi</button>' +
            '</td>' +
          '</tr>';
        }
        var pg = res.pagination || { page: 1, totalPages: 1, totalItems: list.length };

        container.innerHTML =
          '<div class="section-top-bar">' +
            '<div>' +
              '<button type="button" class="btn-link-back" onclick="AdminApp.studentAngkatan=\'\';AdminApp.renderSiswaTab(1)">&larr; Ganti Angkatan</button>' +
              '<h2 class="page-title">Data Siswa — ' + escapeHtmlClient(AdminApp.formatAngkatanLabel_(ang)) + '</h2>' +
              '<p class="text-muted">' + pg.totalItems + ' siswa. Nama & tempat lahir peka huruf besar/kecil untuk verifikasi siswa.</p>' +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-primary btn-sm" onclick="AdminApp.openStudentFormModal(\'\')">+ Tambah Siswa</button>' +
              '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.exportStudentsCsv()">Ekspor CSV</button>' +
            '</div>' +
          '</div>' +

          '<div class="card mb-12">' +
            '<div class="filter-bar-grid">' +
              '<input type="text" id="stuFilterSearch" class="form-control" placeholder="Cari NISN / Nama / Username..." value="' + escapeHtmlClient(searchVal) + '" onkeydown="if(event.key===\'Enter\')AdminApp.renderStudentList_(1)">' +
              '<select id="stuFilterStatus" class="form-control">' +
                '<option value="">Semua Status Akun</option>' +
                '<option value="AKTIF" ' + (statusVal === 'AKTIF' ? 'selected' : '') + '>AKTIF</option>' +
                '<option value="NONAKTIF" ' + (statusVal === 'NONAKTIF' ? 'selected' : '') + '>NONAKTIF</option>' +
              '</select>' +
              '<button type="button" class="btn btn-primary" onclick="AdminApp.renderStudentList_(1)">Cari</button>' +
            '</div>' +

            '<div id="studentEditorBox" class="hidden editor-box"></div>' +

            '<div id="bulkActionBar" class="bulk-bar">' +
              '<label class="bulk-check-all"><input type="checkbox" id="stuCheckAll" onchange="AdminApp.toggleAllStudents_(this.checked)"> Pilih semua di halaman ini</label>' +
              '<span id="bulkSelectedInfo" class="bulk-info"></span>' +
              '<div class="bulk-actions">' +
                '<button type="button" class="btn btn-success btn-sm" onclick="AdminApp.runBulkStudentAction_(\'ACTIVATE\')">Aktifkan</button>' +
                '<button type="button" class="btn btn-warning btn-sm" onclick="AdminApp.runBulkStudentAction_(\'DEACTIVATE\')">Nonaktifkan</button>' +
                '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.promptMoveAngkatan_()">Pindah Angkatan</button>' +
                '<button type="button" class="btn btn-danger btn-sm" onclick="AdminApp.runBulkStudentAction_(\'DELETE\')">Hapus Terpilih</button>' +
                '<button type="button" class="btn btn-danger btn-sm btn-ghost-danger" onclick="AdminApp.runBulkStudentAction_(\'DELETE\', true)">Hapus Semua di ' + escapeHtmlClient(AdminApp.formatAngkatanLabel_(ang)) + '</button>' +
              '</div>' +
            '</div>' +

            '<div class="table-responsive">' +
              '<table class="data-table">' +
                '<thead><tr><th style="width:34px;"></th><th>Nama &amp; Data Diri</th><th>Username</th><th>Password</th><th>Kelas</th><th>Status</th><th>Aksi</th></tr></thead>' +
                '<tbody>' + (rowsHtml || '<tr><td colspan="7">Belum ada siswa di ' + escapeHtmlClient(AdminApp.formatAngkatanLabel_(ang)) + '. Gunakan menu Import Siswa atau + Tambah Siswa.</td></tr>') + '</tbody>' +
              '</table>' +
            '</div>' +

            '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;flex-wrap:wrap;gap:8px;">' +
              '<span class="text-muted">Halaman ' + pg.page + ' dari ' + pg.totalPages + '</span>' +
              '<div style="display:flex;gap:8px;">' +
                '<button type="button" class="btn btn-secondary btn-sm" ' + (pg.page <= 1 ? 'disabled' : '') + ' onclick="AdminApp.renderStudentList_(' + (pg.page - 1) + ')">&larr; Sebelumnya</button>' +
                '<button type="button" class="btn btn-secondary btn-sm" ' + (pg.page >= pg.totalPages ? 'disabled' : '') + ' onclick="AdminApp.renderStudentList_(' + (pg.page + 1) + ')">Berikutnya &rarr;</button>' +
              '</div>' +
            '</div>' +
          '</div>';
        AdminApp.updateBulkInfo_();
      });
    },

    toggleStudentSelect_: function(cb) {
      var id = cb.getAttribute('data-id');
      if (cb.checked) this.selectedStudentIds[id] = true;
      else delete this.selectedStudentIds[id];
      var tr = cb.closest('tr');
      if (tr) tr.classList.toggle('row-selected', cb.checked);
      this.updateBulkInfo_();
    },

    toggleAllStudents_: function(checked) {
      var boxes = document.querySelectorAll('.stu-check');
      for (var i = 0; i < boxes.length; i++) {
        boxes[i].checked = checked;
        this.toggleStudentSelect_(boxes[i]);
      }
    },

    updateBulkInfo_: function() {
      var n = Object.keys(this.selectedStudentIds).length;
      var info = document.getElementById('bulkSelectedInfo');
      var bar = document.getElementById('bulkActionBar');
      if (info) info.textContent = n ? n + ' siswa dipilih' : 'Centang siswa untuk aksi massal';
      if (bar) bar.classList.toggle('bulk-bar-active', n > 0);
    },

    runBulkStudentAction_: function(action, allInAngkatan) {
      var ids = Object.keys(this.selectedStudentIds);
      var ang = this.studentAngkatan;
      if (!allInAngkatan && ids.length === 0) {
        UIModal.warning('Belum Ada yang Dipilih', 'Centang siswa yang ingin diproses terlebih dahulu.');
        return;
      }
      var scopeText = allInAngkatan ? ('SEMUA siswa di ' + AdminApp.formatAngkatanLabel_(ang)) : (ids.length + ' siswa terpilih');
      var send = function(confirmText) {
        UILoader.show('Memproses Aksi Massal...', scopeText);
        callServerRpc('adminBulkStudentAction', [AppState.adminSessionToken, {
          action: action,
          siswaIds: allInAngkatan ? [] : ids,
          selectAllInAngkatan: allInAngkatan ? ang : '',
          confirmText: confirmText || ''
        }]).then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.warning('Aksi Massal Gagal', (res && res.message) || 'Error');
            return;
          }
          UIToast.show(res.message, 'success', 4000);
          AdminApp.selectedStudentIds = {};
          AdminApp.renderStudentList_(AdminApp.studentPage);
        });
      };

      if (action === 'DELETE') {
        UIModal.show({
          type: 'danger',
          title: 'Hapus Data Siswa',
          message: 'Anda akan MENGHAPUS ' + scopeText + '. Data yang dihapus tidak bisa dikembalikan (riwayat ujiannya tetap tersimpan).\n\nKetik HAPUS untuk melanjutkan.',
          requireInput: true,
          inputLabel: 'Ketik HAPUS:',
          inputPlaceholder: 'HAPUS',
          confirmText: 'Hapus Permanen',
          cancelText: 'Batal',
          onConfirm: function(val) { send(val); }
        });
        return;
      }
      UIModal.confirm(
        action === 'ACTIVATE' ? 'Aktifkan Akun' : 'Nonaktifkan Akun',
        (action === 'ACTIVATE' ? 'Aktifkan ' : 'Nonaktifkan ') + scopeText + '?',
        'Ya, Lanjutkan',
        function() { send(''); },
        action !== 'ACTIVATE'
      );
    },

    promptMoveAngkatan_: function() {
      var ids = Object.keys(this.selectedStudentIds);
      if (ids.length === 0) {
        UIModal.warning('Belum Ada yang Dipilih', 'Centang siswa yang ingin dipindahkan angkatannya.');
        return;
      }
      var list = (this.angkatanCache && this.angkatanCache.angkatan) || [];
      var names = [];
      for (var i = 0; i < list.length; i++) names.push(list[i].nama);
      UIModal.show({
        type: 'info',
        title: 'Pindahkan ' + ids.length + ' Siswa ke Angkatan',
        message: 'Ketik angkatan tujuan.' + (names.length ? '\nAngkatan tersedia: ' + names.join(', ') : ''),
        requireInput: true,
        inputLabel: 'Angkatan Tujuan (contoh 2026/2027):',
        inputPlaceholder: names[names.length - 1] || '2026/2027',
        confirmText: 'Pindahkan',
        cancelText: 'Batal',
        onConfirm: function(target) {
          UILoader.show('Memindahkan Angkatan...', ids.length + ' siswa');
          callServerRpc('adminBulkStudentAction', [AppState.adminSessionToken, {
            action: 'MOVE_ANGKATAN', siswaIds: ids, targetAngkatan: target
          }]).then(function(res) {
            UILoader.hide();
            if (!res || !res.ok) { UIModal.warning('Gagal', (res && res.message) || 'Error'); return; }
            UIToast.show(res.message, 'success');
            AdminApp.selectedStudentIds = {};
            AdminApp.renderStudentList_(1);
          });
        }
      });
    },

    buildAngkatanOptionsHtml_: function(selected, includeEmpty) {
      var list = (this.angkatanCache && this.angkatanCache.angkatan) || [];
      var html = includeEmpty ? '<option value="">— Pilih Angkatan —</option>' : '';
      for (var i = 0; i < list.length; i++) {
        html += '<option value="' + escapeHtmlClient(list[i].nama) + '"' + (list[i].nama === selected ? ' selected' : '') + '>' + escapeHtmlClient(list[i].nama) + '</option>';
      }
      return html;
    },

    openStudentFormModal: function(encodedJson) {
      var defaultAng = (this.studentAngkatan && this.studentAngkatan.indexOf('__') !== 0) ? this.studentAngkatan : '';
      var st = { siswaId: '', nisn: '', namaLengkap: '', tempatLahir: '', tanggalLahir: '', username: '', kelas: '6A', statusAkun: 'AKTIF', angkatan: defaultAng };
      if (encodedJson) {
        try { st = JSON.parse(decodeURIComponent(encodedJson)); } catch (e) {}
      }

      var box = document.getElementById('studentEditorBox');
      box.classList.remove('hidden');
      box.innerHTML =
        '<h4 style="margin:0 0 12px;">' + (st.siswaId ? 'Edit Data Siswa: ' + escapeHtmlClient(st.namaLengkap) : 'Tambah Siswa Baru') + '</h4>' +
        '<input type="hidden" id="editStuId" value="' + escapeHtmlClient(st.siswaId) + '">' +
        '<div class="filter-bar-grid">' +
          '<div><label class="form-sublabel">NISN (Angka)</label><input type="text" id="editStuNisn" class="form-control" value="' + escapeHtmlClient(st.nisn) + '"></div>' +
          '<div><label class="form-sublabel">Nama Lengkap (Sesuai Kapitalisasi)</label><input type="text" id="editStuNama" class="form-control" value="' + escapeHtmlClient(st.namaLengkap) + '"></div>' +
          '<div><label class="form-sublabel">Tempat Lahir (Sesuai Kapitalisasi)</label><input type="text" id="editStuTempat" class="form-control" value="' + escapeHtmlClient(st.tempatLahir) + '"></div>' +
          '<div><label class="form-sublabel">Tanggal Lahir (DD/MM/YYYY)</label><input type="text" id="editStuTgl" class="form-control" placeholder="14/05/2014" value="' + escapeHtmlClient(st.tanggalLahir) + '"></div>' +
          '<div><label class="form-sublabel">Username Login</label><input type="text" id="editStuUser" class="form-control" value="' + escapeHtmlClient(st.username) + '"></div>' +
          '<div><label class="form-sublabel">Password ' + (st.siswaId ? '(Kosongkan jika tetap)' : '(Wajib)') + '</label><input type="text" id="editStuPass" class="form-control" placeholder="Minimal 4 karakter"></div>' +
          '<div><label class="form-sublabel">Kelas</label><input type="text" id="editStuKelas" class="form-control" value="' + escapeHtmlClient(st.kelas) + '"></div>' +
          '<div><label class="form-sublabel">Angkatan</label><select id="editStuAngkatan" class="form-control">' + AdminApp.buildAngkatanOptionsHtml_(st.angkatan || '', true) + '</select></div>' +
          '<input type="hidden" id="editStuStatus" value="' + escapeHtmlClient(st.statusAkun || 'AKTIF') + '">' +
        '</div>' +
        '<div style="display:flex;gap:10px;justify-content:flex-end;">' +
          '<button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById(\'studentEditorBox\').classList.add(\'hidden\')">Batal</button>' +
          '<button type="button" class="btn btn-primary btn-sm" onclick="AdminApp.saveStudentFromBox()">Simpan Data Siswa</button>' +
        '</div>';
    },

    saveStudentFromBox: function() {
      var payload = {
        siswaId: document.getElementById('editStuId').value.trim(),
        nisn: document.getElementById('editStuNisn').value.trim(),
        namaLengkap: document.getElementById('editStuNama').value.trim(),
        tempatLahir: document.getElementById('editStuTempat').value.trim(),
        tanggalLahir: document.getElementById('editStuTgl').value.trim(),
        username: document.getElementById('editStuUser').value.trim(),
        password: document.getElementById('editStuPass').value.trim(),
        kelas: document.getElementById('editStuKelas').value.trim(),
        angkatan: document.getElementById('editStuAngkatan').value,
        statusAkun: document.getElementById('editStuStatus').value || 'AKTIF'
      };
      if (!payload.angkatan) {
        UIModal.warning('Angkatan Belum Dipilih', 'Pilih angkatan siswa terlebih dahulu.');
        return;
      }

      UILoader.show('Menyimpan Data Siswa...', 'Memvalidasi NISN, username, dan melakukan hashing password');
      callServerRpc('adminSaveStudent', [AppState.adminSessionToken, payload])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.warning('Gagal Menyimpan Siswa', (res && res.message) || 'Periksa kembali input Anda.');
            return;
          }
          UIToast.show(res.message, 'success');
          AdminApp.renderSiswaTab(AdminApp.studentPage);
        });
    },

    toggleStudentStatus: function(siswaId) {
      callServerRpc('adminUpdateStudentAccess', [AppState.adminSessionToken, {
        siswaId: siswaId,
        action: 'TOGGLE_STATUS'
      }]).then(function(res) {
        if (res && res.ok) {
          UIToast.show(res.message, 'success');
          AdminApp.renderSiswaTab(AdminApp.studentPage);
        } else {
          UIModal.warning('Gagal', (res && res.message) || 'Terjadi kendala');
        }
      });
    },

    promptResetStudentPassword: function(siswaId, namaSiswa) {
      UIModal.show({
        type: 'warning',
        title: 'Reset Password Siswa',
        message: 'Masukkan password baru untuk peserta: ' + namaSiswa,
        requireInput: true,
        inputLabel: 'Password Baru (Minimal 4 Karakter):',
        inputPlaceholder: 'Ketik password baru di sini...',
        confirmText: 'Simpan Password Baru',
        cancelText: 'Batal',
        onConfirm: function(newPass) {
          callServerRpc('adminUpdateStudentAccess', [AppState.adminSessionToken, {
            siswaId: siswaId,
            action: 'RESET_PASSWORD',
            newPassword: newPass
          }]).then(function(res) {
            if (res && res.ok) UIToast.show(res.message, 'success');
            else UIModal.warning('Gagal Reset Password', (res && res.message) || 'Error');
          });
        }
      });
    },

    exportStudentsCsv: function() {
      UILoader.show('Menyiapkan File Ekspor Siswa...', 'Mengambil data non-rahasia');
      callServerRpc('adminExportStudentsNonSecret', [AppState.adminSessionToken])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.warning('Gagal Ekspor', (res && res.message) || 'Error');
            return;
          }
          AdminApp.downloadMatrixAsCsv(res.rows, 'DATA_SISWA_TKA_SD.csv');
        });
    },

    /* ========================================================================
       MENU 3: IMPORT DATABASE SISWA (WAJIB PILIH ANGKATAN) & SINKRONISASI ULANG
       ======================================================================== */
    renderImportSiswaTab: function() {
      var container = document.getElementById('adminMainContent');
      UILoader.show('Menyiapkan Import Siswa...', 'Memuat daftar angkatan');
      this.loadAngkatanList_().then(function(res) {
        UILoader.hide();
        var angOpts = AdminApp.buildAngkatanOptionsHtml_('', true);
        container.innerHTML =
          '<div class="section-top-bar">' +
            '<div>' +
              '<h2 class="page-title">Import &amp; Sinkronisasi Data Siswa</h2>' +
              '<p class="text-muted">Tarik data siswa dari Google Spreadsheet. Kolom minimal: <strong>NISN, Nama, Tempat Lahir, Tanggal Lahir, Username, Password</strong> (Kelas opsional).</p>' +
            '</div>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.openResyncDialog_()">⟳ Sinkronisasi Ulang</button>' +
          '</div>' +

          '<div class="card mb-12">' +
            '<div class="step-head"><span class="step-num">1</span> Pilih Angkatan Tujuan</div>' +
            '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">' +
              '<select id="impStuAngkatan" class="form-control" style="max-width:240px;">' + angOpts + '</select>' +
              '<span class="text-muted">atau tambah baru:</span>' +
              '<input type="text" id="newAngkatanInput" class="form-control" style="max-width:160px;" placeholder="' + escapeHtmlClient((res && res.saranBaru) || '2026/2027') + '">' +
              '<button type="button" class="btn btn-outline btn-sm" onclick="AdminApp.addAngkatan_(function(){ AdminApp.renderImportSiswaTab(); })">+ Tambah</button>' +
            '</div>' +
            '<span class="form-hint">Semua siswa dari file ini akan masuk ke angkatan yang dipilih.</span>' +

            '<div class="step-head mt-16"><span class="step-num">2</span> Tempel URL Google Spreadsheet</div>' +
            '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
              '<input type="text" id="impStuUrlInput" class="form-control" style="flex:1;" placeholder="https://docs.google.com/spreadsheets/d/1abc.../edit">' +
              '<button type="button" class="btn btn-primary" onclick="AdminApp.inspectStudentSourceSheet()">Baca Tab Spreadsheet</button>' +
            '</div>' +
            '<span class="form-hint">Akun Google pemilik script harus punya akses lihat (Viewer) ke spreadsheet tersebut.</span>' +

            '<div id="impStuSheetSelectionBox" class="hidden" style="margin-top:16px;">' +
              '<div class="step-head"><span class="step-num">3</span> Pilih Tab &amp; Periksa</div>' +
              '<div class="filter-bar-grid">' +
                '<div><label class="form-sublabel">Nama Tab Sumber:</label><select id="impStuSheetSelect" class="form-control"></select></div>' +
                '<div><label class="form-sublabel">Jika NISN Sudah Ada:</label>' +
                  '<select id="impStuDuplicateMode" class="form-control">' +
                    '<option value="UPDATE">Perbarui data siswa</option>' +
                    '<option value="SKIP">Lewati (data lama dipertahankan)</option>' +
                  '</select>' +
                '</div>' +
                '<div style="display:flex;align-items:flex-end;">' +
                  '<button type="button" class="btn btn-warning btn-block" onclick="AdminApp.previewStudentsBeforeImport()">Pratinjau &amp; Validasi</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div id="impStuPreviewResultBox"></div>';
      });
    },

    inspectStudentSourceSheet: function() {
      var urlOrId = document.getElementById('impStuUrlInput').value.trim();
      if (!urlOrId) {
        UIModal.warning('URL Kosong', 'Masukkan URL Google Spreadsheet atau Spreadsheet ID terlebih dahulu.');
        return;
      }
      UILoader.show('Membaca Spreadsheet Sumber...', 'Memeriksa daftar tab dan kolom header');
      callServerRpc('inspectExternalSpreadsheet', [AppState.adminSessionToken, urlOrId])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Tidak Dapat Membaca Spreadsheet', (res && res.message) || 'Periksa izin akses spreadsheet.');
            return;
          }
          AdminApp.inspectedStudentSheetInfo = res;
          var sel = document.getElementById('impStuSheetSelect');
          var html = '';
          for (var i = 0; i < res.sheets.length; i++) {
            var sh = res.sheets[i];
            html += '<option value="' + escapeHtmlClient(sh.sheetName) + '">' + escapeHtmlClient(sh.sheetName) + ' (' + sh.rowCount + ' baris)</option>';
          }
          sel.innerHTML = html;
          document.getElementById('impStuSheetSelectionBox').classList.remove('hidden');
          UIToast.show('Spreadsheet "' + res.spreadsheetTitle + '" berhasil terhubung.', 'success');
        });
    },

    buildStudentFailureListHtml_: function(errors) {
      if (!errors || errors.length === 0) return '';
      var items = '';
      for (var i = 0; i < errors.length; i++) {
        var e = errors[i];
        items += '<tr>' +
          '<td>' + e.rowNumber + '</td>' +
          '<td><strong>' + escapeHtmlClient(e.namaLengkap || '(nama kosong)') + '</strong><div class="text-muted" style="font-size:0.72rem;">NISN ' + escapeHtmlClient(e.nisn || '-') + '</div></td>' +
          '<td style="color:#b91c1c;">' + escapeHtmlClient((e.errors || []).join(' • ')) + '</td>' +
        '</tr>';
      }
      return '<div class="fail-list-card">' +
        '<div class="fail-list-title">⚠ ' + errors.length + ' siswa gagal ditarik — perbaiki di spreadsheet lalu ulangi</div>' +
        '<div class="table-responsive"><table class="data-table">' +
          '<thead><tr><th>Baris</th><th>Nama Siswa</th><th>Bagian yang Gagal</th></tr></thead>' +
          '<tbody>' + items + '</tbody>' +
        '</table></div>' +
      '</div>';
    },

    previewStudentsBeforeImport: function() {
      var ang = document.getElementById('impStuAngkatan').value;
      if (!ang) {
        UIModal.warning('Pilih Angkatan', 'Pilih angkatan tujuan terlebih dahulu (langkah 1).');
        return;
      }
      var urlOrId = document.getElementById('impStuUrlInput').value.trim();
      var sheetName = document.getElementById('impStuSheetSelect').value;
      var dupMode = document.getElementById('impStuDuplicateMode').value;

      UILoader.show('Memvalidasi Data Siswa...', 'Memeriksa kolom, tanggal lahir, dan data ganda');
      callServerRpc('previewStudentImport', [AppState.adminSessionToken, {
        urlOrId: urlOrId,
        sheetName: sheetName,
        duplicateMode: dupMode
      }]).then(function(res) {
        UILoader.hide();
        var box = document.getElementById('impStuPreviewResultBox');
        if (!res || !res.ok) {
          box.innerHTML = '<div class="card"><div class="inline-alert inline-alert-danger">' + escapeHtmlClient((res && res.message) || 'Gagal pratinjau') + '</div></div>';
          return;
        }
        var a = res.analysis;
        if (!a.mappingComplete) {
          box.innerHTML = '<div class="card"><div class="inline-alert inline-alert-danger">' + escapeHtmlClient(a.message) + '</div></div>';
          return;
        }
        var prevRows = '';
        for (var i = 0; i < (a.previewRows || []).length; i++) {
          var r = a.previewRows[i];
          if (!r.valid) continue;
          prevRows += '<tr>' +
            '<td>' + r.rowNumber + '</td>' +
            '<td><strong>' + escapeHtmlClient(r.namaLengkap) + '</strong><div class="text-muted" style="font-size:0.72rem;">NISN ' + escapeHtmlClient(r.nisn) + '</div></td>' +
            '<td>' + escapeHtmlClient(r.tempatLahir) + ', ' + escapeHtmlClient(r.tanggalLahir) + '</td>' +
            '<td><code>' + escapeHtmlClient(r.username) + '</code></td>' +
            '<td><span class="status-pill status-on">' + (r.operation === 'UPDATE' ? 'Diperbarui' : 'Baru') + '</span></td>' +
          '</tr>';
        }
        box.innerHTML =
          '<div class="card">' +
            '<div class="section-top-bar">' +
              '<div>' +
                '<h3 class="section-heading">Hasil Pemeriksaan: ' + escapeHtmlClient(a.spreadsheetTitle) + ' — ' + escapeHtmlClient(a.sheetName) + '</h3>' +
                '<p class="text-muted">Masuk ke <strong>Angkatan ' + escapeHtmlClient(ang) + '</strong> • Total: <strong>' + a.totalProcessed + '</strong> • Siap: <strong style="color:#16a34a;">' + a.validCount + '</strong> • Gagal: <strong style="color:#dc2626;">' + a.invalidCount + '</strong> • Sudah terdaftar (diperbarui): <strong>' + a.duplicateNisnCount + '</strong></p>' +
              '</div>' +
              '<button type="button" id="btnExecStudentImport" class="btn btn-success btn-lg" ' + (a.validCount === 0 ? 'disabled' : '') + ' onclick="AdminApp.executeStudentImportNow()">Impor ' + a.validCount + ' Siswa</button>' +
            '</div>' +
            AdminApp.buildStudentFailureListHtml_(a.invalidDetails) +
            (prevRows
              ? '<h4 style="margin:14px 0 8px;">Contoh Data yang Siap Diimpor</h4><div class="table-responsive"><table class="data-table"><thead><tr><th>Baris</th><th>Nama</th><th>Tempat, Tgl Lahir</th><th>Username</th><th>Aksi</th></tr></thead><tbody>' + prevRows + '</tbody></table></div>'
              : '') +
          '</div>';
      });
    },

    showStudentImportReport_: function(title, rp) {
      var box = document.getElementById('impStuPreviewResultBox');
      var summary =
        '<div class="report-grid">' +
          '<div><span>Baru</span><strong style="color:#16a34a;">' + rp.insertedCount + '</strong></div>' +
          '<div><span>Diperbarui</span><strong style="color:#1d4ed8;">' + rp.updatedCount + '</strong></div>' +
          '<div><span>Dilewati</span><strong>' + rp.skippedCount + '</strong></div>' +
          '<div><span>Gagal</span><strong style="color:#dc2626;">' + rp.failedCount + '</strong></div>' +
        '</div>';
      var html = '<div class="card">' +
        '<h3 class="section-heading" style="margin-top:0;">' + escapeHtmlClient(title) + '</h3>' +
        '<p class="text-muted">Sumber: ' + escapeHtmlClient(rp.spreadsheetTitle) + ' (' + escapeHtmlClient(rp.sheetName) + ') • Angkatan ' + escapeHtmlClient(rp.angkatan || '-') + '</p>' +
        summary +
        AdminApp.buildStudentFailureListHtml_(rp.errors) +
      '</div>';
      if (box) box.innerHTML = html;
      if (rp.failedCount > 0) {
        var names = [];
        for (var i = 0; i < Math.min(8, (rp.errors || []).length); i++) {
          names.push('• ' + (rp.errors[i].namaLengkap || ('Baris ' + rp.errors[i].rowNumber)) + ': ' + (rp.errors[i].errors || []).join('; '));
        }
        UIModal.warning(title + ' — Ada yang Gagal',
          rp.failedCount + ' siswa gagal ditarik:\n' + names.join('\n') + (rp.failedCount > names.length ? '\n…dan ' + (rp.failedCount - names.length) + ' lainnya (lihat daftar lengkap di halaman).' : ''));
      } else {
        UIToast.show(title + ': ' + rp.insertedCount + ' baru, ' + rp.updatedCount + ' diperbarui.', 'success', 4000);
      }
    },

    executeStudentImportNow: function() {
      var ang = document.getElementById('impStuAngkatan').value;
      if (!ang) {
        UIModal.warning('Pilih Angkatan', 'Pilih angkatan tujuan terlebih dahulu.');
        return;
      }
      if (!ButtonBusy.start('btnExecStudentImport', 'Mengimpor...')) return;
      UILoader.show('Mengimpor Data Siswa...', 'Angkatan ' + ang);
      callServerRpc('importStudentsFromSheet', [AppState.adminSessionToken, {
        urlOrId: document.getElementById('impStuUrlInput').value.trim(),
        sheetName: document.getElementById('impStuSheetSelect').value,
        duplicateMode: document.getElementById('impStuDuplicateMode').value,
        angkatan: ang
      }]).then(function(res) {
        UILoader.hide();
        ButtonBusy.stop('btnExecStudentImport');
        if (!res || !res.ok) {
          UIModal.danger('Impor Gagal', (res && res.message) || 'Terjadi kesalahan saat impor.');
          return;
        }
        AdminApp.showStudentImportReport_('Impor Data Siswa Selesai', res.report);
      });
    },

    openResyncDialog_: function() {
      var self = this;
      UILoader.show('Memuat Sumber Data...', 'Daftar angkatan & file sumber');
      this.loadAngkatanList_().then(function(res) {
        UILoader.hide();
        if (!res || !res.ok) { UIModal.danger('Gagal', (res && res.message) || 'Error'); return; }
        var box = document.getElementById('impStuPreviewResultBox');
        var rows = '';
        for (var i = 0; i < res.angkatan.length; i++) {
          var a = res.angkatan[i];
          if (!a.sumber || a.sumber.length === 0) {
            rows += '<div class="resync-group"><div class="resync-ang">Angkatan ' + escapeHtmlClient(a.nama) + ' <span class="text-muted">(' + a.jumlahSiswa + ' siswa)</span></div>' +
              '<div class="text-muted" style="font-size:0.82rem;">Belum ada file sumber. Gunakan Import Siswa untuk angkatan ini.</div></div>';
            continue;
          }
          var srcBtns = '';
          for (var s = 0; s < a.sumber.length; s++) {
            var src = a.sumber[s];
            srcBtns += '<div class="resync-src">' +
              '<div><strong>' + escapeHtmlClient(src.title || src.spreadsheetId) + '</strong> — tab ' + escapeHtmlClient(src.sheetName) +
                '<div class="text-muted" style="font-size:0.74rem;">Terakhir disinkronkan: ' + escapeHtmlClient(src.lastSyncAt || '-') + '</div></div>' +
              '<button type="button" class="btn btn-primary btn-sm" id="resyncBtn_' + i + '_' + s + '" onclick="AdminApp.runResync_(\'' + escapeHtmlClient(a.nama) + '\', \'' + escapeHtmlClient(src.spreadsheetId) + '\', \'' + encodeURIComponent(src.sheetName) + '\', \'resyncBtn_' + i + '_' + s + '\')">Sinkronkan</button>' +
            '</div>';
          }
          rows += '<div class="resync-group"><div class="resync-ang">Angkatan ' + escapeHtmlClient(a.nama) + ' <span class="text-muted">(' + a.jumlahSiswa + ' siswa)</span></div>' + srcBtns + '</div>';
        }
        box.innerHTML = '<div class="card">' +
          '<h3 class="section-heading" style="margin-top:0;">Sinkronisasi Ulang — Pilih Angkatan &amp; File</h3>' +
          '<p class="text-muted">Data siswa akan diperbarui dari file yang dipilih dan tetap masuk ke angkatannya masing-masing.</p>' +
          (rows || '<p class="text-muted">Belum ada angkatan.</p>') +
        '</div>';
        box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    },

    runResync_: function(angkatan, spreadsheetId, sheetNameEnc, btnId) {
      if (!ButtonBusy.start(btnId, 'Menyinkronkan...')) return;
      UILoader.show('Menyinkronkan Data Siswa...', 'Angkatan ' + angkatan);
      callServerRpc('resyncStudentsFromSavedSource', [AppState.adminSessionToken, {
        angkatan: angkatan,
        spreadsheetId: spreadsheetId,
        sheetName: decodeURIComponent(sheetNameEnc)
      }]).then(function(res) {
        UILoader.hide();
        ButtonBusy.stop(btnId);
        if (!res || !res.ok) {
          UIModal.warning('Sinkronisasi Gagal', (res && res.message) || 'Error');
          return;
        }
        AdminApp.showStudentImportReport_('Sinkronisasi Angkatan ' + angkatan, res.report);
      });
    },

    /* ========================================================================
       MENU 4: BANK SOAL & EDITOR SOAL INTERAKTIF (RAMAH AWAM & TANPA JSON)
       ======================================================================== */
    editorState: {
      jenisSoal: 'PG_TUNGGAL',
      singleKey: 'A',
      mcmaKeys: ['A', 'C'],
      catPreset: 'BENAR_SALAH',
      catLabels: ['Benar', 'Salah'],
      catStatements: [
        { id: 'P1', text: '', key: 'Benar' },
        { id: 'P2', text: '', key: 'Salah' },
        { id: 'P3', text: '', key: 'Benar' }
      ],
      imageDataUrl: ''
    },

    selectedQuestionIds: {},
    currentBankType: 'Matematika',

    toggleQuestionSelect_: function(cb) {
      var id = cb.getAttribute('data-id');
      if (cb.checked) this.selectedQuestionIds[id] = true;
      else delete this.selectedQuestionIds[id];
      var tr = cb.closest('tr');
      if (tr) tr.classList.toggle('row-selected', cb.checked);
      var n = Object.keys(this.selectedQuestionIds).length;
      var info = document.getElementById('qBulkInfo');
      var bar = document.getElementById('qBulkBar');
      if (info) info.textContent = n ? n + ' soal dipilih' : 'Centang soal untuk menghapus beberapa sekaligus';
      if (bar) bar.classList.toggle('bulk-bar-active', n > 0);
    },

    toggleAllQuestions_: function(checked) {
      var boxes = document.querySelectorAll('.q-check');
      for (var i = 0; i < boxes.length; i++) {
        var row = boxes[i].closest('tr');
        if (row && row.classList.contains('hidden')) continue; // hanya soal yang sedang tampil
        boxes[i].checked = checked;
        this.toggleQuestionSelect_(boxes[i]);
      }
    },

    deleteSelectedQuestions_: function() {
      var ids = Object.keys(this.selectedQuestionIds);
      if (!ids.length) {
        UIModal.warning('Belum Ada yang Dipilih', 'Centang soal yang ingin dihapus terlebih dahulu.');
        return;
      }
      this.deleteQuestions_(ids);
    },

    deleteQuestions_: function(ids) {
      var bank = this.currentBankType || 'Matematika';
      UIModal.show({
        type: 'danger',
        title: ids.length > 1 ? 'Hapus ' + ids.length + ' Soal' : 'Hapus Soal',
        message: 'Soal yang dihapus tidak bisa dikembalikan. Nilai dan riwayat ujian siswa yang sudah ada tetap aman.\n\nTips: jika hanya ingin menyembunyikan soal sementara, pakai tombol Nonaktifkan.\n\nKetik HAPUS untuk melanjutkan.',
        requireInput: true,
        inputLabel: 'Ketik HAPUS:',
        inputPlaceholder: 'HAPUS',
        confirmText: 'Hapus Permanen',
        cancelText: 'Batal',
        onConfirm: function(val) {
          UILoader.show('Menghapus Soal...', ids.length + ' soal');
          callServerRpc('adminDeleteQuestions', [AppState.adminSessionToken, { bankType: bank, ids: ids, confirmText: val }])
            .then(function(res) {
              UILoader.hide();
              if (!res || !res.ok) {
                UIModal.warning('Gagal Menghapus', (res && res.message) || 'Error');
                return;
              }
              UIToast.show(res.message, 'success', 4000);
              AdminApp.renderBankSoalTab(bank);
            });
        }
      });
    },

    renderBankSoalTab: function(selectedBank) {
      var bank = selectedBank || 'Matematika';
      var container = document.getElementById('adminMainContent');

      UILoader.show('Memuat Bank Soal ' + subjLabel(bank) + '...', 'Mengambil daftar butir soal');
      callServerRpc('adminGetQuestions', [AppState.adminSessionToken, { bankType: bank }])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Gagal Memuat Bank Soal', (res && res.message) || 'Error');
            return;
          }

          var list = res.questions || [];
          var isSurvey = (res.bankType === 'SURVEI' || bank === 'Survei');
          var rowsHtml = '';
          AdminApp.selectedQuestionIds = {};
          AdminApp.currentBankType = bank;

          // Daftar paket + jumlah soal (untuk pilihan paket di atas tabel)
          var pkgCounts = {};
          var pkgOrder = [];
          for (var pc = 0; pc < list.length; pc++) {
            var pn = String(list[pc].namaPaket || '(Tanpa Paket)');
            if (!pkgCounts[pn]) { pkgCounts[pn] = 0; pkgOrder.push(pn); }
            pkgCounts[pn]++;
          }
          pkgOrder.sort(function(a, b) { return a.localeCompare(b, 'id', { numeric: true }); });
          var bankKey = isSurvey ? 'Survei' : bank;
          var chosenPkg = AdminApp.bankPackageFilter[bankKey] || '';
          if (chosenPkg && !pkgCounts[chosenPkg]) chosenPkg = '';
          if (!chosenPkg && pkgOrder.length === 1) chosenPkg = pkgOrder[0];
          AdminApp.bankPackageFilter[bankKey] = chosenPkg;

          for (var i = 0; i < list.length; i++) {
            var q = list[i];
            var qEncoded = encodeURIComponent(JSON.stringify(q));
            var searchBlob = String((q.pertanyaan || '') + ' ' + (q.stimulus || '') + ' ' + (q.kategoriSurvei || '') + ' ' + (q.namaPaket || '')).toLowerCase().replace(/"/g, '');
            var rowAttr = ' data-paket="' + escapeHtmlClient(String(q.namaPaket || '(Tanpa Paket)')) + '" data-search="' + escapeHtmlClient(searchBlob) + '"';
            if (isSurvey) {
              var svAktif = String(q.statusAktif || 'AKTIF').toUpperCase() === 'AKTIF';
              var svOpts = Array.isArray(q.opsiRespon) ? q.opsiRespon : [];
              var svChips = '';
              var svIsKasus = q.jenisRespon === 'KASUS';
              for (var so = 0; so < svOpts.length; so++) {
                var svLetter = 'ABCDE'.charAt(so);
                var svIsBest = String(q.jawabanTerbaik || '').split('|').indexOf(svLetter) !== -1;
                svChips += '<span class="q-type-chip" style="background:' + (svIsBest ? '#dcfce7;color:#166534;font-weight:700;' : '#f1f5f9;color:#334155;') + 'margin:2px 4px 2px 0;display:inline-block;">' +
                  (svIsKasus ? svLetter : (so + 1)) + '. ' + escapeHtmlClient(svOpts[so]) + (svIsBest ? ' ★' : '') + '</span>';
              }
              rowsHtml += '<tr class="bank-row"' + rowAttr + '>' +
                '<td><input type="checkbox" class="q-check" data-id="' + escapeHtmlClient(q.surveiId) + '" onchange="AdminApp.toggleQuestionSelect_(this)"></td>' +
                '<td>' + (i + 1) + '</td>' +
                '<td>' + escapeHtmlClient(q.kategoriSurvei) + '</td>' +
                '<td>' + escapeHtmlClient(AdminApp.formatSurveyTypeLabel(q.jenisRespon)) + '</td>' +
                '<td>' + (q.stimulus ? '<div class="text-muted" style="font-size:0.78rem;margin-bottom:4px;">Kasus: ' + escapeHtmlClient(String(q.stimulus).substring(0, 120)) + (String(q.stimulus).length > 120 ? '...' : '') + '</div>' : '') + escapeHtmlClient(q.pertanyaan) + '</td>' +
                '<td>' + (svChips || '<span class="text-muted">-</span>') + '</td>' +
                '<td><span class="q-type-chip" style="background:' + (svAktif ? '#dcfce7;color:#166534;' : '#fee2e2;color:#991b1b;') + '">' + (svAktif ? 'AKTIF' : 'NONAKTIF') + '</span></td>' +
                '<td class="row-actions-cell">' +
                  '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.openSurveyEditorBox(\'' + qEncoded + '\')">Edit</button> ' +
                  '<button type="button" class="btn ' + (svAktif ? 'btn-warning' : 'btn-success') + ' btn-sm" onclick="AdminApp.toggleSurveyStatusItem(\'' + escapeHtmlClient(q.surveiId) + '\')">' + (svAktif ? 'Nonaktifkan' : 'Aktifkan') + '</button> ' +
                  '<button type="button" class="btn btn-danger btn-sm" onclick="AdminApp.deleteQuestions_([\'' + escapeHtmlClient(q.surveiId) + '\'])">Hapus</button>' +
                '</td>' +
              '</tr>';
            } else {
              var isAktif = String(q.statusAktif || 'AKTIF').toUpperCase() === 'AKTIF';
              var friendlyKeyDisplay = AdminApp.formatKeyForTableDisplay(q);
              var imgBadge = q.urlGambar ? ' <span class="q-type-chip" style="background:#ede9fe;color:#6d28d9;">+Gambar</span>' : '';

              rowsHtml += '<tr class="bank-row"' + rowAttr + '>' +
                '<td><input type="checkbox" class="q-check" data-id="' + escapeHtmlClient(q.soalId) + '" onchange="AdminApp.toggleQuestionSelect_(this)"></td>' +
                '<td><strong>' + escapeHtmlClient(q.namaPaket) + '</strong></td>' +
                '<td><span class="q-type-chip">' + escapeHtmlClient(AdminApp.formatQuestionTypeLabel(q.jenisSoal)) + '</span></td>' +
                '<td>' + escapeHtmlClient(String(q.pertanyaan || '').substring(0, 80)) + (String(q.pertanyaan || '').length > 80 ? '...' : '') + imgBadge + '</td>' +
                '<td><strong style="color:#16a34a;">' + escapeHtmlClient(friendlyKeyDisplay) + '</strong></td>' +
                '<td><span class="q-type-chip" style="background:' + (isAktif ? '#dcfce7;color:#166534;' : '#fee2e2;color:#991b1b;') + '">' + (isAktif ? 'AKTIF' : 'NONAKTIF') + '</span></td>' +
                '<td class="row-actions-cell">' +
                  '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.openQuestionEditorBox(\'' + escapeHtmlClient(bank) + '\', \'' + qEncoded + '\')">Edit</button> ' +
                  '<button type="button" class="btn btn-outline btn-sm" onclick="AdminApp.duplicateQuestionItem(\'' + escapeHtmlClient(bank) + '\', \'' + q.soalId + '\', \'' + escapeHtmlClient(q.namaPaket) + '\')">Duplikat</button> ' +
                  (isAktif
                    ? '<button type="button" class="btn btn-warning btn-sm" onclick="AdminApp.setQuestionStatusItem(\'' + escapeHtmlClient(bank) + '\', \'' + q.soalId + '\', \'DEACTIVATE\')">Nonaktifkan</button> '
                    : '<button type="button" class="btn btn-success btn-sm" onclick="AdminApp.setQuestionStatusItem(\'' + escapeHtmlClient(bank) + '\', \'' + q.soalId + '\', \'ACTIVATE\')">Aktifkan</button> ') +
                  '<button type="button" class="btn btn-danger btn-sm" onclick="AdminApp.deleteQuestions_([\'' + escapeHtmlClient(q.soalId) + '\'])">Hapus</button>' +
                '</td>' +
              '</tr>';
            }
          }

          container.innerHTML =
            '<div class="section-top-bar">' +
              '<div>' +
                '<h2 class="page-title">Manajemen Bank Soal Terpisah</h2>' +
                '<p class="text-muted">Pilih jenis soal terlebih dahulu saat menambahkan soal. Kunci jawaban dan tabel kategori akan menyesuaikan otomatis tanpa perlu mengetik kode JSON.</p>' +
              '</div>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                '<button type="button" class="btn ' + (bank === 'Matematika' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="AdminApp.renderBankSoalTab(\'Matematika\')">Bank Numerasi</button>' +
                '<button type="button" class="btn ' + (bank === 'Bahasa Indonesia' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="AdminApp.renderBankSoalTab(\'Bahasa Indonesia\')">Bank Literasi</button>' +
                '<button type="button" class="btn ' + (bank === 'Survei' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="AdminApp.renderBankSoalTab(\'Survei\')">Bank Survei</button>' +
              '</div>' +
            '</div>' +

            '<div class="card mb-12">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px;">' +
                '<h3 class="section-heading" style="margin:0;">Daftar Butir: ' + escapeHtmlClient(subjLabel(bank)) + ' (' + list.length + ' butir)</h3>' +
                (isSurvey
                  ? '<span style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="btn btn-outline btn-sm" onclick="AdminApp.renderImportSurveiTab()">Impor Survei dari Spreadsheet</button><button type="button" class="btn btn-success btn-sm" onclick="AdminApp.openSurveyEditorBox(\'\')">+ Tambah Pertanyaan Survei</button></span>'
                  : '<button type="button" class="btn btn-success btn-sm" onclick="AdminApp.openQuestionEditorBox(\'' + escapeHtmlClient(bank) + '\', \'\')">+ Tambah Soal ' + escapeHtmlClient(subjLabel(bank)) + '</button>') +
              '</div>' +

              '<div id="questionEditorContainer" class="hidden" style="background:#f8fafc;border:2px solid #2563eb;border-radius:14px;padding:18px;margin-bottom:18px;"></div>' +

              (list.length ? '<div class="bank-filter-bar">' +
                (isSurvey ? '' :
                  '<div class="bank-pkg-label">Pilih paket:</div>' +
                  '<div class="bank-pkg-chips">' + pkgOrder.map(function(pn) {
                    return '<button type="button" class="bank-pkg-chip' + (pn === chosenPkg ? ' active' : '') + '" data-pkg="' + escapeHtmlClient(pn) + '" onclick="AdminApp.selectBankPackage_(this.getAttribute(\'data-pkg\'))">' + escapeHtmlClient(pn) + ' <span>' + pkgCounts[pn] + '</span></button>';
                  }).join('') + '</div>') +
                '<input type="search" id="bankSearchInput" class="form-control bank-search" placeholder="' + (isSurvey ? 'Cari kata di pertanyaan / cerita kasus...' : 'Cari kata di soal (mencari di semua paket bila paket belum dipilih)...') + '" oninput="AdminApp.applyBankFilter_()">' +
              '</div>' : '') +
              '<div id="bankFilterEmpty" class="bank-filter-empty hidden"></div>' +

              (list.length ? '<div id="qBulkBar" class="bulk-bar">' +
                '<label class="bulk-check-all"><input type="checkbox" id="qCheckAll" onchange="AdminApp.toggleAllQuestions_(this.checked)"> Pilih semua</label>' +
                '<span id="qBulkInfo" class="bulk-info">Centang soal untuk menghapus beberapa sekaligus</span>' +
                '<div class="bulk-actions">' +
                  '<button type="button" class="btn btn-danger btn-sm" onclick="AdminApp.deleteSelectedQuestions_()">Hapus Terpilih</button>' +
                '</div>' +
              '</div>' : '') +

              '<div class="table-responsive">' +
                '<table class="data-table">' +
                  (isSurvey
                    ? '<thead><tr><th style="width:34px;"></th><th>No</th><th>Kategori Survei</th><th>Jenis Respon</th><th>Pertanyaan</th><th>Pilihan Jawaban (★ = terbaik)</th><th>Status</th><th>Aksi</th></tr></thead>'
                    : '<thead><tr><th style="width:34px;"></th><th>Paket</th><th>Tipe Soal</th><th>Ringkasan Pertanyaan</th><th>Kunci Jawaban</th><th>Status</th><th>Aksi</th></tr></thead>') +
                  '<tbody>' + (rowsHtml || '<tr><td colspan="8">Belum ada butir soal pada bank ini. Klik tombol + Tambah Soal di kanan atas.</td></tr>') + '</tbody>' +
                '</table>' +
              '</div>' +
            '</div>';
          AdminApp.applyBankFilter_();
        });
    },

    bankPackageFilter: {},

    selectBankPackage_: function(pkgName) {
      var bankKey = this.currentBankType === 'Survei' ? 'Survei' : this.currentBankType;
      this.bankPackageFilter[bankKey] = (this.bankPackageFilter[bankKey] === pkgName) ? '' : pkgName;
      var chips = document.querySelectorAll('.bank-pkg-chip');
      for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('active', chips[i].getAttribute('data-pkg') === this.bankPackageFilter[bankKey]);
      this.applyBankFilter_();
    },

    // Menampilkan soal sesuai paket yang dipilih + kata pencarian. Centang soal yang disembunyikan dilepas.
    applyBankFilter_: function() {
      var isSurvey = this.currentBankType === 'Survei';
      var bankKey = isSurvey ? 'Survei' : this.currentBankType;
      var pkg = this.bankPackageFilter[bankKey] || '';
      var searchEl = document.getElementById('bankSearchInput');
      var term = searchEl ? String(searchEl.value || '').trim().toLowerCase() : '';
      var rows = document.querySelectorAll('tr.bank-row');
      var shown = 0;
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        var okPkg = isSurvey || (pkg ? r.getAttribute('data-paket') === pkg : term.length > 0);
        var okTerm = !term || String(r.getAttribute('data-search') || '').indexOf(term) !== -1;
        var visible = okPkg && okTerm;
        r.classList.toggle('hidden', !visible);
        if (!visible) {
          var cb = r.querySelector('.q-check');
          if (cb && cb.checked) { cb.checked = false; this.toggleQuestionSelect_(cb); }
        }
        if (visible) shown++;
      }
      var empty = document.getElementById('bankFilterEmpty');
      if (empty) {
        var msg = '';
        if (!rows.length) msg = '';
        else if (!isSurvey && !pkg && !term) msg = '👆 Pilih paket di atas untuk menampilkan soalnya, atau ketik kata kunci untuk mencari.';
        else if (!shown) msg = 'Tidak ada soal yang cocok dengan pencarian.';
        else msg = 'Menampilkan ' + shown + ' soal' + (pkg ? ' di ' + pkg : '') + (term ? ' yang memuat "' + term + '"' : '') + '.';
        empty.textContent = msg;
        empty.classList.toggle('hidden', !msg);
      }
      var checkAll = document.getElementById('qCheckAll');
      if (checkAll) checkAll.checked = false;
    },

    formatQuestionTypeLabel: function(qType) {
      if (qType === 'PGK_MCMA') return 'PG Kompleks (Lebih dari 1 Benar)';
      if (qType === 'PGK_KATEGORI') return 'PG Kategori (Benar/Salah)';
      return 'Pilihan Ganda';
    },

    formatKeyForTableDisplay: function(q) {
      if (q.jenisSoal === 'PGK_KATEGORI') {
        try {
          var map = JSON.parse(q.kunciJawaban || '{}');
          var parts = [];
          var keys = Object.keys(map);
          if (keys.length === 1) return String(map[keys[0]]);
          for (var i = 0; i < keys.length; i++) {
            parts.push((i + 1) + ':' + map[keys[i]]);
          }
          return parts.join(', ');
        } catch (e) {
          return q.kunciJawaban;
        }
      }
      if (q.jenisSoal === 'PGK_MCMA') {
        return String(q.kunciJawaban || '').split('|').filter(Boolean).join('-');
      }
      return q.kunciJawaban;
    },

    openQuestionEditorBox: function(bankName, encodedQuestion) {
      var q = {
        soalId: '',
        mataPelajaran: bankName,
        namaPaket: 'Paket A',
        urutanSoal: 1,
        jenisSoal: 'PG_TUNGGAL',
        stimulus: '',
        pertanyaan: '',
        opsiA: '',
        opsiB: '',
        opsiC: '',
        opsiD: '',
        opsiE: '',
        dataKategoriJson: '',
        kunciJawaban: 'A',
        bobotSkor: 1,
        modeSkor: 'STRICT',
        pembahasan: '',
        urlGambar: ''
      };

      if (encodedQuestion) {
        try { q = JSON.parse(decodeURIComponent(encodedQuestion)); } catch (e) {}
      }

      // Inisialisasi state interaktif dari data soal
      this.editorState.jenisSoal = q.jenisSoal || 'PG_TUNGGAL';
      this.editorState.singleKey = 'A';
      this.editorState.mcmaKeys = ['A', 'C'];
      this.editorState.catLabels = ['Benar', 'Salah'];
      this.editorState.catPreset = 'BENAR_SALAH';
      this.editorState.catStatements = [
        { id: 'P1', text: '', key: 'Benar' },
        { id: 'P2', text: '', key: 'Salah' },
        { id: 'P3', text: '', key: 'Benar' }
      ];

      if (this.editorState.jenisSoal === 'PG_TUNGGAL') {
        var cleanSingle = String(q.kunciJawaban || 'A').toUpperCase().replace(/[^A-E]/g, '');
        this.editorState.singleKey = cleanSingle || 'A';
      } else if (this.editorState.jenisSoal === 'PGK_MCMA') {
        var parsedMcma = String(q.kunciJawaban || 'A|C').toUpperCase().split(/[|,;\s]+/).filter(Boolean);
        this.editorState.mcmaKeys = parsedMcma.length >= 2 ? parsedMcma : ['A', 'C'];
      } else if (this.editorState.jenisSoal === 'PGK_KATEGORI') {
        try {
          var catObj = JSON.parse(q.dataKategoriJson || '{}');
          var keyObj = JSON.parse(q.kunciJawaban || '{}');
          if (Array.isArray(catObj.categories) && catObj.categories.length >= 2) {
            this.editorState.catLabels = [catObj.categories[0], catObj.categories[1]];
            if (catObj.categories[0] === 'Sesuai') this.editorState.catPreset = 'SESUAI_TIDAK';
            else if (catObj.categories[0] === 'Ya') this.editorState.catPreset = 'YA_TIDAK';
            else if (catObj.categories[0] === 'Fakta') this.editorState.catPreset = 'FAKTA_OPINI';
            else this.editorState.catPreset = 'BENAR_SALAH';
          }
          if (Array.isArray(catObj.statements) && catObj.statements.length > 0) {
            this.editorState.catStatements = [];
            for (var s = 0; s < catObj.statements.length; s++) {
              var st = catObj.statements[s];
              var stId = st.id || ('P' + (s + 1));
              this.editorState.catStatements.push({
                id: stId,
                text: st.text || '',
                key: keyObj[stId] || this.editorState.catLabels[0]
              });
            }
          }
        } catch (err) {}
      }

      var box = document.getElementById('questionEditorContainer');
      box.classList.remove('hidden');
      box.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:8px;">' +
          '<h4 style="margin:0;font-size:1.15rem;color:#1e3a8a;">' + (q.soalId ? 'Edit Soal (' + escapeHtmlClient(q.soalId) + ')' : 'Tambah Soal Baru — ' + escapeHtmlClient(bankName)) + '</h4>' +
          '<button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById(\'questionEditorContainer\').classList.add(\'hidden\')">Tutup Editor &times;</button>' +
        '</div>' +
        '<input type="hidden" id="edQId" value="' + escapeHtmlClient(q.soalId) + '">' +
        '<input type="hidden" id="edQBank" value="' + escapeHtmlClient(bankName) + '">' +

        /* LANGKAH 1: PILIH TIPE SOAL TERLEBIH DAHULU */
        '<div class="form-group">' +
          '<label class="form-label">Langkah 1: Pilih Jenis Soal Terlebih Dahulu <span class="badge-req">WAJIB</span></label>' +
          '<div class="qtype-selector-grid">' +
            '<div id="qtypeCard_PG_TUNGGAL" class="qtype-select-card" onclick="AdminApp.selectEditorQuestionType(\'PG_TUNGGAL\')">' +
              '<strong>1. Pilihan Ganda Biasa</strong>' +
              '<span>Peserta memilih 1 jawaban yang paling tepat (A, B, C, atau D).</span>' +
            '</div>' +
            '<div id="qtypeCard_PGK_MCMA" class="qtype-select-card" onclick="AdminApp.selectEditorQuestionType(\'PGK_MCMA\')">' +
              '<strong>2. Pilihan Ganda Kompleks</strong>' +
              '<span>Peserta memilih lebih dari 1 jawaban benar (ketuk lingkaran). Standar 4 pilihan.</span>' +
            '</div>' +
            '<div id="qtypeCard_PGK_KATEGORI" class="qtype-select-card" onclick="AdminApp.selectEditorQuestionType(\'PGK_KATEGORI\')">' +
              '<strong>3. PG Kategori (Benar/Salah)</strong>' +
              '<span>1 soal = 1 pernyataan. Peserta memilih Benar/Salah, Sesuai/Tidak Sesuai, dll.</span>' +
            '</div>' +
          '</div>' +
        '</div>' +

        /* PAKET (nomor soal tidak perlu diisi: urutan soal selalu diacak per siswa) */
        '<div class="form-group">' +
          '<label class="form-sublabel">Nama Paket (Paket A, B, C...) <span class="badge-req">WAJIB</span></label><input type="text" id="edQPaket" class="form-control" value="' + escapeHtmlClient(q.namaPaket) + '">' +
          '<span class="form-hint">Nomor soal tidak perlu diisi. Urutan soal diacak otomatis untuk setiap siswa.</span>' +
        '</div>' +

        /* LANGKAH 2: TEKS SOAL (WAJIB) & STIMULUS/GAMBAR (OPSIONAL) */
        '<div class="form-group">' +
          '<label class="form-label">Langkah 2: Teks Pertanyaan / Soal <span class="badge-req">WAJIB DIISI</span></label>' +
          '<textarea id="edQPertanyaan" class="form-control" rows="3" placeholder="Ketik pertanyaan soal di sini...">' + escapeHtmlClient(q.pertanyaan || '') + '</textarea>' +
        '</div>' +

        '<div class="form-group">' +
          '<label class="form-sublabel">Stimulus / Teks Bacaan Cerita <span class="badge-opt">OPSIONAL</span></label>' +
          '<textarea id="edQStimulus" class="form-control" rows="2" placeholder="Kosongkan jika soal tidak memerlukan wacana bacaan panjang...">' + escapeHtmlClient(q.stimulus || '') + '</textarea>' +
        '</div>' +

        /* GAMBAR SOAL: UPLOAD MANUAL ATAU LINK URL (OPSIONAL) */
        '<div class="card mb-12" style="background:#ffffff;border:1px dashed #93c5fd;padding:14px;">' +
          '<label class="form-label" style="margin-bottom:8px;">Gambar pada Soal (Upload Manual atau Link URL) <span class="badge-opt">OPSIONAL</span></label>' +
          '<div class="filter-bar-grid" style="margin-bottom:8px;">' +
            '<div>' +
              '<label class="form-sublabel">Cara 1: Upload Gambar dari Laptop/HP</label>' +
              '<input type="file" id="edQImgFileInput" class="form-control" accept="image/*" onchange="AdminApp.handleQuestionImageUpload(event)" style="padding:8px;">' +
            '</div>' +
            '<div>' +
              '<label class="form-sublabel">Cara 2: Atau Tempel Link / URL Gambar</label>' +
              '<input type="text" id="edQImg" class="form-control" placeholder="https://... atau otomatis terisi saat upload" value="' + escapeHtmlClient(q.urlGambar || '') + '" oninput="AdminApp.updateEditorImagePreview(this.value)">' +
            '</div>' +
          '</div>' +
          '<div id="edQImgPreviewWrap" class="' + (q.urlGambar ? '' : 'hidden') + '" style="margin-top:8px;text-align:center;background:#f8fafc;padding:10px;border-radius:10px;border:1px solid #e2e8f0;">' +
            '<img id="edQImgPreviewEl" src="' + escapeHtmlClient(q.urlGambar || '') + '" alt="Pratinjau Gambar Soal" style="max-width:100%;max-height:220px;border-radius:8px;cursor:zoom-in;" onclick="ImageZoomModal.open(this.src)">' +
            '<div style="margin-top:8px;display:flex;justify-content:center;gap:8px;">' +
              '<button type="button" class="btn btn-secondary btn-sm" onclick="ImageZoomModal.open(document.getElementById(\'edQImgPreviewEl\').src)">&#128269; Tes Zoom Gambar</button>' +
              '<button type="button" class="btn btn-danger btn-sm" onclick="AdminApp.clearEditorImage()">Hapus Gambar</button>' +
            '</div>' +
          '</div>' +
        '</div>' +

        /* LANGKAH 3: PILIHAN JAWABAN & KUNCI JAWABAN DINAMIS SESUAI TIPE SOAL */
        '<div id="edQStandardOptionsSection">' +
          '<label class="form-label">Langkah 3: Isi Pilihan Jawaban <span class="badge-req">PILIHAN A, B, C, D WAJIB</span></label>' +
          '<div class="filter-bar-grid">' +
            '<div><label class="form-sublabel">Pilihan A <span class="badge-req">WAJIB</span></label><input type="text" id="edQOpsiA" class="form-control" placeholder="Teks jawaban A" value="' + escapeHtmlClient(q.opsiA || '') + '"></div>' +
            '<div><label class="form-sublabel">Pilihan B <span class="badge-req">WAJIB</span></label><input type="text" id="edQOpsiB" class="form-control" placeholder="Teks jawaban B" value="' + escapeHtmlClient(q.opsiB || '') + '"></div>' +
            '<div><label class="form-sublabel">Pilihan C <span class="badge-req">WAJIB</span></label><input type="text" id="edQOpsiC" class="form-control" placeholder="Teks jawaban C" value="' + escapeHtmlClient(q.opsiC || '') + '"></div>' +
            '<div><label class="form-sublabel">Pilihan D <span class="badge-req">WAJIB</span></label><input type="text" id="edQOpsiD" class="form-control" placeholder="Teks jawaban D" value="' + escapeHtmlClient(q.opsiD || '') + '"></div>' +
            '<div><label class="form-sublabel">Pilihan E <span class="badge-opt">OPSIONAL</span></label><input type="text" id="edQOpsiE" class="form-control" placeholder="Kosongkan jika 4 opsi" value="' + escapeHtmlClient(q.opsiE || '') + '"></div>' +
          '</div>' +
        '</div>' +

        /* WADAH KUNCI JAWABAN INTERAKTIF (PG TUNGGAL / PGK MCMA / PGK KATEGORI) */
        '<div id="edQDynamicKeySection" class="key-interactive-box"></div>' +

        /* BAGIAN OPSIONAL: PEMBAHASAN */
        '<div class="filter-bar-grid">' +
          '<div><label class="form-sublabel">Pembahasan Soal <span class="badge-opt">OPSIONAL</span></label><input type="text" id="edQPembahasan" class="form-control" placeholder="Penjelasan jawaban untuk bahan belajar siswa..." value="' + escapeHtmlClient(q.pembahasan || '') + '"></div>' +
        '</div>' +

        '<div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px;">' +
          '<button type="button" class="btn btn-secondary" onclick="document.getElementById(\'questionEditorContainer\').classList.add(\'hidden\')">Batal</button>' +
          '<button type="button" class="btn btn-primary btn-lg" onclick="AdminApp.saveQuestionFromEditor()">Simpan Soal Sekarang</button>' +
        '</div>';

      this.selectEditorQuestionType(this.editorState.jenisSoal);
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },

    selectEditorQuestionType: function(qType) {
      this.editorState.jenisSoal = qType || 'PG_TUNGGAL';
      var types = ['PG_TUNGGAL', 'PGK_MCMA', 'PGK_KATEGORI'];
      for (var i = 0; i < types.length; i++) {
        var card = document.getElementById('qtypeCard_' + types[i]);
        if (card) {
          if (types[i] === this.editorState.jenisSoal) card.classList.add('active');
          else card.classList.remove('active');
        }
      }

      var stdOptSec = document.getElementById('edQStandardOptionsSection');
      if (stdOptSec) {
        if (this.editorState.jenisSoal === 'PGK_KATEGORI') stdOptSec.classList.add('hidden');
        else stdOptSec.classList.remove('hidden');
      }

      this.renderDynamicAnswerKeySection();
    },

    renderDynamicAnswerKeySection: function() {
      var container = document.getElementById('edQDynamicKeySection');
      if (!container) return;
      var qType = this.editorState.jenisSoal;
      var letters = ['A', 'B', 'C', 'D', 'E'];

      // 1. TIPE PILIHAN GANDA TUNGGAL (TOMBOL RADIO KLIK 1 JAWABAN BENAR)
      if (qType === 'PG_TUNGGAL') {
        var pillsHtml = '';
        for (var i = 0; i < letters.length; i++) {
          var L = letters[i];
          var isSel = (this.editorState.singleKey === L);
          pillsHtml +=
            '<button type="button" class="key-pill-item ' + (isSel ? 'selected' : '') + '" onclick="AdminApp.setSingleKeyChoice(\'' + L + '\')">' +
              '<span>' + (isSel ? '✓ ' : '') + 'Kunci ' + L + '</span>' +
            '</button>';
        }
        container.innerHTML =
          '<label class="form-label" style="margin:0;">Langkah 4: Pilih Kunci Jawaban Pilihan Ganda <span class="badge-req">WAJIB (KLIK 1 TOMBOL)</span></label>' +
          '<p class="text-muted" style="margin:4px 0 8px;">Klik satu huruf jawaban yang benar di bawah ini:</p>' +
          '<div class="key-choice-pills">' + pillsHtml + '</div>' +
          '<div style="margin-top:8px;font-size:0.86rem;font-weight:700;color:#166534;">Kunci Terpilih: Pilihan ' + escapeHtmlClient(this.editorState.singleKey) + '</div>';
        return;
      }

      // 2. TIPE PILIHAN GANDA KOMPLEKS MCMA (CENTANG BEBERAPA KOTAK YANG BENAR)
      if (qType === 'PGK_MCMA') {
        var mcmaHtml = '';
        for (var j = 0; j < letters.length; j++) {
          var M = letters[j];
          var isChecked = (this.editorState.mcmaKeys.indexOf(M) !== -1);
          mcmaHtml +=
            '<button type="button" class="key-pill-item ' + (isChecked ? 'selected' : '') + '" onclick="AdminApp.toggleMcmaKeyChoice(\'' + M + '\')">' +
              '<span>' + (isChecked ? '☑ ' : '☐ ') + 'Kotak ' + M + '</span>' +
            '</button>';
        }
        container.innerHTML =
          '<label class="form-label" style="margin:0;">Langkah 4: Centang Kotak Kunci Jawaban PG Kompleks <span class="badge-req">WAJIB (MINIMAL 2 KOTAK BENAR)</span></label>' +
          '<p class="text-muted" style="margin:4px 0 8px;">Klik kotak-kotak pilihan yang bernilai BENAR (bisa memilih 2, 3, atau 4 kotak sekaligus, sistem otomatis menggabungkan kuncinya):</p>' +
          '<div class="key-choice-pills">' + mcmaHtml + '</div>' +
          '<div style="margin-top:8px;font-size:0.86rem;font-weight:700;color:' + (this.editorState.mcmaKeys.length >= 2 ? '#166534' : '#dc2626') + ';">' +
            'Kotak Jawaban Benar Terpilih (' + this.editorState.mcmaKeys.length + ' kotak): ' + (this.editorState.mcmaKeys.join(' & ') || 'Belum ada') +
          '</div>';
        return;
      }

      // 3. TIPE PG KATEGORI: 1 SOAL = 1 PERNYATAAN (pernyataan ditulis di kolom Pertanyaan)
      var cat0 = this.editorState.catLabels[0] || 'Benar';
      var cat1 = this.editorState.catLabels[1] || 'Salah';
      if (!this.editorState.catStatements || this.editorState.catStatements.length === 0) {
        this.editorState.catStatements = [{ id: 'P1', text: '', key: cat0 }];
      }
      var firstSt = this.editorState.catStatements[0];
      var isCat0 = (firstSt.key === cat0);
      var legacyNote = this.editorState.catStatements.length > 1
        ? '<div class="inline-alert inline-alert-warning" style="margin-bottom:10px;">Soal ini memakai format lama (' + this.editorState.catStatements.length + ' pernyataan). Saat disimpan, hanya pernyataan di kolom Pertanyaan yang dipakai.</div>'
        : '';

      container.innerHTML =
        legacyNote +
        '<div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:10px;margin-bottom:10px;">' +
          '<div>' +
            '<label class="form-label" style="margin:0;">Langkah 4: Kunci Jawaban PG Kategori <span class="badge-req">WAJIB</span></label>' +
            '<p class="text-muted" style="margin:2px 0 0;">Tulis SATU pernyataan di kolom <strong>Pertanyaan</strong> di atas, lalu pilih jawaban yang benar.</p>' +
          '</div>' +
          '<div>' +
            '<label class="form-sublabel">Pilihan Jawaban:</label>' +
            '<select class="form-control" style="min-height:38px;padding:4px 10px;" onchange="AdminApp.changeCategoryLabelPreset(this.value)">' +
              '<option value="BENAR_SALAH" ' + (this.editorState.catPreset === 'BENAR_SALAH' ? 'selected' : '') + '>Benar / Salah</option>' +
              '<option value="SESUAI_TIDAK" ' + (this.editorState.catPreset === 'SESUAI_TIDAK' ? 'selected' : '') + '>Sesuai / Tidak Sesuai</option>' +
              '<option value="YA_TIDAK" ' + (this.editorState.catPreset === 'YA_TIDAK' ? 'selected' : '') + '>Ya / Tidak</option>' +
              '<option value="FAKTA_OPINI" ' + (this.editorState.catPreset === 'FAKTA_OPINI' ? 'selected' : '') + '>Fakta / Opini</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
          '<button type="button" class="btn ' + (isCat0 ? 'btn-success' : 'btn-secondary') + '" onclick="AdminApp.setCategoryStatementKey(0, \'' + escapeHtmlClient(cat0) + '\')">' + (isCat0 ? '✓ ' : '') + 'Kunci: ' + escapeHtmlClient(cat0) + '</button>' +
          '<button type="button" class="btn ' + (!isCat0 ? 'btn-danger' : 'btn-secondary') + '" onclick="AdminApp.setCategoryStatementKey(0, \'' + escapeHtmlClient(cat1) + '\')">' + (!isCat0 ? '✓ ' : '') + 'Kunci: ' + escapeHtmlClient(cat1) + '</button>' +
        '</div>';
    },

    setSingleKeyChoice: function(letter) {
      this.editorState.singleKey = letter;
      this.renderDynamicAnswerKeySection();
    },

    toggleMcmaKeyChoice: function(letter) {
      var arr = this.editorState.mcmaKeys.slice();
      var idx = arr.indexOf(letter);
      if (idx === -1) arr.push(letter);
      else arr.splice(idx, 1);
      arr.sort();
      this.editorState.mcmaKeys = arr;
      this.renderDynamicAnswerKeySection();
    },

    changeCategoryLabelPreset: function(preset) {
      this.editorState.catPreset = preset;
      var old0 = this.editorState.catLabels[0];
      if (preset === 'SESUAI_TIDAK') this.editorState.catLabels = ['Sesuai', 'Tidak Sesuai'];
      else if (preset === 'YA_TIDAK') this.editorState.catLabels = ['Ya', 'Tidak'];
      else if (preset === 'FAKTA_OPINI') this.editorState.catLabels = ['Fakta', 'Opini'];
      else this.editorState.catLabels = ['Benar', 'Salah'];

      for (var i = 0; i < this.editorState.catStatements.length; i++) {
        var wasFirst = (this.editorState.catStatements[i].key === old0);
        this.editorState.catStatements[i].key = wasFirst ? this.editorState.catLabels[0] : this.editorState.catLabels[1];
      }
      this.renderDynamicAnswerKeySection();
    },

    updateCategoryStatementText: function(idx, textVal) {
      if (this.editorState.catStatements[idx]) {
        this.editorState.catStatements[idx].text = textVal;
      }
    },

    setCategoryStatementKey: function(idx, keyVal) {
      if (this.editorState.catStatements[idx]) {
        this.editorState.catStatements[idx].key = keyVal;
        this.renderDynamicAnswerKeySection();
      }
    },

    addCategoryStatementRow: function() {
      var nextNum = this.editorState.catStatements.length + 1;
      this.editorState.catStatements.push({
        id: 'P' + nextNum,
        text: '',
        key: this.editorState.catLabels[0]
      });
      this.renderDynamicAnswerKeySection();
    },

    removeCategoryStatementRow: function(idx) {
      if (this.editorState.catStatements.length <= 2) return;
      this.editorState.catStatements.splice(idx, 1);
      for (var i = 0; i < this.editorState.catStatements.length; i++) {
        this.editorState.catStatements[i].id = 'P' + (i + 1);
      }
      this.renderDynamicAnswerKeySection();
    },

    handleQuestionImageUpload: function(event) {
      var file = event && event.target && event.target.files ? event.target.files[0] : null;
      if (!file) return;
      if (file.type.indexOf('image/') !== 0) {
        UIModal.warning('File Bukan Gambar', 'Silakan pilih file gambar (JPG, PNG, atau WebP).');
        return;
      }

      var reader = new FileReader();
      reader.onload = function(loadEvent) {
        var img = new Image();
        img.onload = function() {
          var maxDim = 820;
          var w = img.width;
          var h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          var dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          if (dataUrl.length > 46000) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.58);
          }

          var urlInput = document.getElementById('edQImg');
          if (urlInput) urlInput.value = dataUrl;
          AdminApp.updateEditorImagePreview(dataUrl);
          UIToast.show('Gambar berhasil dimuat dan siap disimpan pada soal.', 'success');
        };
        img.src = loadEvent.target.result;
      };
      reader.readAsDataURL(file);
    },

    updateEditorImagePreview: function(rawUrl) {
      var val = String(rawUrl || '').trim();
      var wrap = document.getElementById('edQImgPreviewWrap');
      var imgEl = document.getElementById('edQImgPreviewEl');
      if (!wrap || !imgEl) return;

      if (!val) {
        imgEl.src = '';
        wrap.classList.add('hidden');
        return;
      }

      var previewSrc = val;
      var driveMatch = /\/file\/d\/([a-zA-Z0-9_-]+)/.exec(val) || /[?&]id=([a-zA-Z0-9_-]+)/.exec(val);
      if (driveMatch && driveMatch[1] && val.indexOf('drive.google.com') !== -1) {
        previewSrc = 'https://lh3.googleusercontent.com/d/' + driveMatch[1];
      }

      imgEl.src = previewSrc;
      wrap.classList.remove('hidden');
    },

    clearEditorImage: function() {
      var urlInput = document.getElementById('edQImg');
      var fileInput = document.getElementById('edQImgFileInput');
      if (urlInput) urlInput.value = '';
      if (fileInput) fileInput.value = '';
      this.updateEditorImagePreview('');
    },

    saveQuestionFromEditor: function() {
      var soalId = document.getElementById('edQId').value.trim();
      var bank = document.getElementById('edQBank').value.trim();
      var action = soalId ? 'UPDATE' : 'CREATE';
      var qType = this.editorState.jenisSoal;

      var pertanyaan = document.getElementById('edQPertanyaan').value.trim();
      if (!pertanyaan) {
        UIModal.warning('Pertanyaan Wajib Diisi', 'Mohon isi teks pertanyaan/soal terlebih dahulu.');
        return;
      }

      var finalKey = '';
      var finalCategoryJson = '';

      if (qType === 'PG_TUNGGAL') {
        finalKey = this.editorState.singleKey || 'A';
      } else if (qType === 'PGK_MCMA') {
        if (this.editorState.mcmaKeys.length < 2) {
          UIModal.warning('Pilih Minimal 2 Kotak Kunci', 'Untuk soal Pilihan Ganda Kompleks, silakan centang minimal 2 kotak jawaban yang benar.');
          return;
        }
        finalKey = this.editorState.mcmaKeys.join('|');
      } else if (qType === 'PGK_KATEGORI') {
        // 1 soal = 1 pernyataan: pernyataan diambil dari kolom Pertanyaan
        var stmtText = String(document.getElementById('edQPertanyaan').value || '').trim();
        if (!stmtText) {
          UIModal.warning('Pernyataan Kosong', 'Tulis pernyataan yang dinilai di kolom Pertanyaan.');
          return;
        }
        var firstKey = (this.editorState.catStatements[0] && this.editorState.catStatements[0].key) || this.editorState.catLabels[0];
        var cleanStmts = [{ id: 'P1', text: stmtText }];
        var keyMapObj = { P1: firstKey };
        finalCategoryJson = JSON.stringify({
          headers: ['Pernyataan', this.editorState.catLabels[0], this.editorState.catLabels[1]],
          categories: this.editorState.catLabels,
          statements: cleanStmts
        });
        finalKey = JSON.stringify(keyMapObj);
      }

      var payload = {
        soalId: soalId,
        mataPelajaran: bank,
        namaPaket: document.getElementById('edQPaket').value.trim() || 'Paket A',
        jenisSoal: qType,
        kunciJawaban: finalKey,
        stimulus: document.getElementById('edQStimulus').value,
        pertanyaan: pertanyaan,
        opsiA: document.getElementById('edQOpsiA') ? document.getElementById('edQOpsiA').value : '',
        opsiB: document.getElementById('edQOpsiB') ? document.getElementById('edQOpsiB').value : '',
        opsiC: document.getElementById('edQOpsiC') ? document.getElementById('edQOpsiC').value : '',
        opsiD: document.getElementById('edQOpsiD') ? document.getElementById('edQOpsiD').value : '',
        opsiE: document.getElementById('edQOpsiE') ? document.getElementById('edQOpsiE').value : '',
        dataKategoriJson: finalCategoryJson,
        pembahasan: document.getElementById('edQPembahasan').value,
        urlGambar: document.getElementById('edQImg').value.trim()
      };

      UILoader.show('Menyimpan Soal...', 'Memvalidasi jawaban & menyinkronkan paket');
      callServerRpc('manageQuestion', [AppState.adminSessionToken, action, payload])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.warning('Validasi Soal Belum Sesuai', (res && res.message) || 'Periksa kembali isian soal dan jawaban.');
            return;
          }
          UIToast.show(res.message, 'success');
          AdminApp.renderBankSoalTab(bank);
        });
    },

    /* ---------- EDITOR SURVEI (MODEL KASUS & SKALA, TANPA JSON) ---------- */
    surveyPresets: {
      SKALA_SIKAP: ['Sangat Setuju', 'Setuju', 'Tidak Setuju', 'Sangat Tidak Setuju'],
      FREKUENSI: ['Selalu', 'Sering', 'Kadang-kadang', 'Tidak Pernah'],
      YA_TIDAK: ['Ya', 'Tidak']
    },

    surveyEditorState: { jenisRespon: 'KASUS', options: [], best: '' },

    formatSurveyTypeLabel: function(type) {
      var t = String(type || '').toUpperCase();
      if (t === 'SKALA_SIKAP') return 'Skala Sikap (Setuju)';
      if (t === 'FREKUENSI') return 'Frekuensi (Selalu–Tidak Pernah)';
      if (t === 'YA_TIDAK') return 'Ya / Tidak';
      if (t === 'PG_KOMPLEKS') return 'PG Kompleks (2–3 jawaban terbaik)';
      return 'Pilihan Ganda Kasus';
    },

    openSurveyEditorBox: function(encodedSurvey) {
      var sv = {
        surveiId: '',
        kategoriSurvei: 'Survei Karakter',
        urutanSoal: 1,
        jenisRespon: 'KASUS',
        stimulus: '',
        pertanyaan: '',
        opsiRespon: ['', '', '', ''],
        jawabanTerbaik: '',
        pembahasan: ''
      };
      if (encodedSurvey) {
        try { sv = JSON.parse(decodeURIComponent(encodedSurvey)); } catch (e) {}
      }

      var jenis = String(sv.jenisRespon || 'KASUS').toUpperCase();
      if (!this.surveyPresets[jenis] && jenis !== 'PG_KOMPLEKS') jenis = 'KASUS';
      var opts = Array.isArray(sv.opsiRespon) && sv.opsiRespon.length ? sv.opsiRespon.slice(0, 5) : (this.surveyPresets[jenis] || ['', '', '', '']).slice();
      this.surveyEditorState = { jenisRespon: jenis, options: opts, best: String(sv.jawabanTerbaik || '').toUpperCase() };

      var typeOptionsHtml = '';
      var typeList = ['KASUS', 'PG_KOMPLEKS', 'SKALA_SIKAP', 'FREKUENSI', 'YA_TIDAK'];
      for (var t = 0; t < typeList.length; t++) {
        typeOptionsHtml += '<option value="' + typeList[t] + '"' + (typeList[t] === jenis ? ' selected' : '') + '>' + AdminApp.formatSurveyTypeLabel(typeList[t]) + '</option>';
      }

      var box = document.getElementById('questionEditorContainer');
      box.classList.remove('hidden');
      box.innerHTML =
        '<h4 style="margin:0 0 12px;">' + (sv.surveiId ? 'Edit Pertanyaan Survei' : 'Tambah Pertanyaan Survei Baru') + '</h4>' +
        '<input type="hidden" id="edSvId" value="' + escapeHtmlClient(sv.surveiId) + '">' +
        '<div class="filter-bar-grid">' +
          '<div><label class="form-sublabel">Kategori Survei</label>' +
            '<input type="text" id="edSvKat" class="form-control" list="edSvKatList" value="' + escapeHtmlClient(sv.kategoriSurvei) + '">' +
            '<datalist id="edSvKatList"><option value="Survei Karakter"><option value="Lingkungan Belajar"></datalist>' +
          '</div>' +
          '<div><label class="form-sublabel">Jenis Respon</label>' +
            '<select id="edSvJenis" class="form-control" onchange="AdminApp.onSurveyTypeChange(this.value)">' + typeOptionsHtml + '</select>' +
          '</div>' +
        '</div>' +
        '<div class="form-group"><label class="form-sublabel">Cerita Kasus / Situasi <span class="text-muted">(opsional, disarankan untuk Pilihan Ganda Kasus)</span></label>' +
          '<textarea id="edSvStimulus" class="form-control" rows="3" placeholder="Contoh: Saat jam istirahat, Raka melihat temannya diejek beramai-ramai karena memakai sepatu lama...">' + escapeHtmlClient(sv.stimulus) + '</textarea></div>' +
        '<div class="form-group"><label class="form-sublabel">Pertanyaan <span class="badge-req">WAJIB</span></label><textarea id="edSvTanya" class="form-control" rows="2" placeholder="Contoh: Apa yang sebaiknya dilakukan Raka?">' + escapeHtmlClient(sv.pertanyaan) + '</textarea></div>' +
        '<div class="form-group">' +
          '<label class="form-sublabel">Pilihan Jawaban (A–E) — tandai <strong>Terbaik</strong> pada sikap/kondisi yang paling baik, nyaman, dan aman</label>' +
          '<div id="edSvOptionsList"></div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">' +
            '<button type="button" class="btn btn-outline btn-sm" id="edSvAddBtn" onclick="AdminApp.addSurveyOptionRow()">+ Tambah Pilihan</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.setSurveyBest(\'\')">Tanpa Jawaban Terbaik</button>' +
          '</div>' +
          '<span class="form-hint" style="display:block;margin-top:6px;">Minimal 2, maksimal 5 pilihan (PG Kompleks: minimal 3, centang 2–3 jawaban terbaik). Nilai survei dihitung dari jawaban terbaik; dipakai juga guru untuk melihat kecenderungan sikap siswa.</span>' +
        '</div>' +
        '<div class="form-group"><label class="form-sublabel">Pembahasan / Alasan Jawaban Terbaik <span class="text-muted">(opsional)</span></label><textarea id="edSvPembahasan" class="form-control" rows="2">' + escapeHtmlClient(sv.pembahasan) + '</textarea></div>' +
        '<div style="display:flex;gap:10px;justify-content:flex-end;">' +
          '<button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById(\'questionEditorContainer\').classList.add(\'hidden\')">Batal</button>' +
          '<button type="button" class="btn btn-primary btn-sm" onclick="AdminApp.saveSurveyFromEditor()">Simpan Survei</button>' +
        '</div>';

      this.renderSurveyOptionRows();
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },

    renderSurveyOptionRows: function() {
      var wrap = document.getElementById('edSvOptionsList');
      if (!wrap) return;
      var st = this.surveyEditorState;
      var opts = st.options;
      var letters = 'ABCDE';
      var html = '';
      for (var i = 0; i < opts.length; i++) {
        var L = letters.charAt(i);
        var isMulti = st.jenisRespon === 'PG_KOMPLEKS';
        var isBest = isMulti ? (st.best ? st.best.split('|').indexOf(L) !== -1 : false) : st.best === L;
        html +=
          '<div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;' + (isBest ? 'background:#ecfdf5;border-radius:10px;padding:4px;' : '') + '">' +
            '<span class="option-key-badge" style="min-width:28px;text-align:center;font-weight:700;">' + L + '</span>' +
            '<input type="text" class="form-control" style="flex:1;" value="' + escapeHtmlClient(opts[i]) + '" placeholder="Tulis pilihan ' + L + '" oninput="AdminApp.updateSurveyOptionText(' + i + ', this.value)">' +
            '<label style="display:flex;align-items:center;gap:4px;font-size:0.8rem;white-space:nowrap;cursor:pointer;color:' + (isBest ? '#047857' : '#475569') + ';font-weight:' + (isBest ? '700' : '500') + ';">' +
              '<input type="' + (isMulti ? 'checkbox' : 'radio') + '" name="edSvBest" ' + (isBest ? 'checked' : '') + ' onclick="AdminApp.setSurveyBest(\'' + L + '\')"> Terbaik</label>' +
            '<button type="button" class="btn btn-secondary btn-sm" title="Naikkan" ' + (i === 0 ? 'disabled' : '') + ' onclick="AdminApp.moveSurveyOptionRow(' + i + ', -1)">↑</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" title="Turunkan" ' + (i === opts.length - 1 ? 'disabled' : '') + ' onclick="AdminApp.moveSurveyOptionRow(' + i + ', 1)">↓</button>' +
            '<button type="button" class="btn btn-danger btn-sm" title="Hapus" ' + (opts.length <= 2 ? 'disabled' : '') + ' onclick="AdminApp.removeSurveyOptionRow(' + i + ')">✕</button>' +
          '</div>';
      }
      wrap.innerHTML = html;
      var addBtn = document.getElementById('edSvAddBtn');
      if (addBtn) addBtn.disabled = opts.length >= 5;
    },

    setSurveyBest: function(letter) {
      var st = this.surveyEditorState;
      if (st.jenisRespon === 'PG_KOMPLEKS' && letter) {
        var arr = st.best ? st.best.split('|') : [];
        var pos = arr.indexOf(letter);
        if (pos === -1) arr.push(letter); else arr.splice(pos, 1);
        arr.sort();
        st.best = arr.join('|');
        this.renderSurveyOptionRows();
        return;
      }
      this.surveyEditorState.best = letter;
      this.renderSurveyOptionRows();
    },

    onSurveyTypeChange: function(type) {
      this.surveyEditorState.jenisRespon = type;
      this.surveyEditorState.best = '';
      if (this.surveyPresets[type]) {
        this.surveyEditorState.options = this.surveyPresets[type].slice();
      } else {
        this.surveyEditorState.options = ['', '', '', ''];
      }
      this.renderSurveyOptionRows();
    },

    markSurveyAsCustomIfEdited_: function() {
      var type = this.surveyEditorState.jenisRespon;
      var preset = this.surveyPresets[type];
      if (!preset) return;
      if (preset.join('\n') !== this.surveyEditorState.options.join('\n')) {
        this.surveyEditorState.jenisRespon = 'KASUS';
        var sel = document.getElementById('edSvJenis');
        if (sel) sel.value = 'KASUS';
      }
    },

    // Saat urutan pilihan berubah, tanda "Terbaik" ikut berpindah bersama pilihannya
    remapSurveyBest_: function(mapFn) {
      var letters = 'ABCDE';
      var st = this.surveyEditorState;
      if (!st.best) return;
      var parts = st.best.split('|');
      var out = [];
      for (var p = 0; p < parts.length; p++) {
        var newIdx = mapFn(letters.indexOf(parts[p]));
        if (newIdx >= 0 && newIdx < st.options.length) out.push(letters.charAt(newIdx));
      }
      out.sort();
      st.best = out.join('|');
    },

    updateSurveyOptionText: function(idx, value) {
      this.surveyEditorState.options[idx] = value;
      this.markSurveyAsCustomIfEdited_();
    },

    addSurveyOptionRow: function() {
      if (this.surveyEditorState.options.length >= 5) return;
      this.surveyEditorState.options.push('');
      this.markSurveyAsCustomIfEdited_();
      this.renderSurveyOptionRows();
    },

    removeSurveyOptionRow: function(idx) {
      if (this.surveyEditorState.options.length <= 2) return;
      this.surveyEditorState.options.splice(idx, 1);
      this.remapSurveyBest_(function(b) { return b === idx ? -1 : (b > idx ? b - 1 : b); });
      this.markSurveyAsCustomIfEdited_();
      this.renderSurveyOptionRows();
    },

    moveSurveyOptionRow: function(idx, dir) {
      var arr = this.surveyEditorState.options;
      var target = idx + dir;
      if (target < 0 || target >= arr.length) return;
      var tmp = arr[idx];
      arr[idx] = arr[target];
      arr[target] = tmp;
      this.remapSurveyBest_(function(b) { return b === idx ? target : (b === target ? idx : b); });
      this.markSurveyAsCustomIfEdited_();
      this.renderSurveyOptionRows();
    },

    saveSurveyFromEditor: function() {
      var id = document.getElementById('edSvId').value.trim();
      var action = id ? 'UPDATE_SURVEY' : 'CREATE_SURVEY';
      var pertanyaan = document.getElementById('edSvTanya').value.trim();
      var st = this.surveyEditorState;
      var cleanOpts = [];
      var bestLetter = '';
      var letters = 'ABCDE';
      for (var i = 0; i < st.options.length; i++) {
        var txt = String(st.options[i] || '').trim();
        if (!txt) continue;
        if (st.best && st.best.split('|').indexOf(letters.charAt(i)) !== -1) bestLetter += (bestLetter ? '|' : '') + letters.charAt(cleanOpts.length);
        cleanOpts.push(txt);
      }
      if (st.jenisRespon === 'PG_KOMPLEKS') {
        var nBest = bestLetter ? bestLetter.split('|').length : 0;
        if (cleanOpts.length < 3) { UIModal.warning('Pilihan Kurang', 'PG Kompleks survei minimal 3 pilihan (standar 4).'); return; }
        if (nBest < 2 || nBest > 3) { UIModal.warning('Jawaban Terbaik', 'PG Kompleks survei harus punya 2 atau 3 jawaban terbaik. Centang "Terbaik" pada 2 atau 3 pilihan.'); return; }
      }
      if (!pertanyaan) {
        UIModal.warning('Pertanyaan Kosong', 'Tulis pertanyaan survei terlebih dahulu.');
        return;
      }
      if (cleanOpts.length < 2) {
        UIModal.warning('Pilihan Kurang', 'Isi minimal 2 pilihan jawaban untuk siswa.');
        return;
      }
      if (st.best && !bestLetter) {
        UIModal.warning('Jawaban Terbaik Kosong', 'Pilihan yang ditandai Terbaik masih kosong. Isi teksnya atau pilih tanda Terbaik pada pilihan lain.');
        return;
      }

      UILoader.show('Menyimpan Survei...', 'Mohon tunggu');
      callServerRpc('manageQuestion', [AppState.adminSessionToken, action, {
        surveiId: id,
        kategoriSurvei: document.getElementById('edSvKat').value.trim(),
        jenisRespon: st.jenisRespon,
        stimulus: document.getElementById('edSvStimulus').value.trim(),
        pertanyaan: pertanyaan,
        opsiRespon: cleanOpts,
        jawabanTerbaik: bestLetter,
        pembahasan: document.getElementById('edSvPembahasan').value.trim()
      }]).then(function(res) {
        UILoader.hide();
        if (res && res.ok) {
          UIToast.show(res.message, 'success');
          AdminApp.renderBankSoalTab('Survei');
        } else {
          UIModal.warning('Gagal', (res && res.message) || 'Error');
        }
      });
    },

    toggleSurveyStatusItem: function(surveiId) {
      callServerRpc('manageQuestion', [AppState.adminSessionToken, 'TOGGLE_SURVEY', { surveiId: surveiId }])
        .then(function(res) {
          if (res && res.ok) {
            UIToast.show(res.message, 'success');
            AdminApp.renderBankSoalTab('Survei');
          } else {
            UIModal.warning('Gagal Mengubah Status', (res && res.message) || 'Error');
          }
        });
    },

    duplicateQuestionItem: function(bank, soalId, currentPkg) {
      callServerRpc('manageQuestion', [AppState.adminSessionToken, 'DUPLICATE', {
        mataPelajaran: bank,
        soalId: soalId,
        targetPackage: currentPkg
      }]).then(function(res) {
        if (res && res.ok) {
          UIToast.show(res.message, 'success');
          AdminApp.renderBankSoalTab(bank);
        }
      });
    },

    setQuestionStatusItem: function(bank, soalId, statusAction) {
      callServerRpc('manageQuestion', [AppState.adminSessionToken, statusAction || 'TOGGLE_STATUS', {
        mataPelajaran: bank,
        soalId: soalId
      }]).then(function(res) {
        if (res && res.ok) {
          UIToast.show(res.message, 'success');
          AdminApp.renderBankSoalTab(bank);
        } else if (res && res.message) {
          UIModal.warning('Gagal Mengubah Status', res.message);
        }
      });
    },

    toggleQuestionStatusItem: function(bank, soalId) {
      this.setQuestionStatusItem(bank, soalId, 'TOGGLE_STATUS');
    },
    /* ========================================================================
       MENU 5: IMPORT BANK SOAL DARI GOOGLE SPREADSHEET (VERSI RAMAH GURU)
       Langkah: (1) Siapkan Template -> (opsional) minta AI isi soal -> (2) Impor
       ======================================================================== */
    renderImportSoalTab: function() {
      var container = document.getElementById('adminMainContent');

      var formatRows = [
        ['MAPEL', 'Wajib*', 'Numerasi atau Literasi (boleh juga ditulis Matematika / Bahasa Indonesia). (*boleh kosong jika memilih mapel default saat impor)', 'Numerasi'],
        ['PAKET', 'Wajib', 'Nama paket soal. Menulis A saja otomatis menjadi Paket A.', 'Paket A'],
        ['JENIS_SOAL', 'Wajib', 'PG, PG KOMPLEKS, atau PG KATEGORI.', 'PG KOMPLEKS'],
        ['STIMULUS', 'Opsional', 'Teks bacaan / cerita / data pendukung soal.', 'Ibu membeli 3 kg apel...'],
        ['PERTANYAAN', 'Wajib', 'Kalimat pertanyaan.', 'Berapa uang yang dibayar Ibu?'],
        ['OPSI_A s.d. OPSI_E', 'Wajib A–D', 'PG & PG KOMPLEKS: isi 4 pilihan (A–D); OPSI_E hanya bila perlu. PG KATEGORI: kosongkan semua.', 'Rp75.000'],
        ['KUNCI', 'Wajib', 'PG: <b>B</b> &nbsp;|&nbsp; PG KOMPLEKS: <b>A-C</b> &nbsp;|&nbsp; PG KATEGORI: <b>B</b> atau <b>S</b> (satu jawaban)', 'A-C'],
        ['LABEL_KATEGORI', 'Khusus Kategori', 'Benar/Salah, Ya/Tidak, Sesuai/Tidak Sesuai, Fakta/Opini, atau label sendiri. Kosong = Benar/Salah.', 'Fakta/Opini'],
        ['PEMBAHASAN', 'Opsional', 'Penjelasan jawaban, tampil setelah ujian.', '3 x 25.000 = 75.000'],
        ['URL_GAMBAR', 'Opsional', 'Link gambar soal (link berbagi Google Drive juga bisa).', 'https://...'],
        ['BOBOT', 'Opsional', 'Bobot nilai. Kosong = 1.', '1'],
        ['ID_SOAL', 'Opsional', 'Biarkan kosong. Diisi sistem otomatis.', '']
      ];
      var formatHtml = '';
      for (var f = 0; f < formatRows.length; f++) {
        formatHtml += '<tr><td><code>' + formatRows[f][0] + '</code></td><td>' + formatRows[f][1] + '</td><td>' + formatRows[f][2] + '</td><td>' + escapeHtmlClient(formatRows[f][3]) + '</td></tr>';
      }

      container.innerHTML =
        '<div class="section-top-bar">' +
          '<div>' +
            '<h2 class="page-title">Import Bank Soal dari Google Spreadsheet</h2>' +
            '<p class="text-muted">Impor soal Numerasi dan Literasi secara massal memakai <strong>Template Bank Soal</strong>. Soal Latihan Awal (Segmen 1) otomatis diambil acak dari bank soal ini, jadi tidak perlu dibuat terpisah.</p>' +
          '</div>' +
        '</div>' +
        this.importModeSwitchHtml_('SOAL') +

        // ---------- LANGKAH 1: TEMPLATE ----------
        '<div class="card mb-12">' +
          '<h3 class="section-heading" style="margin-top:0;">Langkah 1 — Siapkan Template Soal</h3>' +
          '<p class="text-muted" style="margin-top:0;">Klik tombol di bawah untuk membuat Google Spreadsheet template berisi tab <strong>SOAL</strong> (tempat mengisi), <strong>CONTOH</strong>, <strong>PETUNJUK</strong>, dan <strong>PROMPT_AI</strong>. Kolom sudah dilengkapi pilihan dropdown dan berformat teks agar pecahan seperti 1/2 tidak berubah menjadi tanggal.</p>' +
          '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">' +
            '<button type="button" class="btn btn-success" onclick="AdminApp.createQuestionTemplateNow()">+ Buat Template di Google Sheets</button>' +
            '<span id="impQTemplateLinkBox"></span>' +
          '</div>' +
          '<details style="margin-top:14px;">' +
            '<summary style="cursor:pointer;font-weight:700;color:#1d4ed8;">Lihat format kolom &amp; cara menulis kunci jawaban</summary>' +
            '<div class="table-responsive" style="margin-top:10px;">' +
              '<table class="data-table">' +
                '<thead><tr><th>Kolom (baris 1)</th><th>Status</th><th>Keterangan</th><th>Contoh</th></tr></thead>' +
                '<tbody>' + formatHtml + '</tbody>' +
              '</table>' +
            '</div>' +
            '<div class="inline-alert inline-alert-info" style="margin-top:10px;">' +
              '<strong>PG KATEGORI = 1 soal 1 pernyataan.</strong> Tulis pernyataannya di kolom PERTANYAAN, kosongkan OPSI, lalu isi KUNCI dengan satu jawaban: ' +
              'Benar/Salah → <code>B</code>/<code>S</code> • Ya/Tidak → <code>Y</code>/<code>T</code> • Sesuai/Tidak Sesuai → <code>S</code>/<code>TS</code> • Fakta/Opini → <code>F</code>/<code>O</code>. Menulis lengkap seperti <code>Benar</code> juga boleh.' +
            '</div>' +
          '</details>' +
        '</div>' +

        // ---------- BANTUAN AI ----------
        '<div class="card mb-12">' +
          '<h3 class="section-heading" style="margin-top:0;">Bantuan AI (Opsional) — Buat Soal Otomatis</h3>' +
          '<p class="text-muted" style="margin-top:0;">Buat prompt, salin ke ChatGPT / Gemini / Claude, lalu salin tabel hasilnya ke tab <strong>SOAL</strong> (klik sel A2 → tempel dengan <strong>Ctrl+Shift+V</strong>). Agar hasil AI tidak terpotong, buat bertahap, misal 10 soal per prompt.</p>' +
          '<div class="filter-bar-grid">' +
            '<div><label class="form-sublabel">Mata Pelajaran</label>' +
              '<select id="aiPromptSubject" class="form-control"><option value="Matematika">Numerasi (Matematika)</option><option value="Bahasa Indonesia">Literasi (Bahasa Indonesia)</option></select>' +
            '</div>' +
            '<div><label class="form-sublabel">Nama Paket</label><input type="text" id="aiPromptPkg" class="form-control" value="Paket A"></div>' +
            '<div><label class="form-sublabel">Materi / Topik (opsional)</label><input type="text" id="aiPromptMateri" class="form-control" placeholder="Contoh: pecahan dan desimal, bangun ruang, ide pokok paragraf"></div>' +
          '</div>' +
          '<div class="filter-bar-grid" style="margin-top:8px;">' +
            '<div><label class="form-sublabel">Jumlah PG</label><input type="number" min="0" id="aiPromptPg" class="form-control num-ghost" inputmode="numeric" placeholder="0" value="10" onfocus="this.select()"></div>' +
            '<div><label class="form-sublabel">Jumlah PG Kompleks</label><input type="number" min="0" id="aiPromptPgk" class="form-control num-ghost" inputmode="numeric" placeholder="0" onfocus="this.select()"></div>' +
            '<div><label class="form-sublabel">Jumlah PG Kategori</label><input type="number" min="0" id="aiPromptKat" class="form-control num-ghost" inputmode="numeric" placeholder="0" onfocus="this.select()"></div>' +
            '<input type="hidden" id="aiPromptStart" value="1">' +
          '</div>' +
          '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;">' +
            '<button type="button" class="btn btn-primary btn-sm" onclick="AdminApp.applyAiPromptPreset(1)">Isi Cepat: Tahap 1 — 10 PG</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.applyAiPromptPreset(2)">Tahap 2 — 10 PG</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.applyAiPromptPreset(3)">Tahap 3 — 5 PG Kompleks + 5 PG Kategori</button>' +
            '<button type="button" class="btn btn-warning btn-sm" onclick="AdminApp.generateAiPromptNow()">Buat Prompt</button>' +
          '</div>' +
          '<div id="aiPromptResultBox" class="hidden" style="margin-top:12px;">' +
            '<textarea id="aiPromptText" class="form-control" rows="12" readonly style="font-family:monospace;font-size:0.82rem;"></textarea>' +
            '<div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-success btn-sm" onclick="AdminApp.copyAiPromptText()">Salin Prompt</button>' +
              '<span class="form-hint">Periksa kembali hasil AI sebelum diimpor. Sistem tetap memvalidasi setiap baris saat pratinjau.</span>' +
            '</div>' +
          '</div>' +
        '</div>' +

        // ---------- LANGKAH 2: IMPOR ----------
        '<div class="card mb-12">' +
          '<h3 class="section-heading" style="margin-top:0;">Langkah 2 — Impor dari Spreadsheet</h3>' +
          '<div class="form-group">' +
            '<label class="form-label">Masukkan URL Google Spreadsheet atau Spreadsheet ID bank soal:</label>' +
            '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
              '<input type="text" id="impQUrlInput" class="form-control" style="flex:1;" placeholder="https://docs.google.com/spreadsheets/d/1xyz.../edit">' +
              '<button type="button" class="btn btn-primary" onclick="AdminApp.inspectQuestionSourceSheet()">Baca Tab Spreadsheet Soal</button>' +
            '</div>' +
            '<span class="form-hint">Jika memakai file Excel (.xlsx), unggah ke Google Drive lalu buka dan pilih File → Simpan sebagai Google Spreadsheet. Pastikan akun pemilik script punya akses ke file.</span>' +
          '</div>' +

          '<div id="impQOptionsBox" class="hidden" style="border-top:1px solid #e2e8f0;padding-top:16px;margin-top:16px;">' +
            '<div class="filter-bar-grid">' +
              '<div><label class="form-sublabel">Pilih Tab Sumber:</label><select id="impQSheetSelect" class="form-control"></select></div>' +
              '<div><label class="form-sublabel">Jika Kolom MAPEL Kosong, Pakai:</label>' +
                '<select id="impQTargetSubject" class="form-control">' +
                  '<option value="">(Wajib diisi di kolom MAPEL)</option>' +
                  '<option value="Matematika">Numerasi (Matematika)</option>' +
                  '<option value="Bahasa Indonesia">Literasi (Bahasa Indonesia)</option>' +
                '</select>' +
              '</div>' +
              '<div><label class="form-sublabel">Jika Kolom PAKET Kosong, Pakai:</label><input type="text" id="impQDefaultPkg" class="form-control" value="Paket A"></div>' +
              '<div><label class="form-sublabel">Jika Nomor Soal di Paket Sudah Ada:</label>' +
                '<select id="impQDuplicateMode" class="form-control">' +
                  '<option value="UPDATE">Perbarui soal lama (tidak dobel)</option>' +
                  '<option value="SKIP">Lewati (pertahankan soal lama)</option>' +
                '</select>' +
              '</div>' +
            '</div>' +
            '<div style="margin-top:12px;">' +
              '<button type="button" class="btn btn-warning" onclick="AdminApp.previewQuestionsBeforeImport()">Pratinjau &amp; Periksa Soal</button>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div id="impQPreviewResultBox"></div>';
    },

    importModeSwitchHtml_: function(active) {
      return '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">' +
        '<button type="button" class="btn ' + (active === 'SOAL' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="AdminApp.renderImportSoalTab()">Bank Soal Inti (Numerasi &amp; Literasi)</button>' +
        '<button type="button" class="btn ' + (active === 'SURVEI' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="AdminApp.renderImportSurveiTab()">Bank Survei (Karakter &amp; Lingkungan Belajar)</button>' +
      '</div>';
    },

    /* ========================================================================
       IMPOR BANK SURVEI: TEMPLATE + PROMPT AI + IMPOR
       ======================================================================== */
    renderImportSurveiTab: function() {
      var container = document.getElementById('adminMainContent');
      var formatRows = [
        ['KATEGORI', 'Disarankan', 'Survei Karakter atau Lingkungan Belajar.', 'Survei Karakter'],
        ['JENIS_RESPON', 'Wajib', 'KASUS (pilihan ditulis sendiri), SKALA SIKAP, FREKUENSI, atau YA/TIDAK.', 'KASUS'],
        ['CERITA_KASUS', 'Opsional', 'Cerita/situasi yang dialami tokoh. Sangat disarankan untuk jenis KASUS.', 'Saat istirahat, Raka melihat...'],
        ['PERTANYAAN', 'Wajib', 'Pertanyaan untuk siswa.', 'Apa yang sebaiknya dilakukan Raka?'],
        ['OPSI_A s.d. OPSI_E', 'Wajib untuk KASUS', 'Pilihan jawaban, isi berurutan mulai A. Jenis skala boleh dikosongkan (terisi otomatis).', 'Memberi tahu guru'],
        ['JAWABAN_TERBAIK', 'Opsional', 'Huruf pilihan yang menggambarkan sikap/lingkungan terbaik. Tidak memengaruhi nilai TKA.', 'C'],
        ['PEMBAHASAN', 'Opsional', 'Alasan mengapa jawaban itu paling baik.', 'Melapor menunjukkan kepedulian.'],
        ['ID_SURVEI', 'Opsional', 'Biarkan kosong.', '']
      ];
      var formatHtml = '';
      for (var f = 0; f < formatRows.length; f++) {
        formatHtml += '<tr><td><code>' + formatRows[f][0] + '</code></td><td>' + formatRows[f][1] + '</td><td>' + formatRows[f][2] + '</td><td>' + escapeHtmlClient(formatRows[f][3]) + '</td></tr>';
      }

      container.innerHTML =
        '<div class="section-top-bar">' +
          '<div>' +
            '<h2 class="page-title">Import Bank Survei dari Google Spreadsheet</h2>' +
            '<p class="text-muted">Survei Karakter &amp; Lingkungan Belajar (Segmen 3) kini bisa berupa <strong>pilihan ganda berbasis cerita kasus</strong> dengan satu jawaban terbaik, selain skala Setuju/Frekuensi/Ya-Tidak.</p>' +
          '</div>' +
        '</div>' +
        this.importModeSwitchHtml_('SURVEI') +

        '<div class="card mb-12">' +
          '<h3 class="section-heading" style="margin-top:0;">Langkah 1 — Siapkan Template Survei</h3>' +
          '<p class="text-muted" style="margin-top:0;">Template berisi tab <strong>SURVEI</strong>, <strong>CONTOH</strong>, <strong>PETUNJUK</strong>, dan <strong>PROMPT_AI</strong>, lengkap dengan dropdown.</p>' +
          '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">' +
            '<button type="button" class="btn btn-success" onclick="AdminApp.createSurveyTemplateNow()">+ Buat Template Survei di Google Sheets</button>' +
            '<span id="impSvTemplateLinkBox"></span>' +
          '</div>' +
          '<details style="margin-top:14px;">' +
            '<summary style="cursor:pointer;font-weight:700;color:#6d28d9;">Lihat format kolom survei</summary>' +
            '<div class="table-responsive" style="margin-top:10px;"><table class="data-table">' +
              '<thead><tr><th>Kolom (baris 1)</th><th>Status</th><th>Keterangan</th><th>Contoh</th></tr></thead>' +
              '<tbody>' + formatHtml + '</tbody>' +
            '</table></div>' +
          '</details>' +
        '</div>' +

        '<div class="card mb-12">' +
          '<h3 class="section-heading" style="margin-top:0;">Bantuan AI (Opsional) — Buat Soal Survei</h3>' +
          '<p class="text-muted" style="margin-top:0;">Buat prompt, salin ke ChatGPT / Gemini / Claude, lalu salin tabel hasilnya ke tab <strong>SURVEI</strong> (klik sel A2 → <strong>Ctrl+Shift+V</strong>).</p>' +
          '<div class="filter-bar-grid">' +
            '<div><label class="form-sublabel">Kategori</label>' +
              '<select id="aiSvKategori" class="form-control">' +
                '<option value="CAMPURAN">Campuran (Karakter + Lingkungan Belajar)</option>' +
                '<option value="KARAKTER">Survei Karakter</option>' +
                '<option value="LINGKUNGAN">Lingkungan Belajar</option>' +
              '</select>' +
            '</div>' +
'<div><label class="form-sublabel">Jenis Respons</label>' +
              '<select id="aiSvJenis" class="form-control">' +
                '<option value="CAMPURAN">Campuran (Kasus + Skala Sikap + Frekuensi)</option>' +
                '<option value="KASUS">Kasus (cerita lalu pilih tindakan terbaik)</option>' +
                '<option value="SKALA_SIKAP">Skala Sikap (Sangat Setuju – Sangat Tidak Setuju)</option>' +
                '<option value="FREKUENSI">Frekuensi (Selalu – Tidak Pernah)</option>' +
              '</select>' +
            '</div>' +
            '<div><label class="form-sublabel">Tema (opsional)</label><input type="text" id="aiSvTema" class="form-control" placeholder="Contoh: anti perundungan, kejujuran, gotong royong"></div>' +
            '<div><label class="form-sublabel">Jumlah Soal</label><input type="number" min="1" max="50" id="aiSvJumlah" class="form-control num-ghost" inputmode="numeric" value="15" placeholder="15" onfocus="this.select()"></div>' +
            '<div><label class="form-sublabel">Termasuk PG Kompleks</label><input type="number" min="0" max="50" id="aiSvPgk" class="form-control num-ghost" inputmode="numeric" value="5" placeholder="0" onfocus="this.select()"></div>' +
            '<div><label class="form-sublabel">Jumlah Pilihan</label>' +
              '<select id="aiSvPilihan" class="form-control"><option value="3">3 (A–C)</option><option value="4" selected>4 (A–D)</option><option value="5">5 (A–E)</option></select>' +
            '</div>' +
            '<input type="hidden" id="aiSvStart" value="1">' +
          '</div>' +
          '<button type="button" class="btn btn-warning btn-sm" onclick="AdminApp.generateSurveyAiPromptNow()">Buat Prompt Survei</button>' +
          '<div id="aiSvPromptBox" class="hidden" style="margin-top:12px;">' +
            '<textarea id="aiSvPromptText" class="form-control" rows="12" readonly style="font-family:monospace;font-size:0.82rem;"></textarea>' +
            '<div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-success btn-sm" onclick="AdminApp.copyTextareaToClipboard_(\'aiSvPromptText\')">Salin Prompt</button>' +
              '<span class="form-hint">Baca kembali cerita dan jawaban terbaik hasil AI sebelum diimpor.</span>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="card mb-12">' +
          '<h3 class="section-heading" style="margin-top:0;">Langkah 2 — Impor Survei dari Spreadsheet</h3>' +
          '<div class="form-group">' +
            '<label class="form-label">URL Google Spreadsheet atau Spreadsheet ID survei:</label>' +
            '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
              '<input type="text" id="impSvUrlInput" class="form-control" style="flex:1;" placeholder="https://docs.google.com/spreadsheets/d/1xyz.../edit">' +
              '<button type="button" class="btn btn-primary" onclick="AdminApp.inspectSurveySourceSheet()">Baca Tab Spreadsheet</button>' +
            '</div>' +
          '</div>' +
          '<div id="impSvOptionsBox" class="hidden" style="border-top:1px solid #e2e8f0;padding-top:16px;margin-top:16px;">' +
            '<div class="filter-bar-grid">' +
              '<div><label class="form-sublabel">Pilih Tab Sumber:</label><select id="impSvSheetSelect" class="form-control"></select></div>' +
              '<div><label class="form-sublabel">Jika Nomor Survei Sudah Ada:</label>' +
                '<select id="impSvDuplicateMode" class="form-control">' +
                  '<option value="UPDATE">Perbarui pertanyaan lama</option>' +
                  '<option value="SKIP">Lewati (pertahankan yang lama)</option>' +
                '</select>' +
              '</div>' +
              '<div style="display:flex;align-items:flex-end;"><button type="button" class="btn btn-warning btn-block" onclick="AdminApp.previewSurveyBeforeImport()">Pratinjau &amp; Periksa</button></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div id="impSvPreviewResultBox"></div>';
    },

    copyTextareaToClipboard_: function(textareaId) {
      var ta = document.getElementById(textareaId);
      if (!ta || !ta.value) return;
      var fallbackCopy = function() {
        ta.removeAttribute('readonly');
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        var done = false;
        try { done = document.execCommand('copy'); } catch (e) { done = false; }
        ta.setAttribute('readonly', 'readonly');
        if (done) UIToast.show('Prompt disalin. Tempel ke ChatGPT / Gemini / Claude.', 'success');
        else UIModal.info('Salin Manual', 'Browser menolak salin otomatis. Teks prompt sudah diblok, tekan Ctrl+C (atau tahan lalu pilih Salin di HP).');
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(ta.value).then(function() {
          UIToast.show('Prompt disalin. Tempel ke ChatGPT / Gemini / Claude.', 'success');
        }, fallbackCopy);
      } else {
        fallbackCopy();
      }
    },

    createSurveyTemplateNow: function() {
      this.withTemplateToken_('SURVEI', function(token) { AdminApp.createSurveyTemplateWithToken_(token); });
    },

    createSurveyTemplateWithToken_: function(token) {
      UILoader.show('Membuat Template Survei...', 'Menyiapkan tab SURVEI, CONTOH, PETUNJUK, dan PROMPT_AI');
      callServerRpc('createSurveyTemplateSpreadsheet', [AppState.adminSessionToken, token])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Gagal Membuat Template', (res && res.message) || 'Error');
            return;
          }
          var box = document.getElementById('impSvTemplateLinkBox');
          if (box) box.innerHTML = '<a class="btn btn-outline btn-sm" href="' + escapeHtmlClient(res.url) + '" target="_blank" rel="noopener">Buka Template: ' + escapeHtmlClient(res.name) + '</a>';
          var urlInput = document.getElementById('impSvUrlInput');
          if (urlInput && !urlInput.value) urlInput.value = res.url;
          UIToast.show('Template survei berhasil dibuat. URL sudah diisikan ke Langkah 2.', 'success');
        });
    },

    generateSurveyAiPromptNow: function() {
      callServerRpc('getSurveyAiPrompt', [AppState.adminSessionToken, {
        kategori: document.getElementById('aiSvKategori').value,
        tema: document.getElementById('aiSvTema').value.trim(),
        jumlah: document.getElementById('aiSvJumlah').value || '15',
        jenisRespon: document.getElementById('aiSvJenis').value,
        jumlahPgk: document.getElementById('aiSvPgk').value || '0',
        jumlahPilihan: document.getElementById('aiSvPilihan').value,
        nomorAwal: document.getElementById('aiSvStart').value
      }]).then(function(res) {
        if (!res || !res.ok) {
          UIModal.warning('Gagal Membuat Prompt', (res && res.message) || 'Error');
          return;
        }
        document.getElementById('aiSvPromptText').value = res.prompt;
        document.getElementById('aiSvPromptBox').classList.remove('hidden');
      });
    },

    inspectSurveySourceSheet: function() {
      var urlOrId = document.getElementById('impSvUrlInput').value.trim();
      if (!urlOrId) {
        UIModal.warning('URL Kosong', 'Masukkan URL atau Spreadsheet ID survei terlebih dahulu.');
        return;
      }
      UILoader.show('Membaca Spreadsheet Survei...', 'Memeriksa daftar tab');
      callServerRpc('inspectExternalSpreadsheet', [AppState.adminSessionToken, urlOrId])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Gagal Membaca Spreadsheet', (res && res.message) || 'Error');
            return;
          }
          var sel = document.getElementById('impSvSheetSelect');
          var html = '';
          var preferred = '';
          for (var i = 0; i < res.sheets.length; i++) {
            var nm = res.sheets[i].sheetName;
            if (!preferred && String(nm).toUpperCase() === 'SURVEI') preferred = nm;
            html += '<option value="' + escapeHtmlClient(nm) + '">' + escapeHtmlClient(nm) + ' (' + res.sheets[i].rowCount + ' baris)</option>';
          }
          sel.innerHTML = html;
          if (preferred) sel.value = preferred;
          document.getElementById('impSvOptionsBox').classList.remove('hidden');
        });
    },

    getSurveyImportParams_: function() {
      return {
        urlOrId: document.getElementById('impSvUrlInput').value.trim(),
        sheetName: document.getElementById('impSvSheetSelect').value,
        duplicateMode: document.getElementById('impSvDuplicateMode').value
      };
    },

    previewSurveyBeforeImport: function() {
      UILoader.show('Memeriksa Survei...', 'Mengecek pilihan dan jawaban terbaik');
      callServerRpc('previewSurveyImport', [AppState.adminSessionToken, this.getSurveyImportParams_()])
        .then(function(res) {
          UILoader.hide();
          var box = document.getElementById('impSvPreviewResultBox');
          if (!res || !res.ok) {
            box.innerHTML = '<div class="card"><div class="inline-alert inline-alert-danger">' + escapeHtmlClient((res && res.message) || 'Gagal pratinjau') + '</div></div>';
            return;
          }
          var a = res.analysis;
          if (!a.mappingComplete) {
            box.innerHTML = '<div class="card"><div class="inline-alert inline-alert-danger">' + escapeHtmlClient(a.message) + '</div></div>';
            return;
          }
          var opLabel = function(op) {
            if (op === 'PERBARUI') return '<span class="q-type-chip" style="background:#dbeafe;color:#1e40af;">Perbarui</span>';
            if (op === 'LEWATI') return '<span class="q-type-chip" style="background:#f1f5f9;color:#475569;">Lewati</span>';
            return '<span class="q-type-chip" style="background:#dcfce7;color:#166534;">Baru</span>';
          };
          var badHtml = '';
          for (var b = 0; b < (a.invalidDetails || []).length; b++) {
            var br = a.invalidDetails[b];
            badHtml += '<tr><td><strong>' + br.rowNumber + '</strong></td><td>#' + escapeHtmlClient(br.urutanSoal) + '</td><td>' + escapeHtmlClient(br.pertanyaanRingkas) + '</td><td style="color:#dc2626;">' + escapeHtmlClient(br.errors.join(' • ')) + '</td></tr>';
          }
          var okHtml = '';
          for (var i = 0; i < (a.previewRows || []).length; i++) {
            var r = a.previewRows[i];
            okHtml += '<tr>' +
              '<td>' + r.rowNumber + '</td>' +
              '<td>#' + escapeHtmlClient(r.urutanSoal) + '<div class="text-muted" style="font-size:0.75rem;">' + escapeHtmlClient(r.kategoriSurvei) + '</div></td>' +
              '<td>' + escapeHtmlClient(AdminApp.formatSurveyTypeLabel(r.jenisRespon)) + '</td>' +
              '<td>' + escapeHtmlClient(r.pertanyaanRingkas) + '<div class="text-muted" style="font-size:0.75rem;">' + escapeHtmlClient(r.opsiRingkas) + '</div></td>' +
              '<td><strong style="color:#16a34a;">' + escapeHtmlClient(String(r.jawabanTerbaik || '').split('|').join('-')) + '</strong></td>' +
              '<td>' + opLabel(r.operation) + '</td>' +
            '</tr>';
          }
          var importable = a.insertCount + a.updateCount;
          box.innerHTML =
            '<div class="card">' +
              '<div class="section-top-bar">' +
                '<div>' +
                  '<h3 class="section-heading">Hasil Pemeriksaan: ' + escapeHtmlClient(a.spreadsheetTitle) + ' (tab ' + escapeHtmlClient(a.sheetName) + ')</h3>' +
                  '<p class="text-muted">Terbaca: <strong>' + a.totalRows + '</strong> • Baru: <strong style="color:#16a34a;">' + a.insertCount + '</strong> • Diperbarui: <strong style="color:#1d4ed8;">' + a.updateCount + '</strong> • Dilewati: <strong>' + a.skipCount + '</strong> • Perlu diperbaiki: <strong style="color:#dc2626;">' + a.invalidCount + '</strong></p>' +
                '</div>' +
                '<button type="button" class="btn btn-success btn-lg" ' + (importable === 0 ? 'disabled' : '') + ' onclick="AdminApp.executeSurveyImportNow()">Impor ' + importable + ' Pertanyaan</button>' +
              '</div>' +
              (a.invalidCount > 0
                ? '<div class="inline-alert inline-alert-danger">Ada ' + a.invalidCount + ' baris yang belum sesuai dan tidak akan diimpor. Perbaiki lalu Pratinjau lagi, atau lanjutkan impor baris yang sudah benar.</div>'
                : '<div class="inline-alert inline-alert-info">Semua baris sudah sesuai format. Siap diimpor.</div>') +
              (badHtml
                ? '<h4 style="margin:14px 0 8px;color:#dc2626;">Baris yang Perlu Diperbaiki</h4><div class="table-responsive"><table class="data-table"><thead><tr><th>Baris</th><th>No</th><th>Pertanyaan</th><th>Yang Perlu Diperbaiki</th></tr></thead><tbody>' + badHtml + '</tbody></table></div>'
                : '') +
              (okHtml
                ? '<h4 style="margin:14px 0 8px;">Contoh yang Siap Diimpor (maks. 15)</h4><div class="table-responsive"><table class="data-table"><thead><tr><th>Baris</th><th>No</th><th>Jenis</th><th>Pertanyaan &amp; Pilihan</th><th>Jawaban Terbaik</th><th>Aksi</th></tr></thead><tbody>' + okHtml + '</tbody></table></div>'
                : '') +
            '</div>';
        });
    },

    executeSurveyImportNow: function() {
      UILoader.show('Mengimpor Survei...', 'Menyimpan pertanyaan ke Bank Survei');
      callServerRpc('importSurveyFromSheet', [AppState.adminSessionToken, this.getSurveyImportParams_()])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Gagal Mengimpor Survei', (res && res.message) || 'Error');
            return;
          }
          var rp = res.report;
          UIModal.info('Impor Survei Berhasil',
            'Pertanyaan baru: ' + rp.insertedCount + '\nDiperbarui: ' + rp.updatedCount + '\nDilewati: ' + rp.skippedCount + '\nBaris belum sesuai (tidak diimpor): ' + rp.failedCount +
            '\n\nCek hasilnya di menu Bank Soal → Bank Survei.');
          document.getElementById('impSvPreviewResultBox').innerHTML = '';
        });
    },

    // Minta token via email -> admin memasukkan token -> template dibuat
    withTemplateToken_: function(kind, onToken) {
      UILoader.show('Mengirim Token...', 'Token dikirim ke email');
      callServerRpc('requestTemplateCreationToken', [AppState.adminSessionToken, kind])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.warning('Token Belum Terkirim', (res && res.message) || 'Error');
            return;
          }
          UIModal.show({
            type: 'info',
            title: 'Masukkan Token dari Email',
            message: res.message + '\n\nToken berlaku 10 menit dan hanya bisa dipakai sekali.',
            requireInput: true,
            inputLabel: 'Token 6 angka:',
            inputPlaceholder: 'Contoh: 482915',
            confirmText: 'Buat Template',
            cancelText: 'Batal',
            onConfirm: function(val) { onToken(String(val || '').trim()); }
          });
        });
    },

    createQuestionTemplateNow: function() {
      this.withTemplateToken_('SOAL', function(token) { AdminApp.createQuestionTemplateWithToken_(token); });
    },

    createQuestionTemplateWithToken_: function(token) {
      UILoader.show('Membuat Template Bank Soal...', 'Menyiapkan tab SOAL, CONTOH, PETUNJUK, dan PROMPT_AI');
      callServerRpc('createQuestionTemplateSpreadsheet', [AppState.adminSessionToken, token])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Gagal Membuat Template', (res && res.message) || 'Error');
            return;
          }
          var box = document.getElementById('impQTemplateLinkBox');
          if (box) {
            box.innerHTML = '<a class="btn btn-outline btn-sm" href="' + escapeHtmlClient(res.url) + '" target="_blank" rel="noopener">Buka Template: ' + escapeHtmlClient(res.name) + '</a>';
          }
          var urlInput = document.getElementById('impQUrlInput');
          if (urlInput && !urlInput.value) urlInput.value = res.url;
          UIToast.show('Template berhasil dibuat di Google Drive. URL sudah diisikan ke Langkah 2.', 'success');
        });
    },

    applyAiPromptPreset: function(part) {
      // Angka 0 dibiarkan kosong (hanya tampil samar sebagai placeholder) agar guru langsung bisa mengetik
      var set = function(id, v) { var el = document.getElementById(id); if (el) el.value = (v === 0 && el.classList.contains('num-ghost')) ? '' : v; };
      if (part === 1) { set('aiPromptPg', 10); set('aiPromptPgk', 0); set('aiPromptKat', 0); set('aiPromptStart', 1); }
      if (part === 2) { set('aiPromptPg', 10); set('aiPromptPgk', 0); set('aiPromptKat', 0); set('aiPromptStart', 11); }
      if (part === 3) { set('aiPromptPg', 0); set('aiPromptPgk', 5); set('aiPromptKat', 5); set('aiPromptStart', 21); }
      this.generateAiPromptNow();
    },

    generateAiPromptNow: function() {
      var opts = {
        mataPelajaran: document.getElementById('aiPromptSubject').value,
        namaPaket: document.getElementById('aiPromptPkg').value.trim(),
        materi: document.getElementById('aiPromptMateri').value.trim(),
        jumlahPg: document.getElementById('aiPromptPg').value || '0',
        jumlahPgk: document.getElementById('aiPromptPgk').value || '0',
        jumlahKategori: document.getElementById('aiPromptKat').value || '0',
        nomorAwal: document.getElementById('aiPromptStart').value
      };
      callServerRpc('getQuestionAiPrompt', [AppState.adminSessionToken, opts])
        .then(function(res) {
          if (!res || !res.ok) {
            UIModal.warning('Gagal Membuat Prompt', (res && res.message) || 'Error');
            return;
          }
          document.getElementById('aiPromptText').value = res.prompt;
          document.getElementById('aiPromptResultBox').classList.remove('hidden');
        });
    },

    copyAiPromptText: function() {
      this.copyTextareaToClipboard_('aiPromptText');
    },

    inspectQuestionSourceSheet: function() {
      var urlOrId = document.getElementById('impQUrlInput').value.trim();
      if (!urlOrId) {
        UIModal.warning('URL Kosong', 'Masukkan URL atau Spreadsheet ID bank soal terlebih dahulu.');
        return;
      }

      UILoader.show('Membaca Spreadsheet Bank Soal...', 'Memeriksa daftar tab');
      callServerRpc('inspectExternalSpreadsheet', [AppState.adminSessionToken, urlOrId])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Gagal Membaca Spreadsheet', (res && res.message) || 'Error');
            return;
          }
          var sel = document.getElementById('impQSheetSelect');
          var html = '';
          var preferred = '';
          for (var i = 0; i < res.sheets.length; i++) {
            var nm = res.sheets[i].sheetName;
            if (!preferred && String(nm).toUpperCase() === 'SOAL') preferred = nm;
            html += '<option value="' + escapeHtmlClient(nm) + '">' + escapeHtmlClient(nm) + ' (' + res.sheets[i].rowCount + ' baris)</option>';
          }
          sel.innerHTML = html;
          if (preferred) sel.value = preferred;
          document.getElementById('impQOptionsBox').classList.remove('hidden');
        });
    },

    getQuestionImportParams_: function() {
      return {
        urlOrId: document.getElementById('impQUrlInput').value.trim(),
        sheetName: document.getElementById('impQSheetSelect').value,
        targetSubject: document.getElementById('impQTargetSubject').value,
        defaultPackage: document.getElementById('impQDefaultPkg').value.trim() || 'Paket A',
        duplicateMode: document.getElementById('impQDuplicateMode').value,
        filterPackage: 'ALL'
      };
    },

    formatImportTypeLabel_: function(t) {
      if (t === 'PGK_MCMA') return 'PG Kompleks';
      if (t === 'PGK_KATEGORI') return 'PG Kategori';
      return 'PG';
    },

    previewQuestionsBeforeImport: function() {
      var params = this.getQuestionImportParams_();

      UILoader.show('Memeriksa Soal...', 'Mengecek jenis soal, pilihan jawaban, dan kunci');
      callServerRpc('previewQuestionImport', [AppState.adminSessionToken, params])
        .then(function(res) {
          UILoader.hide();
          var box = document.getElementById('impQPreviewResultBox');
          if (!res || !res.ok) {
            box.innerHTML = '<div class="card"><div class="inline-alert inline-alert-danger">' + escapeHtmlClient((res && res.message) || 'Gagal pratinjau') + '</div></div>';
            return;
          }

          var a = res.analysis;
          if (!a.mappingComplete) {
            box.innerHTML = '<div class="card"><div class="inline-alert inline-alert-danger">' + escapeHtmlClient(a.message) + '</div>' +
              '<p class="text-muted">Judul kolom yang terbaca: ' + escapeHtmlClient((a.headers || []).join(' | ')) + '</p></div>';
            return;
          }

          var typeLabel = AdminApp.formatImportTypeLabel_;
          var opLabel = function(op) {
            if (op === 'PERBARUI') return '<span class="q-type-chip" style="background:#dbeafe;color:#1e40af;">Perbarui</span>';
            if (op === 'LEWATI') return '<span class="q-type-chip" style="background:#f1f5f9;color:#475569;">Lewati</span>';
            return '<span class="q-type-chip" style="background:#dcfce7;color:#166534;">Baru</span>';
          };

          // Ringkasan per paket
          var pkgHtml = '';
          var groups = a.packageGroups || {};
          var gKeys = Object.keys(groups);
          for (var g = 0; g < gKeys.length; g++) {
            var pg = groups[gKeys[g]];
            pkgHtml += '<tr>' +
              '<td><strong>' + escapeHtmlClient(subjLabel(pg.mataPelajaran)) + '</strong></td>' +
              '<td>' + escapeHtmlClient(pg.namaPaket) + '</td>' +
              '<td>' + pg.PG_TUNGGAL + '</td><td>' + pg.PGK_MCMA + '</td><td>' + pg.PGK_KATEGORI + '</td>' +
              '<td style="color:' + (pg.invalid ? '#dc2626' : '#64748b') + ';">' + pg.invalid + '</td>' +
              '<td style="font-size:0.8rem;color:' + (pg.compositionOk ? '#16a34a' : '#92400e') + ';">' + escapeHtmlClient(pg.compositionNote) + '</td>' +
            '</tr>';
          }

          // Baris bermasalah
          var badHtml = '';
          for (var b = 0; b < (a.invalidDetails || []).length; b++) {
            var br = a.invalidDetails[b];
            badHtml += '<tr>' +
              '<td><strong>' + br.rowNumber + '</strong></td>' +
              '<td>' + escapeHtmlClient(subjLabel(br.mataPelajaran)) + ' — ' + escapeHtmlClient(br.namaPaket) + ' #' + escapeHtmlClient(br.urutanSoal) + '</td>' +
              '<td>' + escapeHtmlClient(br.pertanyaanRingkas) + '</td>' +
              '<td style="color:#dc2626;">' + escapeHtmlClient(br.errors.join(' • ')) + '</td>' +
            '</tr>';
          }

          // Peringatan
          var warnHtml = '';
          for (var w = 0; w < (a.warningDetails || []).length; w++) {
            var wr = a.warningDetails[w];
            warnHtml += '<li>Baris ' + wr.rowNumber + ': ' + escapeHtmlClient(wr.warnings.join(' ')) + '</li>';
          }

          // Contoh baris valid
          var okHtml = '';
          for (var i = 0; i < (a.previewRows || []).length; i++) {
            var r = a.previewRows[i];
            okHtml += '<tr>' +
              '<td>' + r.rowNumber + '</td>' +
              '<td>' + escapeHtmlClient(subjLabel(r.mataPelajaran)) + ' — ' + escapeHtmlClient(r.namaPaket) + ' #' + escapeHtmlClient(r.urutanSoal) + '</td>' +
              '<td>' + escapeHtmlClient(typeLabel(r.jenisSoal)) + '</td>' +
              '<td>' + escapeHtmlClient(r.pertanyaanRingkas) + '</td>' +
              '<td><strong style="color:#16a34a;">' + escapeHtmlClient(r.kunciJawaban) + '</strong></td>' +
              '<td>' + opLabel(r.operation) + '</td>' +
            '</tr>';
          }

          var importable = a.insertCount + a.updateCount;

          box.innerHTML =
            '<div class="card">' +
              '<div class="section-top-bar">' +
                '<div>' +
                  '<h3 class="section-heading">Hasil Pemeriksaan: ' + escapeHtmlClient(a.spreadsheetTitle) + ' (tab ' + escapeHtmlClient(a.sheetName) + ')</h3>' +
                  '<p class="text-muted">Soal terbaca: <strong>' + a.totalRows + '</strong> • ' +
                    'Siap ditambahkan: <strong style="color:#16a34a;">' + a.insertCount + '</strong> • ' +
                    'Memperbarui soal lama: <strong style="color:#1d4ed8;">' + a.updateCount + '</strong> • ' +
                    'Dilewati: <strong>' + a.skipCount + '</strong> • ' +
                    'Perlu diperbaiki: <strong style="color:#dc2626;">' + a.invalidCount + '</strong></p>' +
                '</div>' +
                '<button type="button" class="btn btn-success btn-lg" ' + (importable === 0 ? 'disabled' : '') + ' onclick="AdminApp.executeQuestionImportNow()">Impor ' + importable + ' Soal</button>' +
              '</div>' +

              (a.invalidCount > 0
                ? '<div class="inline-alert inline-alert-danger">Ada ' + a.invalidCount + ' baris yang belum sesuai dan <strong>tidak akan diimpor</strong>. Perbaiki di spreadsheet lalu klik Pratinjau lagi, atau lanjutkan impor untuk baris yang sudah benar saja.</div>'
                : '<div class="inline-alert inline-alert-info">Semua baris sudah sesuai format. Siap diimpor.</div>') +

              '<h4 style="margin:14px 0 8px;">Ringkasan per Paket</h4>' +
              '<div class="table-responsive"><table class="data-table">' +
                '<thead><tr><th>Mapel</th><th>Paket</th><th>PG</th><th>PG Kompleks</th><th>PG Kategori</th><th>Bermasalah</th><th>Catatan Komposisi</th></tr></thead>' +
                '<tbody>' + (pkgHtml || '<tr><td colspan="7">-</td></tr>') + '</tbody>' +
              '</table></div>' +

              (badHtml
                ? '<h4 style="margin:16px 0 8px;color:#dc2626;">Baris yang Perlu Diperbaiki</h4>' +
                  '<div class="table-responsive"><table class="data-table">' +
                    '<thead><tr><th>Baris</th><th>Paket &amp; No</th><th>Pertanyaan</th><th>Yang Perlu Diperbaiki</th></tr></thead>' +
                    '<tbody>' + badHtml + '</tbody>' +
                  '</table></div>'
                : '') +

              (warnHtml
                ? '<div class="inline-alert inline-alert-info" style="margin-top:12px;"><strong>Perlu dicek (tetap bisa diimpor):</strong><ul style="margin:6px 0 0 18px;padding:0;">' + warnHtml + '</ul></div>'
                : '') +

              (okHtml
                ? '<h4 style="margin:16px 0 8px;">Contoh Soal yang Siap Diimpor (maks. 15)</h4>' +
                  '<div class="table-responsive"><table class="data-table">' +
                    '<thead><tr><th>Baris</th><th>Paket &amp; No</th><th>Jenis</th><th>Pertanyaan</th><th>Kunci</th><th>Aksi</th></tr></thead>' +
                    '<tbody>' + okHtml + '</tbody>' +
                  '</table></div>'
                : '') +
            '</div>';
        });
    },

    executeQuestionImportNow: function() {
      var params = this.getQuestionImportParams_();

      UILoader.show('Mengimpor Bank Soal...', 'Menyimpan soal ke database dan menyiapkan paket');
      callServerRpc('importQuestionsFromSheet', [AppState.adminSessionToken, params])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Gagal Mengimpor Soal', (res && res.message) || 'Error');
            return;
          }
          var rp = res.report;
          UIModal.info(
            'Impor Bank Soal Berhasil',
            'Soal baru: ' + rp.insertedCount + '\nSoal diperbarui: ' + rp.updatedCount + '\nDilewati: ' + rp.skippedCount + '\nBaris belum sesuai (tidak diimpor): ' + rp.failedCount +
            '\n\nPaket baru berstatus DRAFT. Buka menu "Paket Ujian" untuk memeriksa komposisi 20 PG + 5 PG Kompleks + 5 PG Kategori lalu aktifkan paket.'
          );
          document.getElementById('impQPreviewResultBox').innerHTML = '';
        });
    },

    /* ========================================================================
       MENU 6: PAKET UJIAN & VALIDASI KOMPOSISI WAJIB 20 + 5 + 5
       ======================================================================== */
    renderPaketUjianTab: function() {
      var container = document.getElementById('adminMainContent');
      UILoader.show('Memeriksa Komposisi Paket Ujian...', 'Memvalidasi syarat 20 PG + 5 PGK MCMA + 5 PGK Kategori');

      callServerRpc('getAvailablePackages', [AppState.adminSessionToken, ''])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Gagal Memuat Paket', (res && res.message) || 'Error');
            return;
          }

          AdminApp.cachedPackages = res.packages || [];
          var rowsHtml = '';

          for (var i = 0; i < AdminApp.cachedPackages.length; i++) {
            var p = AdminApp.cachedPackages[i];
            var comp = p.composition || { valid: false, counts: { total: 0, PG_TUNGGAL: 0, PGK_MCMA: 0, PGK_KATEGORI: 0 }, message: '' };
            var isAktif = (p.statusPaket === 'AKTIF');

            rowsHtml += '<tr>' +
              '<td><strong>' + escapeHtmlClient(subjLabel(p.mataPelajaran)) + '</strong></td>' +
              '<td><strong>' + escapeHtmlClient(p.namaPaket) + '</strong> (v' + escapeHtmlClient(p.versiPaket) + ')</td>' +
              '<td>' +
                'Total: <strong>' + comp.counts.total + '/30</strong> ' +
                '(PG: ' + comp.counts.PG_TUNGGAL + '/20, MCMA: ' + comp.counts.PGK_MCMA + '/5, Kategori: ' + comp.counts.PGK_KATEGORI + '/5)' +
                '<div class="text-muted" style="font-size:0.78rem;color:' + (comp.valid ? '#16a34a' : '#dc2626') + ';">' + escapeHtmlClient(comp.message) + '</div>' +
              '</td>' +
              '<td><span class="q-type-chip" style="background:' + (isAktif ? '#dcfce7;color:#166534;' : '#fef3c7;color:#92400e;') + '">' + escapeHtmlClient(p.statusPaket) + '</span></td>' +
              '<td style="white-space:nowrap;">' +
                (isAktif
                  ? '<button type="button" class="btn btn-warning btn-sm" onclick="AdminApp.changePackageStatus(\'' + p.paketId + '\', \'DEACTIVATE\')">Nonaktifkan (Draft)</button> '
                  : '<button type="button" class="btn btn-success btn-sm" onclick="AdminApp.changePackageStatus(\'' + p.paketId + '\', \'ACTIVATE\')">Terbitkan / Aktifkan</button> ') +
                '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.openPreviewForPackage(\'' + p.paketId + '\')">Pratinjau</button> ' +
                '<button type="button" class="btn btn-outline btn-sm" onclick="AdminApp.promptRecalculatePackageScores(\'' + escapeHtmlClient(p.mataPelajaran) + '\', \'' + escapeHtmlClient(p.namaPaket) + '\')">Hitung Ulang Nilai</button> ' +
                '<button type="button" class="btn btn-danger btn-sm" onclick="AdminApp.deletePackage_(\'' + p.paketId + '\', ' + i + ')">Hapus Paket</button>' +
              '</td>' +
            '</tr>';
          }

          container.innerHTML =
            '<div class="section-top-bar">' +
              '<div>' +
                '<h2 class="page-title">Manajemen Paket Ujian Inti (Segmen 2)</h2>' +
                '<p class="text-muted">Setiap Paket Soal Inti wajib memiliki tepat <strong>20 PG Tunggal, 5 PGK MCMA, dan 5 PGK Kategori (Total 30 Soal)</strong> sebelum dapat diaktifkan.</p>' +
              '</div>' +
            '</div>' +

            '<div class="card mb-12">' +
              '<h4 style="margin:0 0 10px;">Tambah Paket Ujian Baru</h4>' +
              '<div class="filter-bar-grid">' +
                '<select id="newPkgSubject" class="form-control">' +
                  '<option value="Matematika">Numerasi (Matematika)</option>' +
                  '<option value="Bahasa Indonesia">Literasi (Bahasa Indonesia)</option>' +
                '</select>' +
                '<input type="text" id="newPkgName" class="form-control" placeholder="Nama Paket (Contoh: Paket B, Paket C)">' +
                '<input type="text" id="newPkgDesc" class="form-control" placeholder="Deskripsi singkat paket">' +
                '<button type="button" class="btn btn-primary" onclick="AdminApp.createNewPackage()">+ Buat Paket Baru</button>' +
              '</div>' +
            '</div>' +

            '<div class="card">' +
              '<div class="table-responsive">' +
                '<table class="data-table">' +
                  '<thead><tr><th>Mata Pelajaran</th><th>Nama Paket</th><th>Komposisi Soal (Wajib 20+5+5)</th><th>Status</th><th>Aksi</th></tr></thead>' +
                  '<tbody>' + (rowsHtml || '<tr><td colspan="5">Belum ada paket terdaftar.</td></tr>') + '</tbody>' +
                '</table>' +
              '</div>' +
            '</div>';
        });
    },

    createNewPackage: function() {
      var subj = document.getElementById('newPkgSubject').value;
      var name = document.getElementById('newPkgName').value.trim();
      var desc = document.getElementById('newPkgDesc').value.trim();
      if (!name) {
        UIModal.warning('Nama Paket Kosong', 'Masukkan nama paket terlebih dahulu (misal: Paket B).');
        return;
      }

      callServerRpc('managePackage', [AppState.adminSessionToken, 'CREATE', {
        mataPelajaran: subj,
        namaPaket: name,
        deskripsi: desc
      }]).then(function(res) {
        if (!res || !res.ok) {
          UIModal.warning('Gagal Membuat Paket', (res && res.message) || 'Error');
          return;
        }
        UIToast.show(res.message, 'success');
        AdminApp.renderPaketUjianTab();
      });
    },

    deletePackage_: function(paketId, idx) {
      var p = (AdminApp.cachedPackages || [])[idx] || {};
      var label = (p.namaPaket || 'Paket') + ' (' + subjLabel(p.mataPelajaran) + ')';
      var total = (p.composition && p.composition.counts) ? p.composition.counts.total : 0;
      UIModal.show({
        type: 'danger',
        title: 'Hapus ' + label,
        message: 'Paket ini beserta ' + total + ' soal di dalamnya akan dihapus permanen dari bank soal.\n' +
          'Nilai dan riwayat ujian siswa yang sudah ada tetap aman.\n\n' +
          'Ingin menyimpan soalnya? Batalkan dulu, lalu pindahkan soal ke paket lain lewat Bank Soal (Edit → ganti nama paket).\n\n' +
          'Ketik HAPUS untuk melanjutkan.',
        requireInput: true,
        inputLabel: 'Ketik HAPUS:',
        inputPlaceholder: 'HAPUS',
        confirmText: 'Hapus Paket & Soalnya',
        cancelText: 'Batal',
        onConfirm: function(val) {
          UILoader.show('Menghapus Paket...', label);
          callServerRpc('managePackage', [AppState.adminSessionToken, 'DELETE', { paketId: paketId, deleteQuestions: true, confirmText: val }])
            .then(function(res) {
              UILoader.hide();
              if (!res || !res.ok) {
                UIModal.warning('Gagal Menghapus Paket', (res && res.message) || 'Error');
                return;
              }
              UIToast.show(res.message, 'success', 5000);
              AdminApp.renderPaketUjianTab();
            });
        }
      });
    },

    changePackageStatus: function(paketId, action) {
      UILoader.show('Memvalidasi Paket...', 'Memeriksa kelengkapan 30 soal');
      callServerRpc('managePackage', [AppState.adminSessionToken, action, { paketId: paketId }])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.warning('Paket Belum Dapat Diaktifkan', (res && res.message) || 'Komposisi soal belum memenuhi syarat 20+5+5.');
            return;
          }
          UIToast.show(res.message, 'success');
          AdminApp.renderPaketUjianTab();
        });
    },

    promptRecalculatePackageScores: function(mataPelajaran, namaPaket) {
      UIModal.promptReason(
        'Hitung Ulang Nilai Peserta (' + namaPaket + ' - ' + subjLabel(mataPelajaran) + ')',
        'Fitur ini akan menilai ulang seluruh hasil ujian peserta yang telah menyelesaikan ' + namaPaket + ' (' + mataPelajaran + ') berdasarkan kunci jawaban terbaru di Bank Soal dan mencatat riwayat perubahannya ke Audit Admin.',
        'Hitung Ulang Sekarang',
        function(alasan) {
          UILoader.show('Menghitung Ulang Nilai Peserta...', 'Memperbarui skor dan mencatat Audit Admin');
          callServerRpc('updateScoring', [AppState.adminSessionToken, {
            mode: 'RECALCULATE_BY_PACKAGE_KEY',
            mataPelajaran: mataPelajaran,
            namaPaket: namaPaket,
            alasan: alasan
          }]).then(function(res) {
            UILoader.hide();
            if (!res || !res.ok) {
              UIModal.danger('Gagal Hitung Ulang', (res && res.message) || 'Error');
              return;
            }
            UIModal.info('Hitung Ulang Selesai', res.message);
          });
        }
      );
    },

    openPreviewForPackage: function(paketId) {
      this.openTab('TAB_PRATINJAU');
      setTimeout(function() {
        AdminApp.loadPackagePreviewData(paketId);
      }, 150);
    },

    /* ========================================================================
       MENU 7: MODE PRATINJAU SOAL ADMIN (SOAL INTI & SOAL SURVEI)
       ======================================================================== */
    previewMode: 'INTI',
    previewShowKeys: true,
    previewFontScale: 'md',
    surveyPreviewAllItems: [],
    surveyPreviewFiltered: [],
    surveyPreviewIndex: 0,
    surveyPreviewFilter: { kategori: '', jenis: '', status: 'AKTIF' },

    renderPratinjauTab: function(initialMode) {
      if (initialMode === 'INTI' || initialMode === 'SURVEI') {
        this.previewMode = initialMode;
      }
      var container = document.getElementById('adminMainContent');
      var isSurvey = (this.previewMode === 'SURVEI');

      container.innerHTML =
        '<div class="section-top-bar">' +
          '<div>' +
            '<h2 class="page-title">Mode Pratinjau Soal (Simulasi Tampilan Siswa)</h2>' +
            '<p class="text-muted">Periksa tampilan Soal Inti (Segmen 2) dan Soal Survei (Segmen 3) persis seperti tampilan siswa tanpa membuat data hasil ujian.</p>' +
          '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="btn ' + (!isSurvey ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="AdminApp.switchPreviewMode_(\'INTI\')">📘 Pratinjau Soal Inti</button>' +
            '<button type="button" class="btn ' + (isSurvey ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="AdminApp.switchPreviewMode_(\'SURVEI\')">💬 Pratinjau Soal Survei</button>' +
            '<button type="button" id="previewToggleKeyBtn" class="btn btn-outline btn-sm" onclick="AdminApp.togglePreviewKeyVisibility_()">' +
              (this.previewShowKeys ? '🙈 Sembunyikan Kunci (Mode Siswa)' : '👁️ Tampilkan Kunci (Mode Guru)') +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div id="adminPreviewControlBar" class="card mb-12"><p class="text-muted">Memuat pilihan pratinjau...</p></div>' +
        '<div id="adminPreviewStage"></div>';

      if (isSurvey) this.loadSurveyPreviewData_();
      else this.loadCorePreviewSelector_();
    },

    switchPreviewMode_: function(mode) {
      this.previewMode = (mode === 'SURVEI') ? 'SURVEI' : 'INTI';
      this.renderPratinjauTab(this.previewMode);
    },

    togglePreviewKeyVisibility_: function() {
      this.previewShowKeys = !this.previewShowKeys;
      var btn = document.getElementById('previewToggleKeyBtn');
      if (btn) {
        btn.textContent = this.previewShowKeys
          ? '🙈 Sembunyikan Kunci (Mode Siswa)'
          : '👁️ Tampilkan Kunci (Mode Guru)';
      }
      if (this.previewMode === 'SURVEI') this.renderCurrentSurveyPreview_();
      else if (this.currentPreviewData) this.renderCurrentPreviewQuestion();
    },

    setPreviewFontSize_: function(scale) {
      this.previewFontScale = scale || 'md';
      var card = document.getElementById('adminPreviewQuestionCard');
      if (card) card.className = 'card question-card font-scale-' + this.previewFontScale;
    },

    formatPreviewStimulus_: function(rawText) {
      return String(rawText || '')
        .replace(/\s*¶\s*/g, '\n\n')
        .replace(/(^|[^:\/])\s*\/\/\s*(?!\/)/g, function(m, pre) { return pre + '\n\n'; });
    },

    /* ---------- BAGIAN A: PRATINJAU SOAL INTI (SEGMEN 2) ---------- */
    loadCorePreviewSelector_: function() {
      var bar = document.getElementById('adminPreviewControlBar');
      callServerRpc('getAvailablePackages', [AppState.adminSessionToken, ''])
        .then(function(res) {
          if (!bar) return;
          var pkgs = (res && res.packages) || [];
          var opts = '<option value="">-- Pilih Paket Ujian untuk Pratinjau --</option>';
          for (var i = 0; i < pkgs.length; i++) {
            opts += '<option value="' + escapeHtmlClient(pkgs[i].paketId) + '">' +
              escapeHtmlClient(subjLabel(pkgs[i].mataPelajaran) + ' — ' + pkgs[i].namaPaket + ' (' + pkgs[i].statusPaket + ')') +
              '</option>';
          }
          bar.innerHTML =
            '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">' +
              '<select id="previewPkgSelect" class="form-control" style="flex:1;">' + opts + '</select>' +
              '<button type="button" class="btn btn-primary" onclick="AdminApp.loadPackagePreviewData(document.getElementById(\'previewPkgSelect\').value)">Buka Pratinjau Paket</button>' +
            '</div>';

          if (AdminApp.currentPreviewData && AdminApp.currentPreviewData.packageInfo) {
            var sel = document.getElementById('previewPkgSelect');
            if (sel) sel.value = AdminApp.currentPreviewData.packageInfo.paketId;
            AdminApp.renderCurrentPreviewQuestion();
          }
        });
    },

    loadPackagePreviewData: function(paketId) {
      if (!paketId) {
        UIModal.warning('Pilih Paket', 'Silakan pilih paket ujian yang ingin dipratinjau.');
        return;
      }
      if (this.previewMode !== 'INTI') {
        this.previewMode = 'INTI';
        this.currentPreviewData = null;
        this.renderPratinjauTab('INTI');
      }
      var sel = document.getElementById('previewPkgSelect');
      if (sel) sel.value = paketId;

      UILoader.show('Memuat Mode Pratinjau...', 'Mengambil butir soal dan diagnostik validitas');
      callServerRpc('getAdminPackagePreview', [AppState.adminSessionToken, paketId])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Gagal Memuat Pratinjau', (res && res.message) || 'Error');
            return;
          }
          AdminApp.currentPreviewData = res;
          AdminApp.currentPreviewIndex = 0;
          var selAfter = document.getElementById('previewPkgSelect');
          if (selAfter) selAfter.value = paketId;
          AdminApp.renderCurrentPreviewQuestion();
        });
    },

    renderCurrentPreviewQuestion: function() {
      var stage = document.getElementById('adminPreviewStage');
      if (!stage) return;
      var data = this.currentPreviewData;
      if (!data || !data.questions || data.questions.length === 0) {
        stage.innerHTML = '<div class="card"><p class="text-muted">Paket ini belum memiliki butir soal aktif.</p></div>';
        return;
      }

      var idx = this.currentPreviewIndex;
      var q = data.questions[idx];
      var total = data.questions.length;
      var showKeys = this.previewShowKeys;

      var numBtns = '';
      for (var i = 0; i < total; i++) {
        var item = data.questions[i];
        numBtns += '<button type="button" class="q-grid-btn ' + (i === idx ? 'current' : (item.valid ? 'answered' : 'doubt')) + '" onclick="AdminApp.currentPreviewIndex=' + i + ';AdminApp.renderCurrentPreviewQuestion();">' + item.urutanSoal + '</button>';
      }

      var errHtml = (!q.valid && q.errors && q.errors.length > 0)
        ? '<div class="inline-alert inline-alert-danger" style="margin-top:12px;"><strong>Catatan Validitas Soal Ini:</strong> ' + escapeHtmlClient(q.errors.join(' • ')) + '</div>'
        : '';

      var keyBoxHtml = showKeys
        ? '<div style="margin-top:16px;padding:12px;background:#f0fdf4;border:1px solid #86efac;border-radius:10px;font-size:0.9rem;">' +
            '<strong>Kunci Jawaban Server:</strong> <code>' + escapeHtmlClient(AdminApp.formatKeyForTableDisplay(q)) + '</code><br>' +
            '<strong>Pembahasan:</strong> ' + escapeHtmlClient(q.pembahasan || '-') +
          '</div>'
        : '';

      stage.innerHTML =
        '<div class="inline-alert ' + (data.composition.valid ? 'inline-alert-info' : 'inline-alert-danger') + '">' +
          escapeHtmlClient(data.composition.message) +
        '</div>' +
        '<div class="dashboard-two-col">' +
          '<div id="adminPreviewQuestionCard" class="card question-card font-scale-' + this.previewFontScale + '">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">' +
              '<strong>SOAL NOMOR ' + q.urutanSoal + ' DARI ' + total + '</strong>' +
              '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
                '<span class="q-type-chip">' + escapeHtmlClient(AdminApp.formatQuestionTypeLabel(q.jenisSoal)) + '</span>' +
                '<div class="font-zoom-group" title="Ukuran Teks Soal">' +
                  '<button type="button" class="btn-zoom" onclick="AdminApp.setPreviewFontSize_(\'sm\')">A-</button>' +
                  '<button type="button" class="btn-zoom" onclick="AdminApp.setPreviewFontSize_(\'md\')">A</button>' +
                  '<button type="button" class="btn-zoom" onclick="AdminApp.setPreviewFontSize_(\'lg\')">A+</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
            (q.stimulus ? '<div class="question-stimulus-box">' + escapeHtmlClient(AdminApp.formatPreviewStimulus_(q.stimulus)) + '</div>' : '') +
            (q.urlGambar ? '<div class="question-image-wrap"><img src="' + escapeHtmlClient(q.urlGambar) + '" class="question-img zoomable-img" alt="Gambar Soal" onclick="ImageZoomModal.open(this.src)"><div class="image-zoom-hint-row"><button type="button" class="btn-image-zoom-trigger" onclick="ImageZoomModal.open(\'' + escapeHtmlClient(q.urlGambar) + '\')">&#128269; Perbesar Gambar (Zoom)</button></div></div>' : '') +
            '<div class="question-prompt-text">' + escapeHtmlClient(q.pertanyaan) + '</div>' +
            '<div id="adminPreviewOptionsBox" class="question-options-container"></div>' +
            errHtml + keyBoxHtml +
            '<div style="display:flex;justify-content:space-between;margin-top:16px;">' +
              '<button type="button" class="btn btn-secondary" ' + (idx === 0 ? 'disabled' : '') + ' onclick="AdminApp.currentPreviewIndex--;AdminApp.renderCurrentPreviewQuestion();">&larr; Sebelumnya</button>' +
              '<button type="button" class="btn btn-primary" ' + (idx >= total - 1 ? 'disabled' : '') + ' onclick="AdminApp.currentPreviewIndex++;AdminApp.renderCurrentPreviewQuestion();">Berikutnya &rarr;</button>' +
            '</div>' +
          '</div>' +
          '<div class="card">' +
            '<h4 style="margin:0 0 8px;">Daftar Nomor Soal Paket</h4>' +
            '<p class="text-muted" style="font-size:0.8rem;margin:0 0 10px;">Hijau = Valid • Kuning = Perlu Diperbaiki</p>' +
            '<div class="question-number-grid">' + numBtns + '</div>' +
          '</div>' +
        '</div>';

      var optBox = document.getElementById('adminPreviewOptionsBox');
      var letters = ['A', 'B', 'C', 'D', 'E'];
      if (q.jenisSoal === 'PG_TUNGGAL') {
        var singleKey = String(q.kunciJawaban || '').trim().toUpperCase();
        for (var l = 0; l < letters.length; l++) {
          var L = letters[l];
          if (!q['opsi' + L]) continue;
          var isRight = showKeys && (singleKey === L);
          optBox.innerHTML +=
            '<div class="option-choice-card' + (isRight ? ' selected' : '') + '">' +
              '<div class="option-key-badge">' + L + '</div>' +
              '<div class="option-label-text">' + escapeHtmlClient(q['opsi' + L]) + (isRight ? ' <strong style="color:#16a34a;">★ Kunci</strong>' : '') + '</div>' +
            '</div>';
        }
      } else if (q.jenisSoal === 'PGK_MCMA') {
        var mcmaKeys = String(q.kunciJawaban || '').toUpperCase().split(/[|,;\-\s]+/).filter(Boolean);
        optBox.innerHTML = '<div class="answer-type-hint"><span class="mcma-dot-sample"></span> Jawaban benar bisa <strong>lebih dari satu</strong>. Ketuk semua lingkaran yang menurutmu benar.</div>';
        for (var m = 0; m < letters.length; m++) {
          var M = letters[m];
          if (!q['opsi' + M]) continue;
          var isRightM = showKeys && (mcmaKeys.indexOf(M) !== -1);
          optBox.innerHTML +=
            '<div class="option-choice-card mcma-card' + (isRightM ? ' selected' : '') + '">' +
              '<div class="mcma-circle">' + (isRightM ? '✓' : '') + '</div>' +
              '<div class="option-label-text"><strong>' + M + '.</strong> ' + escapeHtmlClient(q['opsi' + M]) + (isRightM ? ' <strong style="color:#16a34a;">★ Kunci</strong>' : '') + '</div>' +
            '</div>';
        }
      } else if (q.jenisSoal === 'PGK_KATEGORI') {
        StudentExam.renderCategoryOptions(optBox, q, showKeys ? q.kunciJawaban : '');
      }
    },

    /* ---------- BAGIAN B: PRATINJAU SOAL SURVEI (SEGMEN 3) ---------- */
    validateSurveyItemForPreview_: function(sv) {
      var errs = [];
      var opts = Array.isArray(sv.opsiRespon) ? sv.opsiRespon : [];
      var jenis = String(sv.jenisRespon || 'KASUS').toUpperCase();
      if (!String(sv.pertanyaan || '').trim()) errs.push('Teks pertanyaan masih kosong.');
      if (opts.length < 2) errs.push('Pilihan jawaban kurang dari 2.');
      if (jenis === 'PG_KOMPLEKS') {
        if (opts.length < 3) errs.push('PG Kompleks survei minimal 3 pilihan.');
        var bestArr = String(sv.jawabanTerbaik || '').toUpperCase().split(/[|,;\-\s]+/).filter(Boolean);
        if (bestArr.length < 2 || bestArr.length > 3) {
          errs.push('PG Kompleks survei wajib memiliki 2–3 jawaban terbaik.');
        }
      }
      return { valid: errs.length === 0, errors: errs };
    },

    loadSurveyPreviewData_: function() {
      var bar = document.getElementById('adminPreviewControlBar');
      var stage = document.getElementById('adminPreviewStage');
      if (bar) bar.innerHTML = '<p class="text-muted">Mengambil seluruh pertanyaan dari Bank Survei...</p>';
      if (stage) stage.innerHTML = '';

      UILoader.show('Memuat Pratinjau Soal Survei...', 'Mengambil butir Survei Karakter & Lingkungan Belajar');
      callServerRpc('adminGetQuestions', [AppState.adminSessionToken, { bankType: 'Survei' }])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            if (bar) bar.innerHTML = '<div class="inline-alert inline-alert-danger">' + escapeHtmlClient((res && res.message) || 'Gagal memuat Bank Survei.') + '</div>';
            return;
          }
          var rawList = res.questions || [];
          for (var i = 0; i < rawList.length; i++) {
            var chk = AdminApp.validateSurveyItemForPreview_(rawList[i]);
            rawList[i]._valid = chk.valid;
            rawList[i]._errors = chk.errors;
          }
          AdminApp.surveyPreviewAllItems = rawList;
          AdminApp.paintSurveyPreviewControls_();
          AdminApp.applySurveyPreviewFilters_(false);
        })
        .catch(function(err) {
          UILoader.hide();
          if (bar) bar.innerHTML = '<div class="inline-alert inline-alert-danger">Gagal terhubung: ' + escapeHtmlClient(err.message) + '</div>';
        });
    },

    paintSurveyPreviewControls_: function() {
      var bar = document.getElementById('adminPreviewControlBar');
      if (!bar) return;

      var all = this.surveyPreviewAllItems || [];
      var f = this.surveyPreviewFilter;
      var katSet = {};
      var katList = [];
      for (var i = 0; i < all.length; i++) {
        var k = String(all[i].kategoriSurvei || 'Survei Karakter').trim();
        if (!katSet[k]) { katSet[k] = true; katList.push(k); }
      }
      katList.sort();

      var katOpts = '<option value="">Semua Kategori Survei</option>';
      for (var j = 0; j < katList.length; j++) {
        katOpts += '<option value="' + escapeHtmlClient(katList[j]) + '"' + (f.kategori === katList[j] ? ' selected' : '') + '>' + escapeHtmlClient(katList[j]) + '</option>';
      }

      bar.innerHTML =
        '<div class="filter-bar-grid" style="margin-bottom:0;align-items:end;">' +
          '<div>' +
            '<label class="form-sublabel" for="prevSvKat">Kategori Survei</label>' +
            '<select id="prevSvKat" class="form-control" onchange="AdminApp.surveyPreviewFilter.kategori=this.value;AdminApp.applySurveyPreviewFilters_(true);">' + katOpts + '</select>' +
          '</div>' +
          '<div>' +
            '<label class="form-sublabel" for="prevSvJenis">Jenis Respon</label>' +
            '<select id="prevSvJenis" class="form-control" onchange="AdminApp.surveyPreviewFilter.jenis=this.value;AdminApp.applySurveyPreviewFilters_(true);">' +
              '<option value=""' + (!f.jenis ? ' selected' : '') + '>Semua Jenis Respon</option>' +
              '<option value="KASUS"' + (f.jenis === 'KASUS' ? ' selected' : '') + '>Pilihan Ganda Kasus</option>' +
              '<option value="PG_KOMPLEKS"' + (f.jenis === 'PG_KOMPLEKS' ? ' selected' : '') + '>PG Kompleks (2–3 Terbaik)</option>' +
              '<option value="SKALA_SIKAP"' + (f.jenis === 'SKALA_SIKAP' ? ' selected' : '') + '>Skala Sikap (Setuju)</option>' +
              '<option value="FREKUENSI"' + (f.jenis === 'FREKUENSI' ? ' selected' : '') + '>Frekuensi (Selalu–Tidak Pernah)</option>' +
              '<option value="YA_TIDAK"' + (f.jenis === 'YA_TIDAK' ? ' selected' : '') + '>Ya / Tidak</option>' +
            '</select>' +
          '</div>' +
          '<div>' +
            '<label class="form-sublabel" for="prevSvStatus">Status Butir</label>' +
            '<select id="prevSvStatus" class="form-control" onchange="AdminApp.surveyPreviewFilter.status=this.value;AdminApp.applySurveyPreviewFilters_(true);">' +
              '<option value="AKTIF"' + (f.status === 'AKTIF' ? ' selected' : '') + '>Hanya Aktif (Tampil di Ujian)</option>' +
              '<option value="ALL"' + (f.status === 'ALL' ? ' selected' : '') + '>Semua (Termasuk Nonaktif)</option>' +
            '</select>' +
          '</div>' +
          '<div>' +
            '<button type="button" class="btn btn-secondary btn-block" onclick="AdminApp.loadSurveyPreviewData_()">Segarkan Bank Survei</button>' +
          '</div>' +
        '</div>';
    },

    applySurveyPreviewFilters_: function(resetIndex) {
      var all = this.surveyPreviewAllItems || [];
      var f = this.surveyPreviewFilter;
      var filtered = [];

      for (var i = 0; i < all.length; i++) {
        var sv = all[i];
        var isAktif = String(sv.statusAktif || 'AKTIF').toUpperCase() === 'AKTIF';
        if (f.status === 'AKTIF' && !isAktif) continue;
        if (f.kategori && String(sv.kategoriSurvei || '').trim() !== f.kategori) continue;
        if (f.jenis && String(sv.jenisRespon || '').toUpperCase() !== f.jenis) continue;
        filtered.push(sv);
      }

      this.surveyPreviewFiltered = filtered;
      if (resetIndex || this.surveyPreviewIndex >= filtered.length) {
        this.surveyPreviewIndex = 0;
      }
      this.renderCurrentSurveyPreview_();
    },

    renderCurrentSurveyPreview_: function() {
      var stage = document.getElementById('adminPreviewStage');
      if (!stage) return;

      var all = this.surveyPreviewAllItems || [];
      var activeTotal = 0;
      var activePgk = 0;
      var invalidCount = 0;
      for (var a = 0; a < all.length; a++) {
        if (String(all[a].statusAktif || 'AKTIF').toUpperCase() === 'AKTIF') {
          activeTotal++;
          if (String(all[a].jenisRespon || '').toUpperCase() === 'PG_KOMPLEKS') activePgk++;
          if (!all[a]._valid) invalidCount++;
        }
      }

      var targetSeg3 = (AppState.config && AppState.config.segmen3QuestionCount) ? AppState.config.segmen3QuestionCount : 15;
      var readyOk = (activeTotal >= targetSeg3 && invalidCount === 0);
      var bannerCls = readyOk ? 'inline-alert-info' : (activeTotal === 0 ? 'inline-alert-danger' : 'inline-alert-warning');
      var bannerText =
        'Bank Survei: ' + activeTotal + ' butir aktif (termasuk ' + activePgk + ' PG Kompleks) • Target Segmen 3: ' + targetSeg3 + ' soal.' +
        (activeTotal < targetSeg3 ? ' Masih kurang ' + (targetSeg3 - activeTotal) + ' butir dari target.' : ' Jumlah soal sudah mencukupi.') +
        (invalidCount > 0 ? ' Ada ' + invalidCount + ' butir aktif yang perlu dicek.' : '');

      var list = this.surveyPreviewFiltered || [];
      if (list.length === 0) {
        stage.innerHTML =
          '<div class="inline-alert ' + bannerCls + '">' + escapeHtmlClient(bannerText) + '</div>' +
          '<div class="card"><p class="text-muted">Tidak ada pertanyaan survei yang cocok dengan filter ini. Ubah filter atau tambah butir di menu <strong>Bank Soal → Bank Survei</strong>.</p></div>';
        return;
      }

      var idx = this.surveyPreviewIndex;
      var sv = list[idx];
      var total = list.length;
      var showKeys = this.previewShowKeys;
      var isAktif = String(sv.statusAktif || 'AKTIF').toUpperCase() === 'AKTIF';
      var jenis = String(sv.jenisRespon || 'KASUS').toUpperCase();
      var opts = Array.isArray(sv.opsiRespon) ? sv.opsiRespon : [];
      var bestLetters = String(sv.jawabanTerbaik || '').toUpperCase().split(/[|,;\-\s]+/).filter(Boolean);
      var letters = 'ABCDE';

      var numBtns = '';
      for (var i = 0; i < total; i++) {
        var it = list[i];
        var itAktif = String(it.statusAktif || 'AKTIF').toUpperCase() === 'AKTIF';
        var btnCls = 'q-grid-btn';
        if (i === idx) btnCls += ' current';
        else if (itAktif) btnCls += (it._valid ? ' answered' : ' doubt');
        numBtns += '<button type="button" class="' + btnCls + '" onclick="AdminApp.surveyPreviewIndex=' + i + ';AdminApp.renderCurrentSurveyPreview_();">' + (i + 1) + '</button>';
      }

      var optionsHtml = '';
      if (jenis === 'PG_KOMPLEKS') {
        optionsHtml += '<div class="answer-type-hint"><span class="mcma-dot-sample"></span> Jawaban terbaik bisa <strong>lebih dari satu</strong>. Ketuk semua lingkaran yang menurutmu paling tepat.</div>';
        for (var m = 0; m < opts.length; m++) {
          var L = letters.charAt(m);
          var isBestM = showKeys && (bestLetters.indexOf(L) !== -1);
          optionsHtml +=
            '<div class="option-choice-card mcma-card' + (isBestM ? ' selected' : '') + '">' +
              '<div class="mcma-circle">' + (isBestM ? '✓' : '') + '</div>' +
              '<div class="option-label-text">' + escapeHtmlClient(opts[m]) + (isBestM ? ' <strong style="color:#16a34a;">★ Terbaik</strong>' : '') + '</div>' +
            '</div>';
        }
      } else {
        for (var k = 0; k < opts.length; k++) {
          var LK = letters.charAt(k);
          var badge = (jenis === 'KASUS') ? LK : String(k + 1);
          var isBestK = showKeys && (bestLetters.indexOf(LK) !== -1);
          optionsHtml +=
            '<div class="option-choice-card' + (isBestK ? ' selected' : '') + '">' +
              '<div class="option-key-badge">' + badge + '</div>' +
              '<div class="option-label-text">' + escapeHtmlClient(opts[k]) + (isBestK ? ' <strong style="color:#16a34a;">★ Terbaik</strong>' : '') + '</div>' +
            '</div>';
        }
      }

      var bestTexts = [];
      for (var b = 0; b < bestLetters.length; b++) {
        var bIdx = letters.indexOf(bestLetters[b]);
        if (bIdx >= 0 && opts[bIdx]) bestTexts.push(bestLetters[b] + '. ' + opts[bIdx]);
      }

      var errHtml = (!sv._valid && sv._errors && sv._errors.length > 0)
        ? '<div class="inline-alert inline-alert-danger" style="margin-top:12px;"><strong>Catatan Validitas Butir Survei Ini:</strong> ' + escapeHtmlClient(sv._errors.join(' • ')) + '</div>'
        : '';

      var keyBoxHtml = showKeys
        ? '<div style="margin-top:16px;padding:12px;background:#f5f3ff;border:1px solid #c4b5fd;border-radius:10px;font-size:0.9rem;">' +
            '<strong>ID &amp; Status:</strong> <code>' + escapeHtmlClient(sv.surveiId || '-') + '</code> • ' +
            '<span class="status-pill ' + (isAktif ? 'status-on' : 'status-off') + '">' + (isAktif ? 'AKTIF' : 'NONAKTIF') + '</span><br>' +
            '<strong>Jawaban Terbaik:</strong> ' + (bestTexts.length ? '<strong style="color:#16a34a;">' + escapeHtmlClient(bestTexts.join(' | ')) + '</strong>' : '<span class="text-muted">Belum ditentukan (tidak dinilai skor survei)</span>') + '<br>' +
            '<strong>Pembahasan:</strong> ' + escapeHtmlClient(sv.pembahasan || '-') +
          '</div>'
        : '';

      stage.innerHTML =
        '<div class="inline-alert ' + bannerCls + '">' + escapeHtmlClient(bannerText) + '</div>' +
        '<div class="dashboard-two-col">' +
          '<div id="adminPreviewQuestionCard" class="card question-card font-scale-' + this.previewFontScale + '">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">' +
              '<strong>SURVEI NOMOR ' + (idx + 1) + ' DARI ' + total + '</strong>' +
              '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                '<span class="q-type-chip" style="background:#ede9fe;color:#5b21b6;">' + escapeHtmlClient(sv.kategoriSurvei || 'Survei Karakter') + '</span>' +
                '<span class="q-type-chip">' + escapeHtmlClient(AdminApp.formatSurveyTypeLabel(jenis)) + '</span>' +
                '<div class="font-zoom-group" title="Ukuran Teks">' +
                  '<button type="button" class="btn-zoom" onclick="AdminApp.setPreviewFontSize_(\'sm\')">A-</button>' +
                  '<button type="button" class="btn-zoom" onclick="AdminApp.setPreviewFontSize_(\'md\')">A</button>' +
                  '<button type="button" class="btn-zoom" onclick="AdminApp.setPreviewFontSize_(\'lg\')">A+</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
            (sv.stimulus ? '<div class="question-stimulus-box">' + escapeHtmlClient(AdminApp.formatPreviewStimulus_(sv.stimulus)) + '</div>' : '') +
            '<div class="question-prompt-text">' + escapeHtmlClient(sv.pertanyaan || '') + '</div>' +
            '<div class="question-options-container">' + optionsHtml + '</div>' +
            errHtml + keyBoxHtml +
            '<div style="display:flex;justify-content:space-between;margin-top:16px;">' +
              '<button type="button" class="btn btn-secondary" ' + (idx === 0 ? 'disabled' : '') + ' onclick="AdminApp.surveyPreviewIndex--;AdminApp.renderCurrentSurveyPreview_();">&larr; Sebelumnya</button>' +
              '<button type="button" class="btn btn-primary" ' + (idx >= total - 1 ? 'disabled' : '') + ' onclick="AdminApp.surveyPreviewIndex++;AdminApp.renderCurrentSurveyPreview_();">Berikutnya &rarr;</button>' +
            '</div>' +
          '</div>' +
          '<div class="card">' +
            '<h4 style="margin:0 0 8px;">Daftar Nomor Soal Survei (' + total + ')</h4>' +
            '<p class="text-muted" style="font-size:0.8rem;margin:0 0 10px;">Hijau = Siap • Kuning = Perlu Dicek • Abu = Nonaktif</p>' +
            '<div class="question-number-grid">' + numBtns + '</div>' +
            '<button type="button" class="btn btn-outline btn-block btn-sm" onclick="AdminApp.openTab(\'TAB_BANK_SOAL\');setTimeout(function(){AdminApp.renderBankSoalTab(\'Survei\');},120);">Kelola di Bank Survei &rarr;</button>' +
          '</div>' +
        '</div>';
    },

    /* ========================================================================
       MENU 8: MONITORING PESERTA REAL-TIME (BERBASIS HEARTBEAT)
       ======================================================================== */
    renderMonitorTab: function() {
      var container = document.getElementById('adminMainContent');
      container.innerHTML =
        '<div class="section-top-bar">' +
          '<div>' +
            '<h2 class="page-title">Monitoring Peserta Aktif (Real-Time Polling)</h2>' +
            '<p class="text-muted">Memantau siapa yang sedang mengerjakan, keluar, atau terputus; posisi sesi &amp; nomor soal; jumlah soal terjawab; sisa waktu; serta tombol cepat Atur Sesi bila ada siswa yang macet.</p>' +
          '</div>' +
          '<button type="button" class="btn btn-primary btn-sm" onclick="AdminApp.fetchActiveParticipantsTable()">Segarkan Sekarang</button>' +
        '</div>' +
        '<div id="adminMonitorSessionPanel" class="session-editor-panel hidden"></div>' +
        '<div class="card">' +
          '<div id="monitorLastUpdateText" class="text-muted mb-12">Memuat data peserta aktif...</div>' +
          '<div class="table-responsive">' +
            '<table class="data-table">' +
              '<thead><tr><th>Nama Siswa</th><th>Mapel &amp; Paket</th><th>Sesi</th><th>Sedang di Soal</th><th>Terjawab</th><th>Sisa / Lama Waktu</th><th>Koneksi</th><th>Status</th><th>Peringatan</th><th>Aksi</th></tr></thead>' +
              '<tbody id="monitorTableBody"></tbody>' +
            '</table>' +
          '</div>' +
        '</div>';

      this.fetchActiveParticipantsTable();
      var pollSec = Math.max(15, AppState.config.monitoringPollSeconds || 25);
      this.monitorInterval = setInterval(function() {
        if (AdminApp.activeTab === 'TAB_MONITOR') {
          AdminApp.fetchActiveParticipantsTable();
        }
      }, pollSec * 1000);
    },

    fetchActiveParticipantsTable: function() {
      callServerRpc('getActiveParticipants', [AppState.adminSessionToken])
        .then(function(res) {
          var tbody = document.getElementById('monitorTableBody');
          var infoEl = document.getElementById('monitorLastUpdateText');
          if (!tbody || !res || !res.ok) return;

          infoEl.textContent = 'Pembaruan otomatis setiap ' + (res.pollIntervalSeconds || 25) + ' detik • Terakhir diperbarui: ' + new Date().toLocaleTimeString('id-ID');

          var list = res.participants || [];
          if (list.length === 0) {
            tbody.innerHTML = '<tr><td colspan="10">Saat ini belum ada peserta yang sedang mengerjakan ujian aktif.</td></tr>';
            return;
          }

          var html = '';
          var statusStyle = {
            MENGERJAKAN: 'background:#dcfce7;color:#166534;',
            KELUAR: 'background:#fef3c7;color:#92400e;',
            TERPUTUS: 'background:#fee2e2;color:#991b1b;',
            COOLDOWN: 'background:#ffedd5;color:#9a3412;',
            JEDA_SESI: 'background:#dbeafe;color:#1e40af;',
            WAKTU_HABIS: 'background:#f1f5f9;color:#475569;',
            SELESAI: 'background:#e0e7ff;color:#3730a3;'
          };
          var agoText = function(sec) {
            if (sec >= 9999) return 'belum ada sinyal';
            if (sec < 60) return sec + ' dtk lalu';
            return Math.floor(sec / 60) + ' mnt lalu';
          };
          for (var i = 0; i < list.length; i++) {
            var p = list[i];
            var connBadge;
            if (p.statusKoneksi === 'TERHUBUNG') connBadge = '<span style="color:#16a34a;font-weight:700;">● Online</span><div class="text-muted" style="font-size:0.72rem;">sinyal ' + agoText(p.secondsSinceHeartbeat) + '</div>';
            else if (p.statusKoneksi === 'SELESAI') connBadge = '<span style="color:#2563eb;font-weight:700;">✓ Selesai</span>';
            else if (p.statusKoneksi === 'KELUAR') connBadge = '<span style="color:#b45309;font-weight:700;">⏸ Keluar</span><div class="text-muted" style="font-size:0.72rem;">' + agoText(p.secondsSinceHeartbeat) + '</div>';
            else connBadge = '<span style="color:#dc2626;font-weight:700;">▲ Terputus</span><div class="text-muted" style="font-size:0.72rem;">sinyal terakhir ' + agoText(p.secondsSinceHeartbeat) + '</div>';

            var idleNote = '';
            if (p.sisaSebelumDihapusDetik !== null && p.sisaSebelumDihapusDetik !== undefined && p.statusKode !== 'SELESAI' && p.sisaSebelumDihapusDetik <= 10 * 60) {
              idleNote = '<div style="font-size:0.72rem;color:#dc2626;margin-top:3px;">Dibatalkan otomatis dalam ' + formatSecondsMMSS(p.sisaSebelumDihapusDetik) + ' jika tidak kembali</div>';
            }
            var paused = p.statusKode === 'KELUAR' || p.statusKode === 'TERPUTUS';
            var pct = p.jumlahSoal ? Math.round((p.jumlahJawabanTersimpan / p.jumlahSoal) * 100) : 0;
            var suggestedStage = p.segmen === 3 ? 'SEGMEN_3' : (p.segmen === 2 ? 'SEGMEN_3' : 'BREAK_1_TO_2');

            html += '<tr>' +
              '<td><strong>' + escapeHtmlClient(p.namaSiswa) + '</strong><div class="text-muted" style="font-size:0.75rem;">' + escapeHtmlClient(p.nisn) + '</div></td>' +
              '<td>' + escapeHtmlClient(subjLabel(p.mataPelajaran)) + '<div class="text-muted" style="font-size:0.75rem;">' + escapeHtmlClient(p.namaPaket) + '</div></td>' +
              '<td>' + escapeHtmlClient(p.labelSesi || ('Segmen ' + p.segmen)) + '</td>' +
              '<td>' + (p.sedangJedaSesi || p.statusKode === 'SELESAI' ? '-' : 'No. ' + p.nomorSoalAktif + ' <span class="text-muted">dari ' + p.jumlahSoal + '</span>') + '</td>' +
              '<td><strong>' + p.jumlahJawabanTersimpan + ' / ' + p.jumlahSoal + '</strong>' +
                '<div style="height:5px;background:#e2e8f0;border-radius:99px;margin-top:4px;min-width:70px;"><div style="height:100%;width:' + pct + '%;background:#2563eb;border-radius:99px;"></div></div></td>' +
              '<td>' + (p.statusKode === 'SELESAI'
                ? '<strong style="color:#4338ca;">Selesai' + (p.selesaiDalamMenit ? ' dalam ' + p.selesaiDalamMenit + ' menit' : '') + '</strong>'
                : '<code>' + (p.sedangJedaSesi ? '-' : formatSecondsMMSS(p.waktuTersisaDetik)) + '</code>' + (paused && !p.sedangJedaSesi ? '<div class="text-muted" style="font-size:0.72rem;">dihentikan</div>' : '')) + '</td>' +
              '<td>' + connBadge + '</td>' +
              '<td><span class="q-type-chip" style="' + (statusStyle[p.statusKode] || '') + 'white-space:normal;">' + escapeHtmlClient(p.statusPengerjaan) + '</span>' + idleNote + '</td>' +
              '<td>' + (p.jumlahPeringatan > 0 ? '<strong style="color:#dc2626;">' + p.jumlahPeringatan + 'x</strong>' : '0') + '</td>' +
              '<td style="white-space:nowrap;">' +
                '<button type="button" class="btn btn-warning btn-sm" onclick="AdminApp.openSetSessionPanel(\'' + escapeHtmlClient(p.ujianId) + '\', \'' + String(p.namaSiswa || '').replace(/\\/g, '\\\\').replace(/'/g, '\\\'').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '\', \'' + suggestedStage + '\', \'' + escapeHtmlClient(subjLabel(p.mataPelajaran)) + '\', \'adminMonitorSessionPanel\')">Atur Sesi</button>' +
              '</td>' +
            '</tr>';
          }
          tbody.innerHTML = html;
        });
    },

    /* ========================================================================
       MENU 9: HASIL UJIAN, FILTER SURVEI, ATUR SESI SISWA, KOREKSI, & EKSPOR
       ======================================================================== */
    hasilFilterState: {
      search: '',
      mataPelajaran: '',
      status: '',
      surveyStatus: '',
      showDeleted: false
    },

    quickFilterSurveyProblem_: function() {
      this.hasilFilterState.surveyStatus = 'BERMASALAH';
      this.hasilFilterState.status = '';
      var elSv = document.getElementById('resFilterSurvey');
      if (elSv) elSv.value = 'BERMASALAH';
      var elSt = document.getElementById('resFilterStatus');
      if (elSt) elSt.value = '';
      this.renderHasilUjianTab(true);
    },

    renderHasilUjianTab: function(fromQuickFilter) {
      var container = document.getElementById('adminMainContent');
      var f = this.hasilFilterState;

      if (!fromQuickFilter) {
        if (document.getElementById('resFilterSearch')) f.search = document.getElementById('resFilterSearch').value;
        if (document.getElementById('resFilterSubject')) f.mataPelajaran = document.getElementById('resFilterSubject').value;
        if (document.getElementById('resFilterStatus')) f.status = document.getElementById('resFilterStatus').value;
        if (document.getElementById('resFilterSurvey')) f.surveyStatus = document.getElementById('resFilterSurvey').value;
        if (document.getElementById('resFilterDeleted')) f.showDeleted = document.getElementById('resFilterDeleted').checked;
      }

      UILoader.show('Memuat Hasil Ujian Peserta...', 'Mengambil data nilai, status survei, dan riwayat ujian');
      callServerRpc('adminGetExamResults', [AppState.adminSessionToken, {
        search: f.search,
        mataPelajaran: f.mataPelajaran,
        status: f.status,
        surveyStatus: f.surveyStatus,
        showDeleted: f.showDeleted
      }])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Gagal Memuat Hasil', (res && res.message) || 'Error');
            return;
          }

          var list = res.results || [];
          var problemSurveyCount = 0;
          var ongoingCount = 0;
          var rowsHtml = '';

          for (var i = 0; i < list.length; i++) {
            var r = list[i];
            if (r.surveiBermasalah) problemSurveyCount++;
            if (r.statusUjian === 'BERLANGSUNG') ongoingCount++;

            var stPillCls = r.statusUjian === 'SELESAI' ? 'st-done' : (r.statusUjian === 'BERLANGSUNG' ? 'st-active' : 'st-cancel');
            var stLabel = r.statusUjian === 'SELESAI' ? 'Selesai' : (r.statusUjian === 'BERLANGSUNG' ? 'Berlangsung (Seg ' + (r.segmenAktif || 1) + ')' : 'Dibatalkan');

            var svBadgeCls = r.surveiBermasalah ? 'survey-badge-problem' : (r.statusSurvei === 'SELESAI' ? 'survey-badge-ok' : 'survey-badge-pending');
            var svScoreHtml = (r.nilaiSurvei !== null && r.nilaiSurvei !== undefined && !isNaN(r.nilaiSurvei))
              ? '<div class="text-muted" style="font-size:0.75rem;margin-top:3px;">Nilai Survei: <strong>' + r.nilaiSurvei + '</strong></div>'
              : '';

            var defaultTargetStage = 'SEGMEN_3';
            if (r.statusSegmen2 === 'SELESAI' && r.statusSurvei !== 'SELESAI') defaultTargetStage = 'SEGMEN_3';
            else if (r.statusSegmen2 === 'BERLANGSUNG') defaultTargetStage = 'SEGMEN_2';
            else if (r.statusSegmen1 === 'SELESAI' && r.statusSegmen2 === 'BELUM_MULAI') defaultTargetStage = 'BREAK_1_TO_2';
            else if (r.statusSegmen1 !== 'SELESAI') defaultTargetStage = 'SEGMEN_1';

            var safeNameJs = String(r.namaSiswa || '').replace(/\\/g, '\\\\').replace(/'/g, '\\\'').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

            rowsHtml += '<tr>' +
              '<td><strong>' + escapeHtmlClient(r.namaSiswa) + '</strong><div class="text-muted" style="font-size:0.75rem;">NISN: ' + escapeHtmlClient(r.nisn) + ' • Kelas: ' + escapeHtmlClient(r.kelas) + '</div></td>' +
              '<td>' + escapeHtmlClient(subjLabel(r.mataPelajaran)) + ' (' + escapeHtmlClient(r.namaPaket) + ')' +
                '<div style="margin-top:4px;"><span class="exam-status-pill ' + stPillCls + '">' + escapeHtmlClient(stLabel) + '</span></div></td>' +
              '<td>' + r.skorSegmen1 + '</td>' +
              '<td><strong style="font-size:1.05rem;color:#1d4ed8;">' + r.skorSegmen2 + '</strong></td>' +
              '<td>' + r.benar + ' / ' + r.salah + ' / ' + r.kosong + '</td>' +
              '<td><span class="' + svBadgeCls + '">' + escapeHtmlClient(r.surveiCatatan || (r.statusSurvei + ' (' + r.surveiTerjawab + ')')) + '</span>' + svScoreHtml + '</td>' +
              '<td>' + escapeHtmlClient(r.validitasUjian) + '</td>' +
              '<td style="white-space:nowrap;">' +
                '<button type="button" class="btn btn-warning btn-sm" onclick="AdminApp.openSetSessionPanel(\'' + escapeHtmlClient(r.ujianId) + '\', \'' + safeNameJs + '\', \'' + defaultTargetStage + '\', \'' + escapeHtmlClient(subjLabel(r.mataPelajaran)) + '\', \'adminSessionEditorPanel\')">Atur Sesi</button> ' +
                '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.openExamDetailModal(\'' + escapeHtmlClient(r.ujianId) + '\')">Rincian</button> ' +
                '<button type="button" class="btn btn-outline btn-sm" onclick="AdminApp.promptManualScoreOverride(\'' + escapeHtmlClient(r.ujianId) + '\', \'' + safeNameJs + '\', ' + r.skorSegmen2 + ')">Koreksi</button> ' +
                (r.validitasUjian === 'DIHAPUS'
                  ? '<button type="button" class="btn btn-success btn-sm" onclick="AdminApp.changeExamValidity(\'' + escapeHtmlClient(r.ujianId) + '\', \'RESTORE\')">Pulihkan</button>'
                  : '<button type="button" class="btn btn-danger btn-sm" onclick="AdminApp.changeExamValidity(\'' + escapeHtmlClient(r.ujianId) + '\', \'SOFT_DELETE\')">Hapus</button>') +
              '</td>' +
            '</tr>';
          }

          container.innerHTML =
            '<div class="section-top-bar">' +
              '<div>' +
                '<h2 class="page-title">Hasil Ujian, Filter Survei, Atur Sesi, &amp; Ekspor</h2>' +
                '<p class="text-muted">Pantau siswa yang gagal/belum tuntas di bagian Survei, atur sesi lanjutan bila diperlukan, atau ekspor nilai ke Excel/PDF.</p>' +
              '</div>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                '<button type="button" class="btn btn-success btn-sm" onclick="AdminApp.exportExamReport(\'CSV\')">Ekspor Excel (CSV)</button>' +
                '<button type="button" class="btn btn-primary btn-sm" onclick="AdminApp.exportExamReport(\'PDF_HTML\')">Cetak / Simpan PDF</button>' +
              '</div>' +
            '</div>' +

            '<div class="card mb-12">' +
              '<div class="res-summary-strip">' +
                '<span class="res-summary-chip">Ditampilkan: ' + list.length + ' sesi</span>' +
                '<span class="res-summary-chip">Sedang Berlangsung: ' + ongoingCount + '</span>' +
                '<span class="res-summary-chip ' + (problemSurveyCount > 0 ? 'chip-warn' : '') + '">Survei Bermasalah / Belum Tuntas: ' + problemSurveyCount + '</span>' +
                (f.surveyStatus !== 'BERMASALAH'
                  ? '<button type="button" class="btn btn-danger btn-sm" onclick="AdminApp.quickFilterSurveyProblem_()">🔍 Cek yang Gagal / Belum Survei</button>'
                  : '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.hasilFilterState.surveyStatus=\'\';AdminApp.renderHasilUjianTab(true);">Tampilkan Semua</button>') +
              '</div>' +

              '<div class="filter-bar-grid">' +
                '<input type="text" id="resFilterSearch" class="form-control" placeholder="Cari Nama Siswa / NISN..." value="' + escapeHtmlClient(f.search) + '">' +
                '<select id="resFilterSubject" class="form-control">' +
                  '<option value="">Semua Mata Pelajaran</option>' +
                  '<option value="Matematika" ' + (f.mataPelajaran === 'Matematika' ? 'selected' : '') + '>Numerasi (Matematika)</option>' +
                  '<option value="Bahasa Indonesia" ' + (f.mataPelajaran === 'Bahasa Indonesia' ? 'selected' : '') + '>Literasi (Bahasa Indonesia)</option>' +
                '</select>' +
                '<select id="resFilterStatus" class="form-control">' +
                  '<option value="">Semua Status Ujian</option>' +
                  '<option value="SELESAI" ' + (f.status === 'SELESAI' ? 'selected' : '') + '>Selesai</option>' +
                  '<option value="BERLANGSUNG" ' + (f.status === 'BERLANGSUNG' ? 'selected' : '') + '>Sedang Berlangsung</option>' +
                  '<option value="DIBATALKAN" ' + (f.status === 'DIBATALKAN' ? 'selected' : '') + '>Dibatalkan (Lewat 30 Mnt)</option>' +
                '</select>' +
                '<select id="resFilterSurvey" class="form-control">' +
                  '<option value="">Semua Status Survei</option>' +
                  '<option value="BERMASALAH" ' + (f.surveyStatus === 'BERMASALAH' ? 'selected' : '') + '>⚠️ Bermasalah / Gagal Lanjut Survei</option>' +
                  '<option value="SELESAI" ' + (f.surveyStatus === 'SELESAI' ? 'selected' : '') + '>✓ Survei Selesai</option>' +
                  '<option value="BERLANGSUNG" ' + (f.surveyStatus === 'BERLANGSUNG' ? 'selected' : '') + '>⏳ Sedang Mengerjakan Survei</option>' +
                  '<option value="BELUM_MULAI" ' + (f.surveyStatus === 'BELUM_MULAI' ? 'selected' : '') + '>Belum Mulai Survei</option>' +
                '</select>' +
                '<label style="display:flex;align-items:center;gap:8px;font-size:0.86rem;font-weight:700;"><input type="checkbox" id="resFilterDeleted" ' + (f.showDeleted ? 'checked' : '') + '> Sertakan Ujian Dihapus/Dibatalkan</label>' +
                '<button type="button" class="btn btn-primary" onclick="AdminApp.renderHasilUjianTab()">Terapkan Filter</button>' +
              '</div>' +

              '<div id="adminSessionEditorPanel" class="session-editor-panel hidden"></div>' +
              '<div id="adminExamDetailPanel" class="hidden" style="background:#f8fafc;border:2px solid #0d9488;border-radius:12px;padding:16px;margin-bottom:16px;"></div>' +

              '<div class="table-responsive">' +
                '<table class="data-table">' +
                  '<thead><tr><th>Peserta</th><th>Mapel, Paket &amp; Status</th><th>Skor Awal</th><th>Nilai Inti</th><th>B / S / K</th><th>Status &amp; Nilai Survei</th><th>Validitas</th><th>Aksi</th></tr></thead>' +
                  '<tbody>' + (rowsHtml || '<tr><td colspan="8">Belum ada data hasil ujian yang sesuai filter.</td></tr>') + '</tbody>' +
                '</table>' +
              '</div>' +
            '</div>';
        });
    },

    openSetSessionPanel: function(ujianId, namaSiswa, defaultStage, mapelLabel, panelId) {
      var targetId = panelId || 'adminSessionEditorPanel';
      var panel = document.getElementById(targetId);
      if (!panel) return;
      var defStage = defaultStage || 'SEGMEN_3';

      panel.classList.remove('hidden');
      panel.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">' +
          '<div>' +
            '<span class="card-badge-top badge-amber" style="margin-bottom:4px;">ATUR SESI LANJUTAN SISWA</span>' +
            '<h4 style="margin:0;">Atur Sesi: ' + escapeHtmlClient(namaSiswa) + ' (' + escapeHtmlClient(mapelLabel || '-') + ')</h4>' +
            '<p class="text-muted" style="margin:2px 0 0;font-size:0.84rem;">ID Ujian: <code>' + escapeHtmlClient(ujianId) + '</code> • Setelah disimpan, saat siswa login kembali ia langsung diarahkan melanjutkan tahap yang dipilih (sisa waktu dijeda sampai siswa masuk).</p>' +
          '</div>' +
          '<button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById(\'' + targetId + '\').classList.add(\'hidden\')">Tutup</button>' +
        '</div>' +
        '<div class="filter-bar-grid" style="margin-bottom:10px;">' +
          '<div>' +
            '<label class="form-label" for="setSesStageSelect">Arahkan Siswa ke Tahap:</label>' +
            '<select id="setSesStageSelect" class="form-control">' +
              '<option value="SEGMEN_3"' + (defStage === 'SEGMEN_3' ? ' selected' : '') + '>Segmen 3 — Langsung Lanjut Survei</option>' +
              '<option value="BREAK_2_TO_3"' + (defStage === 'BREAK_2_TO_3' ? ' selected' : '') + '>Jeda Segmen 2 → 3 (Tombol Lanjut ke Survei)</option>' +
              '<option value="SEGMEN_2"' + (defStage === 'SEGMEN_2' ? ' selected' : '') + '>Segmen 2 — Lanjut Soal Inti</option>' +
              '<option value="BREAK_1_TO_2"' + (defStage === 'BREAK_1_TO_2' ? ' selected' : '') + '>Jeda Segmen 1 → 2 (Pilih Mapel)</option>' +
              '<option value="SEGMEN_1"' + (defStage === 'SEGMEN_1' ? ' selected' : '') + '>Segmen 1 — Latihan Awal</option>' +
            '</select>' +
          '</div>' +
          '<div>' +
            '<label class="form-label" for="setSesDurationInput">Sisa Waktu Segmen (Menit)</label>' +
            '<input type="number" id="setSesDurationInput" class="form-control" min="1" max="120" placeholder="Kosong = standar (misal 20 mnt)">' +
            '<span class="form-hint">Opsional. Kosongkan untuk memakai durasi standar segmen.</span>' +
          '</div>' +
          '<div>' +
            '<label class="form-label" for="setSesReasonInput">Alasan (Wajib, dicatat di Audit)</label>' +
            '<input type="text" id="setSesReasonInput" class="form-control" placeholder="Contoh: Gagal lanjut dari Literasi ke Survei">' +
          '</div>' +
        '</div>' +
        '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById(\'' + targetId + '\').classList.add(\'hidden\')">Batal</button>' +
          '<button type="button" class="btn btn-primary btn-sm" onclick="AdminApp.submitSetStudentSession_(\'' + escapeHtmlClient(ujianId) + '\', \'' + targetId + '\')">Simpan &amp; Aktifkan Sesi Lanjutan</button>' +
        '</div>';

      try { panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (eSc) {}
    },

    submitSetStudentSession_: function(ujianId, panelId) {
      var stageEl = document.getElementById('setSesStageSelect');
      var durEl = document.getElementById('setSesDurationInput');
      var reasonEl = document.getElementById('setSesReasonInput');

      var targetStage = stageEl ? stageEl.value : 'SEGMEN_3';
      var durVal = durEl && durEl.value ? parseInt(durEl.value, 10) : 0;
      var alasan = reasonEl ? reasonEl.value.trim() : '';

      if (alasan.length < 5) {
        UIModal.warning('Alasan Wajib Diisi', 'Tuliskan alasan pengaturan sesi siswa minimal 5 karakter untuk catatan Audit Admin.');
        if (reasonEl) reasonEl.focus();
        return;
      }

      UILoader.show('Mengatur Sesi Siswa...', 'Menyimpan target segmen & menjeda timer sampai siswa login');
      callServerRpc('adminSetStudentExamSession', [AppState.adminSessionToken, {
        ujianId: ujianId,
        targetStage: targetStage,
        durationMinutes: isNaN(durVal) ? 0 : durVal,
        alasan: alasan
      }])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Gagal Mengatur Sesi', (res && res.message) || 'Terjadi kesalahan.');
            return;
          }
          var p = document.getElementById(panelId || 'adminSessionEditorPanel');
          if (p) p.classList.add('hidden');
          UIModal.show({
            type: 'success',
            title: 'Sesi Siswa Berhasil Diatur',
            message: res.message,
            confirmText: 'Mengerti'
          });
          if (AdminApp.activeTab === 'TAB_MONITOR') AdminApp.fetchActiveParticipantsTable();
          else if (AdminApp.activeTab === 'TAB_HASIL') AdminApp.renderHasilUjianTab(true);
        })
        .catch(function(err) {
          UILoader.hide();
          UIModal.danger('Error', err.message);
        });
    },

    openExamDetailModal: function(ujianId) {
      UILoader.show('Memuat Rincian Jawaban & Log...', 'Mengambil data per butir soal');
      callServerRpc('adminGetExamDetail', [AppState.adminSessionToken, ujianId])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.warning('Gagal', (res && res.message) || 'Error');
            return;
          }

          var panel = document.getElementById('adminExamDetailPanel');
          panel.classList.remove('hidden');

          var ansRows = '';
          for (var i = 0; i < (res.answers || []).length; i++) {
            var a = res.answers[i];
            ansRows += '<tr>' +
              '<td>Segmen ' + a.segmen + '</td>' +
              '<td>No. ' + a.urutanSoal + ' (' + escapeHtmlClient(a.jenisSoal) + ')</td>' +
              '<td><code>' + escapeHtmlClient(a.jawabanPeserta || 'KOSONG') + '</code></td>' +
              '<td><strong>' + escapeHtmlClient(a.statusBenar) + '</strong> (' + a.skorDiperoleh + '/' + a.skorMaksimal + ')</td>' +
              '<td>' + a.durasiBacaDetik + ' dtk ' + (a.isCepat ? '<span style="color:#dc2626;font-weight:700;">[Cepat]</span>' : '') + '</td>' +
            '</tr>';
          }

          panel.innerHTML =
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
              '<h4 style="margin:0;">Rincian Ujian: ' + escapeHtmlClient(res.exam.namaSiswa) + ' (' + escapeHtmlClient(subjLabel(res.exam.mataPelajaran)) + ' — ' + escapeHtmlClient(res.exam.namaPaket) + ')</h4>' +
              '<button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById(\'adminExamDetailPanel\').classList.add(\'hidden\')">Tutup Rincian</button>' +
            '</div>' +
            '<p class="text-muted">Waktu Mulai: ' + escapeHtmlClient(res.exam.waktuMulai) + ' • Waktu Selesai: ' + escapeHtmlClient(res.exam.waktuSelesai) + ' • Catatan Admin: ' + escapeHtmlClient(res.exam.catatanAdmin || '-') + '</p>' +
            '<div class="table-responsive" style="max-height:320px;">' +
              '<table class="data-table">' +
                '<thead><tr><th>Segmen</th><th>Soal</th><th>Jawaban Peserta</th><th>Hasil &amp; Skor</th><th>Durasi Baca</th></tr></thead>' +
                '<tbody>' + (ansRows || '<tr><td colspan="5">Tidak ada jawaban tersimpan.</td></tr>') + '</tbody>' +
              '</table>' +
            '</div>';
        });
    },

    promptManualScoreOverride: function(ujianId, namaSiswa, oldScore) {
      UIModal.show({
        type: 'warning',
        title: 'Koreksi Nilai Ujian (' + namaSiswa + ')',
        message: 'Nilai Soal Inti saat ini: ' + oldScore + '.\nMasukkan nilai baru dan alasan koreksi dengan format: NILAI_BARU | ALASAN_WAJIB\nContoh: 85 | Koreksi bonus soal nomor 12',
        requireInput: true,
        inputLabel: 'Format: NilaiBaru | Alasan Koreksi:',
        defaultValue: oldScore + ' | ',
        confirmText: 'Simpan Koreksi Nilai',
        cancelText: 'Batal',
        onConfirm: function(rawInput) {
          var parts = rawInput.split('|');
          var newScoreVal = parseFloat((parts[0] || '').trim());
          var reasonText = (parts.slice(1).join('|') || '').trim();
          if (isNaN(newScoreVal) || reasonText.length < 5) {
            UIModal.warning('Format Belum Sesuai', 'Pastikan mengisi angka nilai (0–100) diikuti tanda "|" dan alasan koreksi minimal 5 karakter.');
            return;
          }
          callServerRpc('updateScoring', [AppState.adminSessionToken, {
            mode: 'MANUAL_SCORE_OVERRIDE',
            ujianId: ujianId,
            newScore: newScoreVal,
            alasan: reasonText
          }]).then(function(res) {
            if (res && res.ok) {
              UIToast.show(res.message, 'success');
              AdminApp.renderHasilUjianTab();
            } else {
              UIModal.warning('Gagal', (res && res.message) || 'Error');
            }
          });
        }
      });
    },

    changeExamValidity: function(ujianId, action) {
      var title = action === 'SOFT_DELETE' ? 'Konfirmasi Hapus Hasil Ujian (Soft-Delete)' : 'Pulihkan Hasil Ujian';
      UIModal.promptReason(
        title,
        'Tuliskan alasan perubahan status hasil ujian ini untuk dicatat pada Audit Admin:',
        'Proses Sekarang',
        function(alasan) {
          callServerRpc('adminDeleteOrRestoreExam', [AppState.adminSessionToken, {
            ujianId: ujianId,
            action: action,
            alasan: alasan
          }]).then(function(res) {
            if (res && res.ok) {
              UIToast.show(res.message, 'success');
              AdminApp.renderHasilUjianTab();
            } else {
              UIModal.warning('Gagal', (res && res.message) || 'Error');
            }
          });
        }
      );
    },

    exportExamReport: function(formatType) {
      UILoader.show('Menyiapkan Laporan Hasil Ujian...', 'Format: ' + formatType);
      callServerRpc('exportReport', [AppState.adminSessionToken, {
        format: formatType,
        filters: {}
      }])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.warning('Gagal Ekspor', (res && res.message) || 'Error');
            return;
          }

          if (formatType === 'CSV') {
            AdminApp.downloadMatrixAsCsv(res.rows, 'LAPORAN_HASIL_UJIAN_TKA_SD.csv');
          } else {
            AdminApp.openPrintablePdfReport(res);
          }
        });
    },

    downloadMatrixAsCsv: function(rowsMatrix, filename) {
      var csvLines = [];
      for (var i = 0; i < rowsMatrix.length; i++) {
        var row = rowsMatrix[i];
        var cells = [];
        for (var j = 0; j < row.length; j++) {
          var val = String(row[j] !== undefined && row[j] !== null ? row[j] : '').replace(/"/g, '""');
          cells.push('"' + val + '"');
        }
        csvLines.push(cells.join(','));
      }
      var csvContent = '\uFEFF' + csvLines.join('\r\n');
      var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename || 'LAPORAN_TKA_SD.csv');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      UIToast.show('File ' + filename + ' berhasil diunduh.', 'success');
    },

    openPrintablePdfReport: function(reportData) {
      var rows = reportData.rows || [];
      var win = window.open('', '_blank');
      if (!win) {
        UIModal.warning('Pop-up Diblokir', 'Izinkan pop-up pada browser Anda untuk membuka jendela Cetak / Simpan PDF.');
        return;
      }

      var tableHtml = '<table border="1" cellspacing="0" cellpadding="6" style="width:100%;border-collapse:collapse;font-family:Arial,sans-serif;font-size:12px;">';
      for (var i = 0; i < rows.length; i++) {
        tableHtml += '<tr>';
        for (var j = 0; j < rows[i].length; j++) {
          var tag = i === 0 ? 'th' : 'td';
          tableHtml += '<' + tag + '>' + escapeHtmlClient(rows[i][j]) + '</' + tag + '>';
        }
        tableHtml += '</tr>';
      }
      tableHtml += '</table>';

      win.document.write(
        '<!DOCTYPE html><html><head><title>Laporan Hasil Ujian - ' + escapeHtmlClient(reportData.websiteName) + '</title></head>' +
        '<body style="padding:20px;font-family:Arial,sans-serif;">' +
        '<h2 style="margin:0 0 4px;">' + escapeHtmlClient(reportData.websiteName) + '</h2>' +
        '<p style="margin:0 0 16px;color:#555;">Laporan Resmi Hasil Latihan TKA SD • Dicetak pada: ' + escapeHtmlClient(reportData.generatedAt) + '</p>' +
        tableHtml +
        '<script>window.onload=function(){window.print();};<\/script></body></html>'
      );
      win.document.close();
    },

    /* ========================================================================
       MENU 10: ANALISIS HASIL BELAJAR & BUTIR SOAL TERSULIT
       ======================================================================== */
    renderAnalisisTab: function() {
      var container = document.getElementById('adminMainContent');
      UILoader.show('Menghitung Analisis Hasil Belajar...', 'Menganalisis rata-rata paket, kelas, dan tingkat kesulitan soal');

      callServerRpc('adminGetLearningAnalytics', [AppState.adminSessionToken, {}])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Gagal Memuat Analisis', (res && res.message) || 'Error');
            return;
          }

          var an = res.analytics;
          var pkgRows = '';
          for (var i = 0; i < (an.packageAnalytics || []).length; i++) {
            var p = an.packageAnalytics[i];
            pkgRows += '<tr><td>' + escapeHtmlClient(subjLabel(p.mataPelajaran)) + '</td><td><strong>' + escapeHtmlClient(p.namaPaket) + '</strong></td><td>' + p.jumlahPeserta + '</td><td><strong>' + p.rataRata + '</strong></td><td>' + p.nilaiTertinggi + '</td><td>' + p.nilaiTerendah + '</td></tr>';
          }

          var clsRows = '';
          for (var c = 0; c < (an.classSummary || []).length; c++) {
            var cl = an.classSummary[c];
            clsRows += '<tr><td><strong>' + escapeHtmlClient(cl.kelas) + '</strong></td><td>' + cl.totalUjian + '</td><td>' + cl.rataRataMatematika + '</td><td>' + cl.rataRataBahasaIndonesia + '</td></tr>';
          }

          var hardRows = '';
          for (var h = 0; h < (an.hardestQuestions || []).length; h++) {
            var hq = an.hardestQuestions[h];
            hardRows += '<tr>' +
              '<td>' + escapeHtmlClient(subjLabel(hq.mataPelajaran)) + ' — ' + escapeHtmlClient(hq.namaPaket) + '</td>' +
              '<td>No. ' + hq.urutanSoal + ' (' + escapeHtmlClient(hq.soalId) + ')</td>' +
              '<td>' + escapeHtmlClient(hq.jenisSoal) + '</td>' +
              '<td><strong style="color:#dc2626;">' + hq.correctPercent + '%</strong> (' + hq.correctCount + '/' + hq.totalAttempts + ')</td>' +
              '<td>' + hq.wrongCount + ' salah, ' + hq.emptyCount + ' kosong</td>' +
            '</tr>';
          }

          container.innerHTML =
            '<div class="section-top-bar">' +
              '<div>' +
                '<h2 class="page-title">Analisis Hasil Belajar &amp; Evaluasi Butir Soal</h2>' +
                '<p class="text-muted">Perbandingan rata-rata per paket, ringkasan kelas, dan daftar 15 soal yang paling sering dijawab salah.</p>' +
              '</div>' +
            '</div>' +

            '<div class="dashboard-two-col mb-12">' +
              '<div class="card">' +
                '<h3 class="section-heading">Rata-rata Nilai per Paket</h3>' +
                '<div class="table-responsive"><table class="data-table"><thead><tr><th>Mapel</th><th>Paket</th><th>Ujian</th><th>Rata-rata</th><th>Max</th><th>Min</th></tr></thead><tbody>' + (pkgRows || '<tr><td colspan="6">Belum ada data.</td></tr>') + '</tbody></table></div>' +
              '</div>' +
              '<div class="card">' +
                '<h3 class="section-heading">Ringkasan Capaian per Kelas</h3>' +
                '<div class="table-responsive"><table class="data-table"><thead><tr><th>Kelas</th><th>Total Latihan</th><th>Rata-rata Numerasi</th><th>Rata-rata Literasi</th></tr></thead><tbody>' + (clsRows || '<tr><td colspan="4">Belum ada data.</td></tr>') + '</tbody></table></div>' +
              '</div>' +
            '</div>' +

            '<div class="card">' +
              '<h3 class="section-heading">15 Butir Soal Paling Sering Dijawab Salah (Rekomendasi Evaluasi Guru)</h3>' +
              '<div class="table-responsive"><table class="data-table"><thead><tr><th>Mapel &amp; Paket</th><th>Nomor &amp; ID Soal</th><th>Tipe</th><th>Persentase Benar</th><th>Rincian Salah/Kosong</th></tr></thead><tbody>' + (hardRows || '<tr><td colspan="5">Belum ada data analisis butir soal.</td></tr>') + '</tbody></table></div>' +
            '</div>';
        });
    },

    /* ========================================================================
       MENU 11: LEADERBOARD TOP 5 (TAMPILAN LENGKAP KHUSUS ADMIN)
       ======================================================================== */
    renderAdminLeaderboardTab: function() {
      var container = document.getElementById('adminMainContent');
      UILoader.show('Memuat Leaderboard Admin...', 'Menghitung peringkat dengan identitas lengkap peserta');

      callServerRpc('getLeaderboard', [AppState.adminSessionToken, {}])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) return;

          function buildAdminLbTable(list) {
            if (!list || list.length === 0) return '<p class="text-muted">Belum ada siswa yang menyelesaikan latihan pada mapel ini.</p>';
            var h = '<table class="data-table"><thead><tr><th>Rank</th><th>Nama Lengkap</th><th>Kelas</th><th>Nilai Tertinggi (Sesi 2)</th><th>Jumlah Latihan</th></tr></thead><tbody>';
            for (var i = 0; i < list.length; i++) {
              var r = list[i];
              h += '<tr><td><strong>#' + r.peringkat + '</strong></td><td><strong>' + escapeHtmlClient(r.namaLengkapAdmin || r.namaTampilan) + '</strong></td><td>' + escapeHtmlClient(r.kelas) + '</td><td><strong style="color:#1d4ed8;">' + r.nilaiTertinggi + '</strong></td><td>' + r.jumlahLatihanValid + 'x</td></tr>';
            }
            h += '</tbody></table>';
            return h;
          }

          container.innerHTML =
            '<div class="section-top-bar">' +
              '<div>' +
                '<h2 class="page-title">Leaderboard Top 5 (Mode Identitas Lengkap Admin)</h2>' +
                '<p class="text-muted">Rumus: ' + escapeHtmlClient(res.rules.formula) + ' • Minimal ' + res.rules.minValidExams + ' ujian valid &amp; rata-rata minimal ' + res.rules.minAvgScore + '.</p>' +
              '</div>' +
            '</div>' +
            '<div class="card mb-12"><h3 class="section-heading">TOP 5 MATEMATIKA</h3><div class="table-responsive">' + buildAdminLbTable(res.matematika) + '</div></div>' +
            '<div class="card"><h3 class="section-heading">TOP 5 BAHASA INDONESIA</h3><div class="table-responsive">' + buildAdminLbTable(res.bahasaIndonesia) + '</div></div>';
        });
    },

    /* ========================================================================
       MENU 12: LOG AKTIVITAS, AUDIT ADMIN, LOG IMPOR, & LAPORAN SOAL SISWA
       ======================================================================== */
    renderLogTab: function(logType) {
      var type = logType || 'AKTIVITAS';
      var container = document.getElementById('adminMainContent');

      UILoader.show('Memuat Catatan Log (' + type + ')...', 'Mengambil data dari database');
      callServerRpc('adminGetActivityAndAuditLogs', [AppState.adminSessionToken, type])
        .then(function(res) {
          UILoader.hide();
          var list = (res && res.logs) || [];
          var tableHtml = '';

          if (type === 'AUDIT') {
            tableHtml = '<table class="data-table"><thead><tr><th>Waktu</th><th>Admin</th><th>Aksi</th><th>Target</th><th>Nilai Sebelum</th><th>Nilai Sesudah</th><th>Alasan</th></tr></thead><tbody>';
            for (var i = 0; i < list.length; i++) {
              var a = list[i];
              tableHtml += '<tr><td>' + escapeHtmlClient(a.TIMESTAMP) + '</td><td>' + escapeHtmlClient(a.USERNAME_ADMIN) + '</td><td><strong>' + escapeHtmlClient(a.JENIS_AKSI) + '</strong></td><td>' + escapeHtmlClient(a.ENTITAS_TARGET + ' (' + a.ID_TARGET + ')') + '</td><td>' + escapeHtmlClient(a.NILAI_SEBELUM) + '</td><td>' + escapeHtmlClient(a.NILAI_SESUDAH) + '</td><td>' + escapeHtmlClient(a.ALASAN) + '</td></tr>';
            }
            tableHtml += '</tbody></table>';
          } else if (type === 'IMPOR') {
            tableHtml = '<table class="data-table"><thead><tr><th>Waktu</th><th>Jenis Impor</th><th>Spreadsheet ID Sumber</th><th>Tab</th><th>Status</th><th>Total / Berhasil / Gagal</th></tr></thead><tbody>';
            for (var j = 0; j < list.length; j++) {
              var im = list[j];
              tableHtml += '<tr><td>' + escapeHtmlClient(im.TIMESTAMP) + '</td><td><strong>' + escapeHtmlClient(im.JENIS_IMPOR) + '</strong></td><td><code>' + escapeHtmlClient(im.SUMBER_SPREADSHEET_ID) + '</code></td><td>' + escapeHtmlClient(im.NAMA_SHEET_SUMBER) + '</td><td>' + escapeHtmlClient(im.STATUS_IMPOR) + '</td><td>' + im.TOTAL_BARIS + ' / ' + im.BERHASIL + ' / ' + im.GAGAL + '</td></tr>';
            }
            tableHtml += '</tbody></table>';
          } else if (type === 'LAPORAN_SOAL') {
            tableHtml = '<table class="data-table"><thead><tr><th>Waktu</th><th>ID Soal &amp; Paket</th><th>Kategori Masalah</th><th>Deskripsi Siswa</th><th>Status</th><th>Aksi</th></tr></thead><tbody>';
            for (var k = 0; k < list.length; k++) {
              var rp = list[k];
              tableHtml += '<tr><td>' + escapeHtmlClient(rp.TIMESTAMP) + '</td><td><strong>' + escapeHtmlClient(rp.SOAL_ID) + '</strong> (' + escapeHtmlClient(rp.MATA_PELAJARAN + ' - ' + rp.NAMA_PAKET) + ')</td><td>' + escapeHtmlClient(rp.KATEGORI_MASALAH) + '</td><td>' + escapeHtmlClient(rp.DESKRIPSI_LAPORAN) + '</td><td>' + escapeHtmlClient(rp.STATUS_TINDAK_LANJUT) + '</td><td><button type="button" class="btn btn-success btn-sm" onclick="AdminApp.resolveQuestionReportItem(\'' + rp.LAPORAN_ID + '\')">Tandai Selesai</button></td></tr>';
            }
            tableHtml += '</tbody></table>';
          } else {
            AdminApp.activityLogCache = list;
            tableHtml = AdminApp.buildActivityTimelineHtml_(list, '', '');
          }

          container.innerHTML =
            '<div class="section-top-bar">' +
              '<div><h2 class="page-title">Catatan Aktivitas</h2><p class="text-muted">Apa saja yang dilakukan siswa dan admin, dalam bahasa yang mudah dibaca.</p></div>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                '<button type="button" class="btn ' + (type === 'AKTIVITAS' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="AdminApp.renderLogTab(\'AKTIVITAS\')">Log Aktivitas Peserta</button>' +
                '<button type="button" class="btn ' + (type === 'AUDIT' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="AdminApp.renderLogTab(\'AUDIT\')">Audit Admin</button>' +
                '<button type="button" class="btn ' + (type === 'IMPOR' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="AdminApp.renderLogTab(\'IMPOR\')">Log Impor</button>' +
                '<button type="button" class="btn ' + (type === 'LAPORAN_SOAL' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="AdminApp.renderLogTab(\'LAPORAN_SOAL\')">Laporan Soal Siswa</button>' +
              '</div>' +
            '</div>' +
            (type === 'AKTIVITAS'
              ? '<div class="card">' +
                  '<div class="filter-bar-grid" style="margin-bottom:12px;">' +
                    '<input type="text" id="actLogSearch" class="form-control" placeholder="Cari nama siswa..." oninput="AdminApp.filterActivityLog_()">' +
                    '<select id="actLogTone" class="form-control" onchange="AdminApp.filterActivityLog_()">' +
                      '<option value="">Semua kejadian</option>' +
                      '<option value="danger">Hanya pelanggaran / penting</option>' +
                      '<option value="warn">Peringatan</option>' +
                      '<option value="ok">Kemajuan ujian</option>' +
                      '<option value="info">Info lainnya</option>' +
                    '</select>' +
                  '</div>' +
                  '<div class="log-legend"><span class="tone-dot tone-danger"></span> Pelanggaran/penting <span class="tone-dot tone-warn"></span> Peringatan <span class="tone-dot tone-ok"></span> Kemajuan ujian <span class="tone-dot tone-info"></span> Info</div>' +
                  '<div id="activityTimelineBox">' + tableHtml + '</div>' +
                '</div>'
              : '<div class="card"><div class="table-responsive">' + tableHtml + '</div></div>');
        });
    },

    formatShortTime_: function(ts) {
      var m = /(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(String(ts || ''));
      if (!m) return String(ts || '-');
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      return parseInt(m[3], 10) + ' ' + months[parseInt(m[2], 10) - 1] + ', ' + m[4] + ':' + m[5];
    },

    buildActivityTimelineHtml_: function(list, search, tone) {
      var q = String(search || '').toLowerCase();
      var html = '';
      var lastDay = '';
      var shown = 0;
      for (var i = 0; i < list.length; i++) {
        var lg = list[i];
        if (q && String(lg.namaSiswa || '').toLowerCase().indexOf(q) === -1) continue;
        if (tone && lg.nada !== tone) continue;
        var day = String(lg.waktu || '').substring(0, 10);
        if (day !== lastDay) {
          html += '<div class="log-day">' + escapeHtmlClient(AdminApp.formatShortTime_(day + ' 00:00').split(',')[0]) + '</div>';
          lastDay = day;
        }
        html += '<div class="log-item tone-' + escapeHtmlClient(lg.nada || 'info') + '">' +
          '<div class="log-icon">' + escapeHtmlClient(lg.ikon || '•') + '</div>' +
          '<div class="log-body">' +
            '<div class="log-title"><strong>' + escapeHtmlClient(lg.namaSiswa) + '</strong> — ' + escapeHtmlClient(lg.judul) + '</div>' +
            (lg.penjelasan ? '<div class="log-desc">' + escapeHtmlClient(lg.penjelasan) + '</div>' : '') +
            '<div class="log-meta">' + escapeHtmlClient(String(lg.waktu || '').substring(11, 16)) + ' • Kelas ' + escapeHtmlClient(lg.kelas || '-') + ' • ' + escapeHtmlClient(lg.sesi || '-') + '</div>' +
          '</div>' +
        '</div>';
        shown++;
        if (shown >= 300) break;
      }
      return html || '<p class="text-muted">Tidak ada catatan yang cocok.</p>';
    },

    filterActivityLog_: function() {
      var box = document.getElementById('activityTimelineBox');
      if (!box) return;
      box.innerHTML = this.buildActivityTimelineHtml_(
        this.activityLogCache || [],
        (document.getElementById('actLogSearch') || {}).value || '',
        (document.getElementById('actLogTone') || {}).value || ''
      );
    },

    resolveQuestionReportItem: function(laporanId) {
      callServerRpc('adminResolveQuestionReport', [AppState.adminSessionToken, {
        laporanId: laporanId,
        status: 'SELESAI_DITINDAKLANJUTI'
      }]).then(function(res) {
        if (res && res.ok) {
          UIToast.show(res.message, 'success');
          AdminApp.renderLogTab('LAPORAN_SOAL');
        }
      });
    },

    /* ========================================================================
       MENU 13: PENGATURAN SISTEM & UBAH PASSWORD ADMIN (RAMAH PENGGUNA AWAM)
       ======================================================================== */
    getFriendlySettingsCatalog: function() {
      return [
        {
          groupTitle: 'A. Identitas Website & Aturan Login Siswa',
          groupDesc: 'Atur nama aplikasi yang tampil di halaman depan serta aturan ketelitian saat siswa masuk.',
          items: [
            {
              key: 'WEBSITE_NAME',
              label: 'Nama Website / Aplikasi',
              help: 'Tampil di bagian atas halaman login dan laporan cetak.',
              type: 'text'
            },
            {
              key: 'SCHOOL_SUBTITLE',
              label: 'Subjudul Sekolah / Keterangan',
              help: 'Tampil di bawah judul utama website.',
              type: 'text'
            },
            {
              key: 'TOKEN_EXPIRY_MINUTES',
              label: 'Masa Berlaku Token Login Otomatis',
              help: 'Setelah waktu ini habis, website otomatis membuatkan token baru untuk siswa.',
              type: 'number',
              unit: 'Menit',
              min: 5,
              max: 120
            },
            {
              key: 'ALLOW_VERIFICATION_PASTE',
              label: 'Izinkan Siswa Copy-Paste Saat Verifikasi Nama & Tempat Lahir?',
              help: 'Pilih "Tidak" (Disarankan) agar siswa wajib belajar mengetik huruf besar/kecil namanya sendiri secara teliti.',
              type: 'boolean'
            },
            {
              key: 'BIRTH_YEAR_MIN',
              label: 'Batas Tahun Lahir Paling Awal (Dropdown Tanggal Lahir)',
              help: 'Tahun paling tua yang muncul pada pilihan tahun lahir siswa (Contoh: 2011).',
              type: 'number',
              unit: 'Tahun',
              min: 2005,
              max: 2025
            },
            {
              key: 'BIRTH_YEAR_MAX',
              label: 'Batas Tahun Lahir Paling Akhir (Dropdown Tanggal Lahir)',
              help: 'Tahun paling muda yang muncul pada pilihan tahun lahir siswa (Contoh: 2017).',
              type: 'number',
              unit: 'Tahun',
              min: 2005,
              max: 2025
            }
          ]
        },
        {
          groupTitle: 'B. Durasi Waktu & Aturan 3 Segmen Ujian',
          groupDesc: 'Atur lama waktu pengerjaan tiap segmen dan aturan pemilihan mata pelajaran.',
          items: [
            {
              key: 'SEGMEN1_DURATION_MINUTES',
              label: 'Durasi Waktu Segmen 1 (Latihan Soal Awal)',
              help: 'Waktu pemanasan bagi siswa untuk mengenal tombol navigasi (Standar: 10 Menit).',
              type: 'number',
              unit: 'Menit',
              min: 3,
              max: 60
            },
            {
              key: 'SEGMEN1_QUESTION_COUNT',
              label: 'Jumlah Soal pada Segmen 1 (Latihan Awal)',
              help: 'Banyaknya soal pemanasan di Segmen 1, diambil acak dari Bank Soal Numerasi & Literasi (Standar: 5 Soal).',
              type: 'number',
              unit: 'Butir Soal',
              min: 1,
              max: 20
            },
            {
              key: 'SEGMEN2_DURATION_MINUTES',
              label: 'Durasi Waktu Segmen 2 (Soal Inti 30 Soal)',
              help: 'Waktu utama pengerjaan 30 soal Numerasi atau Literasi (Standar: 60 Menit).',
              type: 'number',
              unit: 'Menit',
              min: 15,
              max: 180
            },
            {
              key: 'SEGMEN3_DURATION_MINUTES',
              label: 'Durasi Waktu Segmen 3 (Survei Karakter & Lingkungan Belajar)',
              help: 'Waktu pengisian survei di akhir ujian (Standar: 20 Menit).',
              type: 'number',
              unit: 'Menit',
              min: 5,
              max: 60
            },
            {
              key: 'SEGMEN3_QUESTION_COUNT',
              label: 'Jumlah Pertanyaan pada Segmen 3 (Survei)',
              help: 'Banyaknya pertanyaan survei yang ditampilkan kepada siswa (Standar: 15 Pertanyaan).',
              type: 'number',
              unit: 'Pertanyaan',
              min: 1,
              max: 40
            },
            {
              key: 'SEGMEN3_PGK_COUNT',
              label: 'Jumlah Soal PG Kompleks di Survei',
              help: 'Banyaknya soal survei PG Kompleks yang selalu diselipkan di Segmen 3 (Standar: 5).',
              type: 'number',
              unit: 'Soal',
              min: 0,
              max: 40
            },
            {
              key: 'MAX_ATTEMPTS_PER_DAY',
              label: 'Batas Mengerjakan Latihan per Hari',
              help: 'Berapa kali seorang siswa boleh memulai latihan TKA dalam satu hari (Standar: 5). Isi 0 jika tidak ingin dibatasi.',
              type: 'number',
              unit: 'Kali per Hari',
              min: 0,
              max: 50
            },
            {
              key: 'MAX_CONSECUTIVE_SAME_SUBJECT',
              label: 'Batas Memilih Mata Pelajaran yang Sama Berturut-turut',
              help: 'Jika diisi 2, maka setelah siswa mengerjakan Numerasi 2 kali berturut-turut, latihan ke-3 otomatis wajib Literasi.',
              type: 'number',
              unit: 'Kali Berturut-turut',
              min: 1,
              max: 10
            },
            {
              key: 'SHUFFLE_OPTIONS',
              label: 'Acak Urutan Pilihan Jawaban per Siswa',
              help: 'Urutan soal selalu diacak. Jika aktif, urutan pilihan A–E juga diacak sehingga siswa tidak bisa saling mencontek huruf jawaban. Kunci jawaban menyesuaikan otomatis.',
              type: 'select',
              options: [
                { value: 'TRUE', text: 'Ya, Acak Pilihan Jawaban (Disarankan)' },
                { value: 'FALSE', text: 'Tidak, Pilihan Tetap Berurutan' }
              ]
            },
            {
              key: 'ALLOW_MANUAL_PACKAGE_SELECT',
              label: 'Cara Pemilihan Paket Soal (Paket A, Paket B, Paket C)',
              help: 'Disarankan memilih "Otomatis Bergiliran" agar siswa mendapatkan paket soal yang bervariasi.',
              type: 'select',
              options: [
                { value: 'FALSE', text: 'Otomatis Bergiliran oleh Sistem (Disarankan)' },
                { value: 'TRUE', text: 'Siswa Bebas Memilih Paket Sendiri' }
              ]
            }
          ]
        },
        {
          groupTitle: 'C. Kedisiplinan Layar Penuh (Fullscreen) & Deteksi Menjawab Terlalu Cepat',
          groupDesc: 'Atur pengawasan selama ujian berlangsung agar siswa fokus dan tidak asal mengklik jawaban.',
          items: [
            {
              key: 'REQUIRE_FULLSCREEN',
              label: 'Wajibkan Mode Layar Penuh (Fullscreen) Saat Ujian?',
              help: 'Jika dipilih "Ya", siswa harus mengaktifkan layar penuh sebelum soal dibuka dan tidak boleh pindah aplikasi/tab.',
              type: 'boolean'
            },
            {
              key: 'ALLOW_MOBILE_VIEWPORT_FALLBACK',
              label: 'Izinkan Mode Kompatibilitas untuk HP / iPhone yang Tidak Mendukung Fullscreen?',
              help: 'Pilih "Ya" (Sangat Disarankan) agar siswa pengguna HP tetap bisa ujian dengan pengawasan pindah tab otomatis.',
              type: 'boolean'
            },
            {
              key: 'FAST_ANSWER_THRESHOLD_SEC',
              label: 'Batas Waktu Minimal Membaca Soal Biasa',
              help: 'Jika siswa memilih jawaban lebih cepat dari angka ini, sistem mencatatnya sebagai "Jawaban Terlalu Cepat" (Standar: 10 Detik).',
              type: 'number',
              unit: 'Detik / Soal',
              min: 3,
              max: 60
            },
            {
              key: 'FAST_ANSWER_LONG_STIMULUS_SEC',
              label: 'Batas Waktu Minimal Membaca Soal Cerita / Wacana Panjang',
              help: 'Batas waktu minimal untuk soal yang memiliki teks bacaan panjang (Standar: 15 Detik).',
              type: 'number',
              unit: 'Detik / Soal',
              min: 5,
              max: 90
            },
            {
              key: 'LIGHT_ANOMALY_STREAK',
              label: 'Munculkan Pengingat Ringan Setelah Menjawab Cepat Sebanyak:',
              help: 'Memberikan pesan pengingat ramah agar siswa tidak terburu-buru (Standar: 3 Soal Berturut-turut).',
              type: 'number',
              unit: 'Soal Berturut-turut',
              min: 2,
              max: 10
            },
            {
              key: 'HEAVY_ANOMALY_STREAK',
              label: 'Kunci Sementara (Masa Tenang) Setelah Menjawab Cepat Sebanyak:',
              help: 'Mengunci layar soal sementara jika siswa terus mengklik cepat tanpa membaca (Standar: 5 Soal Berturut-turut).',
              type: 'number',
              unit: 'Soal Berturut-turut',
              min: 3,
              max: 15
            },
            {
              key: 'HEAVY_ANOMALY_COOLDOWN_SEC',
              label: 'Lama Waktu Kunci Sementara (Masa Tenang / Cooldown)',
              help: 'Durasi jeda wajib sebelum siswa boleh lanjut mengerjakan lagi (180 Detik = 3 Menit).',
              type: 'number',
              unit: 'Detik',
              min: 30,
              max: 600
            },
            {
              key: 'IDLE_TIMEOUT_MINUTES',
              label: 'Hapus Otomatis Peserta yang Diam',
              help: 'Jika peserta tidak ada aktivitas atau percobaan masuk kembali selama waktu ini, ujian dibatalkan dan peserta harus mulai ulang dari awal. Selama belum lewat batas ini, siswa pasti melanjutkan sesi sebelumnya (Standar: 30 Menit).',
              type: 'number',
              unit: 'Menit',
              min: 5,
              max: 120
            },
            {
              key: 'MONITORING_POLL_SECONDS',
              label: 'Jeda Pembaruan Monitoring Peserta Aktif',
              help: 'Seberapa sering layar Monitor Peserta memperbarui data otomatis (Standar: 25 Detik).',
              type: 'number',
              unit: 'Detik',
              min: 15,
              max: 120
            }
          ]
        },
        {
          groupTitle: 'D. Penilaian, Pembahasan Soal, & Aturan Leaderboard Top 5',
          groupDesc: 'Atur penayangan nilai setelah ujian, pembahasan jawaban, serta syarat masuk peringkat 5 besar.',
          items: [
            {
              key: 'SHOW_SCORE_AFTER_EXAM',
              label: 'Tampilkan Nilai Langsung Setelah Siswa Selesai Ujian?',
              help: 'Jika dipilih "Ya", siswa langsung melihat skor akhirnya begitu menyelesaikan Segmen 3.',
              type: 'boolean'
            },
            {
              key: 'ALLOW_REVIEW_DISCUSSION',
              label: 'Izinkan Siswa Membuka Kunci & Pembahasan Setelah Ujian Selesai?',
              help: 'Jika dipilih "Ya", siswa dapat mempelajari pembahasan soal setelah ujiannya selesai (tidak pernah tampil saat ujian masih berjalan).',
              type: 'boolean'
            },
            {
              key: 'MCMA_SCORING_MODE',
              label: 'Cara Penilaian Soal Pilihan Ganda Kompleks (Lebih dari 1 Jawaban Benar)',
              help: 'Pilih apakah siswa harus memilih seluruh jawaban benar tanpa salah, atau boleh mendapat nilai sebagian.',
              type: 'select',
              options: [
                { value: 'STRICT', text: 'Harus Tepat Semua Baru Dapat Poin (Standar TKA)' },
                { value: 'PARTIAL', text: 'Beri Nilai Sebagian (Proporsional) Jika Sebagian Benar' }
              ]
            },
            {
              key: 'KATEGORI_SCORING_MODE',
              label: 'Cara Penilaian Soal Pilihan Ganda Kategori (Benar/Salah per Baris)',
              help: 'Pilih metode perhitungan poin untuk tabel pernyataan Benar/Salah atau Sesuai/Tidak Sesuai.',
              type: 'select',
              options: [
                { value: 'STRICT', text: 'Semua Baris Pernyataan Harus Tepat Baru Dapat Poin' },
                { value: 'PARTIAL', text: 'Beri Nilai Sebagian Sesuai Jumlah Baris yang Tepat' }
              ]
            },
            {
              key: 'LEADERBOARD_WEEKLY_RESET',
              label: 'Reset Leaderboard Setiap Minggu?',
              help: 'Jika "Ya", leaderboard hanya menghitung latihan sejak Senin 00.00 WIB. Riwayat dan nilai siswa tetap tersimpan.',
              type: 'boolean'
            },
            {
              key: 'TEMPLATE_TOKEN_EMAIL',
              label: 'Email Penerima Token "Buat Template"',
              help: 'Token 6 angka untuk tombol Buat Template dikirim ke email ini. Kosongkan untuk memakai email pemilik script.',
              type: 'text'
            },
            {
              key: 'LEADERBOARD_PRIVACY_MASK',
              label: 'Samarkan Nama Belakang Siswa pada Halaman Leaderboard Siswa?',
              help: 'Jika dipilih "Ya", nama "Muhammad Rizky Pratama" ditampilkan sebagai "Muhammad Rizky P." di halaman siswa.',
              type: 'boolean'
            }
          ]
        },
        {
          groupTitle: 'E. Pengaman Beban Server & Acara Besar (Banyak Peserta Serentak)',
          groupDesc: 'Pengaman otomatis agar web tetap lancar saat puluhan hingga ratusan siswa mengerjakan bersamaan.',
          items: [
            {
              key: 'BATCH_SAVE_ENABLED',
              label: 'Aktifkan Kirim Jawaban Bergelombang (Batch)?',
              help: 'Sangat disarankan "Ya". Jawaban siswa langsung aman di HP/laptop lalu dikirim berkelompok agar tidak membebani Google Sheets.',
              type: 'boolean'
            },
            {
              key: 'BATCH_SAVE_INTERVAL_MS',
              label: 'Jeda Pengumpulan Gelombang Jawaban',
              help: 'Lama jeda (milidetik) sebelum jawaban terkumpul dikirim bersama ke server (Standar: 4500 ms = 4,5 detik).',
              type: 'number',
              unit: 'Milidetik',
              min: 2000,
              max: 15000
            },
            {
              key: 'BATCH_SAVE_MAX_ITEMS',
              label: 'Jumlah Maksimal Jawaban per Gelombang Kirim',
              help: 'Jika siswa menjawab cepat sampai jumlah ini, gelombang langsung dikirim tanpa menunggu jeda habis (Standar: 5 jawaban).',
              type: 'number',
              unit: 'Jawaban',
              min: 2,
              max: 10
            },
            {
              key: 'ADAPTIVE_HEARTBEAT_ENABLED',
              label: 'Perlambat Sinyal "Masih Aktif" Otomatis Saat Server Sibuk?',
              help: 'Sangat disarankan "Ya". Saat server ramai/lambat, sinyal aktif otomatis melambat hingga 45–90 detik agar server lega kembali.',
              type: 'boolean'
            },
            {
              key: 'ENTRANCE_QUEUE_ENABLED',
              label: 'Nyalakan Antrean Masuk Acara Besar?',
              help: 'Nyalakan hanya saat acara serentak > 45 siswa. Peserta yang login berbarengan otomatis masuk Ruang Tunggu sebentar lalu diloloskan bergiliran.',
              type: 'boolean'
            },
            {
              key: 'ENTRANCE_QUEUE_MAX_PER_MIN',
              label: 'Batas Maksimal Peserta Login per Menit (Saat Antrean Aktif)',
              help: 'Banyaknya siswa yang diizinkan menyelesaikan login setiap 1 menit saat mode acara besar aktif (Standar: 20 siswa/menit).',
              type: 'number',
              unit: 'Siswa / Menit',
              min: 5,
              max: 60
            }
          ]
        }
      ];
    },

    renderPengaturanTab: function() {
      var container = document.getElementById('adminMainContent');
      UILoader.show('Memuat Pengaturan...', 'Menyiapkan tampilan pengaturan yang mudah dipahami');

      callServerRpc('adminGetSystemSettings', [AppState.adminSessionToken])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.danger('Gagal Memuat Pengaturan', (res && res.message) || 'Error');
            return;
          }

          var rawList = res.settings || [];
          var valueMap = {};
          for (var i = 0; i < rawList.length; i++) {
            valueMap[rawList[i].key] = rawList[i].value;
          }

          var catalog = AdminApp.getFriendlySettingsCatalog();
          var groupsHtml = '';

          for (var g = 0; g < catalog.length; g++) {
            var grp = catalog[g];
            var itemsHtml = '';

            for (var j = 0; j < grp.items.length; j++) {
              var item = grp.items[j];
              var curVal = valueMap.hasOwnProperty(item.key) ? String(valueMap[item.key]) : '';
              var inputControlHtml = '';

              if (item.type === 'boolean') {
                var isTrue = (curVal.toUpperCase() === 'TRUE' || curVal === '1');
                inputControlHtml =
                  '<select class="form-control setting-input-field" data-config-key="' + escapeHtmlClient(item.key) + '">' +
                    '<option value="TRUE" ' + (isTrue ? 'selected' : '') + '>Ya (Aktifkan)</option>' +
                    '<option value="FALSE" ' + (!isTrue ? 'selected' : '') + '>Tidak (Nonaktifkan)</option>' +
                  '</select>';
              } else if (item.type === 'select') {
                inputControlHtml = '<select class="form-control setting-input-field" data-config-key="' + escapeHtmlClient(item.key) + '">';
                for (var o = 0; o < item.options.length; o++) {
                  var opt = item.options[o];
                  var sel = (curVal.toUpperCase() === opt.value.toUpperCase()) ? 'selected' : '';
                  inputControlHtml += '<option value="' + escapeHtmlClient(opt.value) + '" ' + sel + '>' + escapeHtmlClient(opt.text) + '</option>';
                }
                inputControlHtml += '</select>';
              } else if (item.type === 'number') {
                inputControlHtml =
                  '<div style="display:flex;align-items:center;gap:8px;">' +
                    '<input type="number" class="form-control setting-input-field" style="max-width:140px;" data-config-key="' + escapeHtmlClient(item.key) + '" value="' + escapeHtmlClient(curVal) + '" ' +
                    (item.min !== undefined ? 'min="' + item.min + '" ' : '') +
                    (item.max !== undefined ? 'max="' + item.max + '" ' : '') + '>' +
                    '<span style="font-weight:700;color:#334155;font-size:0.9rem;">' + escapeHtmlClient(item.unit || '') + '</span>' +
                  '</div>';
              } else {
                inputControlHtml =
                  '<input type="text" class="form-control setting-input-field" data-config-key="' + escapeHtmlClient(item.key) + '" value="' + escapeHtmlClient(curVal) + '">';
              }

              itemsHtml +=
                '<div style="padding:14px 0;border-bottom:1px solid #e2e8f0;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;align-items:center;">' +
                  '<div>' +
                    '<strong style="display:block;font-size:0.96rem;color:#0f172a;">' + escapeHtmlClient(item.label) + '</strong>' +
                    '<span class="text-muted" style="font-size:0.84rem;display:block;margin-top:2px;">' + escapeHtmlClient(item.help) + '</span>' +
                  '</div>' +
                  '<div>' + inputControlHtml + '</div>' +
                '</div>';
            }

            groupsHtml +=
              '<div class="card mb-12">' +
                '<h3 class="section-heading" style="color:#1e3a8a;">' + escapeHtmlClient(grp.groupTitle) + '</h3>' +
                '<p class="section-sub">' + escapeHtmlClient(grp.groupDesc) + '</p>' +
                '<div>' + itemsHtml + '</div>' +
              '</div>';
          }

          var admUser = (res.adminProfile && res.adminProfile.username) ? res.adminProfile.username : 'admin_utama';
          var admName = (res.adminProfile && res.adminProfile.namaLengkap) ? res.adminProfile.namaLengkap : 'Administrator';

          var maintEnabled = String(valueMap.MAINTENANCE_ENABLED || 'FALSE').toUpperCase() === 'TRUE';
          var maintAutoOpen = String(valueMap.MAINTENANCE_AUTO_OPEN || 'TRUE').toUpperCase() !== 'FALSE';
          var maintUntilRaw = String(valueMap.MAINTENANCE_UNTIL || '').trim();
          var maintUntilInputVal = maintUntilRaw ? maintUntilRaw.replace(' ', 'T').substring(0, 16) : '';
          var maintMsgVal = String(valueMap.MAINTENANCE_MESSAGE || 'Website sedang dalam perbaikan dan pembaruan sistem. Mohon maaf atas ketidaknyamanannya, silakan coba kembali sesuai jadwal di bawah.');

          var maintCardHtml =
            '<div class="card mb-12 maint-admin-card ' + (maintEnabled ? 'is-active' : '') + '">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;">' +
                '<div>' +
                  '<div class="card-badge-top badge-amber" style="margin-bottom:6px;">TUTUP WEBSITE SEMENTARA (MODE MAINTENANCE)</div>' +
                  '<h3 class="section-heading" style="margin:0;">Kendali Akses Siswa &amp; Pesan Perbaikan</h3>' +
                '</div>' +
                '<span class="maint-status-pill ' + (maintEnabled ? 'is-closed' : 'is-open') + '">' +
                  (maintEnabled ? '🔒 WEBSITE DITUTUP (MAINTENANCE AKTIF)' : '🟢 WEBSITE TERBUKA NORMAL') +
                '</span>' +
              '</div>' +
              '<p class="section-sub">Saat Mode Maintenance diaktifkan, siswa akan melihat layar informasi perbaikan beserta perkiraan jam buka kembali. <strong>Admin/Guru tetap bisa login kapan saja</strong> untuk mengelola sistem.</p>' +

              '<div class="filter-bar-grid" style="margin-bottom:10px;">' +
                '<div>' +
                  '<label class="form-label" for="maintEnabledSelect">Status Akses Website</label>' +
                  '<select id="maintEnabledSelect" class="form-control">' +
                    '<option value="FALSE"' + (!maintEnabled ? ' selected' : '') + '>Terbuka Normal (Siswa Bisa Login &amp; Latihan)</option>' +
                    '<option value="TRUE"' + (maintEnabled ? ' selected' : '') + '>Tutup Sementara (Tampilkan Halaman Maintenance)</option>' +
                  '</select>' +
                '</div>' +
                '<div>' +
                  '<label class="form-label" for="maintUntilInput">Bisa Diakses Kembali Pada (WIB)</label>' +
                  '<input type="datetime-local" id="maintUntilInput" class="form-control" value="' + escapeHtmlClient(maintUntilInputVal) + '">' +
                  '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">' +
                    '<button type="button" class="btn-chip" onclick="AdminApp.setMaintenanceQuickOffset_(30)">+30 Mnt</button>' +
                    '<button type="button" class="btn-chip" onclick="AdminApp.setMaintenanceQuickOffset_(60)">+1 Jam</button>' +
                    '<button type="button" class="btn-chip" onclick="AdminApp.setMaintenanceQuickOffset_(120)">+2 Jam</button>' +
                    '<button type="button" class="btn-chip" onclick="AdminApp.setMaintenanceQuickOffset_(0)">Kosongkan Jam</button>' +
                  '</div>' +
                '</div>' +
              '</div>' +

              '<div class="form-group" style="margin-bottom:10px;">' +
                '<label class="form-label" for="maintMessageInput">Pesan Informasi Manual untuk Pengunjung</label>' +
                '<textarea id="maintMessageInput" class="form-control" rows="3" placeholder="Contoh: Sedang dilakukan pembaruan bank soal Literasi & Survei. Silakan coba kembali pukul 13.00 WIB.">' + escapeHtmlClient(maintMsgVal) + '</textarea>' +
              '</div>' +

              '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">' +
                '<label style="display:flex;align-items:center;gap:8px;font-size:0.88rem;font-weight:700;cursor:pointer;">' +
                  '<input type="checkbox" id="maintAutoOpenCheck" ' + (maintAutoOpen ? 'checked' : '') + '>' +
                  'Buka kembali akses siswa secara otomatis setelah melewati jam di atas' +
                '</label>' +
                '<button type="button" class="btn ' + (maintEnabled ? 'btn-warning' : 'btn-primary') + '" onclick="AdminApp.saveMaintenanceSettings()">Simpan Pengaturan Maintenance</button>' +
              '</div>' +
            '</div>';

          container.innerHTML =
            '<div class="section-top-bar">' +
              '<div>' +
                '<h2 class="page-title">Pengaturan Website &amp; Keamanan Akun Admin</h2>' +
                '<p class="text-muted">Ubah password admin atau sesuaikan aturan latihan dengan mudah tanpa perlu membuka Google Apps Script.</p>' +
              '</div>' +
              '<button type="button" class="btn btn-primary btn-lg" onclick="AdminApp.saveAllSystemSettings()">Simpan Semua Pengaturan Website</button>' +
            '</div>' +

            /* KARTU KHUSUS MODE MAINTENANCE (TUTUP WEBSITE SEMENTARA) */
            maintCardHtml +

            /* KARTU KHUSUS GANTI PASSWORD & USERNAME ADMIN */
            '<div class="card mb-12" style="border:2px solid #93c5fd;background:linear-gradient(to bottom right, #ffffff, #eff6ff);">' +
              '<div class="card-badge-top">KEAMANAN AKUN GURU / ADMIN</div>' +
              '<h3 class="section-heading">Ubah Password &amp; Username Admin Langsung dari Website</h3>' +
              '<p class="section-sub">Anda tidak perlu membuka Google Apps Script lagi untuk mengganti password. Cukup isi formulir di bawah ini lalu klik <strong>Simpan Password &amp; Profil Admin Baru</strong>.</p>' +

              '<div class="filter-bar-grid">' +
                '<div>' +
                  '<label class="form-label" for="admAccUsername">Username Login Admin</label>' +
                  '<input type="text" id="admAccUsername" class="form-control" placeholder="Contoh: admin_utama" value="' + escapeHtmlClient(admUser) + '">' +
                  '<span class="form-hint">Tanpa spasi (dipakai saat login admin).</span>' +
                '</div>' +
                '<div>' +
                  '<label class="form-label" for="admAccFullName">Nama Tampilan Guru / Admin</label>' +
                  '<input type="text" id="admAccFullName" class="form-control" placeholder="Contoh: Ibu Budiarti, S.Pd." value="' + escapeHtmlClient(admName) + '">' +
                '</div>' +
                '<div>' +
                  '<label class="form-label" for="admAccCurrentPass">Password Admin Saat Ini (Wajib)</label>' +
                  '<div class="password-input-group">' +
                    '<input type="password" id="admAccCurrentPass" class="form-control" placeholder="Ketik password lama Anda">' +
                    '<button type="button" id="btnToggleAdmOld" class="password-toggle-btn" onclick="StudentAuth.togglePasswordVisibility(\'admAccCurrentPass\', \'btnToggleAdmOld\')">Lihat</button>' +
                  '</div>' +
                '</div>' +
              '</div>' +

              '<div class="filter-bar-grid" style="margin-top:8px;">' +
                '<div>' +
                  '<label class="form-label" for="admAccNewPass">Password Admin Baru</label>' +
                  '<div class="password-input-group">' +
                    '<input type="password" id="admAccNewPass" class="form-control" placeholder="Minimal 6 karakter">' +
                    '<button type="button" id="btnToggleAdmNew" class="password-toggle-btn" onclick="StudentAuth.togglePasswordVisibility(\'admAccNewPass\', \'btnToggleAdmNew\')">Lihat</button>' +
                  '</div>' +
                  '<span class="form-hint">Kosongkan jika hanya ingin mengubah Nama Tampilan/Username.</span>' +
                '</div>' +
                '<div>' +
                  '<label class="form-label" for="admAccConfirmPass">Ulangi Password Admin Baru</label>' +
                  '<div class="password-input-group">' +
                    '<input type="password" id="admAccConfirmPass" class="form-control" placeholder="Ketik ulang password baru">' +
                    '<button type="button" id="btnToggleAdmConf" class="password-toggle-btn" onclick="StudentAuth.togglePasswordVisibility(\'admAccConfirmPass\', \'btnToggleAdmConf\')">Lihat</button>' +
                  '</div>' +
                '</div>' +
                '<div style="display:flex;align-items:flex-end;">' +
                  '<button type="button" class="btn btn-warning btn-block" onclick="AdminApp.submitChangeAdminPassword()">Simpan Password &amp; Profil Admin Baru</button>' +
                '</div>' +
              '</div>' +
            '</div>' +

            /* LOGO WEBSITE */
            '<div class="card mb-12">' +
              '<div class="card-badge-top">TAMPILAN</div>' +
              '<h3 class="section-heading">Logo Website</h3>' +
              '<p class="section-sub">Logo tampil di pojok kiri atas halaman siswa dan panel admin, menggantikan tulisan singkatan (TKA / ADM). Gunakan gambar persegi (PNG/JPG). Gambar otomatis diperkecil.</p>' +
              '<div class="logo-setting-row">' +
                '<div id="logoSettingPreview" class="logo-setting-preview">' + (valueMap.APP_LOGO_DATA && /^data:image\//.test(valueMap.APP_LOGO_DATA) ? '<img src="' + valueMap.APP_LOGO_DATA + '" alt="Logo">' : '<span>TKA</span>') + '</div>' +
                '<div class="logo-setting-actions">' +
                  '<input type="file" id="logoFileInput" accept="image/png,image/jpeg,image/webp" class="hidden" onchange="AdminApp.onLogoFileChosen_(this)">' +
                  '<button type="button" class="btn btn-primary" onclick="document.getElementById(\'logoFileInput\').click()">Pilih Gambar Logo</button>' +
                  '<button type="button" class="btn btn-secondary" onclick="AdminApp.saveLogo_(\'\')">Hapus Logo</button>' +
                  '<span class="form-hint">Setelah memilih gambar, atur ukuran &amp; posisinya, lalu simpan.</span>' +
                '</div>' +
              '</div>' +
              '<div id="logoEditorBox" class="logo-editor hidden"></div>' +
            '</div>' +

            /* DAFTAR PENGATURAN TERKELOMPOK RAMAH AWAM */
            groupsHtml +

            '<div style="margin-top:16px;text-align:right;">' +
              '<button type="button" class="btn btn-primary btn-lg" onclick="AdminApp.saveAllSystemSettings()">Simpan Semua Pengaturan Website</button>' +
            '</div>';
        });
    },

    submitChangeAdminPassword: function() {
      var newUsername = document.getElementById('admAccUsername').value.trim();
      var newFullName = document.getElementById('admAccFullName').value.trim();
      var currentPass = document.getElementById('admAccCurrentPass').value;
      var newPass = document.getElementById('admAccNewPass').value;
      var confirmPass = document.getElementById('admAccConfirmPass').value;

      if (!currentPass) {
        UIModal.warning('Password Saat Ini Wajib Diisi', 'Masukkan password admin Anda saat ini terlebih dahulu sebagai konfirmasi keamanan.');
        return;
      }

      if (!newUsername || /\s/.test(newUsername)) {
        UIModal.warning('Username Belum Sesuai', 'Username admin tidak boleh kosong dan tidak boleh mengandung spasi.');
        return;
      }

      if (newPass || confirmPass) {
        if (newPass.length < 6) {
          UIModal.warning('Password Baru Terlalu Pendek', 'Password admin baru minimal harus terdiri dari 6 karakter.');
          return;
        }
        if (newPass !== confirmPass) {
          UIModal.warning('Konfirmasi Password Tidak Sama', 'Ketikan pada kolom "Password Admin Baru" dan "Ulangi Password Admin Baru" belum sama persis.');
          return;
        }
      }

      UILoader.show('Menyimpan Password & Profil Admin...', 'Mengamankan password dengan enkripsi hash di server');
      callServerRpc('adminUpdateOwnAccount', [AppState.adminSessionToken, {
        currentPassword: currentPass,
        newUsername: newUsername,
        newFullName: newFullName,
        newPassword: newPass
      }])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.warning('Belum Berhasil Menyimpan', (res && res.message) || 'Periksa kembali password Anda.');
            return;
          }

          document.getElementById('admAccCurrentPass').value = '';
          document.getElementById('admAccNewPass').value = '';
          document.getElementById('admAccConfirmPass').value = '';

          if (res.updatedProfile && res.updatedProfile.namaLengkap) {
            var sbLabel = document.getElementById('adminSidebarUserLabel');
            if (sbLabel) sbLabel.textContent = res.updatedProfile.namaLengkap;
          }

          UIModal.info('Akun Admin Berhasil Diperbarui', res.message);
        })
        .catch(function(err) {
          UILoader.hide();
          UIModal.danger('Gangguan Koneksi', err.message);
        });
    },

    /* ===================== EDITOR LOGO =====================
       - Latar transparan dipertahankan (tidak pernah diubah jadi hitam)
       - Pinggiran kosong dipotong otomatis, logo diletakkan di tengah
       - Admin bisa mengatur ukuran, posisi, dan latar (transparan / putih kotak / putih bulat)
       ======================================================== */
    logoEditor: null,

    onLogoFileChosen_: function(input) {
      var file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      if (!/^image\//.test(file.type)) { UIModal.warning('Bukan Gambar', 'Pilih file gambar PNG, JPG, atau WEBP.'); return; }
      var reader = new FileReader();
      reader.onload = function() {
        var img = new Image();
        img.onload = function() { AdminApp.openLogoEditor_(img); };
        img.onerror = function() { UIModal.warning('Gagal Membaca Gambar', 'File gambar tidak bisa dibaca. Coba file lain.'); };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    },

    // Cari batas isi logo (abaikan pinggiran transparan / pinggiran polos sewarna sudut)
    detectLogoBounds_: function(img) {
      var maxSide = 600;
      var sc = Math.min(1, maxSide / Math.max(img.width, img.height));
      var w = Math.max(1, Math.round(img.width * sc)), h = Math.max(1, Math.round(img.height * sc));
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      var ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      var data;
      try { data = ctx.getImageData(0, 0, w, h).data; } catch (e) { return { x: 0, y: 0, w: img.width, h: img.height, hasAlpha: false }; }
      var hasAlpha = false;
      for (var a = 3; a < data.length; a += 16) { if (data[a] < 250) { hasAlpha = true; break; } }
      var r0 = data[0], g0 = data[1], b0 = data[2];
      var isEmpty = function(i) {
        if (hasAlpha) return data[i + 3] < 12;
        return Math.abs(data[i] - r0) < 14 && Math.abs(data[i + 1] - g0) < 14 && Math.abs(data[i + 2] - b0) < 14;
      };
      var minX = w, minY = h, maxX = -1, maxY = -1;
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          if (!isEmpty((y * w + x) * 4)) {
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < 0) return { x: 0, y: 0, w: img.width, h: img.height, hasAlpha: hasAlpha };
      return { x: minX / sc, y: minY / sc, w: (maxX - minX + 1) / sc, h: (maxY - minY + 1) / sc, hasAlpha: hasAlpha };
    },

    openLogoEditor_: function(img) {
      var bounds = this.detectLogoBounds_(img);
      this.logoEditor = { img: img, bounds: bounds, zoom: 100, offX: 0, offY: 0, bg: 'none' };
      var box = document.getElementById('logoEditorBox');
      box.innerHTML =
        '<div class="logo-editor-grid">' +
          '<div class="logo-editor-stage">' +
            '<canvas id="logoEditorCanvas" width="240" height="240"></canvas>' +
            '<div class="logo-editor-caption">Area kotak = bentuk logo yang akan tampil</div>' +
          '</div>' +
          '<div class="logo-editor-controls">' +
            '<label class="form-sublabel">Ukuran logo</label>' +
            '<input type="range" id="logoZoom" min="50" max="160" value="100" oninput="AdminApp.updateLogoEditor_(\'zoom\', this.value)">' +
            '<label class="form-sublabel">Geser kiri / kanan</label>' +
            '<input type="range" id="logoOffX" min="-40" max="40" value="0" oninput="AdminApp.updateLogoEditor_(\'offX\', this.value)">' +
            '<label class="form-sublabel">Geser atas / bawah</label>' +
            '<input type="range" id="logoOffY" min="-40" max="40" value="0" oninput="AdminApp.updateLogoEditor_(\'offY\', this.value)">' +
            '<label class="form-sublabel">Latar logo</label>' +
            '<div class="logo-bg-options">' +
              '<button type="button" class="logo-bg-btn active" data-bg="none" onclick="AdminApp.updateLogoEditor_(\'bg\', \'none\')">Tanpa latar</button>' +
              '<button type="button" class="logo-bg-btn" data-bg="square" onclick="AdminApp.updateLogoEditor_(\'bg\', \'square\')">Putih kotak</button>' +
              '<button type="button" class="logo-bg-btn" data-bg="circle" onclick="AdminApp.updateLogoEditor_(\'bg\', \'circle\')">Putih bulat</button>' +
            '</div>' +
            '<div class="logo-live-preview">' +
              '<span class="form-sublabel" style="margin:0;">Contoh tampilan:</span>' +
              '<div class="logo-live-sample light"><img id="logoLiveA" alt=""><span>RUANG LATIHAN TKA SD</span></div>' +
              '<div class="logo-live-sample dark"><img id="logoLiveB" alt=""><span>PANEL ADMIN</span></div>' +
            '</div>' +
            '<div class="logo-editor-actions">' +
              '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.resetLogoEditor_()">Pas Otomatis</button>' +
              '<button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById(\'logoEditorBox\').classList.add(\'hidden\')">Batal</button>' +
              '<button type="button" class="btn btn-primary" onclick="AdminApp.saveLogoFromEditor_()">Simpan Logo</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      box.classList.remove('hidden');
      this.renderLogoEditor_();
      try { box.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
    },

    updateLogoEditor_: function(field, val) {
      var st = this.logoEditor;
      if (!st) return;
      st[field] = field === 'bg' ? val : parseFloat(val);
      if (field === 'bg') {
        var btns = document.querySelectorAll('.logo-bg-btn');
        for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('active', btns[i].getAttribute('data-bg') === val);
      }
      this.renderLogoEditor_();
    },

    resetLogoEditor_: function() {
      var st = this.logoEditor;
      if (!st) return;
      st.zoom = 100; st.offX = 0; st.offY = 0;
      document.getElementById('logoZoom').value = 100;
      document.getElementById('logoOffX').value = 0;
      document.getElementById('logoOffY').value = 0;
      this.renderLogoEditor_();
    },

    // Gambar logo ke kanvas persegi berukuran size (transparan kecuali dipilih latar putih)
    drawLogoToCanvas_: function(canvas, size, withGuide) {
      var st = this.logoEditor;
      var ctx = canvas.getContext('2d');
      canvas.width = size; canvas.height = size;
      ctx.clearRect(0, 0, size, size);
      if (withGuide) {
        var cell = size / 12;
        for (var gy = 0; gy < 12; gy++) for (var gx = 0; gx < 12; gx++) {
          ctx.fillStyle = (gx + gy) % 2 ? '#e2e8f0' : '#f8fafc';
          ctx.fillRect(gx * cell, gy * cell, cell, cell);
        }
      }
      var pad = st.bg === 'none' ? 0.04 : 0.14;
      if (st.bg === 'square' || st.bg === 'circle') {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        if (st.bg === 'circle') ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
        else {
          var rr = size * 0.2;
          ctx.moveTo(rr, 0); ctx.arcTo(size, 0, size, size, rr); ctx.arcTo(size, size, 0, size, rr);
          ctx.arcTo(0, size, 0, 0, rr); ctx.arcTo(0, 0, size, 0, rr); ctx.closePath();
        }
        ctx.fill();
      }
      var b = st.bounds;
      var avail = size * (1 - pad * 2);
      var fit = Math.min(avail / b.w, avail / b.h) * (st.zoom / 100);
      var dw = b.w * fit, dh = b.h * fit;
      var dx = (size - dw) / 2 + (st.offX / 100) * size;
      var dy = (size - dh) / 2 + (st.offY / 100) * size;
      ctx.save();
      if (st.bg === 'circle') { ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); ctx.clip(); }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(st.img, b.x, b.y, b.w, b.h, dx, dy, dw, dh);
      ctx.restore();
      if (withGuide) {
        ctx.strokeStyle = 'rgba(99,102,241,0.7)'; ctx.setLineDash([6, 5]); ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, size - 2, size - 2);
      }
    },

    renderLogoEditor_: function() {
      var cv = document.getElementById('logoEditorCanvas');
      if (!cv || !this.logoEditor) return;
      this.drawLogoToCanvas_(cv, 240, true);
      var out = document.createElement('canvas');
      this.drawLogoToCanvas_(out, 96, false);
      var url = out.toDataURL('image/png');
      var a = document.getElementById('logoLiveA'), b = document.getElementById('logoLiveB');
      if (a) a.src = url; if (b) b.src = url;
    },

    saveLogoFromEditor_: function() {
      if (!this.logoEditor) return;
      var sizes = [192, 160, 128, 96];
      var data = '';
      for (var i = 0; i < sizes.length; i++) {
        var cv = document.createElement('canvas');
        this.drawLogoToCanvas_(cv, sizes[i], false);
        // PNG & WEBP sama-sama menjaga latar transparan (JPG tidak dipakai agar tidak menjadi hitam)
        data = cv.toDataURL('image/png');
        if (data.length > 30000) {
          var webp = cv.toDataURL('image/webp', 0.9);
          if (webp.indexOf('data:image/webp') === 0 && webp.length < data.length) data = webp;
        }
        if (data.length <= 30000) break;
      }
      if (data.length > 40000) { UIModal.warning('Logo Terlalu Rumit', 'Gambar masih terlalu besar. Coba logo yang lebih sederhana.'); return; }
      document.getElementById('logoEditorBox').classList.add('hidden');
      this.saveLogo_(data);
    },

    saveLogo_: function(dataUrl) {
      UILoader.show(dataUrl ? 'Menyimpan Logo...' : 'Menghapus Logo...', 'Menerapkan ke semua halaman');
      callServerRpc('adminSaveAppLogo', [AppState.adminSessionToken, dataUrl])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.warning('Gagal Menyimpan Logo', (res && res.message) || 'Error');
            return;
          }
          AppState.config.logoData = res.logoData || '';
          AppBranding.applyLogo(AppState.config.logoData);
          var prev = document.getElementById('logoSettingPreview');
          if (prev) prev.innerHTML = res.logoData ? '<img src="' + res.logoData + '" alt="Logo">' : '<span>TKA</span>';
          UIToast.show(res.message, 'success', 4000);
        });
    },

    setMaintenanceQuickOffset_: function(addMinutes) {
      var input = document.getElementById('maintUntilInput');
      if (!input) return;
      if (!addMinutes) {
        input.value = '';
        return;
      }
      var target = new Date(new Date().getTime() + (addMinutes * 60 * 1000));
      var pad = function(n) { return ('0' + n).slice(-2); };
      input.value = target.getFullYear() + '-' + pad(target.getMonth() + 1) + '-' + pad(target.getDate()) +
        'T' + pad(target.getHours()) + ':' + pad(target.getMinutes());
    },

    saveMaintenanceSettings: function() {
      var enabledVal = document.getElementById('maintEnabledSelect') ? document.getElementById('maintEnabledSelect').value : 'FALSE';
      var untilRaw = document.getElementById('maintUntilInput') ? document.getElementById('maintUntilInput').value.trim() : '';
      var msgVal = document.getElementById('maintMessageInput') ? document.getElementById('maintMessageInput').value.trim() : '';
      var autoOpenVal = (document.getElementById('maintAutoOpenCheck') && document.getElementById('maintAutoOpenCheck').checked) ? 'TRUE' : 'FALSE';

      var untilFormatted = untilRaw ? untilRaw.replace('T', ' ') : '';
      if (enabledVal === 'TRUE' && !msgVal) {
        UIModal.warning('Pesan Maintenance Kosong', 'Tuliskan pesan informasi singkat agar siswa mengetahui bahwa website sedang dalam perbaikan.');
        return;
      }

      UILoader.show('Menyimpan Pengaturan Maintenance...', enabledVal === 'TRUE' ? 'Menutup sementara akses siswa' : 'Membuka kembali akses website');
      callServerRpc('adminSaveSystemSettings', [AppState.adminSessionToken, {
        MAINTENANCE_ENABLED: enabledVal,
        MAINTENANCE_UNTIL: untilFormatted,
        MAINTENANCE_MESSAGE: msgVal,
        MAINTENANCE_AUTO_OPEN: autoOpenVal
      }])
        .then(function(res) {
          UILoader.hide();
          if (res && res.ok) {
            UIToast.show(
              enabledVal === 'TRUE'
                ? 'Mode Maintenance AKTIF. Akses siswa ditutup sementara.'
                : 'Mode Maintenance NONAKTIF. Website terbuka normal untuk siswa.',
              enabledVal === 'TRUE' ? 'warning' : 'success',
              4500
            );
            AdminApp.renderPengaturanTab();
          } else {
            UIModal.warning('Gagal Menyimpan Maintenance', (res && res.message) || 'Error');
          }
        })
        .catch(function(err) {
          UILoader.hide();
          UIModal.danger('Error', err.message);
        });
    },

    saveAllSystemSettings: function() {
      var inputs = document.querySelectorAll('.setting-input-field');
      var map = {};
      for (var i = 0; i < inputs.length; i++) {
        var k = inputs[i].getAttribute('data-config-key');
        if (k) map[k] = inputs[i].value.trim();
      }

      UILoader.show('Menyimpan Pengaturan Website...', 'Menerapkan perubahan ke seluruh halaman siswa');
      callServerRpc('adminSaveSystemSettings', [AppState.adminSessionToken, map])
        .then(function(res) {
          UILoader.hide();
          if (res && res.ok) {
            UIToast.show('Seluruh pengaturan berhasil disimpan!', 'success');
          } else {
            UIModal.warning('Gagal Menyimpan Pengaturan', (res && res.message) || 'Error');
          }
        });
    },

    /* ========================================================================
       MENU 14: UJI BEBAN SERVER, 5 PENGAMAN, & PANDUAN JUMLAH SISWA AMAN
       ======================================================================== */
    loadTestState: {
      selectedCount: 30,
      selectedMode: 'REALISTIC',
      running: false,
      cancelled: false,
      overview: null
    },

    renderUjiBebanTab: function() {
      var container = document.getElementById('adminMainContent');
      container.innerHTML = '<div class="card"><p class="text-muted">Memuat panel Uji Beban, status pengaman server, dan panduan kapasitas...</p></div>';

      callServerRpc('adminGetLoadTestOverview', [AppState.adminSessionToken])
        .then(function(res) {
          if (!res || !res.ok) {
            container.innerHTML = '<div class="card"><div class="inline-alert inline-alert-danger">' +
              escapeHtmlClient((res && res.message) || 'Gagal memuat menu Uji Beban. Pastikan LoadTestAndGuard.gs sudah ter-deploy.') +
              '</div></div>';
            return;
          }
          AdminApp.loadTestState.overview = res;
          AdminApp.paintUjiBebanView_();
        })
        .catch(function(err) {
          container.innerHTML = '<div class="card"><div class="inline-alert inline-alert-danger">Gagal terhubung: ' + escapeHtmlClient(err.message) + '</div></div>';
        });
    },

    selectLoadTestCount_: function(num) {
      if (this.loadTestState.running) return;
      this.loadTestState.selectedCount = num;
      var cards = document.querySelectorAll('.lt-preset-card');
      for (var i = 0; i < cards.length; i++) {
        cards[i].classList.toggle('selected', parseInt(cards[i].getAttribute('data-count'), 10) === num);
      }
      var btn = document.getElementById('ltStartBtn');
      if (btn) btn.textContent = 'Mulai Uji Beban (' + num + ' Siswa Virtual)';
    },

    buildLoadTestResultHtml_: function(summary) {
      if (!summary) {
        return '<div class="rec-item">Belum ada riwayat Uji Beban. Pilih jumlah siswa virtual (disarankan mulai dari <strong>10</strong> atau <strong>30</strong> dulu) lalu klik tombol <strong>Mulai Uji Beban</strong>.</div>';
      }

      var verdictCls = 'lt-verdict-aman';
      var verdictIcon = '✅';
      if (summary.conclusion === 'LAMBAT') {
        verdictCls = 'lt-verdict-lambat';
        verdictIcon = '⚠️';
      } else if (summary.conclusion === 'BERISIKO') {
        verdictCls = 'lt-verdict-berisiko';
        verdictIcon = '🚨';
      }

      return '' +
        '<div class="lt-verdict-banner ' + verdictCls + '">' +
          '<div>' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">' +
              '<span class="lt-demo-badge">DATA DEMO • TIDAK MASUK NILAI SISWA</span>' +
              '<span style="font-size:0.8rem;font-weight:700;opacity:0.85;">' + escapeHtmlClient(summary.timestamp || '') + '</span>' +
            '</div>' +
            '<h3 class="lt-verdict-title">' + verdictIcon + ' ' + escapeHtmlClient(summary.conclusionLabel || summary.conclusion) + '</h3>' +
            '<p class="lt-verdict-desc">Simulasi <strong>' + summary.virtualStudents + ' siswa virtual</strong> • ' + escapeHtmlClient(summary.modeLabel || '') + ' • Berhasil ' + summary.successCount + ', Gagal ' + summary.failCount + '.</p>' +
          '</div>' +
        '</div>' +
        '<div class="lt-metric-grid">' +
          '<div class="lt-metric-card">' +
            '<span>Waktu Respons Rata-rata</span>' +
            '<strong>' + (summary.avgMs / 1000).toFixed(2) + ' dtk</strong>' +
            '<small>' + summary.avgMs + ' ms (Aman &lt; 2,5 dtk)</small>' +
          '</div>' +
          '<div class="lt-metric-card">' +
            '<span>Waktu Respons Terlama</span>' +
            '<strong>' + (summary.maxMs / 1000).toFixed(2) + ' dtk</strong>' +
            '<small>' + summary.maxMs + ' ms (Tercepat: ' + summary.minMs + ' ms)</small>' +
          '</div>' +
          '<div class="lt-metric-card">' +
            '<span>Persentase Gagal</span>' +
            '<strong style="color:' + (summary.failRatePct > 0 ? '#dc2626' : '#16a34a') + ';">' + summary.failRatePct + '%</strong>' +
            '<small>' + summary.failCount + ' dari ' + summary.virtualStudents + ' siswa virtual</small>' +
          '</div>' +
          '<div class="lt-metric-card">' +
            '<span>Kesimpulan &amp; Durasi</span>' +
            '<strong>' + escapeHtmlClient(summary.conclusion) + '</strong>' +
            '<small>Total uji: ' + summary.totalElapsedSec + ' detik</small>' +
          '</div>' +
        '</div>';
    },

    paintUjiBebanView_: function() {
      var container = document.getElementById('adminMainContent');
      var ov = this.loadTestState.overview;
      if (!container || !ov) return;

      var tel = ov.telemetry || {};
      var gc = ov.guardConfig || {};
      var demo = ov.demoCounts || { demoExamRows: 0, demoAnswerRows: 0, totalDemoRows: 0 };
      var guide = ov.guidelines || {};
      var selCount = this.loadTestState.selectedCount || 30;
      var selMode = this.loadTestState.selectedMode || 'REALISTIC';

      var presets = [
        { n: 10, label: '10 Siswa', sub: 'Kelas kecil / uji awal' },
        { n: 30, label: '30 Siswa', sub: '1 rombel penuh' },
        { n: 60, label: '60 Siswa', sub: '2 kelas bersamaan' },
        { n: 100, label: '100 Siswa', sub: 'Acara besar / 1 sekolah' }
      ];
      var presetHtml = '';
      for (var p = 0; p < presets.length; p++) {
        var pr = presets[p];
        presetHtml +=
          '<button type="button" class="lt-preset-card ' + (selCount === pr.n ? 'selected' : '') + '" data-count="' + pr.n + '" onclick="AdminApp.selectLoadTestCount_(' + pr.n + ')">' +
            '<span class="lt-preset-num">' + pr.n + '</span>' +
            '<span class="lt-preset-label">' + pr.label + ' Virtual</span>' +
            '<span class="lt-preset-sub">' + pr.sub + '</span>' +
          '</button>';
      }

      var guards = [
        {
          title: '1. Kirim Jawaban Bergelombang',
          on: gc.batchSaveEnabled !== false,
          desc: gc.batchSaveEnabled !== false
            ? 'Aktif: jawaban dikumpulkan tiap ' + ((gc.batchSaveIntervalMs || 4500) / 1000).toFixed(1) + ' dtk (maks ' + (gc.batchSaveMaxItems || 5) + ' soal) lalu dikirim sekaligus.'
            : 'Nonaktif: jawaban dikirim satu per satu.'
        },
        {
          title: '2. Cache Data Sering Dibaca',
          on: true,
          desc: 'Aktif otomatis: konfigurasi, paket, bank soal, dan data siswa dibaca dari memori cepat (CacheService multi-bagian).'
        },
        {
          title: '3. Percobaan Ulang Jeda Acak',
          on: true,
          desc: 'Aktif otomatis: jika sinyal/tulis bentrok, sistem mencoba ulang dengan jeda acak agar tidak bentrok serentak.'
        },
        {
          title: '4. Sinyal "Masih Aktif" Adaptif',
          on: gc.adaptiveHeartbeatEnabled !== false,
          desc: gc.adaptiveHeartbeatEnabled !== false
            ? 'Aktif: saat server sibuk/padat, sinyal aktif otomatis melambat ke 45–90 dtk. Status kini: ' + (tel.label || 'Normal') + '.'
            : 'Nonaktif: sinyal aktif tetap di interval standar.'
        },
        {
          title: '5. Antrean Masuk Acara Besar',
          on: Boolean(gc.entranceQueueEnabled),
          desc: gc.entranceQueueEnabled
            ? 'Aktif (maks ' + (gc.entranceQueueMaxPerMin || 20) + ' siswa login/menit). Peserta berlebih diarahkan sebentar ke Ruang Tunggu otomatis.'
            : 'Siaga (Nonaktif untuk harian). Nyalakan saat acara serentak > 45 siswa.'
        }
      ];

      var guardsHtml = '';
      for (var g = 0; g < guards.length; g++) {
        var gd = guards[g];
        guardsHtml +=
          '<div class="lt-guard-item ' + (gd.on ? 'is-on' : 'is-off') + '">' +
            '<div class="lt-guard-top">' +
              '<strong>' + escapeHtmlClient(gd.title) + '</strong>' +
              '<span class="status-pill ' + (gd.on ? 'status-on' : 'status-off') + '">' + (gd.on ? 'AKTIF' : 'SIAGA') + '</span>' +
            '</div>' +
            '<p>' + escapeHtmlClient(gd.desc) + '</p>' +
          '</div>';
      }

      var tiersHtml = '';
      var tiers = guide.tiers || [];
      for (var t = 0; t < tiers.length; t++) {
        var tr = tiers[t];
        tiersHtml +=
          '<div class="lt-tier-card tier-' + escapeHtmlClient(tr.tone || 'safe') + '">' +
            '<div class="lt-tier-head">' +
              '<strong>' + escapeHtmlClient(tr.range) + '</strong>' +
              '<span class="q-type-chip">' + escapeHtmlClient(tr.status) + '</span>' +
            '</div>' +
            '<p><strong>Cara masuk:</strong> ' + escapeHtmlClient(tr.loginStrategy) + '</p>' +
            '<p><strong>Pengaman:</strong> ' + escapeHtmlClient(tr.guardAdvice) + '</p>' +
          '</div>';
      }

      var checklistHtml = '';
      var chk = guide.preExamChecklist || [];
      for (var c = 0; c < chk.length; c++) {
        checklistHtml += '<li>' + escapeHtmlClient(chk[c]) + '</li>';
      }

      container.innerHTML =
        '<div class="section-top-bar">' +
          '<div>' +
            '<h2 class="page-title">Uji Beban Server &amp; Pengaman Acara Besar</h2>' +
            '<p class="text-muted">Simulasikan banyak peserta mengisi bersamaan untuk melihat kecepatan server, aktifkan pengaman otomatis, dan ikuti panduan jumlah siswa aman per sesi.</p>' +
          '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="AdminApp.warmupCacheNow_()">🔥 Hangatkan Cache</button>' +
            '<button type="button" class="btn btn-outline btn-sm" onclick="AdminApp.renderUjiBebanTab()">Segarkan Status</button>' +
          '</div>' +
        '</div>' +

        /* BAGIAN 1: SIMULASI UJI BEBAN */
        '<div class="card mb-12">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px;">' +
            '<h3 class="section-heading" style="margin:0;">1. Jalankan Uji Beban (Siswa Virtual)</h3>' +
            '<span class="lt-demo-badge">AMAN • SEMUA DATA DITANDAI DEMO</span>' +
          '</div>' +
          '<p class="section-sub">Pilih jumlah siswa virtual yang akan mengakses server secara bersamaan. Semua baris uji coba otomatis ditandai <strong>DEMO</strong> sehingga tidak bercampur dengan nilai, riwayat, atau leaderboard siswa asli.</p>' +

          '<div class="lt-preset-grid">' + presetHtml + '</div>' +

          '<div class="filter-bar-grid" style="align-items:end;">' +
            '<div>' +
              '<label class="form-sublabel" for="ltModeSelect">Skenario Simulasi:</label>' +
              '<select id="ltModeSelect" class="form-control" onchange="AdminApp.loadTestState.selectedMode=this.value">' +
                '<option value="REALISTIC" ' + (selMode === 'REALISTIC' ? 'selected' : '') + '>Realistis — Baca Soal (Cache) + Simpan 1 Jawaban Demo</option>' +
                '<option value="BATCH" ' + (selMode === 'BATCH' ? 'selected' : '') + '>Gelombang (Batch) — Baca Soal + Simpan 3 Jawaban Sekaligus</option>' +
                '<option value="READ_ONLY" ' + (selMode === 'READ_ONLY' ? 'selected' : '') + '>Ringan — Hanya Baca Soal &amp; Paket (Tanpa Tulis Sheet)</option>' +
              '</select>' +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" id="ltStartBtn" class="btn btn-primary btn-lg" style="flex:1;" onclick="AdminApp.runLoadTestNow_()">Mulai Uji Beban (' + selCount + ' Siswa Virtual)</button>' +
              '<button type="button" id="ltStopBtn" class="btn btn-danger hidden" onclick="AdminApp.cancelLoadTestNow_()">Hentikan</button>' +
            '</div>' +
          '</div>' +

          '<div id="ltProgressWrap" class="lt-progress-wrap hidden">' +
            '<div class="lt-progress-head">' +
              '<span id="ltProgressStatus">Menyiapkan simulasi...</span>' +
              '<span id="ltProgressCounter">0 / 0</span>' +
            '</div>' +
            '<div class="lt-progress-track"><div id="ltProgressFill" class="lt-progress-fill"></div></div>' +
            '<div id="ltLiveStats" class="text-muted" style="margin-top:8px;font-size:0.84rem;"></div>' +
          '</div>' +

          '<div id="ltResultArea" class="mt-16">' + this.buildLoadTestResultHtml_(ov.lastResult) + '</div>' +

          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding-top:12px;border-top:1px solid #e2e8f0;">' +
            '<span class="text-muted" style="font-size:0.84rem;">Sisa baris DEMO Uji Beban di database: <strong>' + demo.totalDemoRows + ' baris</strong> (' + demo.demoAnswerRows + ' jawaban demo, ' + demo.demoExamRows + ' penanda sesi).</span>' +
            '<button type="button" class="btn btn-secondary btn-sm" ' + (demo.totalDemoRows === 0 ? 'disabled' : '') + ' onclick="AdminApp.cleanupLoadTestDemoNow_()">🧹 Bersihkan Data Demo Uji Beban</button>' +
          '</div>' +
        '</div>' +

        /* BAGIAN 2: STATUS 5 PENGAMAN */
        '<div class="card mb-12">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;">' +
            '<div>' +
              '<h3 class="section-heading" style="margin:0;">2. Status 5 Pengaman Saat Ramai / Lambat</h3>' +
              '<p class="section-sub" style="margin:2px 0 0;">Kondisi server 1 menit terakhir: <strong>' + escapeHtmlClient(tel.label || 'Normal') + '</strong>' + (tel.recentRequests ? ' (' + tel.recentRequests + ' permintaan, rata-rata ' + tel.avgMs + ' ms)' : '') + '.</p>' +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" class="btn ' + (gc.entranceQueueEnabled ? 'btn-warning' : 'btn-primary') + ' btn-sm" onclick="AdminApp.quickToggleEntranceQueue_(' + (!gc.entranceQueueEnabled) + ')">' +
                (gc.entranceQueueEnabled ? 'Matikan Antrean Masuk Acara Besar' : 'Nyalakan Antrean Masuk Acara Besar') +
              '</button>' +
              '<button type="button" class="btn btn-outline btn-sm" onclick="AdminApp.openTab(\'TAB_PENGATURAN\')">Ubah Detail di Pengaturan &rarr;</button>' +
            '</div>' +
          '</div>' +
          '<div class="lt-guard-grid">' + guardsHtml + '</div>' +
        '</div>' +

        /* BAGIAN 3: PANDUAN JUMLAH SISWA AMAN PER SESI */
        '<div class="card">' +
          '<h3 class="section-heading">3. Panduan Jumlah Siswa Aman per Sesi</h3>' +
          '<div class="inline-alert inline-alert-info" style="margin-top:8px;">' +
            '<strong>Rekomendasi Kapasitas Saat Ini (Maks. ~' + (guide.recommendedMaxPerSession || 40) + ' siswa per gelombang):</strong><br>' +
            escapeHtmlClient(guide.dynamicRecommendation || '') +
          '</div>' +
          '<div class="lt-tier-list">' + tiersHtml + '</div>' +
          '<div class="prep-rules-box mt-16" style="margin-bottom:0;">' +
            '<h4>Checklist 5 Menit Sebelum Ujian Besar:</h4>' +
            '<ul>' + checklistHtml + '</ul>' +
          '</div>' +
        '</div>';
    },

    warmupCacheNow_: function() {
      UILoader.show('Menghangatkan Cache Sistem...', 'Memuat data soal, paket, konfigurasi, dan siswa ke memori cepat');
      callServerRpc('adminWarmupSystemCache', [AppState.adminSessionToken])
        .then(function(res) {
          UILoader.hide();
          if (res && res.ok) {
            UIToast.show(res.message, 'success', 4500);
          } else {
            UIModal.warning('Gagal Menghangatkan Cache', (res && res.message) || 'Error');
          }
        })
        .catch(function(err) {
          UILoader.hide();
          UIModal.danger('Gangguan Koneksi', err.message);
        });
    },

    quickToggleEntranceQueue_: function(enableBool) {
      var targetVal = enableBool ? 'TRUE' : 'FALSE';
      UILoader.show(enableBool ? 'Menyalakan Antrean Masuk...' : 'Mematikan Antrean Masuk...', 'Menyimpan pengaturan ke server');
      callServerRpc('adminSaveSystemSettings', [AppState.adminSessionToken, { ENTRANCE_QUEUE_ENABLED: targetVal }])
        .then(function(res) {
          UILoader.hide();
          if (res && res.ok) {
            UIToast.show(enableBool ? 'Antrean Masuk Acara Besar diaktifkan.' : 'Antrean Masuk Acara Besar dinonaktifkan.', 'success');
            AdminApp.renderUjiBebanTab();
          } else {
            UIModal.warning('Gagal Menyimpan', (res && res.message) || 'Error');
          }
        })
        .catch(function(err) {
          UILoader.hide();
          UIModal.danger('Error', err.message);
        });
    },

    cleanupLoadTestDemoNow_: function() {
      UIModal.confirm(
        'Bersihkan Data Demo Uji Beban',
        'Semua baris percobaan bertanda DEMO (berawalan LTU-/LTJ-/LTS-) akan dihapus permanen. Data siswa dan nilai ujian asli TIDAK akan tersentuh.',
        'Ya, Bersihkan Data Demo',
        function() {
          UILoader.show('Membersihkan Data Demo...', 'Menghapus baris simulasi uji beban');
          callServerRpc('adminCleanupLoadTestDemoData', [AppState.adminSessionToken])
            .then(function(res) {
              UILoader.hide();
              if (res && res.ok) {
                UIToast.show(res.message, 'success', 4500);
                AdminApp.renderUjiBebanTab();
              } else {
                UIModal.warning('Gagal Membersihkan', (res && res.message) || 'Error');
              }
            })
            .catch(function(err) {
              UILoader.hide();
              UIModal.danger('Error', err.message);
            });
        },
        false
      );
    },

    cancelLoadTestNow_: function() {
      if (!this.loadTestState.running) return;
      this.loadTestState.cancelled = true;
      var statusEl = document.getElementById('ltProgressStatus');
      if (statusEl) statusEl.textContent = 'Menghentikan simulasi, menunggu permintaan yang sedang berjalan selesai...';
    },

    runLoadTestNow_: function() {
      if (this.loadTestState.running) return;
      var count = this.loadTestState.selectedCount || 30;
      var mode = (document.getElementById('ltModeSelect') && document.getElementById('ltModeSelect').value) || this.loadTestState.selectedMode || 'REALISTIC';
      this.loadTestState.selectedMode = mode;

      var includeWrite = (mode !== 'READ_ONLY');
      var batchSize = (mode === 'BATCH') ? 3 : 1;
      var modeLabel = mode === 'BATCH'
        ? 'Gelombang (Baca + 3 Jawaban Demo)'
        : (mode === 'READ_ONLY' ? 'Ringan (Hanya Baca Cache/Soal)' : 'Realistis (Baca + Simpan 1 Jawaban Demo)');

      var startBtn = document.getElementById('ltStartBtn');
      var stopBtn = document.getElementById('ltStopBtn');
      var progWrap = document.getElementById('ltProgressWrap');
      var progFill = document.getElementById('ltProgressFill');
      var progStatus = document.getElementById('ltProgressStatus');
      var progCounter = document.getElementById('ltProgressCounter');
      var liveStats = document.getElementById('ltLiveStats');

      this.loadTestState.running = true;
      this.loadTestState.cancelled = false;
      if (startBtn) { startBtn.disabled = true; startBtn.textContent = 'Uji Beban Sedang Berjalan...'; }
      if (stopBtn) stopBtn.classList.remove('hidden');
      if (progWrap) progWrap.classList.remove('hidden');
      if (progFill) progFill.style.width = '3%';
      if (progStatus) progStatus.textContent = 'Menyiapkan penanda sesi DEMO di server...';
      if (progCounter) progCounter.textContent = '0 / ' + count;
      if (liveStats) liveStats.textContent = 'Menghubungkan ke server...';

      var overallStartMs = new Date().getTime();

      callServerRpc('adminStartLoadTestRun', [AppState.adminSessionToken, { virtualStudents: count }], { retries: 0, skipLatencyTrack: true })
        .then(function(startRes) {
          if (!startRes || !startRes.ok) {
            throw new Error((startRes && startRes.message) || 'Gagal memulai sesi uji beban.');
          }
          var runId = startRes.runId;
          var nextIdx = 0;
          var completed = 0;
          var successCount = 0;
          var failCount = 0;
          var latencies = [];
          // Kirim serentak sampai 20 jalur paralel dari browser agar benar-benar menguji antrean GAS
          var maxWorkers = Math.min(count, 20);
          var finishedWorkers = 0;

          function updateProgressUi() {
            var pct = Math.round((completed / count) * 100);
            if (progFill) progFill.style.width = pct + '%';
            if (progCounter) progCounter.textContent = completed + ' / ' + count;
            if (progStatus) progStatus.textContent = AdminApp.loadTestState.cancelled
              ? 'Menghentikan simulasi...'
              : 'Mengirim simulasi ' + count + ' siswa virtual secara bersamaan...';

            var avgLive = 0;
            var maxLive = 0;
            for (var k = 0; k < latencies.length; k++) {
              avgLive += latencies[k];
              if (latencies[k] > maxLive) maxLive = latencies[k];
            }
            avgLive = latencies.length ? Math.round(avgLive / latencies.length) : 0;
            if (liveStats) {
              liveStats.textContent = 'Berhasil: ' + successCount + ' • Gagal: ' + failCount +
                ' • Rata-rata sementara: ' + (avgLive / 1000).toFixed(2) + ' dtk • Terlama: ' + (maxLive / 1000).toFixed(2) + ' dtk';
            }
          }

          function finalizeRun() {
            var totalElapsedSec = (new Date().getTime() - overallStartMs) / 1000;
            var sumMs = 0;
            var maxMs = 0;
            var minMs = latencies.length ? latencies[0] : 0;
            for (var m = 0; m < latencies.length; m++) {
              sumMs += latencies[m];
              if (latencies[m] > maxMs) maxMs = latencies[m];
              if (latencies[m] < minMs) minMs = latencies[m];
            }
            var avgMs = latencies.length ? Math.round(sumMs / latencies.length) : 0;
            var testedTotal = Math.max(1, completed);
            var failRatePct = Math.round((failCount / testedTotal) * 1000) / 10;

            if (progStatus) progStatus.textContent = 'Menyimpan rangkuman hasil uji beban...';

            callServerRpc('adminFinishLoadTestRun', [AppState.adminSessionToken, {
              runId: runId,
              virtualStudents: testedTotal,
              modeLabel: modeLabel + (AdminApp.loadTestState.cancelled ? ' (Dihentikan Admin)' : ''),
              successCount: successCount,
              failCount: failCount,
              failRatePct: failRatePct,
              avgMs: avgMs,
              maxMs: maxMs,
              minMs: minMs,
              totalElapsedSec: totalElapsedSec
            }], { retries: 1, skipLatencyTrack: true })
              .then(function(finRes) {
                AdminApp.loadTestState.running = false;
                AdminApp.loadTestState.cancelled = false;
                if (finRes && finRes.ok && AdminApp.loadTestState.overview) {
                  AdminApp.loadTestState.overview.lastResult = finRes.summary;
                  AdminApp.loadTestState.overview.demoCounts = finRes.demoCounts;
                  AdminApp.loadTestState.overview.guidelines = finRes.guidelines;
                  AdminApp.paintUjiBebanView_();
                  UIToast.show('Uji beban selesai: ' + finRes.summary.conclusion + ' (rata-rata ' + (avgMs / 1000).toFixed(2) + ' dtk).', finRes.summary.conclusion === 'AMAN' ? 'success' : 'warning', 5000);
                } else {
                  AdminApp.renderUjiBebanTab();
                }
              })
              .catch(function() {
                AdminApp.loadTestState.running = false;
                AdminApp.loadTestState.cancelled = false;
                AdminApp.renderUjiBebanTab();
              });
          }

          function launchWorker() {
            if (AdminApp.loadTestState.cancelled || nextIdx >= count) {
              finishedWorkers++;
              if (finishedWorkers >= maxWorkers) finalizeRun();
              return;
            }
            var vIndex = ++nextIdx;
            var reqStartMs = new Date().getTime();

            callServerRpc('adminRunLoadTestProbe', [AppState.adminSessionToken, {
              runId: runId,
              virtualIndex: vIndex,
              includeWrite: includeWrite,
              batchSize: batchSize
            }], { retries: 0, skipLatencyTrack: true })
              .then(function(pRes) {
                var dur = new Date().getTime() - reqStartMs;
                latencies.push(dur);
                completed++;
                if (pRes && pRes.ok) successCount++;
                else failCount++;
                updateProgressUi();
                launchWorker();
              })
              .catch(function() {
                var dur = new Date().getTime() - reqStartMs;
                latencies.push(dur);
                completed++;
                failCount++;
                updateProgressUi();
                launchWorker();
              });
          }

          updateProgressUi();
          for (var w = 0; w < maxWorkers; w++) {
            setTimeout(launchWorker, w * 70);
          }
        })
        .catch(function(err) {
          AdminApp.loadTestState.running = false;
          AdminApp.loadTestState.cancelled = false;
          if (startBtn) { startBtn.disabled = false; startBtn.textContent = 'Mulai Uji Beban (' + count + ' Siswa Virtual)'; }
          if (stopBtn) stopBtn.classList.add('hidden');
          if (progWrap) progWrap.classList.add('hidden');
          UIModal.danger('Gagal Menjalankan Uji Beban', err.message || String(err));
        });
    }
  };
