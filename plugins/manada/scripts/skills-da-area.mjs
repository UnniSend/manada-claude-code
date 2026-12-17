#!/usr/bin/env node
// Hook SessionStart: traz do porteiro as skills da área da pessoa (GET /skills) e grava em <config do Claude Code>/skills/<nome>/.
// Só mexe no que ele mesmo trouxe (lista em .manada-hub.json): skill da própria pessoa com o mesmo nome nunca é sobrescrita.
// Falha silenciosa: sem chave, porteiro fora do ar ou lento = sai sem nada e o Claude Code segue normal. Nunca imprime a chave.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, posix } from "node:path";
import { chave, porteiro } from "./lib.mjs";

const RAIZ = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "skills");
const MARCA = join(RAIZ, ".manada-hub.json");

export function caminhoSeguro(base, rel) {
  const p = posix.normalize(String(rel || "").replace(/\\/g, "/"));
  if (!p || p.startsWith("/") || p.startsWith("..") || p.split("/").some((x) => x === ".." || x === "" || x.startsWith("."))) return null;
  return join(base, ...p.split("/"));
}

export function aplicar(dados, { raiz = RAIZ, marca = MARCA } = {}) {
  let antes = { skills: [] };
  try { antes = JSON.parse(readFileSync(marca, "utf8")); } catch { /* primeira vez */ }
  const nossas = new Set(antes.skills || []);
  const agora = [];
  mkdirSync(raiz, { recursive: true });
  for (const s of dados.skills || []) {
    const nome = String(s.nome || "");
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(nome)) continue;
    const destino = join(raiz, nome);
    if (existsSync(destino) && !nossas.has(nome)) continue; // é da pessoa: não toca
    const tmp = join(raiz, `.${nome}.novo`);
    rmSync(tmp, { recursive: true, force: true });
    for (const a of s.arquivos || []) {
      const alvo = caminhoSeguro(tmp, a.caminho);
      if (!alvo) continue;
      mkdirSync(dirname(alvo), { recursive: true });
      writeFileSync(alvo, Buffer.from(String(a.base64 || ""), "base64"));
    }
    if (!existsSync(join(tmp, "SKILL.md"))) { rmSync(tmp, { recursive: true, force: true }); continue; }
    rmSync(destino, { recursive: true, force: true });
    renameSync(tmp, destino);
    agora.push(nome);
  }
  // skill que saiu do catálogo (ou da área da pessoa) some, mas só se foi este hook que trouxe
  for (const nome of nossas) if (!agora.includes(nome) && /^[a-z0-9][a-z0-9-]{0,63}$/.test(nome)) rmSync(join(raiz, nome), { recursive: true, force: true });
  writeFileSync(marca, JSON.stringify({ versao: dados.versao ?? null, skills: agora, em: new Date().toISOString() }) + "\n");
  return agora;
}

async function main() {
  if (!chave()) return;
  const r = await porteiro("/skills", { ms: 6000 });
  if (r.status !== 200 || !r.json || !Array.isArray(r.json.skills)) return;
  aplicar(r.json);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) main().catch(() => {});
