<script setup>
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import Icon from "./Icon.vue";
import { app, setUi, toast, can } from "@/store/app";
import { showInfo } from "@/store/dialogs";
import { t } from "@/lib/i18n";

const router = useRouter();
const box = ref(null);
const close = () => setUi({ helpOpen: false });
const sources = computed(() => Object.keys(app.sources));
const davUrl = (s) => `${window.location.origin}/dav/${encodeURIComponent(s)}/`;
const groups = [
  ["Em qualquer tela", [["/", "Buscar arquivos"], ["?", "Abrir esta ajuda"], ["Esc", "Fechar janela ou menu"]]],
  ["Na lista de arquivos", [
    ["Setas, Home, End", "Andar pela lista"], ["Espaço", "Marcar ou desmarcar"], ["Ctrl + A", "Marcar tudo"],
    ["Enter", "Abrir"], ["Backspace", "Voltar uma pasta"], ["Ctrl + C / X / V", "Copiar, recortar e colar"],
    ["F2", "Renomear"], ["Delete", "Apagar"], ["Ctrl + Shift + N", "Nova pasta"], ["F5", "Atualizar a lista"],
  ]],
  ["Com um arquivo aberto", [["← →", "Arquivo anterior e próximo"], ["Ctrl + S", "Salvar o texto editado"]]],
];
async function copy(url) {
  try { await navigator.clipboard.writeText(url); toast(t("Endereço copiado.")); } catch (_e) { await showInfo({ title: t("Endereço"), message: url, confirm: t("Fechar") }); }
}
function keys() { close(); void router.push("/ajustes/chaves"); }
onMounted(() => box.value?.focus());
</script>

<template>
  <div class="dlg-scrim" @mousedown.self="close" @keydown.esc="close">
    <div ref="box" class="dlg ajuda" role="dialog" aria-modal="true" :aria-label="t('Ajuda')" tabindex="-1">
      <h2 class="dlg-t">{{ t('Ajuda') }}</h2>
      <template v-for="[title, rows] in groups" :key="title">
        <h3>{{ t(title) }}</h3>
        <dl><template v-for="[k, d] in rows" :key="k"><dt><kbd>{{ t(k) }}</kbd></dt><dd>{{ t(d) }}</dd></template></dl>
      </template>
      <template v-if="can('api')">
        <h3>{{ t('Montar como unidade (WebDAV)') }}</h3>
        <p class="dlg-m">{{ t('Use um destes endereços no Windows ou no celular. O usuário é o seu; a senha é uma chave de API (a senha da conta não funciona), que vale por 30 dias.') }}</p>
        <div v-for="s in sources" :key="s" class="davrow"><code>{{ davUrl(s) }}</code><button class="ib" type="button" :title="t('Copiar endereço')" :aria-label="t('Copiar endereço de ') + s" @click="copy(davUrl(s))"><Icon name="link" /></button></div>
        <button class="btn" type="button" @click="keys"><Icon name="key" /><span>{{ t('Criar chave de API') }}</span></button>
        <h3>API</h3>
        <p class="dlg-m"><a href="/swagger/index.html" target="_blank" rel="noopener">{{ t('Documentação da API (Swagger)') }}</a></p>
      </template>
      <div class="dlg-b"><button class="btn pri" type="button" @click="close">{{ t('Fechar') }}</button></div>
    </div>
  </div>
</template>
