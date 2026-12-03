/**
 * Direct Messages versi design system internal (fresh).
 * Dua panel: daftar percakapan + thread pesan, dengan lampiran dan polling.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Send, Paperclip, FileText, Download, Search, X, CheckCheck, Check, ArrowLeft, MessageSquarePlus } from "lucide-react";
import { api } from "../api.js";
import { usePolling } from "../lib/usePolling.js";
import { showError } from "../utils/alert.js";
import { inspectUpload, isRejectionMessage } from "../utils/fileGuard.js";
import { TButton, TAvatar, TEmpty, TTag } from "./kit.jsx";

const jam = (v) => (v ? new Date(v).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "");
const tgl = (v) =>
  v ? new Date(v).toLocaleDateString("id-ID", { day: "numeric", month: "short" }) : "";

export default function MessagesPage({ t, currentUser, openConversationId, onConversationOpened }) {
  const [convs, setConvs] = useState([]);
  const [aktif, setAktif] = useState(null);
  const [messages, setMessages] = useState([]);
  const [teks, setTeks] = useState("");
  const [kecil, setKecil] = useState(() => (typeof window !== "undefined" ? window.innerWidth < 900 : false));

  useEffect(() => {
    const onResize = () => setKecil(window.innerWidth < 900);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const [cari, setCari] = useState("");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [modalBaru, setModalBaru] = useState(false);
  const [semuaAnggota, setSemuaAnggota] = useState([]);
  const [loadingAnggota, setLoadingAnggota] = useState(false);
  const [cariAnggota, setCariAnggota] = useState("");
  const [creatingId, setCreatingId] = useState(null);
  const endRef = useRef(null);

  async function muatPercakapan() {
    try {
      const data = await api.getDMConversations();
      setConvs(data || []);
      // Di layar kecil mulai dari daftar percakapan, bukan langsung membuka thread.
      setAktif((prev) => prev || (typeof window !== "undefined" && window.innerWidth < 900 ? null : (data && data[0]) || null));
    } catch (e) {
      showError("Gagal memuat percakapan: " + e.message);
    } finally {
      setLoading(false);
    }
  }

  async function muatPesan(convId) {
    if (!convId) return;
    try {
      const data = await api.getDMMessages(convId);
      setMessages(Array.isArray(data) ? data : []);
    } catch {
      /* abaikan */
    }
  }

  useEffect(() => {
    muatPercakapan();
  }, []);

  // Dari pencarian anggota / popup pesan: langsung buka percakapan yang diminta.
  // Percakapan yang baru dibuat belum ada di `convs` bila halaman ini sudah
  // terbuka sebelumnya (BUG-04), jadi muat ulang daftar sekali untuk id itu.
  const sudahDimuatUlangUntuk = useRef(null);
  useEffect(() => {
    if (!openConversationId || loading) return;
    const target = convs.find((c) => String(c.id) === String(openConversationId));
    if (target) {
      setAktif(target);
      onConversationOpened?.();
    } else if (sudahDimuatUlangUntuk.current !== openConversationId) {
      sudahDimuatUlangUntuk.current = openConversationId;
      muatPercakapan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openConversationId, convs, loading]);

  useEffect(() => {
    if (aktif) muatPesan(aktif.id);
  }, [aktif?.id]);
  usePolling(() => (aktif ? muatPesan(aktif.id) : null), 5000, { aktif: !!aktif });

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function kirim() {
    if (!aktif || (!teks.trim() && !file)) return;
    try {
      setBusy(true);
      if (file) {
        await api.sendDMAttachment(aktif.id, file, teks.trim());
        setFile(null);
      } else {
        await api.sendDMMessage({ conversation_id: aktif.id, message: teks });
      }
      setTeks("");
      await muatPesan(aktif.id);
      await muatPercakapan();
    } catch (e) {
      if (isRejectionMessage(e.message)) showError(e.message);
      else showError("Gagal mengirim: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  async function pilihBerkas(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    const cek = inspectUpload(f);
    if (cek.suspicious) {
      await showError(cek.reason);
      e.target.value = "";
      return;
    }
    setFile(f);
  }

  const terfilter = useMemo(
    () =>
      convs.filter((c) =>
        !cari.trim() ? true : String(c.participant_name || "").toLowerCase().includes(cari.toLowerCase())
      ),
    [convs, cari]
  );

  async function bukaModalBaru() {
    setModalBaru(true);
    setCariAnggota("");
    if (semuaAnggota.length > 0) return;
    try {
      setLoadingAnggota(true);
      const list = await api.members();
      const aktifInternal = (Array.isArray(list) ? list : []).filter(
        (m) =>
          String(m.id) !== String(currentUser?.id) &&
          Number(m.is_active ?? 1) === 1 &&
          Number(m.is_external ?? 0) === 0 &&
          Number(m.is_bot ?? 0) === 0
      );
      aktifInternal.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "id"));
      setSemuaAnggota(aktifInternal);
    } catch (e) {
      showError("Gagal memuat daftar anggota: " + e.message);
    } finally {
      setLoadingAnggota(false);
    }
  }

  const sudahPernahChatIds = useMemo(
    () => new Set(convs.map((c) => String(c.participant_id))),
    [convs]
  );

  const kandidatBaru = useMemo(() => {
    const q = cariAnggota.trim().toLowerCase();
    return semuaAnggota.filter((m) => {
      const belumChat = !sudahPernahChatIds.has(String(m.id));
      // Secara default tampilkan anggota yang belum pernah di-chat;
      // jika user mengetik pencarian, tampilkan semua yang cocok agar mudah ditemukan.
      if (!q && !belumChat) return false;
      if (!q) return true;
      return (
        String(m.name || "").toLowerCase().includes(q) ||
        String(m.short || "").toLowerCase().includes(q) ||
        String(m.division_name || m.division || "").toLowerCase().includes(q) ||
        String(m.jabatan || "").toLowerCase().includes(q)
      );
    });
  }, [semuaAnggota, sudahPernahChatIds, cariAnggota]);

  async function mulaiChatDengan(member) {
    try {
      setCreatingId(member.id);
      const res = await api.createDMConversation({ participant_id: member.id });
      const data = await api.getDMConversations();
      const list = data || [];
      setConvs(list);
      const target =
        list.find((c) => String(c.id) === String(res?.id)) ||
        list.find((c) => String(c.participant_id) === String(member.id)) || {
          id: res?.id,
          participant_id: member.id,
          participant_name: member.name,
          participant_short: member.short,
          unread_count: 0,
        };
      setAktif(target);
      setModalBaru(false);
    } catch (e) {
      showError("Gagal memulai chat: " + e.message);
    } finally {
      setCreatingId(null);
    }
  }

  if (loading) {
    return <div style={{ padding: 24, fontSize: 13, color: t.textMuted }}>Memuat pesan…</div>;
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: kecil ? "1fr" : "300px minmax(0,1fr)", height: "100%", minHeight: 0 }}>
      {/* daftar percakapan */}
      <div style={{
        borderRight: kecil ? "none" : `1px solid ${t.border}`, background: t.card,
        display: kecil && aktif ? "none" : "flex", flexDirection: "column", minHeight: 0,
      }}>
        <div style={{ padding: 14, borderBottom: `1px solid ${t.border}` }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: t.text }}>Direct Messages</div>
            <TButton
              t={t}
              size="sm"
              variant="primary"
              icon={<MessageSquarePlus size={13} />}
              onClick={bukaModalBaru}
              title="Mulai chat dengan anggota baru"
            >
              Chat Baru
            </TButton>
          </div>
          <div style={{
            display: "flex", alignItems: "center", gap: 8, height: 36, padding: "0 10px",
            borderRadius: t.radius.sm, background: t.subtle, border: `1px solid ${t.border}`,
          }}>
            <Search size={14} color={t.textMuted} />
            <input
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder="Cari percakapan…"
              style={{ border: 0, outline: "none", background: "transparent", color: t.text, fontSize: 12.5, width: "100%", fontFamily: t.font }}
            />
          </div>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
          {terfilter.length === 0 && (
            <div style={{ padding: 16, textAlign: "center" }}>
              <TEmpty t={t} title="Belum ada percakapan" hint="Klik tombol Chat Baru untuk mulai mengobrol dengan rekan tim." />
              <div style={{ marginTop: 10 }}>
                <TButton t={t} size="sm" variant="primary" icon={<MessageSquarePlus size={13} />} onClick={bukaModalBaru}>
                  Mulai Chat Baru
                </TButton>
              </div>
            </div>
          )}
          {terfilter.map((c) => {
            const on = c.id === aktif?.id;
            return (
              <button
                key={c.id}
                onClick={() => setAktif(c)}
                style={{
                  width: "100%", display: "flex", alignItems: "center", gap: 9, padding: "9px 10px",
                  borderRadius: t.radius.md, border: 0, cursor: "pointer", textAlign: "left",
                  background: on ? t.accentSoft : "transparent", fontFamily: t.font,
                }}>
                <TAvatar t={t} name={c.participant_name || "?"} size={32} />
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{
                      fontSize: 12.5, fontWeight: on ? 700 : 600,
                      color: on ? t.accent : t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                    }}>
                      {c.participant_name}
                    </span>
                    {c.unread_count > 0 && (
                      <span style={{
                        marginLeft: "auto", minWidth: 18, height: 18, padding: "0 5px", borderRadius: 999,
                        background: t.danger, color: "#fff", fontSize: 10, fontWeight: 700,
                        display: "grid", placeItems: "center",
                      }}>
                        {c.unread_count}
                      </span>
                    )}
                  </span>
                  <span style={{
                    display: "block", fontSize: 11, color: t.textMuted, overflow: "hidden",
                    textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}>
                    {c.last_message || "Belum ada pesan"} · {jam(c.last_message_at || c.created_at)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* thread */}
      <div style={{
        display: kecil && !aktif ? "none" : "flex", flexDirection: "column",
        minHeight: 0, background: t.page,
      }}>
        {!aktif ? (
          <div style={{ flex: 1, display: "grid", placeItems: "center" }}>
            <TEmpty t={t} title="Pilih percakapan" hint="Pesan akan tampil di sini." />
          </div>
        ) : (
          <>
            <div style={{
              display: "flex", alignItems: "center", gap: 10, padding: "12px 18px",
              background: t.card, borderBottom: `1px solid ${t.border}`,
            }}>
              {kecil && (
                <button
                  onClick={() => setAktif(null)}
                  title="Kembali"
                  style={{
                    width: 34, height: 34, display: "grid", placeItems: "center",
                    background: "transparent", border: 0, cursor: "pointer", color: t.textSecondary,
                  }}>
                  <ArrowLeft size={18} />
                </button>
              )}
              <TAvatar t={t} name={aktif.participant_name || "?"} size={32} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>{aktif.participant_name}</div>
                <div style={{ fontSize: 11, color: t.textMuted }}>
                  {aktif.participant_short ? `@${aktif.participant_short}` : "Percakapan langsung"}
                </div>
              </div>
              <span style={{ marginLeft: "auto" }}>
                <TTag t={t} tone="brand">{messages.length} pesan</TTag>
              </span>
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: 18, display: "grid", gap: 10, alignContent: "start" }}>
              {messages.length === 0 && (
                <div style={{ fontSize: 12, color: t.textMuted }}>Belum ada pesan. Mulai percakapan di bawah.</div>
              )}
              {messages.map((m, i) => {
                const sendiri = String(m.sender_id) === String(currentUser?.id);
                const sebaris = i > 0 && String(messages[i - 1]?.sender_id) === String(m.sender_id);
                return (
                  <div
                    key={m.id}
                    style={{
                      display: "flex",
                      justifyContent: sendiri ? "flex-end" : "flex-start",
                      marginTop: sebaris ? -6 : 0,
                    }}>
                    <div style={{ maxWidth: "72%", minWidth: 0 }}>
                      <div style={{
                        padding: "8px 12px", borderRadius: sendiri ? "12px 12px 4px 12px" : "12px 12px 12px 4px",
                        background: sendiri ? t.accent : t.card,
                        color: sendiri ? t.onAccent : t.text,
                        border: sendiri ? "none" : `1px solid ${t.border}`,
                        fontSize: 12.5, lineHeight: 1.55, whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere", wordBreak: "break-word",
                      }}>
                        {m.attachment_name && (
                          <div style={{ marginBottom: m.message ? 8 : 0 }}>
                            {String(m.attachment_mime || "").startsWith("image/") ? (
                              <a href={api.dmAttachmentUrl(m.id)} target="_blank" rel="noreferrer">
                                <img
                                  src={api.dmAttachmentUrl(m.id)}
                                  alt={m.attachment_original || "gambar"}
                                  style={{ maxWidth: 220, maxHeight: 200, borderRadius: 8, display: "block" }}
                                />
                              </a>
                            ) : (
                              <a
                                href={api.dmAttachmentUrl(m.id)}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  display: "flex", alignItems: "center", gap: 8, padding: "6px 8px",
                                  borderRadius: 8, textDecoration: "none",
                                  background: sendiri ? "rgba(255,255,255,.16)" : t.subtle,
                                  border: `1px solid ${sendiri ? "rgba(255,255,255,.28)" : t.border}`,
                                  color: sendiri ? t.onAccent : t.text,
                                }}>
                                <FileText size={14} style={{ flex: "none" }} />
                                <span
                                  title={m.attachment_original || "berkas"}
                                  style={{ minWidth: 0, flex: 1, fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {m.attachment_original || "berkas"}
                                </span>
                                <Download size={13} style={{ flex: "none" }} />
                              </a>
                            )}
                          </div>
                        )}
                        {m.message}
                      </div>
                      <div style={{
                        display: "flex", alignItems: "center", gap: 4, marginTop: 3,
                        justifyContent: sendiri ? "flex-end" : "flex-start",
                        fontSize: 10, color: t.textMuted,
                      }}>
                        {jam(m.created_at)}
                        {sendiri && (m.read_at || m.delivered_at
                          ? <CheckCheck size={12} color={m.read_at ? t.accent : t.textMuted} />
                          : <Check size={12} color={t.textMuted} />)}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>

            <div style={{ borderTop: `1px solid ${t.border}`, background: t.card, padding: 12 }}>
              {file && (
                <div style={{
                  display: "flex", alignItems: "center", gap: 8, marginBottom: 8, padding: "6px 10px",
                  borderRadius: t.radius.sm, background: t.subtle, border: `1px solid ${t.border}`,
                }}>
                  <FileText size={13} color={t.accent} />
                  <span style={{ fontSize: 11.5, color: t.text, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {file.name}
                  </span>
                  <button onClick={() => setFile(null)} style={{ background: "transparent", border: 0, color: t.textMuted, cursor: "pointer" }}>
                    <X size={13} />
                  </button>
                </div>
              )}
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <label style={{ cursor: "pointer", display: "inline-flex" }}>
                  <input type="file" style={{ display: "none" }} onChange={pilihBerkas} />
                  <span style={{
                    width: 36, height: 36, display: "grid", placeItems: "center",
                    borderRadius: t.radius.sm, border: `1px solid ${t.border}`, color: t.textMuted,
                  }}>
                    <Paperclip size={15} />
                  </span>
                </label>
                <input
                  value={teks}
                  onChange={(e) => setTeks(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      kirim();
                    }
                  }}
                  placeholder="Tulis pesan…"
                  style={{
                    flex: 1, height: 38, padding: "0 12px", borderRadius: t.radius.md,
                    border: `1px solid ${t.border}`, background: t.subtle, color: t.text,
                    fontSize: 12.5, fontFamily: t.font, outline: "none",
                  }}
                />
                <TButton t={t} variant="primary" size="sm" disabled={busy || (!teks.trim() && !file)} onClick={kirim} icon={<Send size={13} />}>
                  Kirim
                </TButton>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Modal Tambah Chat (anggota baru yang belum pernah di-chat) */}
      {modalBaru && (
        <div
          onClick={() => setModalBaru(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9990,
            background: "rgba(15, 23, 42, 0.48)",
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 420,
              maxHeight: "80vh",
              display: "flex",
              flexDirection: "column",
              borderRadius: t.radius.lg || 14,
              background: t.card,
              border: `1px solid ${t.border}`,
              boxShadow: "0 20px 50px rgba(15,23,42,0.28)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 16px",
                borderBottom: `1px solid ${t.border}`,
              }}
            >
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: t.text }}>Mulai Chat Baru</div>
                <div style={{ fontSize: 11.5, color: t.textMuted, marginTop: 2 }}>
                  Pilih anggota yang belum pernah diajak chat
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalBaru(false)}
                aria-label="Tutup"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  border: 0,
                  background: t.subtle,
                  color: t.textSecondary,
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                }}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ padding: "10px 14px", borderBottom: `1px solid ${t.border}` }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  height: 36,
                  padding: "0 10px",
                  borderRadius: t.radius.sm,
                  background: t.subtle,
                  border: `1px solid ${t.border}`,
                }}
              >
                <Search size={14} color={t.textMuted} />
                <input
                  autoFocus
                  value={cariAnggota}
                  onChange={(e) => setCariAnggota(e.target.value)}
                  placeholder="Cari nama, jabatan, atau divisi…"
                  style={{
                    border: 0,
                    outline: "none",
                    background: "transparent",
                    color: t.text,
                    fontSize: 12.5,
                    width: "100%",
                    fontFamily: t.font,
                  }}
                />
                {cariAnggota && (
                  <button
                    type="button"
                    onClick={() => setCariAnggota("")}
                    style={{ border: 0, background: "transparent", color: t.textMuted, cursor: "pointer", display: "grid", placeItems: "center" }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: 8, display: "flex", flexDirection: "column", gap: 2 }}>
              {loadingAnggota ? (
                <div style={{ padding: 24, textAlign: "center", fontSize: 12.5, color: t.textMuted }}>
                  Memuat daftar anggota…
                </div>
              ) : kandidatBaru.length === 0 ? (
                <div style={{ padding: 24, textAlign: "center", fontSize: 12.5, color: t.textMuted }}>
                  {cariAnggota.trim()
                    ? "Tidak ada anggota yang cocok dengan pencarian."
                    : "Semua anggota aktif sudah memiliki riwayat percakapan dengan Anda."}
                </div>
              ) : (
                kandidatBaru.map((m) => {
                  const belumPernah = !sudahPernahChatIds.has(String(m.id));
                  const sedangBuka = creatingId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={Boolean(creatingId)}
                      onClick={() => mulaiChatDengan(m)}
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "9px 10px",
                        borderRadius: t.radius.md,
                        border: 0,
                        background: "transparent",
                        cursor: creatingId ? "wait" : "pointer",
                        textAlign: "left",
                        fontFamily: t.font,
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = t.subtle)}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    >
                      <TAvatar t={t} name={m.name || "?"} size={34} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {m.name}
                        </div>
                        <div style={{ fontSize: 11.5, color: t.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {[m.jabatan, m.division_name || m.division].filter(Boolean).join(" · ") || "Anggota Tim"}
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "3px 8px",
                          borderRadius: 99,
                          background: belumPernah ? t.accentSoft : t.subtle,
                          color: belumPernah ? t.accent : t.textMuted,
                          flexShrink: 0,
                        }}
                      >
                        {sedangBuka ? "Membuka…" : belumPernah ? "Baru" : "Buka"}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
