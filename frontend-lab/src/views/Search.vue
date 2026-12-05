<script setup>
import { t as tr } from "@/lib/i18n";
import { ref, watch, watchEffect, computed, onBeforeUnmount } from "vue";
import { useRoute, useRouter } from "vue-router";
import Icon from "@/components/Icon.vue";
import * as filesApi from "@/api/files";
import { app, page, status, hideStatus, userSources, hasUsbSource, usbSourceName, toastError } from "@/store/app";
import { kindOf, iconKey, hueClass } from "@/lib/fileTypes";
import { bytes, date } from "@/lib/format";
import { parent, routeFor } from "@/lib/paths";

const route = useRoute();
const router = useRouter();
const results = ref([]);
const by = ref("");   // "" = ordem do servidor
const asc = ref(true);
const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
function sortBy(k) {
  if (by.value === k) { if (asc.value) asc.value = false; else { by.value = ""; asc.value = true; } } else { by.value = k; asc.value = true; }
}
const sorted = computed(() => {
  const l = [...results.value];
  if (!by.value) return l;
  const d = asc.value ? 1 : -1;
  l.sort((a, b) => d * (by.value === "size" ? (a.size || 0) - (b.size || 0) : by.value === "modified" ? new Date(a.modified) - new Date(b.modified) : collator.compare(a.path.replace(/\/$/, "").split("/").pop(), b.path.replace(/\/$/, "").split("/").pop())));
  return l;
});
const loading = ref(false);
const q = computed(() => String(route.query.q || ""));
const onlySource = computed(() => String(route.query.source || ""));
const allSources = computed(() => [...userSources().map((s) => s.name), ...(hasUsbSource() ? [usbSourceName] : [])]);

async function run() {
  page.title = tr("Busca");
  if (q.value.length < 2) { results.value = []; return; }
  loading.value = true;
  try {
    const srcs = onlySource.value ? [onlySource.value] : allSources.value;
    const res = await filesApi.search(q.value, srcs);
    results.value = (Array.isArray(res) ? res : []).map((r) => {
      const path = "/" + String(r.path).replace(/^\/+/, "");
      return { ...r, name: r.name || path.replace(/\/$/, "").split("/").pop() || "", path: r.type === "directory" && !path.endsWith("/") ? path + "/" : path };
    });
  } catch (e) { toastError(e); results.value = []; } finally { loading.value = false; }
}
watch(() => route.fullPath, run, { immediate: true });
watchEffect(() => {
  Object.assign(status, {
    show: q.value.length >= 2 && !loading.value, label: onlySource.value ? tr("Busca em ") + onlySource.value : tr("Busca em todas as pastas"),
    used: 0, total: 0, count: results.value.length, folders: 0, files: 0, noun: results.value.length === 1 ? "resultado" : "resultados",
    size: results.value.reduce((s, r) => s + (r.type === "directory" ? 0 : r.size || 0), 0), selCount: 0, selSize: 0,
  });
});
onBeforeUnmount(hideStatus);

function open(r) {
  if (r.type === "directory") router.push(routeFor(r.source, r.path));
  else router.push(routeFor(r.source, r.path).replace(/\/$/, ""));
}
const where = (r) => r.source + parent(r.path).replace(/\/$/, "");
</script>

<template>
  <div class="page">
    <div class="wrap wide">
      <div class="phead"><div class="ph-t hue h-blue"><span class="ph-ico"><Icon name="search" /></span><h1>{{ tr('Busca') }}</h1></div><div class="crumbs"><span>“{{ q }}”</span><span v-if="onlySource">{{ tr('em') }} {{ onlySource }}</span><span v-else>{{ tr('em todas as pastas') }}</span><span>· {{ results.length }} {{ tr(results.length === 1 ? 'resultado' : 'resultados') }}</span></div></div>
      <div v-if="loading" class="vazio">{{ tr('Buscando…') }}</div>
      <div v-else-if="q.length < 2" class="vazio">{{ tr('Digite ao menos 2 letras na busca.') }}</div>
      <div v-else-if="!results.length" class="vazio">Nada encontrado para “{{ q }}”.</div>
      <div v-else class="flist">
        <div class="frow fhead" role="row">
          <span></span>
          <button class="fh" @click="sortBy('name')">{{ tr('Nome') }} <Icon v-if="by === 'name'" :name="asc ? 'up' : 'down'" /></button>
          <button class="fh hide-s" @click="sortBy('modified')">{{ tr('Data') }} <Icon v-if="by === 'modified'" :name="asc ? 'up' : 'down'" /></button>
          <button class="fh r" @click="sortBy('size')">{{ tr('Tamanho') }} <Icon v-if="by === 'size'" :name="asc ? 'up' : 'down'" /></button>
          <span></span>
        </div>
        <div v-for="r in sorted" :key="r.source + r.path" class="frow srow" tabindex="0" @click="open(r)" @keydown.enter="open(r)">
          <span class="chk" aria-hidden="true"><Icon :name="iconKey(kindOf(r))" :class="hueClass(kindOf(r), r.source)" /></span>
          <span class="n"><span>{{ r.path.replace(/\/$/, "").split("/").pop() }}</span><small>{{ where(r) }}</small></span>
          <span class="m hide-s">{{ date(r.modified) }}</span>
          <span class="s">{{ r.type === "directory" ? "—" : bytes(r.size) }}</span>
          <span></span>
        </div>
      </div>
    </div>
  </div>
</template>
