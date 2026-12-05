<script setup>
import Logo from "@/components/Logo.vue";
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import { useRouter, useRoute } from "vue-router";
import Icon from "@/components/Icon.vue";
import * as authApi from "@/api/auth";
import { loadSession, ui, setUi, isDark } from "@/store/app";
import { cfg, appName, baseURL } from "@/lib/config";
import { isApp, bioAvailable, hasSavedLogin, saveLogin, clearSavedLogin, requestSavedLogin } from "@/store/native";
import { askConfirm } from "@/store/dialogs";
import { t, lang, setLang } from "@/lib/i18n";

const router = useRouter();
const route = useRoute();
const user = ref("");
const pass = ref("");
const otp = ref("");
const next1 = ref("");
const next2 = ref("");
const show = ref(false);
const error = ref("");
const busy = ref(false);
const step = ref("login"); // login | otp | change
const userInput = ref(null);

const oidc = computed(() => cfg.oidcAvailable);
const pkOk = computed(() => !isApp && !!cfg.passkeyAvailable && authApi.passkeySupported());
const appBio = ref(isApp && hasSavedLogin());
// Entrar com a biometria do aparelho (chave de acesso): sem digitar usuário e senha.
// Se este aparelho já usou antes, pede sozinho ao abrir a tela, exceto logo depois de um "Sair" feito pelo usuário.
async function doBio(auto = false) {
  error.value = "";
  busy.value = true;
  try { await authApi.passkeyLoginPasswordless(); await finish(); }
  catch (e) {
    const cancelado = e && (e.name === "NotAllowedError" || e.name === "AbortError");
    if (!(auto && cancelado)) error.value = cancelado ? t("Biometria cancelada. Toque em \"Entrar com biometria\" para tentar de novo.") : (e.status === 403 ? t("Esta chave não é aceita para entrar sem senha. Entre com a senha e cadastre uma nova chave em Conta.") : t("Não foi possível entrar com a biometria. Use usuário e senha."));
  } finally { busy.value = false; }
}
// App: usuário e senha guardados no cofre do Android. A resposta (depois da biometria) chega pelo evento "labsavedlogin".
let autoSaved = false;
function onSaved(e) {
  const d = e.detail || {};
  busy.value = false;
  if (d.user) { user.value = d.user; pass.value = d.pass; autoSaved = true; void submit(); }
  else if (d.error === "invalid") { appBio.value = false; error.value = t("A biometria do aparelho mudou. Entre com a senha e ative de novo."); }
  else if (d.error === "cancel") error.value = t("Biometria cancelada. Toque em \"Entrar com biometria\" para tentar de novo.");
}
function doAppBio() { error.value = ""; busy.value = true; requestSavedLogin(); }
// depois de entrar com a senha no app, oferece guardar o login (uma vez; "Agora não" lembra a escolha)
async function offerSave() {
  try {
    if (!isApp || autoSaved || hasSavedLogin() || !bioAvailable() || localStorage.getItem("lab.bio.no") === "1") return;
    if (await askConfirm({ title: t("Entrar com biometria?"), message: t("Da próxima vez basta a biometria, sem digitar usuário e senha. A senha fica guardada só no cofre do Android, protegida pela biometria do aparelho. Dá para desligar em Conta → Segurança."), confirm: t("Ativar") })) {
      if (!saveLogin(user.value, pass.value)) error.value = t("Não foi possível guardar o login neste aparelho.");
    } else localStorage.setItem("lab.bio.no", "1");
  } catch (_e) { /* sem armazenamento: não oferece */ }
}
onMounted(() => {
  userInput.value?.focus();
  if (isApp) window.addEventListener("labsavedlogin", onSaved);
  let manual = false, usou = false;
  try { manual = sessionStorage.getItem("lab.skippk") === "1"; sessionStorage.removeItem("lab.skippk"); usou = localStorage.getItem("lab.pk") === "1"; } catch (_e) { /* sem armazenamento */ }
  if (pkOk.value && usou && !manual) void doBio(true);
  if (isApp && hasSavedLogin() && !manual) doAppBio();
});
onBeforeUnmount(() => window.removeEventListener("labsavedlogin", onSaved));

function target() {
  const n = String(route.query.next || "");
  return n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/login") ? n : "/";
}

async function finish() {
  const u = await loadSession();
  if (u) router.replace(target());
  else error.value = t("Entrou, mas não foi possível carregar a sessão.");
}

async function doPasskey() {
  try { await authApi.passkeyLogin(user.value, pass.value); await finish(); } catch (_e) { error.value = t("Não foi possível confirmar com a chave de acesso. Toque em tentar de novo."); }
}

async function submit() {
  error.value = "";
  if (!user.value || !pass.value) { error.value = t("Informe usuário e senha."); return; }
  busy.value = true;
  try {
    if (step.value === "change") {
      if (next1.value.length < (cfg.passwordMinLength || 5)) throw new Error(t("A nova senha precisa ter ao menos {n} caracteres.", { n: cfg.passwordMinLength || 5 }));
      if (next1.value !== next2.value) throw new Error(t("As duas senhas novas não são iguais."));
      await authApi.changeRequiredPassword(user.value, pass.value, next1.value, otp.value);
      pass.value = next1.value;
      await authApi.login(user.value, pass.value, otp.value);
    } else {
      await authApi.login(user.value, pass.value, otp.value);
    }
    await offerSave();
    await finish();
  } catch (e) {
    if (autoSaved && e.status === 401) { clearSavedLogin(); appBio.value = false; error.value = t("A senha mudou. Entre com a senha e ative a biometria de novo."); autoSaved = false; }
    else if (e.code === "change-password") { step.value = "change"; error.value = ""; }
    else if (e.code === "passkey") { step.value = "passkey"; error.value = ""; await doPasskey(); }
    else if (e.code === "otp") { step.value = "otp"; error.value = otp.value ? t("Código incorreto.") : ""; }
    else if (e.status === 401 || e.status === 403) error.value = step.value === "otp" ? t("Código incorreto.") : t("Usuário ou senha incorretos.");
    else error.value = e.message || t("Não foi possível entrar.");
  } finally {
    busy.value = false;
  }
}
const toggleTheme = () => setUi({ theme: isDark() ? "light" : "dark" });
</script>

