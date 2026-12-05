<script setup>
import { computed, watch, onMounted, onBeforeUnmount, ref, nextTick } from "vue";
import { useRoute, useRouter } from "vue-router";
import Icon from "@/components/Icon.vue";
import DialogHost from "@/components/DialogHost.vue";
import Toasts from "@/components/Toasts.vue";
import ShareBar from "@/components/ShareBar.vue";
import SettingsDrawer from "@/components/SettingsDrawer.vue";
import HelpDialog from "@/components/HelpDialog.vue";
import TransfersPop from "@/components/TransfersPop.vue";
import Logo from "@/components/Logo.vue";
import UsbPop from "@/components/UsbPop.vue";
import UserPop from "@/components/UserPop.vue";
import { trash, refreshTrash } from "@/store/trash";
import TransferDock from "@/components/TransferDock.vue";
import FolderTree from "@/components/FolderTree.vue";
import ShareDialog from "@/components/ShareDialog.vue";
import { isOpen, toggleOpen } from "@/lib/tree";
import { prefs, folderLook, togglePin } from "@/lib/folderPrefs";
import { isLabDrag, dropInto } from "@/store/dnd";
import { app, ui, status, setUi, page, userSources, hasUsbSource, isMobile, isDark, eject, ejecting, startUsbPolling, refreshUsb, refreshSources, doLogout } from "@/store/app";
import { visible, active, onTransferDone } from "@/store/transfers";
import { iconForSource, hueOf } from "@/lib/sourceIcons";
import { routeFor } from "@/lib/paths";
import { appName } from "@/lib/config";
import { bytes } from "@/lib/format";
import { t } from "@/lib/i18n";

const route = useRoute();
const router = useRouter();
const q = ref("");
const searchOpen = ref(false);

const logged = computed(() => !!app.user && !route.meta.public);
const activeCount = computed(() => visible().filter((t) => ["queued", "running", "paused"].includes(t.status)).length);
const usbCount = computed(() => (app.usb || []).filter((d) => d.mounted).length);
const usbOn = computed(() => app.usb !== null);

function toggleMenu() {
  if (isMobile()) setUi({ menuOpen: !ui.menuOpen });
  else setUi({ rail: !ui.rail });
}
const menuLabel = computed(() => (isMobile() ? t("Abrir menu") : ui.rail ? t("Expandir menu") : t("Recolher menu")));
// Puxar para atualizar (celular): a página não rola inteira, então o gesto nativo do navegador não dispara.
const pull = ref(0);
const pulling = ref(false);
const refreshing = ref(false);
const dropRoot = ref("");
function rootOver(n, e) { if (isLabDrag(e)) { e.preventDefault(); dropRoot.value = n; } }
async function rootDrop(n, e) { dropRoot.value = ""; if (!isLabDrag(e)) return; e.preventDefault(); await dropInto(e, n, "/"); }
let ty0 = 0;
let armed = false;
function scrolledInside(el, stop) {
  for (let n = el; n && n !== stop; n = n.parentElement) if (n.scrollTop > 0) return true;
  return false;
}
function pStart(e) {
  armed = e.touches.length === 1 && !refreshing.value && !scrolledInside(e.target, e.currentTarget) && !e.target.closest("input,textarea,.marquee,[draggable=true]");
  ty0 = armed ? e.touches[0].clientY : 0;
}
function pMove(e) {
  if (!armed) return;
  const dy = e.touches[0].clientY - ty0;
  if (dy <= 0) { pull.value = 0; pulling.value = false; return; }
  if (scrolledInside(e.target, e.currentTarget)) { armed = false; pull.value = 0; return; }
  pulling.value = true;
  pull.value = Math.min(80, dy * 0.5);
}
async function pEnd() {
  const ok = armed && pull.value >= 60;
  armed = false; pulling.value = false;
  if (!ok) { pull.value = 0; return; }
  refreshing.value = true; pull.value = 52;
  window.dispatchEvent(new CustomEvent("lab:refresh"));
  await Promise.allSettled([refreshSources(), refreshUsb()]);
  setTimeout(() => { refreshing.value = false; pull.value = 0; }, 600);
}
const userName = computed(() => (app.user && app.user.username) || "");
const initial = computed(() => (userName.value[0] || "?").toUpperCase());
async function sair() { setUi({ menuOpen: false }); await doLogout(true); void router.replace("/login"); }

