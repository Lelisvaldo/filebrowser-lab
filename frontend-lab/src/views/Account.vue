<script setup>
import { t as tr } from "@/lib/i18n";
import { ref, computed, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import Icon from "@/components/Icon.vue";
import * as authApi from "@/api/auth";
import * as filesApi from "@/api/files";
import { hideStatus, app, page, toast, toastError, can } from "@/store/app";
import { askText, askConfirm, showInfo } from "@/store/dialogs";
import { passwordHeaders } from "@/lib/confirmPassword";
import { date } from "@/lib/format";
import { cfg } from "@/lib/config";
import QrCode from "@/components/QrCode.vue";
import { openShare } from "@/store/shareDlg";
import { isApp, getLock, setLock, changeServer, hasSavedLogin, clearSavedLogin } from "@/store/native";

const route = useRoute();
const router = useRouter();
const origin = window.location.origin;
const lockOn = ref(getLock());
const bioSaved = ref(hasSavedLogin());
const bioOff = () => { clearSavedLogin(); bioSaved.value = false; try { localStorage.removeItem("lab.bio.no"); } catch (_e) { /* ok */ } };
const toggleLock = (on) => { setLock(on); lockOn.value = on; };
// chaves de API e links só existem para quem tem a permissão (o servidor responde 403 para os outros)
const allTabs = [["perfil", "Perfil", "person"], ["seguranca", "Segurança", "shield"], ["chaves", "Chaves de API", "key", "api"], ["links", "Links compartilhados", "link", "share"]];
const tabs = computed(() => allTabs.filter((t) => !t[3] || can(t[3])).map((t) => t.slice(0, 3)));
const tab = computed(() => { const id = route.params.tab || "perfil"; return tabs.value.some((t) => t[0] === id) ? id : "perfil"; });
onMounted(() => { hideStatus(); page.title = "Minha conta"; });

// senha
const cur = ref(""); const n1 = ref(""); const n2 = ref(""); const busy = ref(false);
async function changePassword() {
  if (n1.value.length < (cfg.passwordMinLength || 5)) return toast(tr("A nova senha precisa ter ao menos {n} caracteres.", { n: cfg.passwordMinLength || 5 }), "err");
  if (n1.value !== n2.value) return toast("As duas senhas novas não são iguais.", "err");
  busy.value = true;
  try {
    await authApi.updateUser(app.user.username, ["password"], { password: n1.value }, { "X-Password": encodeURIComponent(cur.value) });
    toast("Senha alterada.");
    cur.value = n1.value = n2.value = "";
  } catch (e) { toastError(e); } finally { busy.value = false; }
}

// chaves de acesso (passkey)
const pkOn = !!cfg.passkeyAvailable && authApi.passkeySupported();
const pkPass = ref("");
const pks = ref([]);
async function pkLoad() { if (pkOn) { try { pks.value = await authApi.passkeyList(); } catch (_e) { pks.value = []; } } }
onMounted(pkLoad);
async function pkAdd() {
  const name = await askText({ title: "Nova chave de acesso", label: "Nome (ex.: celular, notebook)", value: "Meu aparelho", confirm: "Continuar" });
  if (!name) return;
  try { await authApi.passkeyRegister(name, pkPass.value); toast("Chave de acesso cadastrada."); pkPass.value = ""; await pkLoad(); } catch (e) { toastError(e); }
}
async function pkDel(c) {
  if (!(await askConfirm({ title: "Remover chave de acesso", message: tr('"{name}" deixará de funcionar.', { name: c.name }), confirm: "Remover", danger: true }))) return;
  try { await authApi.passkeyDelete(c.id, pkPass.value); toast("Removida."); await pkLoad(); } catch (e) { toastError(e); }
}

// 2FA
const otpUrl = ref(""); const otpCode = ref(""); const otpPass = ref(""); const otpBusy = ref(false);
async function otpOff() {
  if (!(await askConfirm({ title: "Desativar verificação em duas etapas", message: "O login voltará a pedir só a senha. Você pode ativar de novo quando quiser.", confirm: "Desativar", danger: true }))) return;
  otpBusy.value = true;
  try {
    await authApi.updateUser(app.user.username, ["otpEnabled"], { otpEnabled: false }, { "X-Password": encodeURIComponent(otpPass.value) });
    toast("Verificação em duas etapas desativada.");
    otpUrl.value = otpCode.value = otpPass.value = "";
    app.user = await authApi.me();
  } catch (e) { toastError(e); } finally { otpBusy.value = false; }
}
async function otpStart() {
  otpBusy.value = true;
  try { const r = await authApi.otpGenerate(app.user.username, otpPass.value); otpUrl.value = r.url; } catch (e) { toastError(e); } finally { otpBusy.value = false; }
}
async function otpFinish() {
  try {
    await authApi.otpVerify(app.user.username, otpPass.value, otpCode.value);
    toast("Verificação em duas etapas ativada.");
    otpUrl.value = otpCode.value = otpPass.value = "";
    app.user = await authApi.me();
  } catch (e) { toastError(e); }
}

// chaves
const keys = ref(null);
async function loadKeys() { if (!can("api")) { keys.value = []; return; } try { const r = await authApi.listApiKeys(); keys.value = Array.isArray(r) ? r : Object.values(r || {}); } catch (e) { keys.value = []; if (e.status !== 404 && e.status !== 403) toastError(e); } }
async function newKey() {
  const name = await askText({ title: "Nova chave de API", label: "Nome da chave", confirm: "Criar" });
  if (!name) return;
  try { await authApi.createApiKey({ name, days: 30 }); toast("Chave criada."); await loadKeys(); } catch (e) { toastError(e); }
}
async function delKey(k) {
  if (!(await askConfirm({ title: "Apagar chave", message: tr('A chave "{name}" deixará de funcionar.', { name: k.name }), confirm: "Apagar", danger: true }))) return;
  try { await authApi.deleteApiKey(k.name); await loadKeys(); } catch (e) { toastError(e); }
}
async function showKey(k) { await showInfo({ title: k.name, message: k.token || "(sem token)", confirm: "Fechar" }); }

// links
const links = ref(null);
async function loadLinks() { if (!can("share")) { links.value = []; return; } try { links.value = await filesApi.shares(); } catch (e) { links.value = []; if (e.status !== 403) toastError(e); } }
async function delLink(l) {
  if (!(await askConfirm({ title: "Remover link", message: "Quem tem o link perderá o acesso.", confirm: "Remover", danger: true }))) return;
  try { await filesApi.deleteShare(l.hash); await loadLinks(); } catch (e) { toastError(e); }
}
async function editLink(l) { await openShare(l.source, { name: String(l.path).split("/").filter(Boolean).pop() || l.source, path: l.path, type: l.isDir ? "directory" : "file" }, l); await loadLinks(); }
async function copy(url) { try { await navigator.clipboard.writeText(url); toast("Link copiado."); } catch (_e) { await showInfo({ title: "Link", message: url, confirm: "Fechar" }); } }

onMounted(() => { void loadKeys(); void loadLinks(); });
</script>

<template>
  <div class="page">
    <div class="wrap">
      <div class="phead"><div class="ph-t hue h-cyan"><span class="ph-ico"><Icon name="person" /></span><h1>{{ tr('Minha conta') }}</h1></div><div class="crumbs"><span>{{ app.user.username }}</span></div></div>
      <div class="tabs icotabs" role="tablist"><button v-for="[id, l, ic] in tabs" :key="id" role="tab" :aria-selected="tab === id" :title="tr(l)" :aria-label="tr(l)" @click="router.push('/ajustes/' + id)"><Icon :name="ic" /><span class="tl">{{ tr(l) }}</span></button></div>

      <section v-if="tab === 'perfil'" class="card">
        <h2>{{ tr('Trocar senha') }}</h2>
        <form class="form" @submit.prevent="changePassword">
          <label>{{ tr('Senha atual') }}<input v-model="cur" type="password" autocomplete="current-password" /></label>
          <label>{{ tr('Nova senha') }}<input v-model="n1" type="password" autocomplete="new-password" /></label>
          <label>{{ tr('Repita a nova senha') }}<input v-model="n2" type="password" autocomplete="new-password" /></label>
          <button class="btn pri" :disabled="busy || !cur || !n1">{{ tr('Alterar senha') }}</button>
        </form>
      </section>

      <section v-else-if="tab === 'seguranca'" class="card segcard">
        <div v-if="isApp" class="appbox">
          <div class="ch"><span class="chi"><Icon name="lock" /></span><div class="cht"><b>{{ tr('App Android') }}</b><small>{{ tr('Bloqueio ao abrir e servidor') }}</small></div></div>
          <label class="applock"><input type="checkbox" :checked="lockOn" @change="toggleLock($event.target.checked)" /> {{ tr('Pedir biometria ou PIN ao abrir o app') }}</label>
          <button v-if="bioSaved" class="btn" type="button" @click="bioOff">{{ tr('Desligar a entrada com biometria (apagar a senha guardada)') }}</button>
          <small v-else class="meta">{{ tr('Entrada com biometria desligada. Para ativar, saia e entre de novo com a senha: o app pergunta.') }}</small>
          <button class="btn" type="button" @click="changeServer">{{ tr('Trocar o endereço do servidor') }}</button>
        </div>
        <div class="ch"><span class="chi"><Icon name="shield" /></span><div class="cht"><b>{{ tr('Verificação em duas etapas') }}</b><small>{{ tr('Aplicativo autenticador') }}</small></div><span class="stchip" :class="app.user.otpEnabled ? 'ok' : 'off'"><Icon :name="app.user.otpEnabled ? 'tick' : 'dismiss'" />{{ app.user.otpEnabled ? "Ativada" : "Desativada" }}</span></div>
        <form class="sec-form" @submit.prevent="otpStart">
          <div class="pwf"><Icon name="lock" /><input v-model="otpPass" type="password" autocomplete="current-password" :placeholder="tr('Sua senha')" :aria-label="tr('Sua senha')" /></div>
          <div class="acts">
            <button class="btn pri" type="submit" :disabled="!otpPass || otpBusy"><Icon name="shield" /><span>{{ app.user.otpEnabled ? "Gerar novo código" : "Ativar" }}</span></button>
            <button v-if="app.user.otpEnabled" class="btn danger sq" type="button" :title="tr('Desativar verificação em duas etapas')" :aria-label="tr('Desativar verificação em duas etapas')" :disabled="!otpPass || otpBusy" @click="otpOff"><Icon name="dismiss" /></button>
          </div>
        </form>
        <form v-if="otpUrl" class="qrbox" @submit.prevent="otpFinish">
          <QrCode :text="otpUrl" />
          <p class="hint c">{{ tr('Leia o QR code no aplicativo autenticador (Google Authenticator, Aegis…).') }}</p>
          <div class="pwf codef"><Icon name="key" /><input v-model="otpCode" inputmode="numeric" autocomplete="one-time-code" :placeholder="tr('Código de 6 dígitos')" :aria-label="tr('Código de 6 dígitos')" /><button class="btn pri sq" type="submit" :title="tr('Confirmar')" :aria-label="tr('Confirmar')" :disabled="!otpCode || otpBusy"><Icon name="tick" /></button></div>
          <div class="acts c"><button class="btn sq" type="button" :title="tr('Copiar o link do código')" :aria-label="tr('Copiar o link do código')" @click="copy(otpUrl)"><Icon name="copy" /></button><button class="btn sq" type="button" :title="tr('Cancelar')" :aria-label="tr('Cancelar')" @click="otpUrl = otpCode = ''"><Icon name="dismiss" /></button></div>
        </form>
        <div v-if="pkOn" class="pk-sec">
        <h2>{{ tr('Chave de acesso (passkey)') }}</h2>
        <p class="meta">{{ tr('Entrar só com a biometria do aparelho (rosto, digital ou PIN), sem digitar usuário e senha. Cadastre uma chave em cada aparelho. Chaves cadastradas antes de 11/11/2026 só servem como segundo fator: cadastre uma nova para entrar sem senha.') }}</p>
        <div v-if="pks.length" class="tbl">
          <div v-for="c in pks" :key="c.id" class="trow"><div class="main"><b>{{ c.name }}</b><small>{{ tr('criada') }} {{ c.createdAt ? date(new Date(c.createdAt * 1000).toISOString()) : "" }}</small></div><button class="ib" :title="tr('Remover')" :aria-label="tr('Remover chave')" @click="pkDel(c)"><Icon name="trash" /></button></div>
        </div>
        <div class="form"><label v-if="pks.length">{{ tr('Sua senha (para alterar)') }}<input v-model="pkPass" type="password" autocomplete="current-password" /></label>
          <button class="btn" type="button" @click="pkAdd"><Icon name="key" /><span>{{ tr('Cadastrar chave de acesso') }}</span></button></div>
        </div>
      </section>

      <section v-else-if="tab === 'chaves'" class="card">
        <div class="cardhead"><h2>{{ tr('Chaves de API') }}</h2><button class="btn" @click="newKey" :title="tr('Nova chave')" :aria-label="tr('Nova chave')"><Icon name="plus" /><span class="lbl">{{ tr('Nova chave') }}</span></button></div>
        <div v-if="keys === null" class="vazio">{{ tr('Carregando…') }}</div>
        <div v-else-if="!keys.length" class="vazio">{{ tr('Nenhuma chave criada.') }}</div>
        <div v-else class="tbl">
          <div v-for="k in keys" :key="k.name" class="trow">
            <div class="main"><b>{{ k.name }}</b><small v-if="k.expiresAt">{{ tr('expira em') }} {{ date(new Date(k.expiresAt * 1000).toISOString()) }}</small></div>
            <button class="ib" :title="tr('Ver chave')" :aria-label="tr('Ver chave')" @click="showKey(k)"><Icon name="eye" /></button>
            <button class="ib" :title="tr('Apagar')" :aria-label="tr('Apagar')" @click="delKey(k)"><Icon name="trash" /></button>
          </div>
        </div>
      </section>

      <section v-else class="card">
        <h2>{{ tr('Links compartilhados') }}</h2>
        <div v-if="links === null" class="vazio">{{ tr('Carregando…') }}</div>
        <div v-else-if="!links.length" class="vazio">{{ tr('Você ainda não compartilhou nada. Use “Compartilhar” em um arquivo ou pasta.') }}</div>
        <div v-else class="tbl">
          <div v-for="l in links" :key="l.hash" class="trow">
            <div class="main"><b>{{ String(l.path).split("/").filter(Boolean).pop() || l.source }}</b><small>{{ l.source }} · {{ l.expire ? "expira " + date(new Date(l.expire * 1000).toISOString()) : "sem validade" }}</small></div>
            <button class="ib" :title="tr('Copiar link')" :aria-label="tr('Copiar link')" @click="copy(l.shareURL || origin + '/public/share/' + l.hash)"><Icon name="link" /></button>
            <button class="ib" :title="tr('Editar opções')" :aria-label="tr('Editar opções')" @click="editLink(l)"><Icon name="edit" /></button>
            <button class="ib" :title="tr('Remover')" :aria-label="tr('Remover')" @click="delLink(l)"><Icon name="trash" /></button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