<template>
  <section class="login" :aria-label="t('Entrar')">
    <svg class="lg-bg" viewBox="0 0 600 600" aria-hidden="true">
      <g fill="none" stroke-width="34">
        <circle cx="300" cy="300" r="250" stroke="var(--bar)" stroke-dasharray="52 8" opacity=".6" />
        <circle cx="300" cy="300" r="250" stroke="url(#gdB)" stroke-dasharray="52 8" stroke-dashoffset="-120" pathLength="1570" />
        <circle cx="300" cy="300" r="170" stroke="var(--bar)" opacity=".5" />
        <circle cx="300" cy="300" r="170" stroke="url(#gdA)" stroke-dasharray="620 450" />
      </g>
    </svg>
    <button class="ib lg-tema" type="button" :aria-label="t('Alternar claro e escuro')" :title="t('Alternar claro e escuro')" @click="toggleTheme"><Icon :name="isDark() ? 'sun' : 'moon'" /></button>
    <button class="ib lg-idioma" type="button" :aria-label="lang === 'en' ? 'Mudar para português' : 'Switch to English'" :title="lang === 'en' ? 'Mudar para português' : 'Switch to English'" @click="setLang(lang === 'en' ? 'pt' : 'en')">{{ lang === 'en' ? 'PT' : 'EN' }}</button>
    <div class="lg-wrap">
      <form class="lg-card" novalidate @submit.prevent="submit">
        <div class="lg-brand"><Logo :size="52" /></div>
        <h1>{{ step === "change" ? t('Escolha uma nova senha') : t('Entrar') }}</h1>
        <p class="lg-sub">{{ step === "change" ? t('Por segurança, troque a senha provisória agora.') : step === "passkey" ? t('Confirme com a sua chave de acesso (biometria, chave de segurança ou celular).') : step === "otp" ? t('Digite o código do aplicativo autenticador.') : t('Acesse seus arquivos e pendrives.') }}</p>
        <div v-if="error" class="lg-erro" role="alert"><Icon name="warning" /><span>{{ error }}</span></div>
        <label class="lg-campo"><Icon name="person" /><input ref="userInput" v-model="user" type="text" autocomplete="username" autocapitalize="off" spellcheck="false" :placeholder="t('Usuário')" :aria-label="t('Usuário')" :readonly="step !== 'login'" /></label>
        <label class="lg-campo"><Icon name="lock" /><input v-model="pass" :type="show ? 'text' : 'password'" autocomplete="current-password" :placeholder="step === 'change' ? t('Senha atual') : t('Senha')" :aria-label="t('Senha')" :readonly="step === 'otp'" />
          <button class="ib" type="button" :aria-label="show ? t('Ocultar senha') : t('Mostrar senha')" @click="show = !show"><Icon name="eye" /></button></label>
        <template v-if="step === 'change'">
          <label class="lg-campo"><Icon name="key" /><input v-model="next1" type="password" autocomplete="new-password" :placeholder="t('Nova senha')" :aria-label="t('Nova senha')" /></label>
          <label class="lg-campo"><Icon name="key" /><input v-model="next2" type="password" autocomplete="new-password" :placeholder="t('Repita a nova senha')" :aria-label="t('Repita a nova senha')" /></label>
        </template>
        <label v-if="step === 'otp'" class="lg-campo"><Icon name="shield" /><input v-model="otp" type="text" inputmode="numeric" autocomplete="one-time-code" :placeholder="t('Código de 6 dígitos')" :aria-label="t('Código de verificação')" autofocus /></label>
        <button v-if="step === 'passkey'" class="lg-btn" type="button" :disabled="busy" @click="doPasskey">{{ t('Usar a chave de acesso') }}</button>
        <button v-else class="lg-btn" type="submit" :disabled="busy">{{ busy ? t('Aguarde…') : step === "change" ? t('Salvar e entrar') : t('Entrar') }}</button>
        <button v-if="pkOk && step === 'login'" class="lg-btn lg-bio" type="button" :disabled="busy" @click="doBio(false)"><Icon name="shield" /> {{ t('Entrar com biometria') }}</button>
        <button v-if="appBio && step === 'login'" class="lg-btn lg-bio" type="button" :disabled="busy" @click="doAppBio"><Icon name="shield" /> {{ t('Entrar com biometria') }}</button>
        <a v-if="oidc && step === 'login'" class="lg-alt" :href="baseURL + 'api/auth/oidc/login'">{{ cfg.oidcLoginButtonText || t('Entrar com SSO') }}</a>
      </form>
      <div class="lg-rodape">{{ appName }} {{ cfg.version ? "· " + cfg.version : "" }} · base Filebrowser Quantum</div>
    </div>
  </section>
</template>