watch(() => route.fullPath, () => { if (ui.menuOpen) setUi({ menuOpen: false }); });
watch(() => route.name, (n) => { if (n === "home") page.title = ""; });

function toggleSearch() {
  if (!isMobile()) { document.getElementById("busca")?.focus(); return; }
  searchOpen.value = !searchOpen.value;
  if (searchOpen.value) nextTick(() => document.getElementById("busca")?.focus());
}

function runSearch() {
  const v = q.value.trim();
  if (v.length < 2) return;
  const src = route.name === "browse" ? route.params.source : undefined;
  router.push({ name: "search", query: { q: v, ...(src ? { source: src } : {}) } });
  searchOpen.value = false;
}

function onKey(e) {
  if (e.key === "?" && !/input|textarea|select/i.test(document.activeElement?.tagName || "") && !document.activeElement?.isContentEditable && app.user) { e.preventDefault(); setUi({ helpOpen: true }); return; }
  if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement?.tagName || "") && !document.activeElement?.isContentEditable) {
    e.preventDefault();
    searchOpen.value = true;
    document.getElementById("busca")?.focus();
  }
}
function onExpired() { router.replace({ name: "login", query: { next: route.fullPath } }); }

let off = null;
onMounted(() => {
  void refreshTrash();
  window.addEventListener("keydown", onKey);
  window.addEventListener("lab:session-expired", onExpired);
  startUsbPolling();
  off = onTransferDone(() => { void refreshSources(); });
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKey);
  window.removeEventListener("lab:session-expired", onExpired);
  off && off();
});
watch(() => app.user, (u) => { if (u) { startUsbPolling(); void refreshUsb(); } });

const sidePath = (name) => routeFor(name, "/");
const usbPct = (d) => (d.size && d.free != null ? Math.min(100, Math.round(((d.size - d.free) / d.size) * 100)) : 0);
const usbDir = (d) => "/" + d.name + "/";
const usbPath = (d) => routeFor("Pendrives", "/" + d.name + "/");
</script>

