/**
   * ==========================================================================
   * FILE: Scripts.html
   * DESKRIPSI: Framework Frontend Utama, Sistem Dialog Modal Profesional
   *            (Tanpa alert/confirm bawaan browser), Autentikasi Siswa 2 Tahap,
   *            Dashboard Siswa, Aktivasi Fullscreen & Pengawasan Aktivitas,
   *            Mesin Ujian 3 Segmen, Autosave, Cooldown 180 Detik, Hasil,
   *            dan Leaderboard.
   * ==========================================================================
   */

  var AppState = {
    config: {
      websiteName: 'RUANG LATIHAN TKA SD',
      schoolSubtitle: 'Platform Latihan Mandiri Kelas 6 SD',
      tokenExpiryMinutes: 15,
      allowVerificationPaste: false,
      birthYearMin: 2011,
      birthYearMax: 2017,
      segmen1DurationMinutes: 10,
      segmen2DurationMinutes: 60,
      segmen3DurationMinutes: 20,
      requireFullscreen: true,
      allowMobileViewportFallback: true,
      monitoringPollSeconds: 25,
      idleTimeoutMinutes: 30,
      showScoreAfterExam: true,
      allowReviewDiscussion: true,
      batchSaveEnabled: true,
      batchSaveIntervalMs: 4500,
      batchSaveMaxItems: 5,
      adaptiveHeartbeatEnabled: true,
      entranceQueueEnabled: false,
      entranceQueueMaxPerMin: 20
    },
    maintenance: null,
    guardHints: null,
    serverTimeOffsetMs: 0,
    accessToken: null,
    tokenTimerInterval: null,
    // Sesi siswa TIDAK disimpan di browser: refresh / tutup halaman = keluar,
    // sehingga siswa selalu mengetik ulang username, password, dan token.
    sessionToken: '',
    adminSessionToken: localStorage.getItem('TKA_SD_ADMIN_TOKEN') || '',
    currentView: 'VIEW_STUDENT_LOGIN',
    dashboardData: null,
    forcedLogoutShown: false
  };

  /**
   * ID perangkat acak yang tersimpan di browser ini. Dipakai server untuk
   * aturan "1 akun hanya boleh aktif di 1 perangkat".
   */
  function getOrCreateDeviceId() {
    var key = 'TKA_SD_DEVICE_ID';
    try {
      var existing = localStorage.getItem(key);
      if (existing) return existing;
      var rand = 'D' + new Date().getTime().toString(36) + Math.random().toString(36).slice(2, 10);
      localStorage.setItem(key, rand);
      return rand;
    } catch (e) {
      return 'D-NOSTORAGE';
    }
  }

  /**
   * Penjaga sesi siswa: jika server memberi tahu bahwa akun dipindah ke perangkat
   * lain (SESSION_REPLACED) atau ujian dihapus karena diam 20 menit (IDLE_KICKED),
   * perangkat ini langsung dikeluarkan dengan pesan yang jelas.
   */
  function inspectForcedStudentLogout(res, argsArray) {
    if (!res || res.ok !== false) return;
    var usedToken = argsArray && typeof argsArray[0] === 'string' ? argsArray[0] : '';
    if (!usedToken || usedToken !== AppState.sessionToken) return;
    var text = String(res.message || '');
    var code = String(res.code || '');
    var match = /(SESSION_REPLACED|IDLE_KICKED):\s*([\s\S]*)$/.exec(text);
    if (!match && (code === 'SESSION_REPLACED' || code === 'IDLE_KICKED')) match = [text, code, text];
    if (!match) return;
    if (AppState.forcedLogoutShown) return;
    AppState.forcedLogoutShown = true;

    var kind = match[1];
    var detail = match[2] || text;
    try { StudentExam.stopAllExamTimers(); } catch (e1) {}
    try { StudentExam.saveQueue = {}; StudentExam.examActiveGuardEnabled = false; } catch (e2) {}
    if (kind === 'IDLE_KICKED') {
      try { if (StudentExam.currentState) StudentExam.clearAnswerBackup_(StudentExam.currentState.ujianId); } catch (e3) {}
    }
    AppState.sessionToken = '';
    try { localStorage.removeItem('TKA_SD_SESSION_TOKEN'); } catch (e4) {}
    try { if (DocumentFullscreenHelper.isFullscreenActive()) DocumentFullscreenHelper.exitFullscreenSafe(); } catch (e5) {}
    try { UILoader.hide(); } catch (e6) {}
    AppRouter.switchView('VIEW_STUDENT_LOGIN');
    try { StudentAuth.refreshAccessToken(false); } catch (e7) {}

    var title = kind === 'IDLE_KICKED' ? 'Ujian Dihapus Karena Tidak Ada Aktivitas' : 'Akun Dipakai di Perangkat Lain';
    UIModal.danger(title, detail, function() {
      AppState.forcedLogoutShown = false;
    });
  }

  /* ==========================================================================
     1. SISTEM PERINGATAN MODAL & TOAST PROFESIONAL (PENGGANTI ALERT / CONFIRM)
     ========================================================================== */
  var UIModal = {
    _confirmCallback: null,
    _cancelCallback: null,
    _requireInput: false,

    show: function(options) {
      var opts = options || {};
      var type = opts.type || 'info'; // info | warning | danger | success
      var title = opts.title || 'Informasi Sistem';
      var message = opts.message || '';
      var confirmText = opts.confirmText || 'Mengerti';
      var cancelText = opts.cancelText || '';
      var requireInput = Boolean(opts.requireInput);

      var backdrop = document.getElementById('customModalBackdrop');
      var header = document.getElementById('customModalHeader');
      var icon = document.getElementById('customModalIcon');
      var titleEl = document.getElementById('customModalTitle');
      var msgEl = document.getElementById('customModalMessage');
      var inputWrap = document.getElementById('customModalInputWrap');
      var inputLabel = document.getElementById('customModalInputLabel');
      var inputEl = document.getElementById('customModalInput');
      var cancelBtn = document.getElementById('customModalCancelBtn');
      var confirmBtn = document.getElementById('customModalConfirmBtn');

      header.className = 'modal-header modal-header-' + type;
      icon.textContent = type === 'danger' ? '!' : (type === 'warning' ? '!' : (type === 'success' ? '✓' : 'i'));
      titleEl.textContent = title;
      msgEl.textContent = message;

      this._requireInput = requireInput;
      if (requireInput) {
        inputWrap.classList.remove('hidden');
        inputLabel.textContent = opts.inputLabel || 'Alasan / Keterangan Wajib:';
        inputEl.placeholder = opts.inputPlaceholder || 'Tuliskan alasan minimal 5 karakter...';
        inputEl.value = opts.defaultValue || '';
      } else {
        inputWrap.classList.add('hidden');
        inputEl.value = '';
      }

      if (cancelText) {
        cancelBtn.textContent = cancelText;
        cancelBtn.classList.remove('hidden');
      } else {
        cancelBtn.classList.add('hidden');
      }

      confirmBtn.textContent = confirmText;
      confirmBtn.className = 'btn ' + (type === 'danger' ? 'btn-danger' : 'btn-primary');

      this._confirmCallback = typeof opts.onConfirm === 'function' ? opts.onConfirm : null;
      this._cancelCallback = typeof opts.onCancel === 'function' ? opts.onCancel : null;

      cancelBtn.onclick = function() {
        backdrop.classList.add('hidden');
        if (UIModal._cancelCallback) UIModal._cancelCallback();
      };

      confirmBtn.onclick = function() {
        if (UIModal._requireInput) {
          var val = String(inputEl.value || '').trim();
          if (val.length < 5) {
            UIToast.show('Mohon isi keterangan minimal 5 karakter.', 'warning');
            inputEl.focus();
            return;
          }
          backdrop.classList.add('hidden');
          if (UIModal._confirmCallback) UIModal._confirmCallback(val);
        } else {
          backdrop.classList.add('hidden');
          if (UIModal._confirmCallback) UIModal._confirmCallback();
        }
      };

      backdrop.classList.remove('hidden');
    },

    info: function(title, message, onConfirm) {
      this.show({ type: 'info', title: title, message: message, confirmText: 'Mengerti', onConfirm: onConfirm });
    },

    warning: function(title, message, onConfirm) {
      this.show({ type: 'warning', title: title, message: message, confirmText: 'Saya Mengerti', onConfirm: onConfirm });
    },

    danger: function(title, message, onConfirm) {
      this.show({ type: 'danger', title: title, message: message, confirmText: 'Mengerti', onConfirm: onConfirm });
    },

    confirm: function(title, message, confirmText, onConfirm, isDanger) {
      this.show({
        type: isDanger ? 'danger' : 'warning',
        title: title,
        message: message,
        confirmText: confirmText || 'Ya, Lanjutkan',
        cancelText: 'Batal',
        onConfirm: onConfirm
      });
    },

    promptReason: function(title, message, confirmText, onConfirm) {
      this.show({
        type: 'warning',
        title: title,
        message: message,
        confirmText: confirmText || 'Simpan & Lanjutkan',
        cancelText: 'Batal',
        requireInput: true,
        onConfirm: onConfirm
      });
    }
  };

  var UIToast = {
    show: function(message, type, durationMs) {
      var container = document.getElementById('toastContainer');
      if (!container) return;
      // Saat mengerjakan ujian di HP, notifikasi kecil (info/sukses) tidak ditampilkan
      // agar tidak menutupi soal. Peringatan & error tetap muncul (di bagian atas).
      var examRoom = document.getElementById('VIEW_EXAM_ROOM');
      var inExam = examRoom && !examRoom.classList.contains('hidden');
      if (inExam && (!type || type === 'info' || type === 'success') && window.innerWidth <= 820) return;
      var item = document.createElement('div');
      item.className = 'toast-item toast-' + (type || 'info');
      item.textContent = message;
      container.appendChild(item);

      setTimeout(function() {
        if (item.parentNode) item.parentNode.removeChild(item);
      }, durationMs || 3800);
    }
  };

  var UILoader = {
    show: function(title, subtitle) {
      document.getElementById('globalLoaderTitle').textContent = title || 'Memproses Data...';
      document.getElementById('globalLoaderSub').textContent = subtitle || 'Mohon tunggu sebentar';
      document.getElementById('globalLoader').classList.remove('hidden');
    },
    hide: function() {
      document.getElementById('globalLoader').classList.add('hidden');
    }
  };
  var ImageZoomModal = {
    scale: 1,

    open: function(imgSrc) {
      if (!imgSrc) return;
      var modal = document.getElementById('imageZoomModal');
      var target = document.getElementById('imageZoomTarget');
      if (!modal || !target) return;
      this.scale = 1;
      target.src = imgSrc;
      this.applyScale();
      modal.classList.remove('hidden');
    },

    close: function() {
      var modal = document.getElementById('imageZoomModal');
      if (modal) modal.classList.add('hidden');
    },

    changeZoom: function(delta) {
      this.scale = Math.min(3.5, Math.max(0.5, Math.round((this.scale + delta) * 100) / 100));
      this.applyScale();
    },

    resetZoom: function() {
      this.scale = 1;
      this.applyScale();
    },

    applyScale: function() {
      var target = document.getElementById('imageZoomTarget');
      var label = document.getElementById('imageZoomScaleLabel');
      if (target) target.style.transform = 'scale(' + this.scale + ')';
      if (label) label.textContent = Math.round(this.scale * 100) + '%';
    },

    handleBackdropClick: function(e) {
      if (e && (e.target.id === 'imageZoomModal' || e.target.classList.contains('image-zoom-stage'))) {
        this.close();
      }
    }
  };

  /* ==========================================================================
     2. HELPER PEMANGGILAN SERVER GOOGLE.SCRIPT.RUN DENGAN RETRY
     ========================================================================== */
  function callServerRpc(methodName, argsArray, options) {
    var opts = options || {};
    var maxRetries = opts.retries !== undefined ? opts.retries : 2;
    var skipLatencyTrack = Boolean(opts.skipLatencyTrack) || methodName === 'adminRunLoadTestProbe';

    var pendingId = StuckLoadingGuard.begin(methodName);
    return new Promise(function(resolve, reject) {
      function attempt(tryCount) {
        if (!window.google || !google.script || !google.script.run) {
          StuckLoadingGuard.end(pendingId);
          reject(new Error('Lingkungan Google Apps Script HTML Service tidak terdeteksi.'));
          return;
        }

        var t0 = new Date().getTime();
        var runner = google.script.run
          .withSuccessHandler(function(res) {
            StuckLoadingGuard.end(pendingId);
            var elapsedMs = new Date().getTime() - t0;
            try {
              if (!skipLatencyTrack && typeof StudentExam !== 'undefined') {
                if (typeof StudentExam.noteClientLatency_ === 'function') {
                  StudentExam.noteClientLatency_(elapsedMs, false);
                }
                if (res && res.guardHints && typeof StudentExam.applyGuardHints_ === 'function') {
                  StudentExam.applyGuardHints_(res.guardHints);
                }
              }
            } catch (eLat) {}
            try { inspectForcedStudentLogout(res, argsArray); } catch (eGuard) {}
            resolve(res);
          })
          .withFailureHandler(function(err) {
            var elapsedMs = new Date().getTime() - t0;
            try {
              if (!skipLatencyTrack && typeof StudentExam !== 'undefined' && typeof StudentExam.noteClientLatency_ === 'function') {
                StudentExam.noteClientLatency_(elapsedMs, true);
              }
            } catch (eLat2) {}
            if (tryCount < maxRetries) {
              // Percobaan ulang dengan jeda melebar + jeda acak (exponential backoff + jitter)
              // agar semua siswa tidak menembak server lagi di detik yang sama
              var baseDelay = Math.min(8000, Math.round(900 * Math.pow(1.8, tryCount)));
              var jitter = Math.floor(Math.random() * 800);
              setTimeout(function() {
                attempt(tryCount + 1);
              }, baseDelay + jitter);
            } else {
              StuckLoadingGuard.end(pendingId);
              reject(err);
            }
          });

        runner[methodName].apply(runner, argsArray || []);
      }

      attempt(0);
    });
  }

  // Nama tampilan mapel: data tetap disimpan sebagai "Matematika"/"Bahasa Indonesia",
  // tetapi ditampilkan sebagai Numerasi/Literasi. Ubah di sini jika ingin istilah lain.
  var SUBJECT_DISPLAY_LABELS = { 'Matematika': 'Numerasi', 'Bahasa Indonesia': 'Literasi' };
  function subjLabel(name) {
    var k = String(name || '').trim();
    return SUBJECT_DISPLAY_LABELS[k] || k;
  }

  function escapeHtmlClient(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function formatSecondsMMSS(totalSeconds) {
    var sec = Math.max(0, Math.floor(totalSeconds || 0));
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return ('0' + m).slice(-2) + ':' + ('0' + s).slice(-2);
  }

  /* ==========================================================================
     2B. POP-UP TETAP TAMPIL SAAT LAYAR PENUH (FULLSCREEN)
     Browser hanya menampilkan isi elemen yang sedang fullscreen (#appRootContainer).
     Loader, toast, modal, overlay cooldown & peringatan diam semula berada di luar
     elemen itu sehingga tidak terlihat. Saat fullscreen aktif, semua lapisan ini
     dipindahkan ke dalam elemen fullscreen, dan dikembalikan saat fullscreen selesai.
     ========================================================================== */
  var OverlayHost = {
    overlayIds: ['globalLoader', 'toastContainer', 'customModalBackdrop', 'cooldownOverlay', 'entranceQueueOverlay', 'segmentTimeoutOverlay', 'idleWarningOverlay'],

    getHost: function() {
      return document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement || document.body;
    },

    relocate: function() {
      var host = this.getHost();
      for (var i = 0; i < this.overlayIds.length; i++) {
        var el = document.getElementById(this.overlayIds[i]);
        if (el && el.parentNode !== host) host.appendChild(el);
      }
    },

    init: function() {
      var handler = function() { OverlayHost.relocate(); };
      document.addEventListener('fullscreenchange', handler);
      document.addEventListener('webkitfullscreenchange', handler);
      document.addEventListener('msfullscreenchange', handler);
    }
  };

  /* ==========================================================================
     2C. TOMBOL "SEDANG MEMPROSES" (CEGAH KLIK BERKALI-KALI)
     Tombol dikunci, diberi animasi putar & teks proses sampai server menjawab.
     ========================================================================== */
  /* ==========================================================================
     PENJAGA LOADING MACET (KHUSUS HALAMAN ADMIN)
     Jika ada permintaan ke server yang belum selesai > 25 detik sementara layar
     menampilkan loading, muncul pemberitahuan dan halaman dimuat ulang otomatis
     (hitung mundur 8 detik). Menu admin yang sedang dibuka dibuka kembali.
     Halaman peserta TIDAK dimuat ulang otomatis (agar ujian tidak terganggu).
     ========================================================================== */
  /* Logo website: mengganti tulisan singkatan (TKA / ADM) dengan gambar logo dari Pengaturan */
  var AppBranding = {
    applyLogo: function(dataUrl) {
      var valid = /^data:image\//.test(String(dataUrl || ''));
      var els = document.querySelectorAll('.brand-logo');
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (!el.hasAttribute('data-default-text')) el.setAttribute('data-default-text', el.textContent.trim());
        if (valid) {
          el.innerHTML = '';
          var img = document.createElement('img');
          img.src = dataUrl;
          img.alt = 'Logo';
          el.appendChild(img);
          el.classList.add('has-logo');
        } else {
          el.textContent = el.getAttribute('data-default-text') || 'TKA';
          el.classList.remove('has-logo');
        }
      }
      try {
        var link = document.querySelector('link[rel~="icon"]');
        if (valid) {
          if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
          link.href = dataUrl;
        }
      } catch (e) {}
    }
  };
  window.AppBranding = AppBranding;

  var StuckLoadingGuard = {
    pending: {},
    seq: 0,
    timer: null,
    countdownTimer: null,
    countdownLeft: 0,
    STUCK_MS: 25000,
    COUNTDOWN_SEC: 8,

    begin: function(methodName) {
      var id = ++this.seq;
      this.pending[id] = { name: methodName, at: new Date().getTime() };
      this.ensureTimer_();
      return id;
    },

    end: function(id) {
      delete this.pending[id];
      if (this.countdownTimer && !this.hasStuck_()) this.cancel_();
    },

    ensureTimer_: function() {
      if (this.timer) return;
      var self = this;
      this.timer = setInterval(function() { self.check_(); }, 3000);
    },

    isAdminScreen_: function() {
      var panel = document.getElementById('VIEW_ADMIN_PANEL');
      return Boolean(AppState.adminSessionToken) && panel && !panel.classList.contains('hidden');
    },

    isLoadingVisible_: function() {
      var loader = document.getElementById('globalLoader');
      if (loader && !loader.classList.contains('hidden')) return true;
      return Boolean(document.querySelector('.btn-is-busy'));
    },

    hasStuck_: function() {
      var now = new Date().getTime();
      for (var k in this.pending) {
        if (this.pending.hasOwnProperty(k) && now - this.pending[k].at > this.STUCK_MS) return true;
      }
      return false;
    },

    check_: function() {
      if (this.countdownTimer) return;
      if (!this.isAdminScreen_() || !this.isLoadingVisible_() || !this.hasStuck_()) return;
      this.startCountdown_();
    },

    startCountdown_: function() {
      var self = this;
      var box = document.getElementById('stuckReloadBox');
      if (!box) {
        box = document.createElement('div');
        box.id = 'stuckReloadBox';
        box.className = 'stuck-reload-box';
        document.body.appendChild(box);
      }
      this.countdownLeft = this.COUNTDOWN_SEC;
      var render = function() {
        box.innerHTML =
          '<div class="stuck-reload-title">⏳ Loading terlalu lama</div>' +
          '<div class="stuck-reload-text">Koneksi ke server sepertinya macet. Halaman akan dimuat ulang otomatis dalam <strong>' + self.countdownLeft + '</strong> detik. Data yang sudah tersimpan tetap aman.</div>' +
          '<div class="stuck-reload-actions">' +
            '<button type="button" class="btn btn-primary btn-sm" onclick="StuckLoadingGuard.reloadNow()">Muat Ulang Sekarang</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="StuckLoadingGuard.waitMore()">Tunggu Lagi</button>' +
          '</div>';
      };
      render();
      box.classList.remove('hidden');
      this.countdownTimer = setInterval(function() {
        self.countdownLeft--;
        if (self.countdownLeft <= 0) { self.reloadNow(); return; }
        render();
      }, 1000);
    },

    showManualPrompt_: function() {
      var box = document.getElementById('stuckReloadBox');
      if (!box) return;
      box.innerHTML =
        '<div class="stuck-reload-title">⏳ Loading terlalu lama</div>' +
        '<div class="stuck-reload-text">Browser meminta konfirmasi. Tekan tombol di bawah untuk memuat ulang halaman admin.</div>' +
        '<div class="stuck-reload-actions">' +
          '<a class="btn btn-primary btn-sm" target="_top" href="' + escapeHtmlClient(String(window.WEB_APP_URL || '') + (String(window.WEB_APP_URL || '').indexOf('?') === -1 ? '?' : '&') + 'mode=admin') + '" onclick="try{sessionStorage.setItem(\'TKA_ADMIN_RESTORE_TAB\', AdminApp.activeTab || \'\');}catch(e){}">Muat Ulang Sekarang</a>' +
          '<button type="button" class="btn btn-secondary btn-sm" onclick="StuckLoadingGuard.waitMore()">Tunggu Lagi</button>' +
        '</div>';
      box.classList.remove('hidden');
    },

    cancel_: function() {
      if (this.countdownTimer) clearInterval(this.countdownTimer);
      this.countdownTimer = null;
      var box = document.getElementById('stuckReloadBox');
      if (box) box.classList.add('hidden');
    },

    waitMore: function() {
      this.cancel_();
      var now = new Date().getTime();
      for (var k in this.pending) {
        if (this.pending.hasOwnProperty(k)) this.pending[k].at = now; // beri 25 detik lagi
      }
    },

    reloadNow: function() {
      this.cancel_();
      try {
        if (typeof AdminApp !== 'undefined' && AdminApp.activeTab) sessionStorage.setItem('TKA_ADMIN_RESTORE_TAB', AdminApp.activeTab);
      } catch (e) {}
      // Web app Google dibuka di dalam bingkai: arahkan halaman utama ke alamat web app (mode admin)
      var url = String(window.WEB_APP_URL || '');
      // Jika browser menolak muat ulang otomatis (tanpa sentuhan), minta admin menekan tombol
      var selfRef = this;
      setTimeout(function() { selfRef.showManualPrompt_(); }, 3000);
      if (url) {
        var target = url + (url.indexOf('?') === -1 ? '?' : '&') + 'mode=admin';
        try { window.top.location.href = target; return; } catch (e1) {}
        try {
          var a = document.createElement('a');
          a.href = target; a.target = '_top'; a.rel = 'noopener';
          document.body.appendChild(a); a.click();
          return;
        } catch (e2) {}
      }
      try { window.location.reload(); } catch (e3) {}
    }
  };
  window.StuckLoadingGuard = StuckLoadingGuard;

  var ButtonBusy = {
    _busy: {},

    isBusy: function(btnId) {
      return Boolean(this._busy[btnId]);
    },

    start: function(btnId, busyText) {
      var btn = document.getElementById(btnId);
      if (this._busy[btnId]) return false;
      this._busy[btnId] = { at: new Date().getTime(), html: btn ? btn.innerHTML : '', disabled: btn ? btn.disabled : false };
      if (btn) {
        btn.disabled = true;
        btn.classList.add('btn-is-busy');
        btn.setAttribute('aria-busy', 'true');
        btn.innerHTML = '<span class="btn-busy-spinner" aria-hidden="true"></span><span>' + escapeHtmlClient(busyText || 'Memproses...') + '</span>';
      }
      return true;
    },

    stop: function(btnId) {
      var info = this._busy[btnId];
      if (!info) return;
      var wait = Math.max(0, 500 - (new Date().getTime() - info.at));
      setTimeout(function() {
        var btn = document.getElementById(btnId);
        if (btn) {
          btn.innerHTML = info.html;
          btn.disabled = info.disabled;
          btn.classList.remove('btn-is-busy');
          btn.setAttribute('aria-busy', 'false');
        }
        delete ButtonBusy._busy[btnId];
      }, wait);
    }
  };

  /* ==========================================================================
     3. ROUTER TAMPILAN & INISIALISASI APLIKASI
     ========================================================================== */
  /* ==========================================================================
     KUNCI SALIN-TEMPEL HALAMAN PESERTA
     Memblokir pilih teks, salin, potong, tempel, seret, klik kanan/tekan lama,
     dan tombol pintas (Ctrl/Cmd + C, X, V, A, S, P, U) di seluruh halaman peserta.
     ========================================================================== */
  var StudentCopyGuard = {
    active: false,
    installed: false,

    setActive: function(on) {
      this.active = Boolean(on);
      if (document.body) document.body.classList.toggle('student-copy-locked', this.active);
      if (this.active && !this.installed) this.install_();
    },

    install_: function() {
      this.installed = true;
      var self = this;
      var block = function(e) {
        if (!self.active) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.type === 'paste' || e.type === 'copy' || e.type === 'cut') {
          self.notify_();
        }
        return false;
      };
      ['copy', 'cut', 'paste', 'contextmenu', 'dragstart', 'drop'].forEach(function(evt) {
        document.addEventListener(evt, block, true);
      });
      document.addEventListener('selectstart', function(e) {
        if (!self.active) return;
        var tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA') return; // tetap bisa mengetik & memindah kursor
        e.preventDefault();
      }, true);
      document.addEventListener('keydown', function(e) {
        if (!self.active) return;
        var k = String(e.key || '').toLowerCase();
        if ((e.ctrlKey || e.metaKey) && ['c', 'x', 'v', 'a', 's', 'p', 'u'].indexOf(k) !== -1) {
          e.preventDefault();
          e.stopPropagation();
          if (k === 'c' || k === 'x' || k === 'v') self.notify_();
        }
        if (e.shiftKey && k === 'insert') { e.preventDefault(); self.notify_(); }
      }, true);
    },

    lastNotifyMs: 0,
    notify_: function() {
      var now = new Date().getTime();
      if (now - this.lastNotifyMs < 4000) return;
      this.lastNotifyMs = now;
      try { UIToast.show('Salin & tempel tidak diizinkan di halaman peserta. Ketik jawabanmu sendiri, ya.', 'warning', 3000); } catch (e) {}
    }
  };

  var AppMaintenance = {
    countdownTimer: null,

    stopTimer: function() {
      if (this.countdownTimer) {
        clearInterval(this.countdownTimer);
        this.countdownTimer = null;
      }
    },

    apply: function(maintInfo) {
      this.stopTimer();
      var info = maintInfo || { active: false };
      AppState.maintenance = info;
      if (!info.active) return;

      var titleEl = document.getElementById('maintWebsiteTitle');
      var msgEl = document.getElementById('maintMessageBox');
      var untilWrap = document.getElementById('maintUntilWrap');
      var untilText = document.getElementById('maintUntilText');
      var cdEl = document.getElementById('maintCountdownText');

      if (titleEl && AppState.config && AppState.config.websiteName) {
        titleEl.textContent = AppState.config.websiteName + ' Sedang Dalam Perbaikan';
      }
      if (msgEl) {
        msgEl.textContent = info.message || 'Website sedang dalam perbaikan dan pembaruan sistem. Silakan coba kembali beberapa saat lagi.';
      }

      if (untilWrap && untilText) {
        if (info.untilLabel) {
          untilText.textContent = info.untilLabel;
          untilWrap.classList.remove('hidden');
        } else {
          untilWrap.classList.add('hidden');
        }
      }

      if (cdEl) {
        if (info.untilMs && info.untilMs > 0) {
          cdEl.classList.remove('hidden');
          var updateCd = function() {
            var nowServerMs = new Date().getTime() + (AppState.serverTimeOffsetMs || 0);
            var remSec = Math.floor((info.untilMs - nowServerMs) / 1000);
            if (remSec <= 0) {
              AppMaintenance.stopTimer();
              if (info.autoOpen) {
                cdEl.textContent = 'Waktu perbaikan berakhir, membuka website...';
                setTimeout(function() { AppMaintenance.recheckNow(); }, 1500);
              } else {
                cdEl.textContent = 'Menunggu Admin membuka akses kembali...';
              }
              return;
            }
            var h = Math.floor(remSec / 3600);
            var m = Math.floor((remSec % 3600) / 60);
            var s = remSec % 60;
            cdEl.textContent = 'Perkiraan dibuka dalam ' +
              (h > 0 ? (h + ' jam ') : '') +
              ('0' + m).slice(-2) + ' mnt ' + ('0' + s).slice(-2) + ' dtk';
          };
          updateCd();
          this.countdownTimer = setInterval(updateCd, 1000);
        } else {
          cdEl.classList.add('hidden');
        }
      }
    },

    show: function(maintInfo) {
      this.apply(maintInfo);
      AppRouter.switchView('VIEW_MAINTENANCE');
    },

    recheckNow: function() {
      this.stopTimer();
      bootstrapApplication();
    }
  };

  var AppRouter = {
    allViews: [
      'VIEW_MAINTENANCE',
      'VIEW_STUDENT_LOGIN',
      'VIEW_STUDENT_VERIFY',
      'VIEW_STUDENT_DASHBOARD',
      'VIEW_EXAM_PREP',
      'VIEW_EXAM_ROOM',
      'VIEW_STUDENT_RESULTS',
      'VIEW_LEADERBOARD',
      'VIEW_ADMIN_LOGIN',
      'VIEW_ADMIN_PANEL'
    ],

    switchView: function(viewId) {
      if (viewId === 'VIEW_STUDENT_LOGIN' && AppState.maintenance && AppState.maintenance.active) {
        viewId = 'VIEW_MAINTENANCE';
      }
      for (var i = 0; i < this.allViews.length; i++) {
        var el = document.getElementById(this.allViews[i]);
        if (el) {
          if (this.allViews[i] === viewId) el.classList.remove('hidden');
          else el.classList.add('hidden');
        }
      }

      // Kunci salin-tempel aktif di SEMUA halaman peserta (mulai dari login), tidak di halaman admin
      StudentCopyGuard.setActive(String(viewId).indexOf('VIEW_ADMIN') !== 0 && viewId !== 'VIEW_MAINTENANCE');

      var topHeader = document.getElementById('publicTopHeader');
      if (viewId === 'VIEW_EXAM_ROOM' || viewId === 'VIEW_ADMIN_PANEL') {
        topHeader.classList.add('hidden');
      } else {
        topHeader.classList.remove('hidden');
      }

      // Tombol "Panel Guru / Admin" tampil di halaman login & halaman maintenance
      var adminBtn = document.getElementById('switchAdminModeBtn');
      if (adminBtn) {
        var studentLoggedIn = Boolean(AppState.sessionToken);
        var showAdminBtn = !studentLoggedIn && (viewId === 'VIEW_STUDENT_LOGIN' || viewId === 'VIEW_ADMIN_LOGIN' || viewId === 'VIEW_MAINTENANCE');
        adminBtn.classList.toggle('hidden', !showAdminBtn);
      }

      if (viewId === 'VIEW_STUDENT_VERIFY') {
        try { StudentAuth.loadVerifyProfile(); } catch (eVp) {}
      }
      if (viewId === 'VIEW_STUDENT_LOGIN') {
        try { StudentAuth.clearLoginForm(); } catch (eClr) {}
      }
      if (viewId !== 'VIEW_EXAM_PREP' && viewId !== 'VIEW_EXAM_ROOM') {
        try { if (typeof ScreenWakeLockHelper !== 'undefined') ScreenWakeLockHelper.disable(); } catch (eWlOff) {}
      }

      AppState.currentView = viewId;
      window.scrollTo(0, 0);
    }
  };

  // Refresh / tutup halaman = keluar. Beri tahu server (sebisanya) agar waktu ujian dijeda.
  window.addEventListener('pagehide', function() {
    try { if (typeof ScreenWakeLockHelper !== 'undefined') ScreenWakeLockHelper.disable(); } catch (eWlPh) {}
    if (!AppState.sessionToken) return;
    try {
      var idx = (AppState.currentView === 'VIEW_EXAM_ROOM' && StudentExam.currentState) ? StudentExam.currentQuestionIndex : null;
      google.script.run.logoutStudent(AppState.sessionToken, 'HALAMAN_DITUTUP_ATAU_REFRESH', idx);
    } catch (ePh) {}
  });

  window.addEventListener('DOMContentLoaded', function() {
    OverlayHost.init();
    StudentCopyGuard.setActive(window.INITIAL_PAGE_MODE !== 'admin');
    StudentAuth.initVerificationListeners();
    StudentExam.initSecurityMonitors();
    bootstrapApplication();
  });

  function bootstrapApplication() {
    // Bersihkan sisa sesi siswa versi lama & isian form login
    try {
      var staleStudentToken = localStorage.getItem('TKA_SD_SESSION_TOKEN');
      localStorage.removeItem('TKA_SD_SESSION_TOKEN');
      if (staleStudentToken) callServerRpc('logoutStudent', [staleStudentToken, 'HALAMAN_DIMUAT_ULANG'], { retries: 0 });
    } catch (eStale) {}
    StudentAuth.clearLoginForm();
    UILoader.show('Menyiapkan Ruang Latihan TKA SD...', 'Menghubungkan ke server & memeriksa sesi');
    var tokenToVerify = AppState.sessionToken || AppState.adminSessionToken || '';

    callServerRpc('initializeApp', [tokenToVerify], { retries: 2 })
      .then(function(res) {
        UILoader.hide();
        if (!res || !res.ok) {
          UIModal.danger(
            'Konfigurasi Database Belum Siap',
            (res && res.message) || 'Silakan jalankan fungsi setupDatabase() di Editor Google Apps Script.'
          );
          return;
        }

        if (res.serverTimeMs) {
          AppState.serverTimeOffsetMs = res.serverTimeMs - new Date().getTime();
        }

        if (res.config) {
          AppState.config = res.config;
          AppBranding.applyLogo(res.config.logoData || '');
          document.getElementById('headerWebsiteName').textContent = res.config.websiteName;
          document.getElementById('headerSchoolSubtitle').textContent = res.config.schoolSubtitle;
          document.title = res.config.websiteName;
        }
        if (res.guardHints && typeof StudentExam !== 'undefined' && typeof StudentExam.applyGuardHints_ === 'function') {
          StudentExam.applyGuardHints_(res.guardHints);
        }

        StudentAuth.populateDobDropdowns();

        if (res.accessToken) {
          StudentAuth.applyTokenToUI(res.accessToken);
        }

        // Simpan status Mode Maintenance dari server
        AppState.maintenance = res.maintenance || null;

        // Periksa apakah terdapat sesi aktif Admin yang masih sah di server (Admin tetap bisa masuk)
        if (res.session && res.session.userType === 'ADMIN') {
          AppMaintenance.stopTimer();
          AppState.adminSessionToken = res.session.sessionId;
          localStorage.setItem('TKA_SD_ADMIN_TOKEN', res.session.sessionId);
          AdminApp.enterAdminPanel(res.session);
          return;
        }

        // Jika dibuka dengan ?mode=admin, arahkan langsung ke Portal Login Admin
        if (window.INITIAL_PAGE_MODE === 'admin') {
          if (res.maintenance && res.maintenance.active) AppMaintenance.apply(res.maintenance);
          AppRouter.switchView('VIEW_ADMIN_LOGIN');
        } else if (res.maintenance && res.maintenance.active) {
          AppMaintenance.show(res.maintenance);
        } else {
          AppMaintenance.stopTimer();
          AppRouter.switchView('VIEW_STUDENT_LOGIN');
        }
      })
      .catch(function(err) {
        UILoader.hide();
        UIModal.danger('Koneksi Gagal', 'Gagal menghubungi server Google Apps Script: ' + err.message);
      });
  }

  /* ==========================================================================
     4. MODUL LOGIN SISWA, TOKEN 15 MENIT, & VERIFIKASI IDENTITAS PRESISI
     ========================================================================== */
  var StudentAuth = {
    applyTokenToUI: function(tokenObj) {
      if (!tokenObj) return;
      AppState.accessToken = tokenObj;
      var codeEl = document.getElementById('displayPublicTokenCode');
      var inputEl = document.getElementById('loginTokenInput');
      if (codeEl) codeEl.textContent = tokenObj.code;
      if (inputEl) inputEl.value = '';

      if (AppState.tokenTimerInterval) {
        clearInterval(AppState.tokenTimerInterval);
      }

      AppState.tokenTimerInterval = setInterval(function() {
        var nowServerMs = new Date().getTime() + AppState.serverTimeOffsetMs;
        var remSec = Math.floor((tokenObj.expiresAtMs - nowServerMs) / 1000);
        var timerEl = document.getElementById('displayTokenCountdown');

        if (remSec <= 0) {
          clearInterval(AppState.tokenTimerInterval);
          if (timerEl) timerEl.textContent = '00:00';
          // Regenerasi token otomatis tanpa perlu menghubungi admin
          if (AppState.currentView === 'VIEW_STUDENT_LOGIN') {
            StudentAuth.refreshAccessToken(true);
          }
        } else {
          if (timerEl) timerEl.textContent = formatSecondsMMSS(remSec);
        }
      }, 1000);
    },

    clearLoginForm: function() {
      StudentAuth.cachedVerifyProfile = null;
      var ids = ['loginUsernameInput', 'loginPasswordInput', 'loginTokenInput', 'verifyFullNameInput', 'verifyBirthPlaceInput'];
      for (var i = 0; i < ids.length; i++) {
        var el = document.getElementById(ids[i]);
        if (el) {
          el.value = '';
          if (ids[i] === 'loginUsernameInput' || ids[i] === 'loginPasswordInput') el.setAttribute('readonly', 'readonly');
        }
      }
      var pass = document.getElementById('loginPasswordInput');
      if (pass) pass.type = 'password';
      var tgl = document.getElementById('toggleStuPassBtn');
      if (tgl) tgl.textContent = 'Lihat';
      ['verifyDobDay', 'verifyDobMonth', 'verifyDobYear'].forEach(function(id) {
        var s = document.getElementById(id);
        if (s) s.selectedIndex = 0;
      });
    },

    cachedVerifyProfile: null,

    renderVerifyProfile: function(p) {
      var card = document.getElementById('verifyProfileCard');
      if (!card || !p) return;
      var item = function(label, val) {
        return '<div class="verify-profile-item"><span>' + label + '</span><strong>' + escapeHtmlClient(val || '-') + '</strong></div>';
      };
      card.innerHTML =
        '<div class="verify-profile-title">👤 DATA DIRI PESERTA</div>' +
        '<div class="verify-profile-grid">' +
          item('Nama Lengkap', p.namaLengkap) +
          item('NISN', p.nisn) +
          item('Kelas', p.kelas) +
          (p.angkatan ? item('Angkatan', p.angkatan) : '') +
          item('Tempat Lahir', p.tempatLahir) +
          item('Tanggal Lahir', p.tanggalLahir) +
          item('Username', p.username) +
        '</div>' +
        '<div class="verify-profile-note">Cocokkan data di atas. Jika ada yang salah, jangan lanjutkan dan laporkan kepada Bapak/Ibu Guru.</div>';
    },

    loadVerifyProfile: function() {
      var card = document.getElementById('verifyProfileCard');
      if (!card || !AppState.sessionToken) return;
      if (this.cachedVerifyProfile) {
        this.renderVerifyProfile(this.cachedVerifyProfile);
        return;
      }
      card.innerHTML = '<div class="verify-profile-loading"><span class="btn-chip-spinner" style="display:inline-block;"></span> Memuat data diri...</div>';
      callServerRpc('getStudentVerifyProfile', [AppState.sessionToken])
        .then(function(res) {
          if (!res || !res.ok || !res.profile) {
            card.innerHTML = '<div class="verify-profile-note">Data diri belum dapat dimuat. Silakan lanjutkan pengisian atau hubungi Guru.</div>';
            return;
          }
          StudentAuth.cachedVerifyProfile = res.profile;
          StudentAuth.renderVerifyProfile(res.profile);
        })
        .catch(function() {
          card.innerHTML = '<div class="verify-profile-note">Koneksi lambat. Data diri belum dapat dimuat.</div>';
        });
    },

    tokenRefreshInProgress: false,

    setTokenRefreshLoading: function(isLoading) {
      var btn = document.getElementById('btnRefreshToken');
      var label = document.getElementById('btnRefreshTokenLabel');
      var codeEl = document.getElementById('displayPublicTokenCode');
      var banner = codeEl ? codeEl.closest('.token-banner') : null;
      if (btn) {
        btn.disabled = isLoading;
        btn.classList.toggle('is-loading', isLoading);
        btn.setAttribute('aria-busy', isLoading ? 'true' : 'false');
      }
      if (label) label.textContent = isLoading ? 'Memuat...' : 'Perbarui';
      if (codeEl) codeEl.classList.toggle('token-code-loading', isLoading);
      if (banner) banner.classList.toggle('token-banner-loading', isLoading);
    },

    refreshAccessToken: function(forceNew) {
      // Cegah klik berulang: selama permintaan token berjalan, klik berikutnya diabaikan
      if (StudentAuth.tokenRefreshInProgress) return;
      StudentAuth.tokenRefreshInProgress = true;
      StudentAuth.setTokenRefreshLoading(true);
      var startedAt = new Date().getTime();

      var finish = function() {
        // Animasi tampil minimal 0,6 detik agar terlihat jelas oleh siswa
        var wait = Math.max(0, 600 - (new Date().getTime() - startedAt));
        setTimeout(function() {
          StudentAuth.tokenRefreshInProgress = false;
          StudentAuth.setTokenRefreshLoading(false);
        }, wait);
      };

      callServerRpc('createAccessToken', [Boolean(forceNew)], { retries: 1 })
        .then(function(res) {
          finish();
          if (res && res.ok && res.token) {
            StudentAuth.applyTokenToUI(res.token);
            UIToast.show('Token akses baru sudah siap. Ketik kode di atas.', 'success', 2500);
          } else if (res && res.message) {
            UIToast.show(res.message, 'warning');
          }
        })
        .catch(function() {
          finish();
          UIToast.show('Koneksi lambat. Token belum berhasil diperbarui, silakan coba lagi.', 'warning', 3500);
        });
    },

    togglePasswordVisibility: function(inputId, btnId) {
      var input = document.getElementById(inputId);
      var btn = document.getElementById(btnId);
      if (!input || !btn) return;
      if (input.type === 'password') {
        input.type = 'text';
        btn.textContent = 'Sembunyikan';
      } else {
        input.type = 'password';
        btn.textContent = 'Lihat';
      }
    },

    entranceQueuePending: null,
    entranceQueueInterval: null,

    openEntranceQueueOverlay: function(queueInfo, creds) {
      this.entranceQueuePending = {
        ticket: (queueInfo && queueInfo.ticket) || '',
        creds: creds
      };

      var overlay = document.getElementById('entranceQueueOverlay');
      var msgEl = document.getElementById('entranceQueueMessage');
      var posEl = document.getElementById('entranceQueuePositionText');
      var cdEl = document.getElementById('entranceQueueCountdownText');

      if (msgEl && queueInfo && queueInfo.message) msgEl.textContent = queueInfo.message;
      if (posEl) posEl.textContent = '#' + ((queueInfo && queueInfo.position) || 1);

      var pollSec = Math.max(4, parseInt((queueInfo && queueInfo.pollAfterSec) || '7', 10));
      var remSec = pollSec;
      if (cdEl) cdEl.textContent = formatSecondsMMSS(remSec);
      if (overlay) overlay.classList.remove('hidden');

      if (this.entranceQueueInterval) clearInterval(this.entranceQueueInterval);
      this.entranceQueueInterval = setInterval(function() {
        remSec--;
        if (cdEl) cdEl.textContent = formatSecondsMMSS(Math.max(0, remSec));
        if (remSec <= 0) {
          clearInterval(StudentAuth.entranceQueueInterval);
          StudentAuth.entranceQueueInterval = null;
          StudentAuth.pollEntranceQueueNow_();
        }
      }, 1000);
    },

    pollEntranceQueueNow_: function() {
      var st = this.entranceQueuePending;
      if (!st) return;
      var msgEl = document.getElementById('entranceQueueMessage');
      if (msgEl) msgEl.textContent = 'Memeriksa giliran masuk Anda...';

      callServerRpc('checkEntranceQueueStatus', [st.ticket], { retries: 1 })
        .then(function(res) {
          if (!StudentAuth.entranceQueuePending) return;
          if (res && res.ready) {
            var creds = StudentAuth.entranceQueuePending.creds;
            var tkt = StudentAuth.entranceQueuePending.ticket;
            StudentAuth.hideEntranceQueueOverlay_();
            StudentAuth.submitLogin(null, creds.forceTakeover, tkt, creds);
            return;
          }
          StudentAuth.openEntranceQueueOverlay({
            ticket: (res && res.ticket) || st.ticket,
            position: (res && res.position) || 1,
            pollAfterSec: (res && res.pollAfterSec) || (6 + Math.floor(Math.random() * 5)),
            message: (res && res.message) || 'Masih menunggu giliran masuk. Tetap di halaman ini ya.'
          }, st.creds);
        })
        .catch(function() {
          if (!StudentAuth.entranceQueuePending) return;
          StudentAuth.openEntranceQueueOverlay({
            ticket: st.ticket,
            position: 1,
            pollAfterSec: 7 + Math.floor(Math.random() * 5),
            message: 'Jaringan sedang sibuk, mencoba periksa giliran lagi secara otomatis...'
          }, st.creds);
        });
    },

    hideEntranceQueueOverlay_: function() {
      if (this.entranceQueueInterval) {
        clearInterval(this.entranceQueueInterval);
        this.entranceQueueInterval = null;
      }
      var overlay = document.getElementById('entranceQueueOverlay');
      if (overlay) overlay.classList.add('hidden');
    },

    cancelEntranceQueue: function() {
      this.entranceQueuePending = null;
      this.hideEntranceQueueOverlay_();
      UIToast.show('Antrean masuk dibatalkan.', 'info');
    },

    submitLogin: function(event, forceTakeover, queueTicket, queuedCreds) {
      if (event && event.preventDefault) event.preventDefault();
      var errBox = document.getElementById('studentLoginErrorBox');
      errBox.classList.add('hidden');

      var username = queuedCreds ? queuedCreds.username : document.getElementById('loginUsernameInput').value.trim();
      var password = queuedCreds ? queuedCreds.password : document.getElementById('loginPasswordInput').value;
      var tokenCode = queuedCreds ? queuedCreds.accessToken : document.getElementById('loginTokenInput').value.trim().toUpperCase();

      if (!username || !password) {
        errBox.textContent = 'Username dan password wajib diisi.';
        errBox.classList.remove('hidden');
        return;
      }
      if (!tokenCode) {
        errBox.textContent = 'Silakan ketik kode Token Akses yang tertera di kotak atas terlebih dahulu.';
        errBox.classList.remove('hidden');
        return;
      }

      if (!ButtonBusy.start('studentLoginSubmitBtn', 'Memeriksa akun...')) return;
      UILoader.show('Memeriksa Akun Peserta...', 'Tahap 1 dari 2');
      callServerRpc('loginStudent', [{
        username: username,
        password: password,
        accessToken: tokenCode,
        userAgent: navigator.userAgent,
        deviceId: getOrCreateDeviceId(),
        forceTakeover: Boolean(forceTakeover),
        queueTicket: queueTicket || ''
      }])
        .then(function(res) {
          UILoader.hide();
          ButtonBusy.stop('studentLoginSubmitBtn');
          if (res && !res.ok && res.code === 'MAINTENANCE_MODE') {
            StudentAuth.entranceQueuePending = null;
            StudentAuth.hideEntranceQueueOverlay_();
            AppMaintenance.show(res.maintenance || { active: true, message: res.message });
            return;
          }
          if (res && !res.ok && res.code === 'ENTRANCE_QUEUED') {
            StudentAuth.openEntranceQueueOverlay(res.queue || {}, {
              username: username,
              password: password,
              accessToken: tokenCode,
              forceTakeover: Boolean(forceTakeover)
            });
            return;
          }
          if (res && !res.ok && res.code === 'ACTIVE_ON_OTHER_DEVICE') {
            UIModal.confirm(
              'Akun Sedang Dipakai di Perangkat Lain',
              res.message,
              'Ya, Pindah ke Perangkat Ini',
              function() {
                StudentAuth.submitLogin(null, true);
              },
              true
            );
            return;
          }
          if (!res || !res.ok) {
            StudentAuth.entranceQueuePending = null;
            StudentAuth.hideEntranceQueueOverlay_();
            if (res && res.freshToken) {
              StudentAuth.applyTokenToUI(res.freshToken);
            }
            errBox.textContent = (res && res.message) || 'Gagal melakukan login.';
            errBox.classList.remove('hidden');
            return;
          }

          StudentAuth.entranceQueuePending = null;
          StudentAuth.hideEntranceQueueOverlay_();
          AppState.sessionToken = res.sessionToken; // hanya di memori (hilang saat refresh)
          StudentAuth.cachedVerifyProfile = (res.user && res.user.profile) || null;
          document.getElementById('loginPasswordInput').value = '';
          document.getElementById('verifyFullNameInput').value = '';
          document.getElementById('verifyBirthPlaceInput').value = '';
          document.getElementById('studentVerifyErrorBox').classList.add('hidden');

          AppRouter.switchView('VIEW_STUDENT_VERIFY');
          StudentDashboard.loadVerifyLeaderboardPreview();
          UIToast.show('Login berhasil. Silakan lengkapi Verifikasi Identitas.', 'success');
        })
        .catch(function(err) {
          UILoader.hide();
          ButtonBusy.stop('studentLoginSubmitBtn');
          errBox.textContent = 'Gangguan koneksi: ' + err.message;
          errBox.classList.remove('hidden');
        });
    },

    populateDobDropdowns: function() {
      var daySel = document.getElementById('verifyDobDay');
      var monthSel = document.getElementById('verifyDobMonth');
      var yearSel = document.getElementById('verifyDobYear');
      if (!daySel || !monthSel || !yearSel) return;

      var months = [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
      ];

      daySel.innerHTML = '<option value="">Tgl</option>';
      for (var d = 1; d <= 31; d++) {
        daySel.innerHTML += '<option value="' + d + '">' + d + '</option>';
      }

      monthSel.innerHTML = '<option value="">Bulan</option>';
      for (var m = 0; m < months.length; m++) {
        monthSel.innerHTML += '<option value="' + (m + 1) + '">' + months[m] + '</option>';
      }

      var yMin = AppState.config.birthYearMin || 2011;
      var yMax = AppState.config.birthYearMax || 2017;
      yearSel.innerHTML = '<option value="">Tahun</option>';
      for (var y = yMax; y >= yMin; y--) {
        yearSel.innerHTML += '<option value="' + y + '">' + y + '</option>';
      }
    },

    initVerificationListeners: function() {
      var nameInput = document.getElementById('verifyFullNameInput');
      var placeInput = document.getElementById('verifyBirthPlaceInput');

      function handlePasteBlock(e) {
        if (!AppState.config.allowVerificationPaste) {
          e.preventDefault();
          UIToast.show('Fitur tempel (Copy-Paste) dinonaktifkan agar Anda berlatih mengetik identitas dengan teliti.', 'warning');
        }
      }

      if (nameInput) nameInput.addEventListener('paste', handlePasteBlock);
      if (placeInput) placeInput.addEventListener('paste', handlePasteBlock);
    },

    updateSelectedDobPreview: function() {
      var d = parseInt(document.getElementById('verifyDobDay').value || '0', 10);
      var m = parseInt(document.getElementById('verifyDobMonth').value || '0', 10);
      var y = parseInt(document.getElementById('verifyDobYear').value || '0', 10);
      var previewEl = document.getElementById('verifyDobPreviewText');

      if (!d || !m || !y) {
        previewEl.textContent = '--/--/----';
        return;
      }

      var formatted = ('0' + d).slice(-2) + '/' + ('0' + m).slice(-2) + '/' + y;
      previewEl.textContent = formatted;
    },

    isValidCalendarDateClient: function(day, month, year) {
      if (!day || !month || !year) return false;
      var daysInMonths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      var isLeap = (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
      if (isLeap) daysInMonths[1] = 29;
      return day >= 1 && day <= daysInMonths[month - 1];
    },

    submitIdentityVerification: function(event) {
      if (event) event.preventDefault();
      var errBox = document.getElementById('studentVerifyErrorBox');
      errBox.classList.add('hidden');

      // Ambil nilai persis apa adanya tanpa mengubah kapitalisasi
      var namaLengkap = document.getElementById('verifyFullNameInput').value;
      var tempatLahir = document.getElementById('verifyBirthPlaceInput').value;
      var d = parseInt(document.getElementById('verifyDobDay').value || '0', 10);
      var m = parseInt(document.getElementById('verifyDobMonth').value || '0', 10);
      var y = parseInt(document.getElementById('verifyDobYear').value || '0', 10);

      if (!this.isValidCalendarDateClient(d, m, y)) {
        errBox.textContent = 'Tanggal lahir yang dipilih tidak valid pada kalender (periksa jumlah hari pada bulan tersebut).';
        errBox.classList.remove('hidden');
        return;
      }

      if (!ButtonBusy.start('studentVerifySubmitBtn', 'Memverifikasi...')) return;
      UILoader.show('Memverifikasi Identitas Peserta...', 'Mencocokkan ejaan, huruf kapital, dan tanggal lahir');
      callServerRpc('verifyStudentIdentity', [AppState.sessionToken, {
        namaLengkap: namaLengkap,
        tempatLahir: tempatLahir,
        tanggal: d,
        bulan: m,
        tahun: y,
        userAgent: navigator.userAgent
      }])
        .then(function(res) {
          UILoader.hide();
          ButtonBusy.stop('studentVerifySubmitBtn');
          if (res && !res.ok && res.code === 'MAINTENANCE_MODE') {
            AppState.sessionToken = '';
            AppMaintenance.show(res.maintenance || { active: true, message: res.message });
            return;
          }
          if (!res || !res.ok) {
            errBox.textContent = (res && res.message) || 'Data identitas belum sesuai. Periksa kembali penulisan huruf kapital, ejaan, dan tanggal lahir.';
            errBox.classList.remove('hidden');
            return;
          }

          UIToast.show('Identitas terverifikasi! Selamat datang.', 'success');
          StudentDashboard.loadDashboard();
        })
        .catch(function(err) {
          UILoader.hide();
          ButtonBusy.stop('studentVerifySubmitBtn');
          errBox.textContent = 'Gagal menghubungi server: ' + err.message;
          errBox.classList.remove('hidden');
        });
    },

    logout: function(reason) {
      var tok = AppState.sessionToken;
      // Catat soal yang sedang dibuka agar server menghentikan waktu & memindahkan soal ini ke akhir
      var activeIdx = (AppState.currentView === 'VIEW_EXAM_ROOM' && StudentExam.currentState) ? StudentExam.currentQuestionIndex : null;
      // Segera kirim antrean jawaban yang menunggu gelombang (batch) sebelum sesi ditutup
      try {
        if (tok && StudentExam.getPendingSaveCount() > 0) {
          StudentExam.processSaveQueue(true);
        }
      } catch (eFlushLogout) {}

      AppState.sessionToken = '';
      localStorage.removeItem('TKA_SD_SESSION_TOKEN');
      StudentExam.stopAllExamTimers();

      if (DocumentFullscreenHelper.isFullscreenActive()) {
        DocumentFullscreenHelper.exitFullscreenSafe();
      }

      if (tok) {
        callServerRpc('logoutStudent', [tok, reason || 'USER_LOGOUT', activeIdx]);
      }

      StudentAuth.refreshAccessToken(false);
      AppRouter.switchView('VIEW_STUDENT_LOGIN');
    }
  };

  /* ==========================================================================
     5. DASHBOARD SISWA, GRAFIK PROGRES, BADGES, & REKOMENDASI
     ========================================================================== */
  var StudentDashboard = {
    loadDashboard: function() {
      UILoader.show('Memuat Dashboard Peserta...', 'Mengambil riwayat latihan & progres nilai');
      callServerRpc('getStudentDashboard', [AppState.sessionToken])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            if (res && String(res.message).indexOf('VERIFY_REQUIRED') !== -1) {
              AppRouter.switchView('VIEW_STUDENT_VERIFY');
              return;
            }
            StudentAuth.logout('SESSION_INVALID');
            return;
          }

          var d = res.dashboard;
          AppState.dashboardData = d;

          document.getElementById('dashStudentGreeting').textContent = 'Halo, ' + d.greetingName + '!';
          document.getElementById('dashStudentClassInfo').textContent =
            (d.kelas && d.kelas !== '-' ? 'Kelas ' + d.kelas + ' • ' : '') + 'Siap berlatih Tes Kemampuan Akademik secara mandiri.';

          document.getElementById('dashTotalExamsCount').textContent = String(d.totalCompletedExams || 0);
          document.getElementById('dashLastMathScore').textContent = d.lastMathScore !== null ? d.lastMathScore.toFixed(1) : '-';
          document.getElementById('dashLastBinScore').textContent = d.lastBinScore !== null ? d.lastBinScore.toFixed(1) : '-';

          var nextSubjEl = document.getElementById('dashNextSubjectStatus');
          if (d.subjectRule && d.subjectRule.forcedSubject) {
            nextSubjEl.textContent = 'Wajib ' + d.subjectRule.forcedSubject;
          } else {
            nextSubjEl.textContent = 'Numerasi / Literasi';
          }

          // Tampilkan atau sembunyikan banner Lanjutkan Ujian
          var activeBanner = document.getElementById('dashActiveExamBanner');
          var primaryBtn = document.getElementById('dashStartOrResumeBtn');
          if (d.activeExam) {
            activeBanner.classList.remove('hidden');
            document.getElementById('dashActiveExamDesc').textContent =
              'Sesi aktif pada Segmen ' + d.activeExam.segmenAktif + ' (' + subjLabel(d.activeExam.mataPelajaran) + '). Seluruh jawaban sebelumnya tetap tersimpan.';
            primaryBtn.textContent = 'Lanjutkan Ujian Aktif';
          } else {
            activeBanner.classList.add('hidden');
            primaryBtn.textContent = 'Mulai Latihan TKA';
          }

          var quotaEl = document.getElementById('dashDailyQuota');
          if (quotaEl && d.dailyAttempts && d.dailyAttempts.limit > 0) {
            quotaEl.classList.remove('hidden');
            quotaEl.textContent = d.dailyAttempts.reached
              ? 'Kesempatan latihan hari ini sudah habis. Sampai besok! 🌙'
              : 'Kesempatan latihan hari ini: ' + d.dailyAttempts.remaining + ' dari ' + d.dailyAttempts.limit;
          } else if (quotaEl) {
            quotaEl.classList.add('hidden');
          }

          StudentDashboard.renderProgressionChart(d.progression);
          StudentDashboard.renderRecommendations(d.recommendations || []);
          StudentDashboard.renderBadges(d.badges || []);

          if (d.leaderboard) {
            if (document.getElementById('dashLeaderboardRuleText')) {
              document.getElementById('dashLeaderboardRuleText').textContent = StudentDashboard.leaderboardNoteText_(d.leaderboard.rules);
            }
            StudentDashboard.renderLeaderboardColumn('dashLeaderboardMathContainer', d.leaderboard.matematika || [], d.leaderboard.me && d.leaderboard.me.matematika);
            StudentDashboard.renderLeaderboardColumn('dashLeaderboardBinContainer', d.leaderboard.bahasaIndonesia || [], d.leaderboard.me && d.leaderboard.me.bahasaIndonesia);
          } else {
            StudentDashboard.loadDashboardLeaderboardFallback();
          }

          AppRouter.switchView('VIEW_STUDENT_DASHBOARD');
        })
        .catch(function(err) {
          UILoader.hide();
          UIModal.danger('Gagal Memuat Dashboard', err.message);
        });
    },

    handlePrimaryExamAction: function() {
      var hasActive = Boolean(AppState.dashboardData && AppState.dashboardData.activeExam);
      var daily = AppState.dashboardData && AppState.dashboardData.dailyAttempts;
      if (!hasActive && daily && daily.reached) {
        StudentDashboard.showDailyLimitNotice_(daily.count);
        return;
      }
      this.openExamPreparation(hasActive);
    },

    showDailyLimitNotice_: function(count) {
      UIModal.show({
        type: 'info',
        title: 'Latihan Hari Ini Sudah Cukup 🌙',
        message: 'Kamu sudah latihan ' + (count || 5) + ' kali hari ini. Hebat, kamu sudah berusaha maksimal!\n\n' +
          'Yuk lanjutkan lagi besok. Jangan terlalu memaksakan diri, ya — seimbangkan waktu belajar, istirahat, dan bermain.',
        confirmText: 'Oke, sampai besok!'
      });
    },

    openExamPreparation: function(isResume) {
      StudentExam.isResumingExistingExam = Boolean(isResume);
      document.getElementById('prepSeg1Dur').textContent = AppState.config.segmen1DurationMinutes || 10;
      document.getElementById('prepSeg2Dur').textContent = AppState.config.segmen2DurationMinutes || 60;
      document.getElementById('prepSeg3Dur').textContent = AppState.config.segmen3DurationMinutes || 20;
      var seg3Spans = document.querySelectorAll('.seg3-dur-text');
      for (var s3 = 0; s3 < seg3Spans.length; s3++) seg3Spans[s3].textContent = AppState.config.segmen3DurationMinutes || 20;
      StudentExam.seg1IntroShown = false;
      StudentExam.hideSeg1Intro();

      StudentExam.updatePrepFullscreenUI();
      AppRouter.switchView('VIEW_EXAM_PREP');
    },

    renderProgressionChart: function(progression) {
      var wrap = document.getElementById('dashProgressionChartWrap');
      var mtk = (progression && progression.matematika) || [];
      var bin = (progression && progression.bahasaIndonesia) || [];

      if (mtk.length === 0 && bin.length === 0) {
        wrap.innerHTML = '<div class="rec-item">Belum ada riwayat grafik nilai. Selesaikan minimal satu sesi latihan TKA untuk melihat grafik perkembangan nilai Anda di sini.</div>';
        return;
      }

      var html = '';
      if (mtk.length > 0) {
        html += '<div style="margin-bottom:14px;"><strong style="color:#1d4ed8;">Numerasi (' + mtk.length + ' latihan):</strong><div style="display:flex;align-items:flex-end;gap:8px;height:110px;padding-top:16px;border-bottom:1px solid #cbd5e1;">';
        var sliceMtk = mtk.slice(-8);
        for (var i = 0; i < sliceMtk.length; i++) {
          var sc = Math.max(8, Math.min(100, sliceMtk[i].skor));
          html += '<div style="flex:1;text-align:center;">' +
            '<div style="font-size:0.75rem;font-weight:700;">' + sliceMtk[i].skor + '</div>' +
            '<div style="height:' + Math.round(sc * 0.72) + 'px;background:#2563eb;border-radius:6px 6px 0 0;"></div>' +
            '<div style="font-size:0.7rem;color:#64748b;margin-top:4px;">' + escapeHtmlClient(sliceMtk[i].paket) + '</div>' +
          '</div>';
        }
        html += '</div></div>';
      }

      if (bin.length > 0) {
        html += '<div><strong style="color:#0f766e;">Literasi (' + bin.length + ' latihan):</strong><div style="display:flex;align-items:flex-end;gap:8px;height:110px;padding-top:16px;border-bottom:1px solid #cbd5e1;">';
        var sliceBin = bin.slice(-8);
        for (var j = 0; j < sliceBin.length; j++) {
          var scB = Math.max(8, Math.min(100, sliceBin[j].skor));
          html += '<div style="flex:1;text-align:center;">' +
            '<div style="font-size:0.75rem;font-weight:700;">' + sliceBin[j].skor + '</div>' +
            '<div style="height:' + Math.round(scB * 0.72) + 'px;background:#0d9488;border-radius:6px 6px 0 0;"></div>' +
            '<div style="font-size:0.7rem;color:#64748b;margin-top:4px;">' + escapeHtmlClient(sliceBin[j].paket) + '</div>' +
          '</div>';
        }
        html += '</div></div>';
      }

      wrap.innerHTML = html;
    },

    renderRecommendations: function(recs) {
      var listEl = document.getElementById('dashRecommendationsList');
      var html = '';
      for (var i = 0; i < recs.length; i++) {
        html += '<div class="rec-item">' + escapeHtmlClient(recs[i].message) + '</div>';
      }
      listEl.innerHTML = html;
    },

    renderBadges: function(badges) {
      var gridEl = document.getElementById('dashBadgesGrid');
      var html = '';
      for (var i = 0; i < badges.length; i++) {
        var b = badges[i];
        html += '<div class="badge-card ' + (b.earned ? 'earned' : '') + '">' +
          '<strong>' + (b.earned ? '★ ' : '☆ ') + escapeHtmlClient(b.title) + '</strong>' +
          '<span>' + escapeHtmlClient(b.description) + '</span>' +
        '</div>';
      }
      gridEl.innerHTML = html;
    },

    openResultsView: function(specificUjianId) {
      var listMode = !specificUjianId;
      UILoader.show(listMode ? 'Memuat Riwayat Latihan...' : 'Memuat Hasil & Pembahasan...', listMode ? 'Mengambil daftar latihanmu' : 'Mengambil data skor dan pembahasan soal');
      callServerRpc('getStudentResults', [AppState.sessionToken, specificUjianId || '', listMode])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.warning('Gagal Memuat Hasil', (res && res.message) || 'Terjadi kendala.');
            return;
          }

          StudentDashboard.renderResultsPage(listMode ? null : res.detail, res.history || [], listMode);
          AppRouter.switchView('VIEW_STUDENT_RESULTS');
          try { window.scrollTo(0, 0); } catch (eSc) {}
        })
        .catch(function(err) {
          UILoader.hide();
          UIModal.danger('Error', err.message);
        });
    },

    /**
     * Nilai akhir besar + tanda masuk leaderboard di halaman hasil.
     */
    formatAnswerForReview_: function(rv, raw) {
      var txt = String(raw || '');
      if (!txt) return '';
      if (rv.jenisSoal === 'PGK_MCMA') return txt.split('|').filter(Boolean).join('-');
      if (rv.jenisSoal === 'PGK_KATEGORI') {
        try {
          var map = JSON.parse(txt);
          var cat = JSON.parse(rv.dataKategoriJson || '{}');
          var sts = cat.statements || [];
          var parts = [];
          for (var i = 0; i < sts.length; i++) parts.push((i + 1) + ': ' + (map[sts[i].id] || '-'));
          return parts.join(', ');
        } catch (e) { return txt; }
      }
      return txt;
    },

    /**
     * Nilai lengkap: Latihan Awal, Soal Inti, persentase benar, rincian per jenis soal, survei.
     */
    buildScoreBreakdownHtml_: function(detail) {
      if (!detail) return '';
      var total = (detail.benar || 0) + (detail.salah || 0) + (detail.kosong || 0);
      var pct = total ? Math.round((detail.benar / total) * 100) : 0;
      var rows = '';
      var tb = detail.typeBreakdown || {};
      var order = ['PG_TUNGGAL', 'PGK_MCMA', 'PGK_KATEGORI'];
      for (var i = 0; i < order.length; i++) {
        var b = tb[order[i]];
        if (!b || !b.total) continue;
        var bp = Math.round((b.benar / b.total) * 100);
        rows += '<div class="score-break-row">' +
          '<div class="score-break-name">' + escapeHtmlClient(b.label) + '<span>' + b.benar + ' dari ' + b.total + ' benar</span></div>' +
          '<div class="score-break-bar"><span style="width:' + bp + '%;"></span></div>' +
          '<div class="score-break-pct">' + bp + '%</div>' +
        '</div>';
      }
      return '<div class="score-breakdown-card">' +
        '<div class="score-mini-grid">' +
          '<div class="score-mini"><span>Nilai Latihan Awal (Sesi 1)</span><strong>' + (detail.showScore ? detail.skorLatihanAwal : '—') + '</strong></div>' +
          '<div class="score-mini score-mini-main"><span>Nilai Soal Inti (Sesi 2)</span><strong>' + (detail.showScore ? detail.skorInti : '—') + '</strong></div>' +
          '<div class="score-mini"><span>Persentase Benar</span><strong>' + pct + '%</strong></div>' +
          '<div class="score-mini"><span>Nilai Survei (Sesi 3)</span><strong>' + ((detail.nilaiSurvei !== null && detail.nilaiSurvei !== undefined && !isNaN(detail.nilaiSurvei)) ? detail.nilaiSurvei : '–') + '</strong></div>' +
        '</div>' +
        (rows ? '<div class="score-break-title">Rincian per Jenis Soal</div>' + rows : '') +
      '</div>';
    },

    buildFinalScoreHeroHtml_: function(detail) {
      if (!detail) return '';
      var score = detail.skorInti;
      var hasScore = detail.showScore && score !== null && score !== undefined;
      var praise = 'Ayo semangat, terus berlatih!';
      var tone = 'hero-low';
      if (hasScore) {
        if (score >= 90) { praise = 'Luar biasa! 🌟'; tone = 'hero-top'; }
        else if (score >= 75) { praise = 'Bagus sekali! 👏'; tone = 'hero-good'; }
        else if (score >= 60) { praise = 'Cukup baik, tingkatkan lagi! 💪'; tone = 'hero-mid'; }
      }

      var lbHtml = '';
      var lb = detail.leaderboardStatus;
      if (lb && lb.inTop5) {
        lbHtml = '<div class="hero-lb hero-lb-top">🏆 Selamat! Kamu MASUK LEADERBOARD ' + escapeHtmlClient(subjLabel(detail.mataPelajaran)) + ' — Peringkat #' + lb.rank + '</div>';
      } else if (lb) {
        lbHtml = '<div class="hero-lb">🎯 Nilai tertinggimu belum masuk 5 besar leaderboard ' + escapeHtmlClient(subjLabel(detail.mataPelajaran)) + '. Terus berlatih, kamu pasti bisa!</div>';
      }

      return '<div class="final-score-hero ' + tone + '">' +
        '<div class="hero-label">NILAI AKHIR ' + escapeHtmlClient(String(subjLabel(detail.mataPelajaran) || '').toUpperCase()) + '</div>' +
        '<div class="hero-score">' + (hasScore ? score : '—') + '</div>' +
        '<div class="hero-praise">' + (hasScore ? praise : 'Nilai disembunyikan oleh Guru/Admin') + '</div>' +
        '<div class="hero-sub">Benar ' + detail.benar + ' • Salah ' + detail.salah + ' • Kosong ' + detail.kosong + '</div>' +
        lbHtml +
        '<button type="button" class="btn btn-outline-light btn-sm" style="margin-top:10px;" onclick="StudentDashboard.openLeaderboardView()">Lihat Leaderboard</button>' +
      '</div>';
    },

    renderResultsPage: function(detail, historyList, listMode) {
      var detailWrap = document.getElementById('studentResultDetailContainer');
      var tbody = document.getElementById('studentHistoryTableBody');
      var historyCard = document.getElementById('studentHistoryCard');
      var titleEl = document.getElementById('resultsPageTitle');
      var subEl = document.getElementById('resultsPageSub');

      // Mode daftar: tampilkan riwayat saja. Mode detail: tampilkan satu hasil + tombol kembali ke daftar.
      if (historyCard) historyCard.classList.toggle('hidden', !listMode);
      if (titleEl) titleEl.textContent = listMode ? 'Riwayat Latihan Saya' : 'Hasil Latihan & Pembahasan';
      if (subEl) subEl.textContent = listMode
        ? 'Ketuk salah satu latihan untuk melihat nilai lengkap dan pembahasannya.'
        : 'Nilai lengkap dan pembahasan soal untuk latihan yang kamu pilih.';

      if (listMode) {
        detailWrap.innerHTML = '';
      } else if (!detail) {
        detailWrap.innerHTML = '<div class="card"><p class="text-muted">Anda belum memiliki hasil ujian yang telah diselesaikan.</p></div>';
      } else {
        var diffHtml = '';
        if (detail.previousSameSubjectScore != null && detail.skorInti != null && !isNaN(detail.previousSameSubjectScore)) {
          var diff = Math.round((detail.skorInti - detail.previousSameSubjectScore) * 100) / 100;
          var sign = diff >= 0 ? '+' : '';
          diffHtml = '<span class="q-type-chip">' + sign + diff + ' dibanding latihan sebelumnya (' + detail.previousSameSubjectScore + ')</span>';
        }

        var html = '<div class="card">' +
          '<div class="section-top-bar">' +
            '<div>' +
              '<span class="card-badge-top">' + escapeHtmlClient(subjLabel(detail.mataPelajaran)) + ' — ' + escapeHtmlClient(detail.namaPaket) + '</span>' +
              '<h3 class="card-title">Ringkasan Hasil Ujian Anda</h3>' +
              '<p class="text-muted">Waktu Selesai: ' + escapeHtmlClient(detail.waktuSelesai) + ' • Durasi Segmen Inti: ' + detail.durasiMenit + ' menit</p>' +
            '</div>' +
            '<div>' + diffHtml + '</div>' +
          '</div>' +
          StudentDashboard.buildFinalScoreHeroHtml_(detail) +
          StudentDashboard.buildScoreBreakdownHtml_(detail) +
          '';

        var hasCoreReview = detail.allowReview && detail.reviewItems && detail.reviewItems.length > 0;
        var hasSurveyReview = detail.allowReview && detail.surveyReviewItems && detail.surveyReviewItems.length > 0;
        if (hasCoreReview || hasSurveyReview) {
          html += '<h4 class="section-heading mt-20">Lihat Pembahasan</h4>' +
            '<p class="text-muted" style="margin-top:-4px;">Pilih pembahasan yang ingin kamu lihat:</p>' +
            '<div class="review-choice-grid">' +
              (hasCoreReview ? '<button type="button" class="review-choice-btn" data-review="core" onclick="StudentDashboard.showReviewSection_(\'core\')">' +
                '<span class="review-choice-icon">📘</span><span><strong>Pembahasan Soal Inti</strong><small>' + detail.reviewItems.length + ' soal ' + escapeHtmlClient(subjLabel(detail.mataPelajaran)) + '</small></span></button>' : '') +
              (hasSurveyReview ? '<button type="button" class="review-choice-btn" data-review="survey" onclick="StudentDashboard.showReviewSection_(\'survey\')">' +
                '<span class="review-choice-icon">💬</span><span><strong>Pembahasan Survei</strong><small>' + detail.surveyReviewItems.length + ' pertanyaan survei</small></span></button>' : '') +
            '</div>';
        }

        if (hasCoreReview) {
          html += '<div id="reviewSectionCore" class="review-section hidden">';
          html += '<h4 class="section-heading mt-20">📘 Pembahasan Soal Inti &amp; Evaluasi Jawaban</h4>';
          for (var i = 0; i < detail.reviewItems.length; i++) {
            var rv = detail.reviewItems[i];
            var badgeColor = rv.statusBenar === 'BENAR' ? '#dcfce7;color:#166534;' : '#fee2e2;color:#991b1b;';
            html += '<div style="border:1px solid #e2e8f0;border-radius:12px;padding:14px;margin-bottom:10px;background:#f8fafc;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
                '<strong>Soal Nomor ' + rv.urutanSoal + ' (' + escapeHtmlClient(rv.jenisSoal) + ')</strong>' +
                '<span style="padding:3px 10px;border-radius:999px;font-size:0.78rem;font-weight:800;background:' + badgeColor + '">' + escapeHtmlClient(rv.statusBenar) + '</span>' +
              '</div>' +
              '<div style="margin-bottom:8px;">' + escapeHtmlClient(rv.pertanyaan) + '</div>' +
              '<div style="font-size:0.86rem;color:#334155;">Jawaban Anda: <strong>' + escapeHtmlClient(StudentDashboard.formatAnswerForReview_(rv, rv.jawabanPeserta) || 'Kosong') + '</strong> | Kunci Jawaban: <strong style="color:#16a34a;">' + escapeHtmlClient(StudentDashboard.formatAnswerForReview_(rv, rv.kunciJawaban)) + '</strong></div>' +
              '<div style="margin-top:8px;padding:10px;background:#ffffff;border-left:3px solid #2563eb;border-radius:6px;font-size:0.86rem;"><strong>Pembahasan:</strong> ' + escapeHtmlClient(rv.pembahasan) + '</div>' +
            '</div>';
          }
          html += '</div>';
        }

        if (hasSurveyReview) {
          html += '<div id="reviewSectionSurvey" class="review-section hidden">';
          html += '<h4 class="section-heading mt-20">💬 Pembahasan Survei Karakter &amp; Lingkungan Belajar</h4>';
          var statusMap = {
            TERBAIK: { text: 'JAWABAN TERBAIK', css: 'background:#dcfce7;color:#166534;' },
            BELUM_TERBAIK: { text: 'BELUM TERBAIK', css: 'background:#fef3c7;color:#92400e;' },
            KOSONG: { text: 'TIDAK DIJAWAB', css: 'background:#f1f5f9;color:#475569;' },
            TANPA_KUNCI: { text: 'TANPA KUNCI', css: 'background:#e0e7ff;color:#3730a3;' }
          };
          for (var si = 0; si < detail.surveyReviewItems.length; si++) {
            var sv = detail.surveyReviewItems[si];
            var stInfo = statusMap[sv.status] || statusMap.KOSONG;
            var optsHtml = '';
            for (var oi = 0; oi < (sv.opsi || []).length; oi++) {
              var oText = sv.opsi[oi];
              var isBestOpt = (sv.jawabanTerbaik || []).indexOf(oText) !== -1;
              var isMine = (sv.jawabanPeserta || []).indexOf(oText) !== -1;
              optsHtml += '<div class="sv-review-opt' + (isBestOpt ? ' is-best' : '') + (isMine && !isBestOpt ? ' is-mine-wrong' : '') + '">' +
                '<span class="sv-review-mark">' + (isBestOpt ? '★' : (isMine ? '•' : '')) + '</span>' +
                '<span>' + escapeHtmlClient(oText) + '</span>' +
                '<span class="sv-review-tags">' +
                  (isMine ? '<span class="sv-review-tag">Pilihanmu</span>' : '') +
                  (isBestOpt ? '<span class="sv-review-tag best">Terbaik</span>' : '') +
                '</span>' +
              '</div>';
            }
            html += '<div style="border:1px solid #e2e8f0;border-radius:12px;padding:14px;margin-bottom:10px;background:#f8fafc;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">' +
                '<strong>Pertanyaan ' + sv.urutanSoal + ' <span class="text-muted" style="font-weight:600;">(' + escapeHtmlClient(sv.kategoriSurvei) + (sv.jenisRespon === 'PG_KOMPLEKS' ? ' • pilih lebih dari satu' : '') + ')</span></strong>' +
                '<span style="padding:3px 10px;border-radius:999px;font-size:0.78rem;font-weight:800;' + stInfo.css + '">' + stInfo.text + '</span>' +
              '</div>' +
              (sv.stimulus ? '<div class="sv-review-stimulus">' + escapeHtmlClient(String(sv.stimulus).replace(/(^|[^:\/])\s*\/\/\s*(?!\/)/g, function(m, pre) { return pre + '\n\n'; })) + '</div>' : '') +
              '<div style="margin-bottom:8px;font-weight:700;">' + escapeHtmlClient(sv.pertanyaan) + '</div>' +
              optsHtml +
              (sv.pembahasan ? '<div style="margin-top:8px;padding:10px;background:#ffffff;border-left:3px solid #7c3aed;border-radius:6px;font-size:0.86rem;"><strong>Pembahasan:</strong> ' + escapeHtmlClient(sv.pembahasan) + '</div>' : '') +
            '</div>';
          }
          html += '</div>';
        }
        html += '</div>';
        html = '<button type="button" class="btn btn-outline btn-sm mb-12" onclick="StudentDashboard.openResultsView()">&larr; Kembali ke Daftar Riwayat</button>' + html;
        detailWrap.innerHTML = html;
      }

      var rowsHtml = '';
      for (var h = 0; h < historyList.length; h++) {
        var item = historyList[h];
        rowsHtml += '<tr class="history-row-click" onclick="StudentDashboard.openResultsView(\'' + escapeHtmlClient(item.ujianId) + '\')">' +
          '<td>' + escapeHtmlClient(item.waktuSelesai) + '</td>' +
          '<td><strong>' + escapeHtmlClient(subjLabel(item.mataPelajaran)) + '</strong></td>' +
          '<td>' + escapeHtmlClient(item.namaPaket) + '</td>' +
          '<td>' + item.skorLatihanAwal + '</td>' +
          '<td><strong>' + item.skorInti + '</strong></td>' +
          '<td><span class="hl-b">' + item.benar + '</span> / <span class="hl-s">' + item.salah + '</span> / <span class="hl-k">' + item.kosong + '</span></td>' +
          '<td>' + (item.nilaiSurvei !== null && item.nilaiSurvei !== undefined && !isNaN(item.nilaiSurvei)
            ? '<strong>' + item.nilaiSurvei + '</strong>'
            : '<span class="text-muted" title="Soal survei pada latihan ini belum memiliki jawaban terbaik, jadi tidak bisa dinilai">–</span>') + '</td>' +
          '<td><button type="button" class="btn btn-primary btn-sm">Lihat Detail</button></td>' +
        '</tr>';
      }
      tbody.innerHTML = rowsHtml || '<tr><td colspan="8">Belum ada riwayat latihan selesai.</td></tr>';
    },

    showReviewSection_: function(which) {
      var core = document.getElementById('reviewSectionCore');
      var survey = document.getElementById('reviewSectionSurvey');
      if (core) core.classList.toggle('hidden', which !== 'core');
      if (survey) survey.classList.toggle('hidden', which !== 'survey');
      var btns = document.querySelectorAll('.review-choice-btn');
      for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('active', btns[i].getAttribute('data-review') === which);
      var target = which === 'core' ? core : survey;
      if (target) { try { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {} }
    },

    openLeaderboardView: function() {
      UILoader.show('Memuat Leaderboard Top 5...', 'Menghitung peringkat Numerasi & Literasi');
      callServerRpc('getLeaderboard', [AppState.sessionToken, {}])
        .then(function(res) {
          UILoader.hide();
          if (!res || !res.ok) {
            UIModal.warning('Gagal Memuat Leaderboard', (res && res.message) || 'Terjadi kesalahan.');
            return;
          }

          if (res.rules) {
            document.getElementById('leaderboardRuleSubtitle').textContent = StudentDashboard.leaderboardNoteText_(res.rules);
          }

          StudentDashboard.renderLeaderboardColumn('leaderboardMathContainer', res.matematika || [], res.me && res.me.matematika);
          StudentDashboard.renderLeaderboardColumn('leaderboardBinContainer', res.bahasaIndonesia || [], res.me && res.me.bahasaIndonesia);
          AppRouter.switchView('VIEW_LEADERBOARD');
        })
        .catch(function(err) {
          UILoader.hide();
          UIModal.danger('Error', err.message);
        });
    },

    renderLeaderboardColumn: function(containerId, list, me) {
      var el = document.getElementById(containerId);
      if (!el) return;
      var medals = ['🥇', '🥈', '🥉'];
      var html = '';

      if (!list || list.length === 0) {
        html = '<div class="lb-empty">🚀 Belum ada nilai di sini. Ayo jadi yang <strong>pertama</strong> masuk leaderboard!</div>';
      } else {
        var topScore = list[0].nilaiTertinggi || 100;
        for (var i = 0; i < list.length; i++) {
          var r = list[i];
          var pct = Math.max(8, Math.min(100, Math.round(((r.nilaiTertinggi || 0) / (topScore || 1)) * 100)));
          var rankIcon = r.peringkat <= 3 ? '<span class="lb-medal">' + medals[r.peringkat - 1] + '</span>' : '<div class="lb-rank-badge">' + r.peringkat + '</div>';
          html += '<div class="lb-row lb-rank-' + r.peringkat + (r.isMe ? ' lb-row-me' : '') + '">' +
            '<div class="lb-row-main">' +
              rankIcon +
              '<div class="lb-row-info">' +
                '<strong>' + escapeHtmlClient(r.namaTampilan) + (r.isMe ? ' <span class="lb-me-chip">Kamu</span>' : '') + '</strong>' +
                '<div class="text-muted">Kelas ' + escapeHtmlClient(r.kelas || '-') + '</div>' +
                '<div class="lb-bar"><span style="width:' + pct + '%;"></span></div>' +
              '</div>' +
            '</div>' +
            '<div class="lb-score"><span>Nilai Tertinggi</span><strong>' + r.nilaiTertinggi + '</strong></div>' +
          '</div>';
        }
      }

      if (me && me.inTop5) {
        html += '<div class="lb-me-card lb-me-top">🏆 <strong>Hebat! Kamu peringkat #' + me.rank + '</strong> di leaderboard ini.</div>';
      }
      el.innerHTML = html;
    },

    leaderboardNoteText_: function(rules) {
      if (rules && rules.note) return (rules.periodLabel ? rules.periodLabel + '. ' : '') + rules.note;
      return
        'Nilai di sini adalah nilai TERTINGGI yang pernah diraih setiap peserta. Jika namamu belum muncul, artinya nilai tertinggimu belum melampaui nilai-nilai di daftar ini. Terus berlatih, kamu pasti bisa masuk!';
    },

    loadVerifyLeaderboardPreview: function() {
      if (!AppState.sessionToken) return;
      callServerRpc('getLeaderboard', [AppState.sessionToken, {}])
        .then(function(res) {
          if (res && res.ok) {
            StudentDashboard.renderLeaderboardColumn('verifyLeaderboardMathContainer', res.matematika || [], res.me && res.me.matematika);
            StudentDashboard.renderLeaderboardColumn('verifyLeaderboardBinContainer', res.bahasaIndonesia || [], res.me && res.me.bahasaIndonesia);
          }
        })
        .catch(function() {});
    },

    loadDashboardLeaderboardFallback: function() {
      if (!AppState.sessionToken) return;
      callServerRpc('getLeaderboard', [AppState.sessionToken, {}])
        .then(function(res) {
          if (res && res.ok) {
            StudentDashboard.renderLeaderboardColumn('dashLeaderboardMathContainer', res.matematika || [], res.me && res.me.matematika);
            StudentDashboard.renderLeaderboardColumn('dashLeaderboardBinContainer', res.bahasaIndonesia || [], res.me && res.me.bahasaIndonesia);
          }
        })
        .catch(function() {});
    }
  };
  /* ==========================================================================
     6. HELPER KOMPATIBILITAS FULLSCREEN BROWSER & SMARTPHONE
     ========================================================================== */
  var DocumentFullscreenHelper = {
    isSupportedByBrowser: function() {
      var docEl = document.documentElement;
      return Boolean(
        document.fullscreenEnabled ||
        document.webkitFullscreenEnabled ||
        docEl.requestFullscreen ||
        docEl.webkitRequestFullscreen
      );
    },

    isFullscreenActive: function() {
      return Boolean(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.msFullscreenElement
      );
    },

    requestFullscreenOnRoot: function() {
      var target = document.getElementById('appRootContainer') || document.documentElement;
      var req = target.requestFullscreen || target.webkitRequestFullscreen || target.msRequestFullscreen;
      if (!req) {
        return Promise.reject(new Error('Browser atau perangkat ini tidak menyediakan Fullscreen API standar.'));
      }
      try {
        // navigationUI:'hide' meminta browser HP menyembunyikan bilah navigasi/notifikasi bawaan
        var result;
        try { result = req.call(target, { navigationUI: 'hide' }); }
        catch (optErr) { result = req.call(target); }
        if (result && typeof result.then === 'function') {
          return result;
        }
        return Promise.resolve();
      } catch (e) {
        return Promise.reject(e);
      }
    },

    exitFullscreenSafe: function() {
      var exit = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
      if (exit && this.isFullscreenActive()) {
        try { exit.call(document); } catch (e) {}
      }
    }
  };

  /* ==========================================================================
     6B. PENJAGA LAYAR TETAP MENYALA (SCREEN WAKE LOCK + FALLBACK VIDEO SENYAP)
     Otomatis aktif saat peserta menekan tombol Fullscreen / memulai ujian,
     tetap menyala terus melewati pergantian segmen (Segmen 1 -> Jeda ->
     Segmen 2 -> Jeda -> Segmen 3), dan otomatis dilepas saat ujian selesai.
     ========================================================================== */
  var ScreenWakeLockHelper = {
    shouldStayAwake: false,
    sentinel: null,
    mode: 'NONE', // 'NATIVE' | 'VIDEO_FALLBACK' | 'NONE'
    fallbackVideoEl: null,
    fallbackCanvasTimer: null,
    listenersBound: false,
    acquiring: false,

    isNativeSupported: function() {
      return Boolean(typeof navigator !== 'undefined' && navigator.wakeLock && typeof navigator.wakeLock.request === 'function');
    },

    isActive: function() {
      if (this.sentinel && !this.sentinel.released) return true;
      if (this.fallbackVideoEl && !this.fallbackVideoEl.paused) return true;
      return false;
    },

    bindAutoReacquireListeners_: function() {
      if (this.listenersBound) return;
      this.listenersBound = true;

      var tryReacquire = function() {
        if (!ScreenWakeLockHelper.shouldStayAwake) return;
        if (document.visibilityState !== 'visible') return;
        if (AppState.currentView !== 'VIEW_EXAM_PREP' && AppState.currentView !== 'VIEW_EXAM_ROOM') return;
        if (!ScreenWakeLockHelper.isActive()) {
          ScreenWakeLockHelper.acquire_();
        }
      };

      document.addEventListener('visibilitychange', tryReacquire);
      document.addEventListener('fullscreenchange', tryReacquire);
      document.addEventListener('webkitfullscreenchange', tryReacquire);
      // Jika sistem HP sempat melepas kunci layar, sentuhan berikutnya langsung mengaktifkan lagi
      document.addEventListener('pointerdown', tryReacquire, { capture: true, passive: true });
      document.addEventListener('touchstart', tryReacquire, { capture: true, passive: true });
    },

    enable: function() {
      this.shouldStayAwake = true;
      this.bindAutoReacquireListeners_();
      return this.acquire_();
    },

    acquire_: function() {
      if (!this.shouldStayAwake) return Promise.resolve(false);
      if (this.sentinel && !this.sentinel.released) {
        this.mode = 'NATIVE';
        return Promise.resolve(true);
      }
      if (this.acquiring) return Promise.resolve(this.isActive());

      var self = this;
      if (this.isNativeSupported()) {
        this.acquiring = true;
        return navigator.wakeLock.request('screen')
          .then(function(sentinel) {
            self.acquiring = false;
            if (!self.shouldStayAwake) {
              try { sentinel.release(); } catch (eRel) {}
              return false;
            }
            self.sentinel = sentinel;
            self.mode = 'NATIVE';
            self.stopVideoFallback_();

            sentinel.addEventListener('release', function() {
              if (self.sentinel === sentinel) self.sentinel = null;
              if (self.shouldStayAwake && document.visibilityState === 'visible' &&
                  (AppState.currentView === 'VIEW_EXAM_PREP' || AppState.currentView === 'VIEW_EXAM_ROOM')) {
                setTimeout(function() {
                  if (self.shouldStayAwake && !self.isActive()) self.acquire_();
                }, 400);
              }
            });

            self.notifyPrepUi_();
            return true;
          })
          .catch(function() {
            self.acquiring = false;
            return self.startVideoFallback_();
          });
      }

      return this.startVideoFallback_();
    },

    // Cadangan untuk HP / browser lama atau iframe yang membatasi navigator.wakeLock:
    // memutar aliran video kanvas mini tanpa suara (muted + playsinline) di dalam #appRootContainer
    startVideoFallback_: function() {
      if (!this.shouldStayAwake) return Promise.resolve(false);
      if (this.fallbackVideoEl && !this.fallbackVideoEl.paused) {
        this.mode = 'VIDEO_FALLBACK';
        return Promise.resolve(true);
      }
      try {
        var canvas = document.createElement('canvas');
        canvas.width = 4;
        canvas.height = 4;
        if (typeof canvas.captureStream !== 'function') return Promise.resolve(false);
        var ctx = canvas.getContext('2d');
        var tick = 0;
        var drawFrame = function() {
          tick = (tick + 1) % 2;
          ctx.fillStyle = tick ? '#010101' : '#020202';
          ctx.fillRect(0, 0, 4, 4);
        };
        drawFrame();
        var stream = canvas.captureStream(1);

        var video = this.fallbackVideoEl;
        if (!video) {
          video = document.createElement('video');
          video.id = 'tkaWakeLockFallbackVideo';
          video.muted = true;
          video.defaultMuted = true;
          video.loop = true;
          video.playsInline = true;
          video.setAttribute('muted', '');
          video.setAttribute('playsinline', '');
          video.setAttribute('webkit-playsinline', '');
          video.setAttribute('aria-hidden', 'true');
          video.style.cssText = 'position:fixed;bottom:0;right:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1;';
          var host = document.getElementById('appRootContainer') || document.body;
          host.appendChild(video);
          this.fallbackVideoEl = video;
        }

        video.srcObject = stream;
        if (this.fallbackCanvasTimer) clearInterval(this.fallbackCanvasTimer);
        this.fallbackCanvasTimer = setInterval(drawFrame, 4000);

        var self = this;
        var playPromise = video.play();
        if (playPromise && typeof playPromise.then === 'function') {
          return playPromise.then(function() {
            if (!self.shouldStayAwake) {
              self.stopVideoFallback_();
              return false;
            }
            self.mode = 'VIDEO_FALLBACK';
            self.notifyPrepUi_();
            return true;
          }).catch(function() {
            self.stopVideoFallback_();
            return false;
          });
        }
        this.mode = 'VIDEO_FALLBACK';
        this.notifyPrepUi_();
        return Promise.resolve(true);
      } catch (e) {
        return Promise.resolve(false);
      }
    },

    stopVideoFallback_: function() {
      if (this.fallbackCanvasTimer) {
        clearInterval(this.fallbackCanvasTimer);
        this.fallbackCanvasTimer = null;
      }
      if (this.fallbackVideoEl) {
        try { this.fallbackVideoEl.pause(); } catch (e1) {}
        try {
          var st = this.fallbackVideoEl.srcObject;
          if (st && typeof st.getTracks === 'function') {
            var tracks = st.getTracks();
            for (var i = 0; i < tracks.length; i++) tracks[i].stop();
          }
          this.fallbackVideoEl.srcObject = null;
        } catch (e2) {}
        try {
          if (this.fallbackVideoEl.parentNode) this.fallbackVideoEl.parentNode.removeChild(this.fallbackVideoEl);
        } catch (e3) {}
        this.fallbackVideoEl = null;
      }
    },

    notifyPrepUi_: function() {
      if (AppState.currentView === 'VIEW_EXAM_PREP' && typeof StudentExam !== 'undefined' && typeof StudentExam.updatePrepFullscreenUI === 'function') {
        StudentExam.updatePrepFullscreenUI();
      }
    },

    disable: function() {
      this.shouldStayAwake = false;
      this.acquiring = false;
      this.mode = 'NONE';
      if (this.sentinel) {
        var s = this.sentinel;
        this.sentinel = null;
        try { s.release(); } catch (e) {}
      }
      this.stopVideoFallback_();
    }
  };

  /* ==========================================================================
     7. MESIN PELAKSANAAN UJIAN 3 SEGMEN, AUTOSAVE, COOLDOWN, & PENGAWASAN
     ========================================================================== */
  var StudentExam = {
    isResumingExistingExam: false,
    examActiveGuardEnabled: false,
    fullscreenModeActive: false,
    viewportFallbackActive: false,
    currentState: null,
    currentQuestionIndex: 0,
    questionOpenedAtMs: 0,
    answerVersionMap: {},
    autosavePendingCount: 0,
    resumeInfoShownFor: '',
    lastUserInputMs: new Date().getTime(),
    interactedSinceBeat: false,
    idleWatchInterval: null,
    idleListenersBound: false,
    segmentTimerInterval: null,
    heartbeatInterval: null,
    cooldownTimerInterval: null,
    selectedSubjectForSeg2: '',
    lastBlurTimestampMs: 0,

    updatePrepFullscreenUI: function() {
      var dot = document.getElementById('prepFsDot');
      var title = document.getElementById('prepFsStatusTitle');
      var desc = document.getElementById('prepFsStatusDesc');
      var startBtn = document.getElementById('confirmStartExamBtn');

      if (!AppState.config.requireFullscreen) {
        dot.className = 'status-dot dot-green';
        title.textContent = 'Status Layar Ujian: Siap Dimulai (Layar Dijaga Tetap Menyala)';
        desc.textContent = 'Mode layar penuh tidak diwajibkan pada sesi ini. Layar HP tetap dijaga menyala otomatis selama mengerjakan.';
        startBtn.disabled = false;
        return;
      }

      if (DocumentFullscreenHelper.isFullscreenActive() || this.viewportFallbackActive) {
        dot.className = 'status-dot dot-green';
        title.textContent = DocumentFullscreenHelper.isFullscreenActive()
          ? 'Status Layar Penuh: AKTIF • Layar Dijaga Tetap Menyala'
          : 'Mode Fokus Layar Terkunci: AKTIF • Layar Dijaga Tetap Menyala';
        desc.textContent = 'Layar HP otomatis dijaga tetap menyala sampai seluruh segmen selesai agar tidak mati sendiri saat membaca atau menghitung. Silakan tekan tombol Mulai / Lanjutkan Ujian Sekarang.';
        startBtn.disabled = false;
      } else {
        dot.className = 'status-dot dot-red';
        title.textContent = 'Status Layar Penuh: Belum Aktif';
        desc.textContent = 'Wajib menekan tombol kuning di bawah ini sebelum memulai. Mode ini sekaligus menjaga layar HP tetap menyala agar tidak mati sendiri saat mengerjakan soal.';
        startBtn.disabled = true;
      }
    },

    activateExamFullscreen: function() {
      // Aktifkan penjaga layar tetap menyala langsung di dalam sentuhan tombol siswa
      ScreenWakeLockHelper.enable();

      DocumentFullscreenHelper.requestFullscreenOnRoot()
        .then(function() {
          setTimeout(function() {
            if (DocumentFullscreenHelper.isFullscreenActive()) {
              StudentExam.fullscreenModeActive = true;
              StudentExam.viewportFallbackActive = false;
              ScreenWakeLockHelper.enable();
              StudentExam.updatePrepFullscreenUI();
              UIToast.show('Mode Layar Penuh & Penjaga Layar Tetap Menyala berhasil diaktifkan.', 'success');
            } else {
              StudentExam.handleFullscreenContainerRestriction();
            }
          }, 250);
        })
        .catch(function() {
          StudentExam.handleFullscreenContainerRestriction();
        });
    },

    handleFullscreenContainerRestriction: function() {
      // Transparansi teknis jika browser smartphone (seperti iOS Safari) atau iframe membatasi requestFullscreen()
      if (AppState.config.allowMobileViewportFallback) {
        UIModal.warning(
          'Informasi Kompatibilitas Layar Perangkat',
          'Browser pada perangkat Anda atau container iframe saat ini membatasi fitur Fullscreen perangkat keras.\n\nSistem mengaktifkan "Mode Fokus Layar Penuh Terkunci" sekaligus menjaga layar HP tetap menyala selama ujian berlangsung. Jangan keluar dari halaman browser selama ujian.',
          function() {
            StudentExam.viewportFallbackActive = true;
            StudentExam.fullscreenModeActive = false;
            ScreenWakeLockHelper.enable();
            StudentExam.updatePrepFullscreenUI();
          }
        );
      } else {
        ScreenWakeLockHelper.disable();
        UIModal.danger(
          'Browser Tidak Mendukung Fullscreen',
          'Perangkat atau browser Anda memblokir Mode Layar Penuh (Fullscreen) yang diwajibkan. Gunakan browser Google Chrome pada Android atau Laptop/Desktop.'
        );
      }
    },

    seg1IntroShown: false,

    hideSeg1Intro: function() {
      var intro = document.getElementById('prepSeg1IntroCard');
      var main = document.getElementById('prepMainCard');
      if (intro) intro.classList.add('hidden');
      if (main) main.classList.remove('hidden');
      this.seg1IntroShown = false;
    },

    proceedFromPrepToExam: function() {
      if (AppState.config.requireFullscreen && !DocumentFullscreenHelper.isFullscreenActive() && !this.viewportFallbackActive) {
        UIModal.warning('Aktifkan Fullscreen Terlebih Dahulu', 'Silakan tekan tombol AKTIFKAN MODE UJIAN FULLSCREEN sebelum memulai ujian.');
        return;
      }

      // Pastikan penjaga layar tetap menyala aktif selama seluruh proses ujian
      ScreenWakeLockHelper.enable();

      // Ujian baru: jelaskan Segmen 1 dulu (waktu belum berjalan) sebelum benar-benar dimulai
      if (!this.isResumingExistingExam && !this.seg1IntroShown) {
        this.seg1IntroShown = true;
        document.getElementById('seg1IntroCount').textContent = AppState.config.segmen1QuestionCount || 5;
        document.getElementById('seg1IntroDur').textContent = AppState.config.segmen1DurationMinutes || 10;
        document.getElementById('prepMainCard').classList.add('hidden');
        document.getElementById('prepSeg1IntroCard').classList.remove('hidden');
        try { window.scrollTo(0, 0); var rootEl = document.getElementById('appRootContainer'); if (rootEl) rootEl.scrollTop = 0; } catch (eS) {}
        return;
      }

      var busyBtnId = this.isResumingExistingExam ? 'confirmStartExamBtn' : 'startSeg1FromIntroBtn';
      if (!ButtonBusy.start(busyBtnId, this.isResumingExistingExam ? 'Melanjutkan ujian...' : 'Menyiapkan soal...')) return;
      UILoader.show('Membuka Ruang Ujian...', 'Menyiapkan soal dan menyinkronkan waktu server');
      var rpcName = this.isResumingExistingExam ? 'resumeExam' : 'startExam';
      var args = [AppState.sessionToken, {
        fullscreenMode: DocumentFullscreenHelper.isFullscreenActive() ? 'NATIVE_FULLSCREEN' : 'VIEWPORT_LOCK',
        userAgent: navigator.userAgent
      }];

      callServerRpc(rpcName, args)
        .then(function(res) {
          UILoader.hide();
          ButtonBusy.stop(busyBtnId);
          if (res && res.code === 'MAINTENANCE_MODE') {
            try { if (DocumentFullscreenHelper.isFullscreenActive()) DocumentFullscreenHelper.exitFullscreenSafe(); } catch (eFsM) {}
            AppState.sessionToken = '';
            AppMaintenance.show(res.maintenance || { active: true, message: res.message });
            return;
          }
          if (res && res.code === 'DAILY_LIMIT_REACHED') {
            try { if (DocumentFullscreenHelper.isFullscreenActive()) DocumentFullscreenHelper.exitFullscreenSafe(); } catch (eFs) {}
            AppRouter.switchView('VIEW_STUDENT_DASHBOARD');
            StudentDashboard.showDailyLimitNotice_(null);
            return;
          }
          if (!res || !res.ok) {
            UIModal.danger('Gagal Membuka Ujian', (res && res.message) || 'Terjadi kesalahan.');
            return;
          }
          if (res.serverTimeMs) {
            AppState.serverTimeOffsetMs = res.serverTimeMs - new Date().getTime();
          }
          StudentExam.applyExamStateAndRender(res.examState);
        })
        .catch(function(err) {
          UILoader.hide();
          ButtonBusy.stop(busyBtnId);
          UIModal.danger('Gangguan Koneksi', err.message);
        });
    },

    applyExamStateAndRender: function(examState, skipTimeoutBanner) {
      if (!skipTimeoutBanner && examState && examState.autoTimedOutSegment > 0) {
        var timedOutSeg = examState.autoTimedOutSegment;
        examState.autoTimedOutSegment = 0;
        this.showSegmentTimeoutNotice_(timedOutSeg, examState);
        return;
      }

      this.currentState = examState;
      this.examActiveGuardEnabled = false;
      this.timeoutSubmitInProgress = false;
      this.lastUserInputMs = new Date().getTime();
      this.interactedSinceBeat = true;
      AppRouter.switchView('VIEW_EXAM_ROOM');

      var cdEl = document.getElementById('cooldownOverlay');
      if (cdEl) cdEl.classList.add('hidden');
      if (this.cooldownTimerInterval) {
        clearInterval(this.cooldownTimerInterval);
        this.cooldownTimerInterval = null;
      }

      var workArea = document.getElementById('examActiveWorkArea');
      var break1To2 = document.getElementById('examIntersegment1To2Area');
      var break2To3 = document.getElementById('examIntersegment2To3Area');

      workArea.classList.add('hidden');
      break1To2.classList.add('hidden');
      break2To3.classList.add('hidden');

      if (examState.stage === 'EXAM_COMPLETED') {
        this.clearAnswerBackup_(examState.ujianId);
        this.saveQueue = {};
        this.examActiveGuardEnabled = false;
        this.stopAllExamTimers();
        if (DocumentFullscreenHelper.isFullscreenActive()) {
          DocumentFullscreenHelper.exitFullscreenSafe();
        }
        UIToast.show('Seluruh segmen latihan TKA telah selesai!', 'success');
        StudentDashboard.openResultsView(examState.ujianId);
        return;
      }

      // Pertahankan layar tetap menyala terus melewati pergantian segmen sampai benar-benar selesai
      ScreenWakeLockHelper.enable();

      this.startHeartbeatLoop();

      // LAYAR JEDA ANTARSEGMEN 1 KE 2 (Timer & pengawasan pindah tab tidak mengunci saat memilih mapel)
      if (examState.stage === 'INTERSEGMENT_BREAK_1_TO_2') {
        this.stopSegmentCountdown();
        document.getElementById('examTopSegmentBadge').textContent = 'JEDA SEGMEN';
        document.getElementById('examTopSubjectTitle').textContent = 'Pemilihan Mata Pelajaran';
        document.getElementById('examTopPackageSubtitle').textContent = 'Segmen 1 Selesai';
        document.getElementById('examCountdownDisplay').textContent = 'JEDA';
        document.getElementById('breakSeg1ScoreText').textContent = examState.segmen1Skor;

        this.renderIntersegmentSubjectSelection(examState.subjectSelectionInfo);
        break1To2.classList.remove('hidden');
        return;
      }

      // LAYAR JEDA ANTARSEGMEN 2 KE 3
      if (examState.stage === 'INTERSEGMENT_BREAK_2_TO_3') {
        this.stopSegmentCountdown();
        document.getElementById('examTopSegmentBadge').textContent = 'JEDA SEGMEN';
        document.getElementById('examTopSubjectTitle').textContent = 'Menuju Survei Karakter';
        document.getElementById('examTopPackageSubtitle').textContent = 'Segmen 2 Selesai';
        document.getElementById('examCountdownDisplay').textContent = 'JEDA';
        break2To3.classList.remove('hidden');
        return;
      }

      // LAYAR MENGERJAKAN SOAL AKTIF (SEGMEN 1, 2, ATAU 3) -> aktifkan pengawasan layar penuh/pindah tab
      var expectedStage = examState.stage;
      setTimeout(function() {
        if (AppState.currentView === 'VIEW_EXAM_ROOM' && StudentExam.currentState && StudentExam.currentState.stage === expectedStage) {
          StudentExam.examActiveGuardEnabled = true;
        }
      }, 1500);

      workArea.classList.remove('hidden');

      // Info saat melanjutkan ujian (misal dari perangkat lain): jawaban dimuat dari server
      if (examState.resumed) {
        examState.resumed = false; // tampilkan sekali per kali melanjutkan
        var onlineCount = Object.keys(examState.savedAnswers || {}).length;
        var ri = examState.resumeInfo || {};
        var parts = [];
        if (onlineCount > 0) parts.push(onlineCount + ' jawaban dimuat dari server');
        if (ri.pausedSeconds > 0) parts.push('waktu dilanjutkan dari sisa sebelumnya');
        if (parts.length) {
          UIModal.info('Ujian Dilanjutkan', 'Selamat datang kembali! ' + parts.join(', ') + '.\n\nSilakan lanjutkan mengerjakan soal.');
        }
      }

      // Pulihkan jawaban yang tersimpan di perangkat tetapi belum diterima server
      // (misal karena koneksi putus, browser tertutup, atau logout mendadak)
      this.restorePendingAnswersFromBackup_(examState);

      var segLabel = 'SEGMEN ' + examState.segmenAktif;
      var subjTitle = 'Latihan Soal Awal';
      var pkgSub = 'Durasi 10 Menit';

      if (examState.segmenAktif === 2) {
        subjTitle = subjLabel(examState.mataPelajaran) || 'Soal Inti TKA';
        pkgSub = examState.namaPaket || '30 Soal Inti';
      } else if (examState.segmenAktif === 3) {
        subjTitle = 'Survei Karakter & Lingkungan Belajar';
        pkgSub = 'Survei (' + (AppState.config.segmen3DurationMinutes || 20) + ' Menit)';
      }

      document.getElementById('examTopSegmentBadge').textContent = segLabel;
      document.getElementById('examTopSubjectTitle').textContent = subjTitle;
      document.getElementById('examTopPackageSubtitle').textContent = pkgSub;

      var qCount = (examState.questions || []).length;
      document.getElementById('examTotalQuestionsText').textContent = String(qCount);

      var startIdx = Math.min(Math.max(0, examState.soalAktifIndex || 0), Math.max(0, qCount - 1));
      this.currentQuestionIndex = startIdx;

      this.renderQuestionAtIndex(this.currentQuestionIndex);
      this.renderQuestionPalette();
      this.startSegmentCountdown(examState.deadlineMs);

      // Jika sedang dalam masa Cooldown Anomali Berat 180 detik (termasuk setelah refresh/login ulang)
      if (examState.cooldown && examState.cooldown.active) {
        this.activateCooldownOverlay(examState.cooldown, '');
      }
    },

    renderQuestionAtIndex: function(index) {
      if (!this.currentState || !this.currentState.questions) return;
      var questions = this.currentState.questions;
      if (index < 0 || index >= questions.length) return;

      this.currentQuestionIndex = index;
      this.questionOpenedAtMs = new Date().getTime();

      var q = questions[index];
      var savedMap = this.currentState.savedAnswers || {};
      var savedItem = savedMap[q.soalId] || { jawaban: '', raguRagu: false, version: 0 };

      document.getElementById('examCurrentNumberBadge').textContent = String(q.urutanSoal || (index + 1));

      var typeLabel = 'Pilihan Ganda Tunggal';
      if (q.jenisSoal === 'PGK_MCMA') typeLabel = 'PG Kompleks (Pilih Lebih dari Satu)';
      else if (q.jenisSoal === 'PGK_KATEGORI') typeLabel = 'PG Kategori (Benar / Salah)';
      else if (q.jenisSoal === 'SURVEI') typeLabel = q.kategoriSurvei || 'Survei Karakter';
      document.getElementById('examQuestionTypeBadge').textContent = typeLabel;

      // Stimulus / Wacana
      var stimBox = document.getElementById('examStimulusBox');
      if (q.stimulus) {
        stimBox.textContent = String(q.stimulus).replace(/\s*¶\s*/g, '\n\n').replace(/(^|[^:\/])\s*\/\/\s*(?!\/)/g, function(m, pre) { return pre + '\n\n'; });
        stimBox.classList.remove('hidden');
      } else {
        stimBox.textContent = '';
        stimBox.classList.add('hidden');
      }

      // Gambar Soal
      var imgWrap = document.getElementById('examImageWrap');
      var imgEl = document.getElementById('examQuestionImage');
      if (q.urlGambar) {
        imgEl.src = q.urlGambar;
        imgWrap.classList.remove('hidden');
      } else {
        imgEl.src = '';
        imgWrap.classList.add('hidden');
      }

      // Pertanyaan
      document.getElementById('examQuestionPrompt').textContent = q.pertanyaan || '';

      // Render Opsi Jawaban sesuai Tipe Soal
      var optsContainer = document.getElementById('examOptionsContainer');
      optsContainer.innerHTML = '';

      if (q.jenisSoal === 'PG_TUNGGAL') {
        this.renderSingleChoiceOptions(optsContainer, q, String(savedItem.jawaban || ''));
      } else if (q.jenisSoal === 'PGK_MCMA') {
        this.renderMcmaOptions(optsContainer, q, String(savedItem.jawaban || ''));
      } else if (q.jenisSoal === 'PGK_KATEGORI') {
        this.renderCategoryOptions(optsContainer, q, String(savedItem.jawaban || ''));
      } else if (q.jenisSoal === 'SURVEI') {
        this.renderSurveyOptions(optsContainer, q, String(savedItem.jawaban || ''));
      }

      // Tombol Ragu-ragu
      var doubtBtn = document.getElementById('examDoubtBtn');
      if (savedItem.raguRagu) {
        doubtBtn.classList.add('active');
        document.getElementById('examDoubtCheckIcon').innerHTML = '&#9679;';
      } else {
        doubtBtn.classList.remove('active');
        document.getElementById('examDoubtCheckIcon').innerHTML = '&#9675;';
      }

      // Tombol Sebelumnya & Berikutnya
      document.getElementById('examPrevBtn').disabled = (index === 0);
      var nextBtn = document.getElementById('examNextBtn');
      if (index === questions.length - 1) {
        nextBtn.textContent = 'Selesaikan Segmen ✓';
      } else {
        nextBtn.innerHTML = 'Berikutnya &rarr;';
      }
      // Tombol "Lanjutkan" di daftar nomor: disembunyikan bila sudah di nomor terakhir
      var contBtn = document.getElementById('examPaletteContinueBtn');
      if (contBtn) contBtn.classList.toggle('hidden', index === questions.length - 1);

      this.renderQuestionPalette();
    },

    renderSingleChoiceOptions: function(container, q, currentAns) {
      var letters = ['A', 'B', 'C', 'D', 'E'];
      for (var i = 0; i < letters.length; i++) {
        var L = letters[i];
        var text = q['opsi' + L];
        if (!text) continue;

        var card = document.createElement('div');
        card.className = 'option-choice-card' + (currentAns === L ? ' selected' : '');
        card.onclick = (function(chosenLetter) {
          return function() {
            StudentExam.recordAnswerChange(chosenLetter, false);
          };
        })(L);

        card.innerHTML =
          '<div class="option-key-badge">' + L + '</div>' +
          '<div class="option-label-text">' + escapeHtmlClient(text) + '</div>';
        container.appendChild(card);
      }
    },

    renderMcmaOptions: function(container, q, currentAns) {
      var selectedArr = currentAns ? currentAns.split('|').filter(Boolean) : [];
      var hint = document.createElement('div');
      hint.className = 'answer-type-hint';
      hint.innerHTML = '<span class="mcma-dot-sample"></span> Jawaban benar bisa <strong>lebih dari satu</strong>. Ketuk semua lingkaran yang menurutmu benar.';
      container.appendChild(hint);

      var letters = ['A', 'B', 'C', 'D', 'E'];
      for (var i = 0; i < letters.length; i++) {
        var L = letters[i];
        var text = q['opsi' + L];
        if (!text) continue;

        var isChecked = selectedArr.indexOf(L) !== -1;
        var card = document.createElement('div');
        card.className = 'option-choice-card mcma-card' + (isChecked ? ' selected' : '');
        card.onclick = (function(letterToToggle) {
          return function() {
            var cur = (StudentExam.getCurrentSavedAnswerValue() || '').split('|').filter(Boolean);
            var idx = cur.indexOf(letterToToggle);
            if (idx === -1) cur.push(letterToToggle);
            else cur.splice(idx, 1);
            cur.sort();
            StudentExam.recordAnswerChange(cur.join('|'), false);
          };
        })(L);

        card.innerHTML =
          '<div class="mcma-circle">' + (isChecked ? '✓' : '') + '</div>' +
          '<div class="option-label-text">' + escapeHtmlClient(text) + '</div>';
        container.appendChild(card);
      }
    },

    renderCategoryOptions: function(container, q, currentAnsJson) {
      var catSpec = { categories: ['Benar', 'Salah'], statements: [] };
      try {
        if (q.dataKategoriJson) catSpec = JSON.parse(q.dataKategoriJson);
      } catch (e) {}

      var ansMap = {};
      try {
        if (currentAnsJson) ansMap = JSON.parse(currentAnsJson);
      } catch (e2) {}

      var categories = catSpec.categories || ['Benar', 'Salah'];
      var statements = catSpec.statements || [];

      // MODEL BARU: 1 soal = 1 pernyataan -> tampil seperti 2 pilihan besar (Benar / Salah)
      if (statements.length === 1) {
        var only = statements[0];
        var onlyId = only.id || 'P1';
        var chosen = ansMap[onlyId] || '';
        var normQ = String(q.pertanyaan || '').trim().toLowerCase();
        if (String(only.text || '').trim().toLowerCase() !== normQ) {
          var stmtBox = document.createElement('div');
          stmtBox.className = 'category-single-statement';
          stmtBox.textContent = only.text;
          container.appendChild(stmtBox);
        }
        var hint = document.createElement('div');
        hint.className = 'answer-type-hint';
        hint.textContent = 'Pilih salah satu: ' + categories.join(' atau ') + '.';
        container.appendChild(hint);
        var pairWrap = document.createElement('div');
        pairWrap.className = 'category-binary-wrap';
        for (var b = 0; b < categories.length; b++) {
          var lbl = categories[b];
          var bCard = document.createElement('button');
          bCard.type = 'button';
          bCard.className = 'category-binary-btn cat-tone-' + b + (chosen === lbl ? ' selected' : '');
          bCard.innerHTML = '<span class="cat-binary-icon">' + (b === 0 ? '✓' : '✕') + '</span><span>' + escapeHtmlClient(lbl) + '</span>';
          bCard.onclick = (function(sid, val) {
            return function() {
              var obj = {};
              obj[sid] = val;
              StudentExam.recordAnswerChange(JSON.stringify(obj), false);
            };
          })(onlyId, lbl);
          pairWrap.appendChild(bCard);
        }
        container.appendChild(pairWrap);
        return;
      }

      var wrap = document.createElement('div');
      wrap.className = 'category-statements-wrap';

      for (var i = 0; i < statements.length; i++) {
        var st = statements[i];
        var stId = st.id || ('P' + (i + 1));
        var chosenVal = ansMap[stId] || '';

        var row = document.createElement('div');
        row.className = 'category-statement-row';

        var stmtTitle = document.createElement('div');
        stmtTitle.className = 'category-stmt-text';
        stmtTitle.textContent = (i + 1) + '. ' + st.text;
        row.appendChild(stmtTitle);

        var pillsRow = document.createElement('div');
        pillsRow.className = 'category-pills-row';

        for (var c = 0; c < categories.length; c++) {
          var catLabel = categories[c];
          var pillBtn = document.createElement('button');
          pillBtn.type = 'button';
          pillBtn.className = 'category-pill-btn' + (chosenVal === catLabel ? ' active' : '');
          pillBtn.textContent = (chosenVal === catLabel ? '✓ ' : '') + catLabel;

          pillBtn.onclick = (function(statementId, selectedCategory) {
            return function() {
              var currentRaw = StudentExam.getCurrentSavedAnswerValue();
              var mapObj = {};
              try {
                if (currentRaw) mapObj = JSON.parse(currentRaw);
              } catch (err) {}
              mapObj[statementId] = selectedCategory;
              StudentExam.recordAnswerChange(JSON.stringify(mapObj), false);
            };
          })(stId, catLabel);

          pillsRow.appendChild(pillBtn);
        }

        row.appendChild(pillsRow);
        wrap.appendChild(row);
      }

      container.appendChild(wrap);
    },

    renderSurveyOptions: function(container, q, currentAns) {
      var optionsList = ['Sangat Setuju', 'Setuju', 'Tidak Setuju', 'Sangat Tidak Setuju'];
      try {
        if (q.opsiResponJson) optionsList = JSON.parse(q.opsiResponJson);
      } catch (e) {}

      // Survei PG Kompleks: pilih lebih dari satu (lingkaran), jawaban disimpan sebagai daftar teks
      if (q.jenisRespon === 'PG_KOMPLEKS') {
        var chosen = [];
        try { chosen = currentAns ? JSON.parse(currentAns) : []; } catch (eC) { chosen = []; }
        if (!Array.isArray(chosen)) chosen = [];
        var hint = document.createElement('div');
        hint.className = 'answer-type-hint';
        hint.innerHTML = '<span class="mcma-dot-sample"></span> Jawaban terbaik bisa <strong>lebih dari satu</strong>. Ketuk semua lingkaran yang menurutmu paling tepat.';
        container.appendChild(hint);
        for (var m = 0; m < optionsList.length; m++) {
          var mText = optionsList[m];
          var isOn = chosen.indexOf(mText) !== -1;
          var mCard = document.createElement('div');
          mCard.className = 'option-choice-card mcma-card' + (isOn ? ' selected' : '');
          mCard.onclick = (function(val) {
            return function() {
              var next = chosen.slice();
              var pos = next.indexOf(val);
              if (pos === -1) next.push(val); else next.splice(pos, 1);
              StudentExam.recordAnswerChange(next.length ? JSON.stringify(next) : '', false);
            };
          })(mText);
          mCard.innerHTML = '<div class="mcma-circle">' + (isOn ? '✓' : '') + '</div><div class="option-label-text">' + escapeHtmlClient(mText) + '</div>';
          container.appendChild(mCard);
        }
        return;
      }

      for (var i = 0; i < optionsList.length; i++) {
        var optText = optionsList[i];
        var card = document.createElement('div');
        card.className = 'option-choice-card' + (currentAns === optText ? ' selected' : '');
        card.onclick = (function(chosenVal) {
          return function() {
            StudentExam.recordAnswerChange(chosenVal, false);
          };
        })(optText);

        var badge = q.jenisRespon === 'KASUS' ? 'ABCDE'.charAt(i) : String(i + 1);
        card.innerHTML =
          '<div class="option-key-badge">' + badge + '</div>' +
          '<div class="option-label-text">' + escapeHtmlClient(optText) + '</div>';
        container.appendChild(card);
      }
    },

    getCurrentSavedAnswerValue: function() {
      if (!this.currentState || !this.currentState.questions) return '';
      var q = this.currentState.questions[this.currentQuestionIndex];
      if (!q) return '';
      var saved = (this.currentState.savedAnswers || {})[q.soalId];
      return saved ? String(saved.jawaban || '') : '';
    },

    toggleCurrentDoubtFlag: function() {
      if (!this.currentState || !this.currentState.questions) return;
      var q = this.currentState.questions[this.currentQuestionIndex];
      if (!q) return;
      var savedMap = this.currentState.savedAnswers || {};
      var currentItem = savedMap[q.soalId] || { jawaban: '', raguRagu: false };
      var nextDoubt = !currentItem.raguRagu;
      currentItem.raguRagu = nextDoubt;
      savedMap[q.soalId] = currentItem;

      this.recordAnswerChange(currentItem.jawaban || '', true);
    },

    recordAnswerChange: function(newAnswerStr, isFlagOnly) {
      if (!this.currentState || !this.currentState.questions) return;
      var q = this.currentState.questions[this.currentQuestionIndex];
      if (!q) return;

      var savedMap = this.currentState.savedAnswers || {};
      var existing = savedMap[q.soalId] || { jawaban: '', raguRagu: false, version: 0 };
      var nextVersion = Math.max(this.answerVersionMap[q.soalId] || 0, existing.version || 0) + 1;
      this.answerVersionMap[q.soalId] = nextVersion;

      existing.jawaban = newAnswerStr;
      existing.version = nextVersion;
      savedMap[q.soalId] = existing;
      this.currentState.savedAnswers = savedMap;

      var durasiBacaDetik = Math.max(0.5, Math.round(((new Date().getTime() - this.questionOpenedAtMs) / 1000) * 10) / 10);

      // Perbarui tampilan pilihan langsung agar responsif
      this.renderQuestionAtIndex(this.currentQuestionIndex);

      // Masukkan ke antrean Autosave (disimpan dulu di perangkat, lalu dikirim ke server)
      this.enqueueAnswerSave({
        ujianId: this.currentState.ujianId,
        segmen: this.currentState.segmenAktif,
        soalId: q.soalId,
        urutanSoal: q.urutanSoal || (this.currentQuestionIndex + 1),
        jenisSoal: q.jenisSoal,
        jawaban: newAnswerStr,
        raguRagu: existing.raguRagu,
        clientVersion: nextVersion,
        durasiBacaDetik: durasiBacaDetik,
        soalAktifIndex: this.currentQuestionIndex,
        isFlagOnly: Boolean(isFlagOnly),
        clientSavedAtMs: new Date().getTime() + (AppState.serverTimeOffsetMs || 0)
      });
    },

    /* ------------------------------------------------------------------------
       AUTOSAVE TAHAN PUTUS KONEKSI
       1. Setiap jawaban langsung dicadangkan di perangkat (localStorage).
       2. Antrean mengirim jawaban terbaru per soal ke server satu per satu.
       3. Jika gagal/offline, dicoba ulang otomatis (dan saat koneksi kembali).
       4. Saat login ulang / refresh, jawaban yang belum terkirim dipulihkan
          dan dikirim ulang, sehingga tidak ada jawaban yang hilang.
       ------------------------------------------------------------------------ */
    saveQueue: {},        // key -> payload terbaru yang belum dikonfirmasi server
    saveInflight: {},     // key -> clientVersion yang sedang dikirim
    saveRetryTimer: null,
    saveRetryDelayMs: 3000,
    batchFlushTimer: null,
    batchDelayMs: 4500,
    currentHeartbeatSec: 25,
    clientSlowStrikes: 0,
    saveListenersBound: false,

    applyGuardHints_: function(hints) {
      if (!hints || typeof hints !== 'object') return;
      AppState.guardHints = hints;
      if (AppState.config.adaptiveHeartbeatEnabled !== false) {
        if (hints.recommendedHeartbeatSec) {
          this.currentHeartbeatSec = Math.min(90, Math.max(15, parseInt(hints.recommendedHeartbeatSec, 10) || 25));
        }
        if (hints.recommendedBatchDelayMs) {
          this.batchDelayMs = Math.min(12000, Math.max(2000, parseInt(hints.recommendedBatchDelayMs, 10) || 4500));
        }
      }
    },

    noteClientLatency_: function(elapsedMs, isError) {
      if (AppState.config.adaptiveHeartbeatEnabled === false) return;
      var baseSec = Math.max(15, AppState.config.monitoringPollSeconds || 25);
      if (isError || elapsedMs >= 3800) {
        this.clientSlowStrikes = Math.min(4, this.clientSlowStrikes + 1);
        var mult = this.clientSlowStrikes >= 2 ? 2.8 : 1.8;
        this.currentHeartbeatSec = Math.min(90, Math.max(this.currentHeartbeatSec, Math.round(baseSec * mult)));
      } else if (elapsedMs <= 1600 && this.clientSlowStrikes > 0) {
        this.clientSlowStrikes--;
        if (this.clientSlowStrikes === 0 && (!AppState.guardHints || AppState.guardHints.serverLoadLevel === 'NORMAL')) {
          this.currentHeartbeatSec = baseSec;
        }
      }
    },

    getAnswerBackupKey_: function(ujianId) {
      return 'TKA_SD_AUTOSAVE_' + ujianId;
    },

    readAnswerBackup_: function(ujianId) {
      try {
        var raw = localStorage.getItem(this.getAnswerBackupKey_(ujianId));
        var obj = raw ? JSON.parse(raw) : null;
        return (obj && typeof obj === 'object') ? obj : {};
      } catch (e) {
        return {};
      }
    },

    writeAnswerBackup_: function(ujianId, obj) {
      try {
        var key = this.getAnswerBackupKey_(ujianId);
        if (!obj || Object.keys(obj).length === 0) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(obj));
      } catch (e) {}
    },

    clearAnswerBackup_: function(ujianId) {
      try { localStorage.removeItem(this.getAnswerBackupKey_(ujianId)); } catch (e) {}
    },

    queueKey_: function(payload) {
      return payload.ujianId + '|' + payload.segmen + '|' + payload.soalId;
    },

    bindAutosaveListeners_: function() {
      if (this.saveListenersBound) return;
      this.saveListenersBound = true;
      window.addEventListener('online', function() {
        StudentExam.saveRetryDelayMs = 2500;
        StudentExam.processSaveQueue(true);
      });
      window.addEventListener('offline', function() {
        if (StudentExam.getPendingSaveCount() > 0) StudentExam.setAutosaveIndicator('OFFLINE');
      });
      window.addEventListener('beforeunload', function(e) {
        if (StudentExam.getPendingSaveCount() > 0) {
          e.preventDefault();
          e.returnValue = 'Masih ada jawaban yang sedang disimpan.';
          return e.returnValue;
        }
      });
    },

    getPendingSaveCount: function() {
      var keys = {};
      var k;
      for (k in this.saveQueue) if (this.saveQueue.hasOwnProperty(k)) keys[k] = true;
      for (k in this.saveInflight) if (this.saveInflight.hasOwnProperty(k)) keys[k] = true;
      return Object.keys(keys).length;
    },

    enqueueAnswerSave: function(payload) {
      this.bindAutosaveListeners_();
      var key = this.queueKey_(payload);
      this.saveQueue[key] = payload;

      // Cadangkan ke perangkat SEBELUM dikirim ke server
      var backup = this.readAnswerBackup_(payload.ujianId);
      backup[key] = payload;
      this.writeAnswerBackup_(payload.ujianId, backup);

      if (navigator.onLine === false) {
        this.setAutosaveIndicator('OFFLINE');
        return;
      }

      // Pengaman #1: Kirim jawaban bergelombang (batch) untuk meringankan Spreadsheet
      var useBatch = AppState.config.batchSaveEnabled !== false;
      var maxItems = Math.max(2, parseInt(AppState.config.batchSaveMaxItems || '5', 10));
      var queuedCount = Object.keys(this.saveQueue).length;

      if (!useBatch || queuedCount >= maxItems) {
        this.setAutosaveIndicator('SAVING');
        this.processSaveQueue(true);
      } else {
        this.setAutosaveIndicator('BATCH');
        this.scheduleBatchFlush_();
      }
    },

    scheduleBatchFlush_: function() {
      if (this.batchFlushTimer) clearTimeout(this.batchFlushTimer);
      var baseDelay = Math.max(2000, parseInt(this.batchDelayMs || AppState.config.batchSaveIntervalMs || '4500', 10));
      // Tambah sedikit jeda acak 0-600 ms agar siswa tidak mengirim bersamaan di detik yang sama
      var jitter = Math.floor(Math.random() * 600);
      this.batchFlushTimer = setTimeout(function() {
        StudentExam.batchFlushTimer = null;
        StudentExam.processSaveQueue(true);
      }, baseDelay + jitter);
    },

    markAnswerSaved_: function(payload) {
      var key = this.queueKey_(payload);
      var backup = this.readAnswerBackup_(payload.ujianId);
      if (backup[key] && (backup[key].clientVersion || 0) <= payload.clientVersion) {
        delete backup[key];
        this.writeAnswerBackup_(payload.ujianId, backup);
      }
    },

    dropSegmentFromQueue_: function(ujianId, segmen) {
      var backup = this.readAnswerBackup_(ujianId);
      var changed = false;
      for (var key in this.saveQueue) {
        if (this.saveQueue.hasOwnProperty(key)) {
          var p = this.saveQueue[key];
          if (p.ujianId === ujianId && Number(p.segmen) === Number(segmen)) delete this.saveQueue[key];
        }
      }
      for (var bk in backup) {
        if (backup.hasOwnProperty(bk) && Number(backup[bk].segmen) === Number(segmen)) {
          delete backup[bk];
          changed = true;
        }
      }
      if (changed) this.writeAnswerBackup_(ujianId, backup);
    },

    scheduleSaveRetry_: function() {
      if (this.saveRetryTimer) return;
      // Percobaan ulang dengan jeda melebar + jeda acak (jitter) agar tidak tabrakan serentak
      var jitter = Math.floor(Math.random() * 1400);
      var delay = this.saveRetryDelayMs + jitter;
      this.saveRetryDelayMs = Math.min(22000, Math.round(this.saveRetryDelayMs * 1.65));
      this.saveRetryTimer = setTimeout(function() {
        StudentExam.saveRetryTimer = null;
        StudentExam.processSaveQueue(true);
      }, delay);
    },

    processSaveQueue: function(forceFlush) {
      if (!AppState.sessionToken) return;
      if (forceFlush && this.batchFlushTimer) {
        clearTimeout(this.batchFlushTimer);
        this.batchFlushTimer = null;
      }

      var keys = Object.keys(this.saveQueue);
      if (keys.length === 0) {
        if (this.getPendingSaveCount() === 0) this.setAutosaveIndicator('SAVED');
        return;
      }

      var useBatch = AppState.config.batchSaveEnabled !== false;
      if (!useBatch) {
        for (var i = 0; i < keys.length; i++) {
          var key = keys[i];
          if (this.saveInflight[key]) continue;
          var payload = this.saveQueue[key];
          delete this.saveQueue[key];
          this.saveInflight[key] = payload.clientVersion;
          this.setAutosaveIndicator('SAVING');
          this.sendAnswerPayload_(key, payload);
        }
        return;
      }

      // Kelompokkan jawaban siap kirim per (ujianId, segmen) lalu kirim sekali jalan via saveAnswersBatch
      var groups = {};
      var maxPerBatch = Math.max(5, parseInt(AppState.config.batchSaveMaxItems || '5', 10));
      for (var g = 0; g < keys.length; g++) {
        var qKey = keys[g];
        if (this.saveInflight[qKey]) continue;
        var item = this.saveQueue[qKey];
        var grpKey = item.ujianId + '|' + item.segmen;
        if (!groups[grpKey]) groups[grpKey] = { ujianId: item.ujianId, segmen: item.segmen, entries: [] };
        if (groups[grpKey].entries.length >= maxPerBatch) continue;
        delete this.saveQueue[qKey];
        this.saveInflight[qKey] = item.clientVersion;
        groups[grpKey].entries.push({ key: qKey, payload: item });
      }

      var grpKeys = Object.keys(groups);
      if (grpKeys.length === 0) return;

      this.setAutosaveIndicator('SAVING');
      for (var m = 0; m < grpKeys.length; m++) {
        var grp = groups[grpKeys[m]];
        this.sendAnswerBatch_(grp.ujianId, grp.segmen, grp.entries);
      }
    },

    sendAnswerBatch_: function(ujianId, segmen, entries) {
      var items = [];
      for (var i = 0; i < entries.length; i++) items.push(entries[i].payload);

      callServerRpc('saveAnswersBatch', [AppState.sessionToken, {
        ujianId: ujianId,
        segmen: segmen,
        items: items
      }], { retries: 1 })
        .then(function(res) {
          for (var c = 0; c < entries.length; c++) delete StudentExam.saveInflight[entries[c].key];

          if (res && res.ok) {
            StudentExam.saveRetryDelayMs = 3000;
            for (var s = 0; s < entries.length; s++) {
              StudentExam.markAnswerSaved_(entries[s].payload);
            }
            if (res.anomaly) {
              if (res.anomaly.level === 'LIGHT') {
                UIModal.warning('Peringatan Ketelitian Menjawab', res.anomaly.message);
              } else if (res.anomaly.level === 'HEAVY' && res.anomaly.cooldown) {
                StudentExam.activateCooldownOverlay(res.anomaly.cooldown, res.anomaly.message);
              }
            }
            if (Object.keys(StudentExam.saveQueue).length > 0) {
              StudentExam.processSaveQueue(true);
            } else if (StudentExam.getPendingSaveCount() === 0) {
              StudentExam.setAutosaveIndicator('SAVED');
            }
            return;
          }

          if (res && res.code === 'SEGMENT_EXPIRED') {
            StudentExam.dropSegmentFromQueue_(ujianId, segmen);
            for (var e1 = 0; e1 < entries.length; e1++) StudentExam.markAnswerSaved_(entries[e1].payload);
            StudentExam.processSaveQueue(true);
            StudentExam.refreshStateFromServer();
            return;
          }
          if (res && res.code === 'IN_COOLDOWN') {
            for (var e2 = 0; e2 < entries.length; e2++) StudentExam.markAnswerSaved_(entries[e2].payload);
            if (res.cooldown) StudentExam.activateCooldownOverlay(res.cooldown, res.message);
            StudentExam.processSaveQueue(true);
            return;
          }
          if (res && res.code === 'EXAM_NOT_FOUND') {
            for (var e3 = 0; e3 < entries.length; e3++) StudentExam.markAnswerSaved_(entries[e3].payload);
            StudentExam.processSaveQueue(true);
            return;
          }

          // Gagal sementara -> kembalikan ke antrean & jadwalkan retry jeda acak
          for (var r = 0; r < entries.length; r++) {
            StudentExam.requeueFailedPayload_(entries[r].key, entries[r].payload);
          }
        })
        .catch(function() {
          for (var c2 = 0; c2 < entries.length; c2++) {
            delete StudentExam.saveInflight[entries[c2].key];
            StudentExam.requeueFailedPayload_(entries[c2].key, entries[c2].payload);
          }
        });
    },

    sendAnswerPayload_: function(key, payload) {
      callServerRpc('saveAnswer', [AppState.sessionToken, payload], { retries: 1 })
        .then(function(res) {
          delete StudentExam.saveInflight[key];

          if (res && res.ok) {
            StudentExam.saveRetryDelayMs = 3000;
            StudentExam.markAnswerSaved_(payload);

            if (res.anomaly) {
              if (res.anomaly.level === 'LIGHT') {
                UIModal.warning('Peringatan Ketelitian Menjawab', res.anomaly.message);
              } else if (res.anomaly.level === 'HEAVY' && res.anomaly.cooldown) {
                StudentExam.activateCooldownOverlay(res.anomaly.cooldown, res.anomaly.message);
              }
            }
            StudentExam.processSaveQueue(true);
            return;
          }

          if (res && res.code === 'SEGMENT_EXPIRED') {
            StudentExam.dropSegmentFromQueue_(payload.ujianId, payload.segmen);
            StudentExam.markAnswerSaved_(payload);
            StudentExam.processSaveQueue(true);
            StudentExam.refreshStateFromServer();
            return;
          }
          if (res && res.code === 'IN_COOLDOWN') {
            StudentExam.markAnswerSaved_(payload);
            if (res.cooldown) StudentExam.activateCooldownOverlay(res.cooldown, res.message);
            StudentExam.processSaveQueue(true);
            return;
          }
          if (res && res.code === 'EXAM_NOT_FOUND') {
            StudentExam.markAnswerSaved_(payload);
            StudentExam.processSaveQueue(true);
            return;
          }

          StudentExam.requeueFailedPayload_(key, payload);
        })
        .catch(function() {
          delete StudentExam.saveInflight[key];
          StudentExam.requeueFailedPayload_(key, payload);
        });
    },

    requeueFailedPayload_: function(key, payload) {
      if (!AppState.sessionToken) return;
      if (!this.saveQueue[key] || (this.saveQueue[key].clientVersion || 0) < payload.clientVersion) {
        this.saveQueue[key] = payload;
      }
      this.setAutosaveIndicator(navigator.onLine === false ? 'OFFLINE' : 'ERROR');
      this.scheduleSaveRetry_();
    },

    /**
     * Dipanggil setiap kali ruang ujian dibuka/dipulihkan: kembalikan jawaban yang
     * tersimpan di perangkat tetapi belum sempat diterima server, lalu kirim ulang.
     */
    restorePendingAnswersFromBackup_: function(examState) {
      if (!examState || !examState.ujianId) return;
      var backup = this.readAnswerBackup_(examState.ujianId);
      var keys = Object.keys(backup);
      if (keys.length === 0) return;

      var savedMap = examState.savedAnswers || {};
      examState.savedAnswers = savedMap;
      var validIds = {};
      for (var qi = 0; qi < (examState.questions || []).length; qi++) validIds[examState.questions[qi].soalId] = true;

      var restored = 0;
      var changed = false;
      for (var i = 0; i < keys.length; i++) {
        var p = backup[keys[i]];
        var sameSegment = Number(p.segmen) === Number(examState.segmenAktif) && validIds[p.soalId];
        if (!sameSegment) {
          if (Number(p.segmen) < Number(examState.segmenAktif)) { delete backup[keys[i]]; changed = true; }
          continue;
        }
        var serverItem = savedMap[p.soalId];
        var serverVersion = serverItem ? (serverItem.version || 0) : 0;
        var serverNewer = serverItem && serverItem.savedAtMs && p.clientSavedAtMs &&
          serverItem.savedAtMs > p.clientSavedAtMs;
        if ((p.clientVersion || 0) > serverVersion && !serverNewer) {
          savedMap[p.soalId] = { jawaban: p.jawaban, raguRagu: Boolean(p.raguRagu), version: p.clientVersion };
          this.answerVersionMap[p.soalId] = Math.max(this.answerVersionMap[p.soalId] || 0, p.clientVersion);
          this.saveQueue[keys[i]] = p;
          restored++;
        } else {
          delete backup[keys[i]];
          changed = true;
        }
      }
      if (changed) this.writeAnswerBackup_(examState.ujianId, backup);

      if (restored > 0) {
        this.bindAutosaveListeners_();
        UIToast.show(restored + ' jawaban yang belum terkirim berhasil dipulihkan dan sedang disimpan ulang.', 'info', 4000);
        this.setAutosaveIndicator('SAVING');
        this.processSaveQueue(true);
      }
    },

    /**
     * Menunggu antrean autosave kosong (maks. maxWaitMs) sebelum mengumpulkan segmen.
     */
    flushAnswerSavesThen: function(maxWaitMs, callback) {
      var self = this;
      var startedAt = new Date().getTime();
      this.saveRetryDelayMs = 1500;
      if (this.batchFlushTimer) { clearTimeout(this.batchFlushTimer); this.batchFlushTimer = null; }
      if (this.saveRetryTimer) { clearTimeout(this.saveRetryTimer); this.saveRetryTimer = null; }
      this.processSaveQueue(true);
      (function waitLoop() {
        var pending = self.getPendingSaveCount();
        if (pending === 0) { callback(true); return; }
        if (new Date().getTime() - startedAt >= maxWaitMs) { callback(false); return; }
        if (!self.saveRetryTimer && Object.keys(self.saveQueue).length > 0) self.processSaveQueue(true);
        setTimeout(waitLoop, 400);
      })();
    },

    toggleLampLegend: function() {
      var lg = document.getElementById('examLampLegend');
      if (lg) lg.classList.toggle('hidden');
    },

    setAutosaveIndicator: function(status) {
      var pill = document.getElementById('examAutosavePill');
      var text = document.getElementById('examAutosaveText');
      if (!pill || !text) return;
      var pending = this.getPendingSaveCount();

      if (status === 'BATCH') {
        pill.className = 'autosave-pill autosave-batch';
        text.textContent = 'Siap kirim (' + pending + ')...';
      } else if (status === 'SAVING') {
        pill.className = 'autosave-pill autosave-saving';
        text.textContent = pending > 1 ? 'Menyimpan ' + pending + ' jawaban...' : 'Menyimpan...';
      } else if (status === 'OFFLINE') {
        pill.className = 'autosave-pill autosave-error';
        text.textContent = 'Offline • ' + pending + ' jawaban aman di perangkat';
      } else if (status === 'ERROR') {
        pill.className = 'autosave-pill autosave-error';
        text.textContent = 'Koneksi lambat • mencoba simpan ulang';
      } else {
        pill.className = 'autosave-pill autosave-saved';
        text.textContent = 'Tersimpan';
      }
    },

    renderQuestionPalette: function() {
      if (!this.currentState || !this.currentState.questions) return;
      var questions = this.currentState.questions;
      var savedMap = this.currentState.savedAnswers || {};
      var grid = document.getElementById('examQuestionNumberGrid');
      grid.innerHTML = '';

      var answeredCount = 0;
      for (var i = 0; i < questions.length; i++) {
        var q = questions[i];
        var item = savedMap[q.soalId];
        var ansStr = item ? String(item.jawaban || '').trim() : '';
        var isComplete = this.isQuestionAnsweredClient(q, ansStr);
        if (isComplete) answeredCount++;

        var btn = document.createElement('button');
        btn.type = 'button';
        var cls = 'q-grid-btn';
        if (item && item.raguRagu) cls += ' doubt';
        else if (isComplete) cls += ' answered';
        if (i === this.currentQuestionIndex) cls += ' current';
        btn.className = cls;
        btn.textContent = String(q.urutanSoal || (i + 1));

        btn.onclick = (function(targetIdx) {
          return function() {
            StudentExam.renderQuestionAtIndex(targetIdx);
            document.getElementById('examPaletteSidebar').classList.remove('drawer-open');
          };
        })(i);

        grid.appendChild(btn);
      }

      document.getElementById('examAnsweredCounterText').textContent =
        'Terjawab Lengkap: ' + answeredCount + ' / ' + questions.length;
    },

    isQuestionAnsweredClient: function(q, ansStr) {
      if (!ansStr) return false;
      if (q.jenisSoal === 'PGK_KATEGORI') {
        try {
          var spec = JSON.parse(q.dataKategoriJson || '{}');
          var statements = spec.statements || [];
          var map = JSON.parse(ansStr);
          for (var i = 0; i < statements.length; i++) {
            var id = statements[i].id || ('P' + (i + 1));
            if (!map[id]) return false;
          }
          return statements.length > 0;
        } catch (e) {
          return false;
        }
      }
      return ansStr.length > 0;
    },

    navigateRelative: function(delta) {
      if (!this.currentState || !this.currentState.questions) return;
      var total = this.currentState.questions.length;
      var nextIdx = this.currentQuestionIndex + delta;

      if (nextIdx >= total) {
        this.confirmManualSubmitSegment();
        return;
      }
      if (nextIdx >= 0 && nextIdx < total) {
        this.renderQuestionAtIndex(nextIdx);
      }
    },

    continueFromPalette: function() {
      var sidebar = document.getElementById('examPaletteSidebar');
      if (sidebar) sidebar.classList.remove('drawer-open');
      var qs = (this.currentState && this.currentState.questions) || [];
      if (this.currentQuestionIndex < qs.length - 1) this.navigateRelative(1);
    },

    toggleMobilePaletteDrawer: function() {
      var sidebar = document.getElementById('examPaletteSidebar');
      sidebar.classList.toggle('drawer-open');
    },

    setFontSize: function(scale) {
      var card = document.getElementById('examQuestionContentCard');
      card.className = 'card question-card font-scale-' + (scale || 'md');
    },

    /* ------------------------------------------------------------------------
       COUNTDOWN SEGMEN BERBASIS DEADLINE SERVER
       ------------------------------------------------------------------------ */
    segmentDeadlineMs: 0,
    countdownFrozenUntilMs: 0,
    countdownFrozenRemainingMs: 0,

    // Bekukan sisa waktu selama masa tunggu (cooldown) anomali
    // segmentDeadlineMs di sini sudah termasuk tambahan waktu cooldown dari server,
    // sehingga sisa waktu "beku" = deadline - akhir cooldown.
    freezeCountdownUntil: function(untilMs, serverExtendedDeadlineMs) {
      var nowServerMs = new Date().getTime() + AppState.serverTimeOffsetMs;
      if (serverExtendedDeadlineMs) this.segmentDeadlineMs = serverExtendedDeadlineMs;
      if (!this.segmentDeadlineMs || untilMs <= nowServerMs) return;
      this.countdownFrozenRemainingMs = Math.max(0, this.segmentDeadlineMs - untilMs);
      this.countdownFrozenUntilMs = untilMs;
    },

    startSegmentCountdown: function(deadlineMs) {
      this.stopSegmentCountdown();
      if (!deadlineMs) return;
      this.segmentDeadlineMs = deadlineMs;
      this.countdownFrozenUntilMs = 0;

      this.segmentTimerInterval = setInterval(function() {
        var nowServerMs = new Date().getTime() + AppState.serverTimeOffsetMs;
        var se = StudentExam;
        if (se.countdownFrozenUntilMs) {
          if (nowServerMs < se.countdownFrozenUntilMs) {
            // Selama dikunci, sisa waktu tidak berkurang
            se.segmentDeadlineMs = nowServerMs + se.countdownFrozenRemainingMs;
          } else {
            se.segmentDeadlineMs = se.countdownFrozenUntilMs + se.countdownFrozenRemainingMs;
            se.countdownFrozenUntilMs = 0;
          }
        }
        var remSec = Math.max(0, Math.floor((se.segmentDeadlineMs - nowServerMs) / 1000));
        var disp = document.getElementById('examCountdownDisplay');
        var cdExamDisp = document.getElementById('cooldownExamRemainingText');

        var formatted = formatSecondsMMSS(remSec);
        if (disp) disp.textContent = formatted;
        if (cdExamDisp) cdExamDisp.textContent = formatted;

        if (remSec <= 0) {
          StudentExam.stopSegmentCountdown();
          StudentExam.handleAutomaticSegmentTimeout();
        }
      }, 1000);
    },

    stopSegmentCountdown: function() {
      if (this.segmentTimerInterval) {
        clearInterval(this.segmentTimerInterval);
        this.segmentTimerInterval = null;
      }
    },

    pendingTimeoutNextState: null,
    pendingTimeoutSegment: 0,
    timeoutSubmitInProgress: false,

    handleAutomaticSegmentTimeout: function() {
      if (!this.currentState || this.timeoutSubmitInProgress) return;
      this.timeoutSubmitInProgress = true;
      this.examActiveGuardEnabled = false;
      // Tutup overlay cooldown jika sedang terbuka saat waktu habis
      if (this.cooldownTimerInterval) {
        clearInterval(this.cooldownTimerInterval);
        this.cooldownTimerInterval = null;
      }
      var cdEl = document.getElementById('cooldownOverlay');
      if (cdEl) cdEl.classList.add('hidden');

      UILoader.show('Waktu Segmen Habis!', 'Menyimpan jawaban terakhir dan menyelesaikan segmen...');
      var ujianId = this.currentState.ujianId;
      var segmen = this.currentState.segmenAktif;
      // Kirim dulu jawaban yang masih di antrean (maks. 6 detik), baru kumpulkan segmen
      this.flushAnswerSavesThen(6000, function() {
        StudentExam.submitSegmentAfterTimeout_(ujianId, segmen, 0);
      });
    },

    submitSegmentAfterTimeout_: function(ujianId, segmen, retryCount) {
      var attempt = retryCount || 0;
      callServerRpc('submitSegment', [AppState.sessionToken, {
        ujianId: ujianId,
        segmen: segmen,
        isAutoTimeout: true
      }], { retries: 2 })
        .then(function(res) {
          UILoader.hide();
          StudentExam.timeoutSubmitInProgress = false;
          if (res && res.ok && res.examState) {
            StudentExam.showSegmentTimeoutNotice_(segmen, res.examState);
            return;
          }
          StudentExam.retryOrPromptTimeout_(ujianId, segmen, attempt, (res && res.message) || '');
        })
        .catch(function(err) {
          StudentExam.retryOrPromptTimeout_(ujianId, segmen, attempt, err && err.message ? err.message : '');
        });
    },

    retryOrPromptTimeout_: function(ujianId, segmen, attempt, errMsg) {
      if (attempt < 2) {
        setTimeout(function() {
          StudentExam.submitSegmentAfterTimeout_(ujianId, segmen, attempt + 1);
        }, 1800 * (attempt + 1));
        return;
      }
      UILoader.hide();
      this.timeoutSubmitInProgress = false;
      UIModal.show({
        type: 'warning',
        title: 'Waktu Segmen Habis — Koneksi Lambat',
        message: 'Waktu pengerjaan segmen ini sudah berakhir, namun koneksi ke server sedang sibuk' + (errMsg ? ' (' + errMsg + ')' : '') + '.\n\nJawaban Anda aman. Tekan tombol di bawah untuk melanjutkan ke tahap berikutnya.',
        confirmText: 'Coba Lanjutkan Sekarang',
        onConfirm: function() {
          UILoader.show('Menyelesaikan Segmen...', 'Menghubungkan ke server');
          StudentExam.timeoutSubmitInProgress = true;
          StudentExam.submitSegmentAfterTimeout_(ujianId, segmen, 0);
        }
      });
    },

    showSegmentTimeoutNotice_: function(finishedSegmen, nextExamState) {
      this.pendingTimeoutSegment = finishedSegmen;
      this.pendingTimeoutNextState = nextExamState;
      this.examActiveGuardEnabled = false;
      this.stopSegmentCountdown();

      var overlay = document.getElementById('segmentTimeoutOverlay');
      if (!overlay) {
        this.applyExamStateAndRender(nextExamState, true);
        return;
      }

      var badgeEl = document.getElementById('segmentTimeoutBadge');
      var titleEl = document.getElementById('segmentTimeoutTitle');
      var descEl = document.getElementById('segmentTimeoutDesc');
      var noticeEl = document.getElementById('segmentTimeoutNotice');
      var btnEl = document.getElementById('segmentTimeoutActionBtn');

      if (finishedSegmen === 1) {
        if (badgeEl) badgeEl.textContent = 'WAKTU SEGMEN 1 HABIS';
        if (titleEl) titleEl.textContent = 'Waktu Latihan Awal Telah Berakhir';
        if (descEl) descEl.textContent = 'Jawaban yang sudah Anda pilih telah tersimpan otomatis. Soal yang belum sempat dijawab dicatat sebagai kosong.';
        if (noticeEl) noticeEl.textContent = 'Sekarang Anda akan diarahkan ke pemilihan mata pelajaran Soal Inti (Segmen 2).';
        if (btnEl) btnEl.innerHTML = 'Lanjut ke Segmen 2 (Pilih Mapel) &rarr;';
      } else if (finishedSegmen === 2) {
        if (badgeEl) badgeEl.textContent = 'WAKTU SEGMEN 2 HABIS';
        if (titleEl) titleEl.textContent = 'Waktu Soal Inti Telah Berakhir';
        if (descEl) descEl.textContent = 'Seluruh jawaban Soal Inti yang sudah dipilih telah tersimpan otomatis. Soal yang belum sempat dijawab dicatat sebagai kosong.';
        if (noticeEl) noticeEl.textContent = 'Tahap terakhir adalah Segmen 3 (Survei Karakter & Lingkungan Belajar). Tekan tombol di bawah untuk langsung melanjutkan ke Survei.';
        if (btnEl) btnEl.innerHTML = 'Lanjut ke Segmen 3 (Survei) &rarr;';
      } else {
        if (badgeEl) badgeEl.textContent = 'WAKTU SEGMEN 3 HABIS — SELESAI';
        if (titleEl) titleEl.textContent = 'Seluruh Latihan TKA Telah Selesai';
        if (descEl) descEl.textContent = 'Waktu pengerjaan Survei telah berakhir dan seluruh jawaban Anda sudah disimpan.';
        if (noticeEl) noticeEl.textContent = 'Pertanyaan survei yang belum sempat dijawab dicatat sebagai kosong. Silakan lihat hasil latihan Anda.';
        if (btnEl) btnEl.innerHTML = 'Lihat Hasil Latihan Saya &rarr;';
      }

      overlay.classList.remove('hidden');
      OverlayHost.relocate();
    },

    continueAfterTimeoutNotice: function() {
      var overlay = document.getElementById('segmentTimeoutOverlay');
      if (overlay) overlay.classList.add('hidden');
      var nextState = this.pendingTimeoutNextState;
      var finishedSeg = this.pendingTimeoutSegment;
      this.pendingTimeoutNextState = null;
      this.pendingTimeoutSegment = 0;
      if (!nextState) {
        this.refreshStateFromServer();
        return;
      }

      // Jika Segmen 2 habis waktu, klik tombol pemberitahuan langsung memulai Segmen 3 (Survei)
      if (finishedSeg === 2 && nextState.stage === 'INTERSEGMENT_BREAK_2_TO_3') {
        this.currentState = nextState;
        this.startSegment3Survey(true);
        return;
      }

      this.applyExamStateAndRender(nextState, true);
    },

    confirmManualSubmitSegment: function() {
      if (!this.currentState || !this.currentState.questions) return;
      if (this.getPendingSaveCount() > 0) {
        UILoader.show('Menyimpan Jawaban...', 'Memastikan semua jawaban sudah terkirim ke server');
        this.flushAnswerSavesThen(10000, function(allSaved) {
          UILoader.hide();
          if (allSaved) {
            StudentExam.confirmManualSubmitSegment();
          } else {
            UIModal.warning(
              'Koneksi Belum Stabil',
              'Masih ada ' + StudentExam.getPendingSaveCount() + ' jawaban yang belum terkirim ke server. Jawaban tersebut aman tersimpan di perangkat ini.\n\nPeriksa koneksi internet, tunggu sebentar, lalu tekan tombol Selesai lagi.'
            );
          }
        });
        return;
      }

      var questions = this.currentState.questions;
      var savedMap = this.currentState.savedAnswers || {};
      var unanswered = [];

      for (var i = 0; i < questions.length; i++) {
        var q = questions[i];
        var item = savedMap[q.soalId];
        var ans = item ? String(item.jawaban || '').trim() : '';
        if (!this.isQuestionAnsweredClient(q, ans)) {
          unanswered.push(q.urutanSoal || (i + 1));
        }
      }

      if (unanswered.length > 0) {
        UIModal.warning(
          'Masih Ada Soal yang Belum Dijawab',
          'Seluruh soal wajib dijawab sebelum mengakhiri segmen secara manual.\n\nNomor soal yang belum lengkap: ' + unanswered.join(', ')
        );
        return;
      }

      UIModal.confirm(
        'Konfirmasi Selesaikan Segmen ' + this.currentState.segmenAktif,
        'Seluruh soal pada segmen ini telah dijawab. Apakah Anda yakin ingin mengakhiri Segmen ' + this.currentState.segmenAktif + ' sekarang? Anda tidak dapat kembali ke segmen ini setelah dikumpulkan.',
        'Ya, Selesaikan Segmen',
        function() {
          StudentExam.executeSegmentSubmission(false);
        },
        false
      );
    },

    executeSegmentSubmission: function(isAuto) {
      if (!ButtonBusy.start('examSubmitSegmentBtn', 'Mengumpulkan...')) return;
      UILoader.show('Menyelesaikan Segmen ' + this.currentState.segmenAktif + '...', 'Menyimpan hasil ke database');
      callServerRpc('submitSegment', [AppState.sessionToken, {
        ujianId: this.currentState.ujianId,
        segmen: this.currentState.segmenAktif,
        isAutoTimeout: Boolean(isAuto)
      }], { retries: 2 })
        .then(function(res) {
          UILoader.hide();
          ButtonBusy.stop('examSubmitSegmentBtn');
          if (!res || !res.ok) {
            UIModal.warning('Belum Dapat Menyelesaikan Segmen', (res && res.message) || 'Periksa kembali jawaban Anda.');
            return;
          }
          StudentExam.applyExamStateAndRender(res.examState);
        })
        .catch(function(err) {
          UILoader.hide();
          ButtonBusy.stop('examSubmitSegmentBtn');
          UIModal.danger('Gagal Mengirim Segmen', err.message);
        });
    },

    /* ------------------------------------------------------------------------
       JEDA ANTARSEGMEN & PEMILIHAN MATA PELAJARAN (SEGMEN 2 & SEGMEN 3)
       ------------------------------------------------------------------------ */
    renderIntersegmentSubjectSelection: function(ruleInfo, keepSelection) {
      var banner = document.getElementById('breakSubjectRuleBanner');
      var container = document.getElementById('breakSubjectCardsContainer');
      var startBtn = document.getElementById('startSegmen2Btn');
      var subjects = (ruleInfo && ruleInfo.subjects) || [
        { name: 'Matematika', canSelect: true, activePackageCount: 1, hasActivePackage: true, allowedByStreakRule: true },
        { name: 'Bahasa Indonesia', canSelect: true, activePackageCount: 1, hasActivePackage: true, allowedByStreakRule: true }
      ];
      this._lastSubjectRule = ruleInfo;

      var selectable = [];
      for (var i = 0; i < subjects.length; i++) if (subjects[i].canSelect) selectable.push(subjects[i].name);
      if (!keepSelection) this.selectedSubjectForSeg2 = '';
      // Jika hanya ada SATU mapel yang bisa dikerjakan, langsung dipilihkan
      if (selectable.length === 1) this.selectedSubjectForSeg2 = selectable[0];
      if (this.selectedSubjectForSeg2 && selectable.indexOf(this.selectedSubjectForSeg2) === -1) this.selectedSubjectForSeg2 = '';

      // Penjelasan yang jelas: bebas memilih, atau mengapa hanya satu mapel
      var bannerHtml = '';
      var bannerClass = 'inline-alert inline-alert-info';
      if (selectable.length === 2) {
        bannerHtml = '<strong>Silakan pilih</strong> mata pelajaran yang ingin dikerjakan dulu untuk Soal Inti: <strong>Numerasi</strong> atau <strong>Literasi</strong>. Ketuk salah satu kartu di bawah.';
      } else if (selectable.length === 1) {
        var reasons = [];
        if (ruleInfo && ruleInfo.forcedSubject && ruleInfo.lockReason) reasons.push(ruleInfo.lockReason);
        for (var r = 0; r < subjects.length; r++) {
          if (!subjects[r].canSelect && !subjects[r].hasActivePackage) {
            reasons.push('Mata pelajaran ' + subjects[r].name + ' belum memiliki paket soal aktif dari Guru/Admin.');
          }
        }
        bannerClass = 'inline-alert inline-alert-warning';
        bannerHtml = '<strong>Mata pelajaran Soal Inti kali ini: ' + escapeHtmlClient(subjLabel(selectable[0])) + '.</strong><br>' +
          'Mengapa tidak bisa memilih? ' + escapeHtmlClient(reasons.join(' ') || 'Hanya mata pelajaran ini yang tersedia saat ini.');
      } else {
        bannerClass = 'inline-alert inline-alert-danger';
        bannerHtml = '<strong>Belum ada mata pelajaran yang dapat dikerjakan.</strong> ' +
          escapeHtmlClient((ruleInfo && ruleInfo.forcedSubjectMissingPackage)
            ? ('Sesuai aturan latihan berimbang Anda wajib mengerjakan ' + ruleInfo.forcedSubject + ', tetapi paket soalnya belum diaktifkan. Hubungi Guru/Admin.')
            : 'Paket soal Numerasi dan Literasi belum diaktifkan. Hubungi Guru/Admin.');
      }
      banner.className = bannerClass;
      banner.innerHTML = bannerHtml;
      banner.classList.remove('hidden');

      container.innerHTML = '';
      for (var j = 0; j < subjects.length; j++) {
        var sub = subjects[j];
        var card = document.createElement('div');
        var isSel = (this.selectedSubjectForSeg2 === sub.name);
        card.className = 'subject-choice-card' + (isSel ? ' selected' : '') + (!sub.canSelect ? ' disabled' : '');

        var statusNote;
        if (sub.canSelect) statusNote = isSel ? '✓ Dipilih' : 'Ketuk untuk memilih';
        else if (!sub.hasActivePackage) statusNote = 'Belum ada paket soal aktif';
        else statusNote = 'Belum bisa dipilih kali ini (aturan latihan berimbang)';

        card.innerHTML =
          '<div style="font-size:1.8rem;line-height:1;margin-bottom:6px;">' + (sub.name === 'Matematika' ? '🔢' : '📖') + '</div>' +
          '<h4 style="margin:0 0 6px;font-size:1.15rem;">' + escapeHtmlClient(subjLabel(sub.name)) + '</h4>' +
          '<p class="text-muted" style="margin:0;">30 Soal Inti • Durasi 60 Menit</p>' +
          '<div style="margin-top:8px;font-size:0.8rem;font-weight:700;color:' + (sub.canSelect ? (isSel ? '#1d4ed8' : '#16a34a') : '#dc2626') + ';">' + escapeHtmlClient(statusNote) + '</div>';

        if (sub.canSelect) {
          card.onclick = (function(chosenName) {
            return function() {
              if (ButtonBusy.isBusy('startSegmen2Btn')) return;
              StudentExam.selectedSubjectForSeg2 = chosenName;
              StudentExam.renderIntersegmentSubjectSelection(StudentExam._lastSubjectRule, true);
            };
          })(sub.name);
        }
        container.appendChild(card);
      }

      if (startBtn && !ButtonBusy.isBusy('startSegmen2Btn')) {
        startBtn.disabled = !this.selectedSubjectForSeg2;
        startBtn.textContent = this.selectedSubjectForSeg2
          ? 'Mulai Sesi 2: ' + subjLabel(this.selectedSubjectForSeg2) + ' (60 Menit)'
          : 'Pilih mata pelajaran terlebih dahulu';
      }
    },

    startSegment2WithSelectedSubject: function() {
      if (!this.selectedSubjectForSeg2) {
        UIModal.warning('Pilih Mata Pelajaran', 'Silakan ketuk salah satu kartu mata pelajaran terlebih dahulu.');
        return;
      }
      var displaySubj = subjLabel(this.selectedSubjectForSeg2);
      if (!ButtonBusy.start('startSegmen2Btn', 'Menyiapkan soal ' + displaySubj + '...')) return;

      UILoader.show('Menyiapkan Sesi 2 (' + displaySubj + ')...', 'Memuat 30 Soal Inti dan memulai timer 60 menit');
      callServerRpc('startSegment', [AppState.sessionToken, {
        ujianId: this.currentState.ujianId,
        segmen: 2,
        mataPelajaran: this.selectedSubjectForSeg2
      }])
        .then(function(res) {
          UILoader.hide();
          ButtonBusy.stop('startSegmen2Btn');
          if (!res || !res.ok) {
            UIModal.warning('Tidak Dapat Memulai Sesi 2', (res && res.message) || 'Terjadi kesalahan.');
            return;
          }
          StudentExam.applyExamStateAndRender(res.examState);
        })
        .catch(function(err) {
          UILoader.hide();
          ButtonBusy.stop('startSegmen2Btn');
          UIModal.danger('Error', err.message);
        });
    },

    startSegment3Survey: function(fromAutoTimeout) {
      if (!fromAutoTimeout && !ButtonBusy.start('startSegmen3Btn', 'Menyiapkan survei...')) return;
      UILoader.show('Menyiapkan Sesi 3 (Survei Karakter)...', 'Memuat ' + (AppState.config.segmen3QuestionCount || 15) + ' pertanyaan survei');
      callServerRpc('startSegment', [AppState.sessionToken, {
        ujianId: this.currentState.ujianId,
        segmen: 3
      }])
        .then(function(res) {
          UILoader.hide();
          if (!fromAutoTimeout) ButtonBusy.stop('startSegmen3Btn');
          if (!res || !res.ok) {
            if (fromAutoTimeout && StudentExam.currentState) {
              StudentExam.applyExamStateAndRender(StudentExam.currentState, true);
            }
            UIModal.warning('Gagal Memulai Sesi 3', (res && res.message) || 'Terjadi kesalahan.');
            return;
          }
          StudentExam.applyExamStateAndRender(res.examState, true);
        })
        .catch(function(err) {
          UILoader.hide();
          if (!fromAutoTimeout) ButtonBusy.stop('startSegmen3Btn');
          if (fromAutoTimeout && StudentExam.currentState) {
            StudentExam.applyExamStateAndRender(StudentExam.currentState, true);
          }
          UIModal.danger('Error', err.message);
        });
    },

    /* ------------------------------------------------------------------------
       OVERLAY COOLDOWN ANOMALI BERAT 180 DETIK
       ------------------------------------------------------------------------ */
    activateCooldownOverlay: function(cooldownObj, customMessage) {
      var overlay = document.getElementById('cooldownOverlay');
      var msgEl = document.getElementById('cooldownMessageText');
      var resumeBtn = document.getElementById('cooldownResumeBtn');
      var cdText = document.getElementById('cooldownCountdownText');

      if (customMessage) {
        msgEl.textContent = customMessage;
      }
      resumeBtn.classList.add('hidden');
      overlay.classList.remove('hidden');
      OverlayHost.relocate();

      if (this.cooldownTimerInterval) {
        clearInterval(this.cooldownTimerInterval);
      }

      var targetUntilMs = cooldownObj.cooldownUntilMs;
      // Sisa waktu ujian ikut berhenti selama masa tunggu
      this.freezeCountdownUntil(targetUntilMs, cooldownObj.newDeadlineMs || 0);

      this.cooldownTimerInterval = setInterval(function() {
        var nowServerMs = new Date().getTime() + AppState.serverTimeOffsetMs;
        var remSec = Math.max(0, Math.ceil((targetUntilMs - nowServerMs) / 1000));
        cdText.textContent = formatSecondsMMSS(remSec);

        if (remSec <= 0) {
          clearInterval(StudentExam.cooldownTimerInterval);
          StudentExam.cooldownTimerInterval = null;
          resumeBtn.classList.remove('hidden');
        }
      }, 1000);
    },

    resumeAfterCooldown: function() {
      if (!this.currentState) return;
      UILoader.show('Memeriksa Status Masa Tunggu...', 'Menyinkronkan dengan waktu server');
      callServerRpc('getCooldownStatus', [AppState.sessionToken, this.currentState.ujianId])
        .then(function(res) {
          UILoader.hide();
          if (res && res.ok && res.cooldown && res.cooldown.active) {
            StudentExam.activateCooldownOverlay(res.cooldown, 'Masa tunggu masih berlangsung di server.');
            return;
          }
          document.getElementById('cooldownOverlay').classList.add('hidden');
          StudentExam.questionOpenedAtMs = new Date().getTime();
          UIToast.show('Silakan periksa kembali jawaban Anda dengan teliti.', 'info');
        })
        .catch(function() {
          UILoader.hide();
          document.getElementById('cooldownOverlay').classList.add('hidden');
        });
    },

    /* ------------------------------------------------------------------------
       PENGAWASAN FULLSCREEN, PINDAH TAB, & HEARTBEAT
       ------------------------------------------------------------------------ */
    initSecurityMonitors: function() {
      document.addEventListener('visibilitychange', function() {
        if (!StudentExam.examActiveGuardEnabled || AppState.currentView !== 'VIEW_EXAM_ROOM') return;
        if (document.visibilityState === 'hidden') {
          StudentExam.triggerDisciplineViolation('TAB_SWITCH_HIDDEN', 'Peserta berpindah tab atau meminimalkan browser saat ujian berlangsung.');
        }
      });

      function onFullscreenChange() {
        if (AppState.currentView === 'VIEW_EXAM_PREP') {
          if (!DocumentFullscreenHelper.isFullscreenActive() && !StudentExam.viewportFallbackActive) {
            ScreenWakeLockHelper.disable();
          }
          StudentExam.updatePrepFullscreenUI();
          return;
        }
        if (!StudentExam.examActiveGuardEnabled || AppState.currentView !== 'VIEW_EXAM_ROOM') return;
        if (StudentExam.fullscreenModeActive && !DocumentFullscreenHelper.isFullscreenActive()) {
          StudentExam.triggerDisciplineViolation('EXIT_FULLSCREEN', 'Peserta keluar dari mode layar penuh (Fullscreen) saat ujian aktif.');
        }
      }

      document.addEventListener('fullscreenchange', onFullscreenChange);
      document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    },

    triggerDisciplineViolation: function(violationType, reasonText) {
      if (!this.examActiveGuardEnabled || !this.currentState) return;
      this.examActiveGuardEnabled = false;
      var ujianId = this.currentState.ujianId;
      var seg = this.currentState.segmenAktif;
      var tok = AppState.sessionToken;
      var idleMin = Math.max(5, AppState.config.idleTimeoutMinutes || 30);

      // Segera kirim antrean jawaban terakhir yang menunggu gelombang sebelum sesi dihentikan
      try {
        if (tok && this.getPendingSaveCount() > 0) {
          this.processSaveQueue(true);
        }
      } catch (eFlushViol) {}

      this.stopAllExamTimers();
      if (DocumentFullscreenHelper.isFullscreenActive()) {
        DocumentFullscreenHelper.exitFullscreenSafe();
      }
      AppState.sessionToken = '';
      localStorage.removeItem('TKA_SD_SESSION_TOKEN');

      callServerRpc('recordActivity', [tok, {
        type: violationType,
        ujianId: ujianId,
        segmen: seg,
        soalAktifIndex: this.currentQuestionIndex,
        detail: { reason: reasonText },
        userAgent: navigator.userAgent
      }]).finally(function() {
        StudentAuth.refreshAccessToken(false);
        AppRouter.switchView('VIEW_STUDENT_LOGIN');
        UIModal.danger(
          'Peringatan Kedisiplinan Ujian',
          'Anda terdeteksi meninggalkan halaman ujian, berpindah aplikasi/tab, atau keluar dari mode layar penuh (Fullscreen).\n\nDemi menjaga kedisiplinan, sesi Anda dihentikan sementara. Jawaban Anda tetap tersimpan aman dan sisa waktu ujian dihentikan sementara.\n\nSilakan login kembali untuk melanjutkan ujian ini. Jika tidak ada percobaan masuk kembali selama ' + idleMin + ' menit, ujian akan dibatalkan dan harus diulang dari awal.'
        );
      });
    },

    startHeartbeatLoop: function() {
      if (this.heartbeatInterval) {
        clearTimeout(this.heartbeatInterval);
        this.heartbeatInterval = null;
      }
      var baseSec = Math.max(15, AppState.config.monitoringPollSeconds || 25);
      if (!this.currentHeartbeatSec || this.currentHeartbeatSec < baseSec) {
        this.currentHeartbeatSec = baseSec;
      }
      this.scheduleNextHeartbeat_();
      this.startIdleWatch_();
    },

    scheduleNextHeartbeat_: function() {
      if (this.heartbeatInterval) clearTimeout(this.heartbeatInterval);
      var baseSec = Math.max(15, AppState.config.monitoringPollSeconds || 25);
      var sec = (AppState.config.adaptiveHeartbeatEnabled !== false)
        ? Math.min(90, Math.max(baseSec, this.currentHeartbeatSec || baseSec))
        : baseSec;
      // Tambah jeda acak ±15% agar sinyal aktif seluruh siswa tersebar merata
      var jitterFactor = 0.85 + (Math.random() * 0.30);
      var delayMs = Math.round(sec * 1000 * jitterFactor);

      this.heartbeatInterval = setTimeout(function() {
        StudentExam.heartbeatInterval = null;
        if (AppState.currentView !== 'VIEW_EXAM_ROOM' || !StudentExam.currentState) return;
        if (StudentExam.getPendingSaveCount() > 0 && !StudentExam.saveRetryTimer && !StudentExam.batchFlushTimer) {
          StudentExam.processSaveQueue(true);
        }
        StudentExam.sendHeartbeatNow_();
        StudentExam.scheduleNextHeartbeat_();
      }, delayMs);
    },

    sendHeartbeatNow_: function() {
      if (!StudentExam.currentState || !AppState.sessionToken) return;
      var interacted = StudentExam.interactedSinceBeat;
      StudentExam.interactedSinceBeat = false;
      callServerRpc('recordActivity', [AppState.sessionToken, {
        type: 'HEARTBEAT',
        ujianId: StudentExam.currentState.ujianId,
        segmen: StudentExam.currentState.segmenAktif,
        soalAktifIndex: StudentExam.currentQuestionIndex,
        interacted: interacted
      }], { retries: 0 }).catch(function() {
        if (interacted) StudentExam.interactedSinceBeat = true;
      });
    },

    /* ------------------------------------------------------------------------
       DETEKSI PESERTA DIAM (default 20 menit). Peringatan muncul 3 menit
       sebelum batas. Klik / ketuk / ketik / geser apa pun dihitung aktivitas.
       ------------------------------------------------------------------------ */
    bindIdleListeners_: function() {
      if (this.idleListenersBound) return;
      this.idleListenersBound = true;
      var handler = function() { StudentExam.noteUserInteraction_(); };
      var events = ['pointerdown', 'mousedown', 'keydown', 'touchstart', 'wheel', 'input', 'change'];
      for (var i = 0; i < events.length; i++) {
        document.addEventListener(events[i], handler, { capture: true, passive: true });
      }
      document.addEventListener('scroll', handler, { capture: true, passive: true });
    },

    noteUserInteraction_: function() {
      var now = new Date().getTime();
      var wasWarning = Boolean(document.getElementById('idleWarningOverlay'));
      this.lastUserInputMs = now;
      this.interactedSinceBeat = true;
      if (wasWarning) {
        this.hideIdleWarning_();
        // Kabari server segera agar hitungan diam di server ikut diulang
        this.sendHeartbeatNow_();
      }
    },

    getIdleTimeoutMs_: function() {
      return Math.max(5, AppState.config.idleTimeoutMinutes || 30) * 60 * 1000;
    },

    startIdleWatch_: function() {
      this.bindIdleListeners_();
      if (this.idleWatchInterval) clearInterval(this.idleWatchInterval);
      this.idleWatchInterval = setInterval(function() {
        if (AppState.currentView !== 'VIEW_EXAM_ROOM' || !StudentExam.currentState) return;
        var limit = StudentExam.getIdleTimeoutMs_();
        var idle = new Date().getTime() - StudentExam.lastUserInputMs;
        var warnAt = limit - Math.min(3 * 60 * 1000, Math.floor(limit / 4));
        if (idle >= warnAt) {
          StudentExam.showIdleWarning_(Math.max(0, Math.ceil((limit - idle) / 1000)));
        }
        // Lewat batas: minta server memeriksa (server yang memutuskan dan menghapus ujian)
        if (idle >= limit && (idle - limit) % 15000 < 5000) {
          StudentExam.sendHeartbeatNow_();
        }
      }, 5000);
    },

    showIdleWarning_: function(remainingSec) {
      var el = document.getElementById('idleWarningOverlay');
      if (!el) {
        el = document.createElement('div');
        el.id = 'idleWarningOverlay';
        el.className = 'idle-warning-overlay';
        el.innerHTML =
          '<div class="idle-warning-card">' +
            '<div class="idle-warning-icon">⏰</div>' +
            '<h3>Kamu masih di sana?</h3>' +
            '<p>Tidak ada aktivitas cukup lama. Jika tetap diam, ujianmu akan <strong>dihapus</strong> dan harus mulai dari awal dalam:</p>' +
            '<div id="idleWarningCountdown" class="idle-warning-count">--:--</div>' +
            '<button type="button" class="btn btn-primary btn-block">Saya Masih Mengerjakan</button>' +
          '</div>';
        OverlayHost.getHost().appendChild(el);
      }
      var cd = document.getElementById('idleWarningCountdown');
      if (cd) cd.textContent = formatSecondsMMSS(remainingSec);
    },

    hideIdleWarning_: function() {
      var el = document.getElementById('idleWarningOverlay');
      if (el && el.parentNode) el.parentNode.removeChild(el);
    },

    stopAllExamTimers: function() {
      this.stopSegmentCountdown();
      if (this.batchFlushTimer) {
        clearTimeout(this.batchFlushTimer);
        this.batchFlushTimer = null;
      }
      if (this.saveRetryTimer) {
        clearTimeout(this.saveRetryTimer);
        this.saveRetryTimer = null;
      }
      if (this.idleWatchInterval) {
        clearInterval(this.idleWatchInterval);
        this.idleWatchInterval = null;
      }
      this.hideIdleWarning_();
      if (this.heartbeatInterval) {
        clearTimeout(this.heartbeatInterval);
        this.heartbeatInterval = null;
      }
      if (this.cooldownTimerInterval) {
        clearInterval(this.cooldownTimerInterval);
        this.cooldownTimerInterval = null;
      }
      var cdOv = document.getElementById('cooldownOverlay');
      if (cdOv) cdOv.classList.add('hidden');
      var toOv = document.getElementById('segmentTimeoutOverlay');
      if (toOv) toOv.classList.add('hidden');
      this.timeoutSubmitInProgress = false;
      try { if (typeof ScreenWakeLockHelper !== 'undefined') ScreenWakeLockHelper.disable(); } catch (eWlStop) {}
    },

    refreshStateFromServer: function() {
      if (!this.currentState) return;
      callServerRpc('getExamState', [AppState.sessionToken, this.currentState.ujianId])
        .then(function(res) {
          if (res && res.ok && res.examState) {
            StudentExam.applyExamStateAndRender(res.examState);
          }
        });
    },

    /* ------------------------------------------------------------------------
       LAPORKAN SOAL BERMASALAH (TANPA MEMBOCORKAN KUNCI)
       ------------------------------------------------------------------------ */
    openReportModal: function() {
      document.getElementById('reportDescInput').value = '';
      var rqm = document.getElementById('reportQuestionModal'); if (!rqm) return; rqm.classList.remove('hidden');
    },

    closeReportModal: function() {
      var rqm2 = document.getElementById('reportQuestionModal'); if (rqm2) rqm2.classList.add('hidden');
    },

    submitQuestionReport: function() {
      if (!this.currentState || !this.currentState.questions) return;
      var q = this.currentState.questions[this.currentQuestionIndex];
      if (!q) return;

      var cat = document.getElementById('reportCategorySelect').value;
      var desc = document.getElementById('reportDescInput').value.trim();

      this.closeReportModal();
      callServerRpc('reportProblematicQuestion', [AppState.sessionToken, {
        ujianId: this.currentState.ujianId,
        soalId: q.soalId,
        mataPelajaran: this.currentState.mataPelajaran || ('Segmen ' + this.currentState.segmenAktif),
        namaPaket: this.currentState.namaPaket || '-',
        kategoriMasalah: cat,
        deskripsi: desc
      }])
        .then(function(res) {
          UIToast.show((res && res.message) || 'Laporan terkirim.', 'success');
        })
        .catch(function(err) {
          UIToast.show('Gagal mengirim laporan: ' + err.message, 'danger');
        });
    }
  };
