<script setup>
import { onMounted, onBeforeUnmount, ref, computed } from "vue";
import { useRouter } from "vue-router";
import Icon from "./Icon.vue";
import { app, ui, setUi, doLogout } from "@/store/app";
import { t } from "@/lib/i18n";

const router = useRouter();
const el = ref(null);
const close = () => setUi({ userOpen: false });
function away(e) {
  if (!ui.userOpen) return;
  if (el.value && !el.value.contains(e.target) && !e.target.closest(".avb, .usr")) close();
}
onMounted(() => document.addEventListener("mousedown", away));
onBeforeUnmount(() => document.removeEventListener("mousedown", away));
const name = computed(() => (app.user && app.user.username) || "");

function config() { setUi({ userOpen: false, settingsOpen: true }); }
function ajuda() { setUi({ userOpen: false, helpOpen: true }); }
function conta() { close(); void router.push("/ajustes"); }
async function sair() {
  close();
  await doLogout(true);
  router.replace("/login");
}
</script>

<template>
  <div v-if="ui.userOpen" ref="el" class="pop userpop" :class="{ fromside: ui.userFrom === 'side' }" role="menu" :aria-label="t('Menu da conta')" @keydown.esc="close">
    <div class="mu">{{ name }}</div>
    <button class="mi" role="menuitem" type="button" @click="conta"><Icon name="person" /><span>{{ t('Minha conta') }}</span></button>
    <button class="mi" role="menuitem" type="button" @click="config"><Icon name="gear" /><span>{{ t('Configurações') }}</span></button>
    <button class="mi" role="menuitem" type="button" @click="ajuda"><Icon name="info" /><span>{{ t('Ajuda') }}</span></button>
    <button class="mi danger" role="menuitem" type="button" @click="sair"><Icon name="signout" /><span>{{ t('Sair') }}</span></button>
  </div>
</template>