<template>
  <svg width="0" height="0" style="position: absolute" aria-hidden="true">
    <defs>
      <linearGradient id="gdA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0bc7d3" /><stop offset=".55" stop-color="#7a76d4" /><stop offset="1" stop-color="#f31ed2" /></linearGradient>
      <linearGradient id="gdB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#00c6cf" /><stop offset="1" stop-color="#065e9e" /></linearGradient>
      <linearGradient id="gdC" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9630" /><stop offset="1" stop-color="#ff1bca" /></linearGradient>
    </defs>
  </svg>

  <div v-if="!app.ready" class="splash"><Icon name="hdd" /></div>
  <router-view v-else-if="!logged" />
  <template v-else>
    <div class="app">
      <header class="top">
        <router-link class="brandcell" to="/" :title="t('Início')" :aria-label="t('Início')"><Logo :size="46" /></router-link>
        <div class="navbar">
          <button class="ib" :aria-label="menuLabel" :title="menuLabel" @click="toggleMenu"><Icon name="menu" /></button>
          <span class="crumbtop">{{ page.title }}</span>
          <span class="sp"></span>
          <form class="busca" :class="{ open: searchOpen }" role="search" @submit.prevent="runSearch">
            <button class="ib sbtn" type="button" :aria-label="t('Buscar')" :title="t('Buscar (/)')" @click="toggleSearch"><Icon name="search" /></button>
            <input id="busca" v-model="q" type="search" :placeholder="t('Buscar arquivos…')" :aria-label="t('Buscar arquivos')" autocomplete="off" @keydown.esc="searchOpen = false" />
          </form>
          <span v-if="usbOn && usbCount" class="ibw">
            <button class="ib btn-usb" type="button" :title="usbCount + t(usbCount === 1 ? ' pendrive ligado' : ' pendrives ligados')" :aria-label="t('Pendrives: ') + usbCount + t(usbCount === 1 ? ' ligado' : ' ligados')" :aria-expanded="ui.usbOpen" @click="setUi({ usbOpen: !ui.usbOpen, transfersOpen: false, userOpen: false })"><Icon name="usb" /></button>
            <span class="badge ok">{{ usbCount }}</span>
          </span>
          <span class="ibw">
            <button class="ib btn-tr" :aria-label="t('Transferências')" :title="t('Transferências')" :aria-expanded="ui.transfersOpen" @click="setUi({ transfersOpen: !ui.transfersOpen, usbOpen: false, userOpen: false })"><Icon name="transfer" /></button>
            <span v-if="activeCount" class="badge">{{ activeCount }}</span>
          </span>
                    <button class="ib avb" :aria-label="t('Conta de ') + userName" :title="userName" :aria-expanded="ui.userOpen" @click="setUi({ userOpen: !(ui.userOpen && ui.userFrom === 'top'), userFrom: 'top', usbOpen: false, transfersOpen: false })"><span class="av">{{ initial }}</span></button>
        </div>
      </header>

      <TransfersPop />
      <UsbPop />
      <UserPop />
      <TransferDock />

      <nav class="side" :aria-label="t('Locais')">
        <div class="scroll">
          <router-link class="nav" to="/" :title="t('Este servidor')" :aria-current="route.name === 'home' ? 'true' : undefined"><Icon name="server" class="hue h-blue" /><span class="t">{{ app.host || t('Este servidor') }}</span></router-link>
          <div class="grp">{{ t('Pastas') }}</div>
          <template v-for="s in userSources()" :key="s.name">
            <router-link class="nav" :class="{ dropT: dropRoot === s.name }" :to="sidePath(s.name)" :title="s.name" :aria-current="route.params.source === s.name ? 'true' : undefined"
              @dragover="rootOver(s.name, $event)" @dragleave="dropRoot = ''" @drop="rootDrop(s.name, $event)"><Icon :name="iconForSource(s.name)" :class="hueOf(s.name)" /><span class="t">{{ s.name }}</span>
              <button class="tw tw-root" type="button" :aria-label="isOpen(s.name, '/') ? t('Recolher pastas') : t('Mostrar pastas')" :aria-expanded="isOpen(s.name, '/')" @click.stop.prevent="toggleOpen(s.name, '/')"><Icon name="chev" :class="{ open: isOpen(s.name, '/') }" /></button></router-link>
            <FolderTree v-if="isOpen(s.name, '/')" :source="s.name" path="/" :depth="1" />
          </template>
          <template v-if="hasUsbSource() && usbOn">
            <div class="grp">{{ t('Pendrives') }}</div>
            <span v-for="d in app.usb.filter((x) => !x.mounted)" :key="d.uuid" class="nav usb-down" :title="d.name + t(' está desmontado: tire e espete de novo')"><Icon name="usb" /><span class="t">{{ d.name }}</span></span>
            <router-link v-for="d in app.usb.filter((x) => x.mounted)" :key="d.uuid" class="nav usb" :to="usbPath(d)" :title="d.name"
              :aria-current="route.params.source === 'Pendrives' && String(route.params.rest || '').startsWith(d.name + '/') ? 'true' : undefined">
              <Icon name="usb" />
              <span class="t"><span class="un">{{ d.name }}</span>
                <template v-if="d.size"><span class="bar ubar" :class="{ cheio: usbPct(d) >= 90 }"><i :style="{ width: usbPct(d) + '%' }"></i></span>
                <span class="us">{{ bytes(d.size - (d.free || 0)) }} {{ t('de') }} {{ bytes(d.size) }}</span></template></span>
              <span v-if="d.ejectable" class="ej" role="button" tabindex="0" :aria-label="t('Remover ') + d.name" :title="t('Remover com segurança')"
                @click.prevent.stop="eject(d)" @keydown.enter.prevent.stop="eject(d)"><Icon name="eject" /></span>
              <button class="tw tw-root" type="button" :aria-label="isOpen('Pendrives', usbDir(d)) ? t('Recolher pastas') : t('Mostrar pastas')" :aria-expanded="isOpen('Pendrives', usbDir(d))" @click.stop.prevent="toggleOpen('Pendrives', usbDir(d))"><Icon name="chev" :class="{ open: isOpen('Pendrives', usbDir(d)) }" /></button>
            </router-link>
            <FolderTree v-for="d in app.usb.filter((x) => x.mounted && isOpen('Pendrives', usbDir(x)))" :key="'t' + d.uuid" source="Pendrives" :path="usbDir(d)" :depth="1" />
            <div v-if="!app.usb.length" class="sem-usb"><Icon name="usb" /><span class="t">{{ t('Nenhum conectado') }}</span></div>
          </template>
          <template v-if="prefs.pins.length">
            <div class="grp">{{ t('Atalhos') }}</div>
            <router-link v-for="p in prefs.pins" :key="p.source + p.path" class="nav pin" :to="routeFor(p.source, p.path)" :title="p.source + p.path"><Icon :name="folderLook(p.source, p.path).icon" :class="folderLook(p.source, p.path).cls" /><span class="t">{{ p.name }}</span>
              <span class="ej" role="button" tabindex="0" :aria-label="t('Tirar do menu')" :title="t('Tirar do menu')" @click.prevent.stop="togglePin(p.source, p.path)" @keydown.enter.prevent.stop="togglePin(p.source, p.path)"><Icon name="dismiss" /></span></router-link>
          </template>
          <div class="grp">{{ t('Ferramentas') }}</div>
          <router-link class="nav" to="/limpeza" :title="t('Limpeza: o que mais ocupa espaço')" :aria-current="route.name === 'cleanup' ? 'true' : undefined"><Icon name="broom" class="hue h-yellow" /><span class="t">{{ t('Limpeza') }}</span></router-link>
        </div>
        <div class="foot">
          <router-link class="nav lixo" to="/lixeira" :title="t('Lixeira')" :aria-current="route.name === 'trash' ? 'true' : undefined"><Icon name="trash" class="hue h-red" /><span class="t">{{ t('Lixeira') }}</span><span v-if="trash.count" class="cnt">{{ trash.count }}</span></router-link>
          <button class="nav usr" type="button" :aria-label="t('Conta de ') + userName" :title="userName" :aria-expanded="ui.userOpen" @click="setUi({ userOpen: !(ui.userOpen && ui.userFrom === 'side'), userFrom: 'side', usbOpen: false, transfersOpen: false })"><span class="av">{{ initial }}</span><span class="t">{{ userName }}</span><Icon name="chev" class="usrchev" /></button>
        </div>
      </nav>
      <div class="scrim" @click="setUi({ menuOpen: false })"></div>

      <main @touchstart.passive="pStart" @touchmove.passive="pMove" @touchend="pEnd" @touchcancel="pEnd">
        <div class="ptr" :class="{ spin: refreshing, drag: pulling }" :style="{ transform: 'translate(-50%,' + (pull - 44) + 'px)', opacity: pull > 6 ? 1 : 0 }" aria-hidden="true"><Icon name="refresh" /></div>
        <router-view />
        <footer v-if="status.show" class="statusbar" aria-live="polite">
          <span v-if="status.total > 0" class="sb-disk"><span class="sb-mini"><i :style="{ width: Math.min(100, Math.round(status.used / status.total * 100)) + '%' }"></i></span>{{ t('{used} usados de {total}', { used: bytes(status.used), total: bytes(status.total) }) }}</span>
          <span v-else-if="status.label" class="sb-disk">{{ status.label }}</span>
          <span class="sp"></span>
          <template v-if="status.selCount">
            <span class="sb-n">{{ t('de') }} {{ status.count }} {{ t(status.noun) }}</span><span class="sb-sep"></span>
            <span class="sb-sel"><b>{{ status.selCount }}</b> {{ t(status.selCount === 1 ? 'selecionado' : 'selecionados') }}<template v-if="status.selSize"> · <b>{{ bytes(status.selSize) }}</b></template></span>
          </template>
          <template v-else>
            <span class="sb-n"><b>{{ status.count }}</b> {{ t(status.count === 1 ? status.noun.replace(/s$/, "").replace("iten", "item") : status.noun) }}</span>
            <template v-if="status.noun === 'itens'"><span class="sb-sep sb-opt"></span><span class="sb-opt">{{ status.folders }} {{ t(status.folders === 1 ? 'pasta' : 'pastas') }} · {{ status.files }} {{ t(status.files === 1 ? 'arquivo' : 'arquivos') }}</span></template>
            <template v-if="status.size"><span class="sb-sep"></span><span>{{ t('soma') }} <b>{{ bytes(status.size) }}</b></span></template>
          </template>
        </footer>
      </main>
    </div>
    <SettingsDrawer v-if="ui.settingsOpen" />
    <HelpDialog v-if="ui.helpOpen" />
  </template>
  <ShareDialog />
  <DialogHost />
  <ShareBar />
  <Toasts />
</template>
