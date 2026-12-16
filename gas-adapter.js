// ============================================================================
// FILE: gas-adapter.js
// FUNGSI: Jembatan penghubung otomatis antara GitHub Pages dan Google Apps Script
// ============================================================================

const GAS_API_URL = "https://script.google.com/macros/s/AKfycbwOyIMRmGL3OuApeLSwxHUSog9gH6-b6aw0Da7n602j9tO1ksObmh5vtGLtZPMFKLss/exec";

(function () {
  // Jika dibuka lewat link GAS asli, tetap gunakan bawaan GAS
  if (window.google && window.google.script && window.google.script.run) {
    return;
  }

  function createRunner(successHandler, failureHandler, userObject) {
    return new Proxy({}, {
      get: function (_, prop) {
        if (prop === "withSuccessHandler") {
          return function (fn) {
            return createRunner(fn, failureHandler, userObject);
          };
        }
        if (prop === "withFailureHandler") {
          return function (fn) {
            return createRunner(successHandler, fn, userObject);
          };
        }
        if (prop === "withUserObject") {
          return function (obj) {
            return createRunner(successHandler, failureHandler, obj);
          };
        }

        // Menerjemahkan panggilan google.script.run.namaFungsi(...) menjadi fetch() ke GAS
        return function () {
          const args = Array.prototype.slice.call(arguments);

          fetch(GAS_API_URL, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ fn: String(prop), args: args })
          })
            .then(function (res) {
              return res.text().then(function (text) {
                if (!res.ok) {
                  throw new Error("Koneksi server bermasalah (HTTP " + res.status + ")");
                }
                try {
                  return JSON.parse(text);
                } catch (e) {
                  throw new Error("Server tidak mengirim JSON. Pastikan URL /exec benar dan akses deployment disetel ke 'Siapa saja'.");
                }
              });
            })
            .then(function (data) {
              if (data && data.apiOk) {
                if (typeof successHandler === "function") {
                  successHandler(data.result, userObject);
                }
              } else {
                throw new Error((data && data.error) ? data.error : "Permintaan ditolak oleh server.");
              }
            })
            .catch(function (err) {
              if (typeof failureHandler === "function") {
                failureHandler(err, userObject);
              } else {
                console.error("[GAS Adapter Error]", prop, err);
              }
            });
        };
      }
    });
  }

  window.google = window.google || {};
  window.google.script = window.google.script || {};
  window.google.script.run = createRunner(null, null, null);
})();
