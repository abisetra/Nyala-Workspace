// Login sekali per peran lewat API, simpan cookie sesi ke .auth/<peran>.json.
// Skenario lalu memakai `test.use({ storageState: sesi("staff") })` sehingga
// tidak perlu login lewat form berulang-ulang (server membatasi 15 percobaan
// login per IP per 15 menit).
import { request } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { AKUN, KATA_SANDI } from "./akun-uji.mjs";

export default async function globalSetup(config) {
  const baseURL = config.projects[0].use.baseURL;
  mkdirSync(new URL("./.auth/", import.meta.url), { recursive: true });

  for (const [peran, akun] of Object.entries(AKUN)) {
    const ctx = await request.newContext({ baseURL });
    const res = await ctx.post("/api/session/login", {
      data: { email: akun.email, password: KATA_SANDI },
    });
    if (!res.ok()) {
      throw new Error(`[e2e] login ${peran} (${akun.email}) gagal: ${res.status()} ${await res.text()}`);
    }
    await ctx.storageState({ path: new URL(`./.auth/${peran}.json`, import.meta.url).pathname });
    await ctx.dispose();
  }
}
