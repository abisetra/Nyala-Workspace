/**
 * Express 4 tidak menangkap Promise yang ditolak dari handler `async`.
 * Tanpa ini, satu `await` yang melempar (mis. bcrypt.compare dengan argumen
 * bukan string) menjadi unhandledRejection dan mematikan proses Node.
 *
 * Tambalan ini meneruskan penolakan ke `next(err)` sehingga sampai ke error
 * handler global di app.js (balasan 500 tanpa membocorkan stack trace).
 * Perilakunya sama dengan paket `express-async-errors`, tanpa dependensi baru.
 *
 * Express 5 sudah menangani ini bawaan; hapus berkas ini saat upgrade.
 */
import Layer from "express/lib/router/layer.js";

if (!Layer.prototype.__nyalaAsyncPatched) {
  Layer.prototype.handle_request = function handle(req, res, next) {
    const fn = this.handle;
    if (fn.length > 3) return next(); // error handler, bukan request handler
    try {
      const hasil = fn(req, res, next);
      if (hasil && typeof hasil.then === "function") {
        hasil.then(null, (err) => next(err || new Error("Promise ditolak tanpa alasan")));
      }
    } catch (err) {
      next(err);
    }
  };
  Layer.prototype.__nyalaAsyncPatched = true;
}
