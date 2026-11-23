import { useEffect, useRef } from "react";

/**
 * Polling yang berhenti saat tab tersembunyi.
 *
 * Sebelumnya lima tempat memanggil setInterval tanpa memedulikan
 * `document.hidden`, sehingga aplikasi tetap meminta data tiap 4–60 detik
 * walau tab ditinggal (dan me-render ulang seluruh pohon komponen).
 *
 * `fn` boleh async; error ditelan agar satu kegagalan jaringan tidak
 * mematikan interval. Saat tab kembali terlihat, data langsung diambil sekali
 * lalu interval dilanjutkan.
 */
export function usePolling(fn, ms, { aktif = true } = {}) {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!aktif || !ms) return undefined;

    let timer = null;

    const jalan = () => {
      if (document.hidden) return;
      try {
        const hasil = fnRef.current?.();
        if (hasil && typeof hasil.catch === "function") hasil.catch(() => {});
      } catch {
        /* diamkan: polling tidak boleh merusak UI */
      }
    };

    const mulai = () => {
      if (timer) return;
      timer = setInterval(jalan, ms);
    };
    const henti = () => {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    };

    const onVisibilitas = () => {
      if (document.hidden) {
        henti();
      } else {
        jalan();
        mulai();
      }
    };

    document.addEventListener("visibilitychange", onVisibilitas);
    mulai();

    return () => {
      henti();
      document.removeEventListener("visibilitychange", onVisibilitas);
    };
  }, [ms, aktif]);
}
